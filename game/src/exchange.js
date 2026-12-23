// One exchange: the player says something, the world responds, the player hears what happened.
// `play` reads as the steps in EXCHANGE.md, and the functions below it follow in the same order.
//
// `x` is the exchange in progress. Every step reads it and adds to it:
//   w        the world, a copy: if anything fails, the player's world is unchanged
//   input    the player's words
//   told     what the narrator has to tell, as notes
//   log      what each step decided, for "Look behind the screen"
//   dice     the roll, if there was one
//   before   where the player's character was, and how healthy, when the exchange began
//   agents   json(role, prompt) gives a filled-in form, text(role, prompt, onText) gives prose
//   hooks    onStep(name), onRoll(dice), onText(text), chooseDeath() -> id of a death module
//            picker: true switches on the turn picker, an experiment with step 6
import * as W from "./world.js";
import * as P from "./prompts.js";
import * as R from "./rules.js";
import { ask, checkRuling, arr } from "./forms.js";
import { checkEnding } from "./death.js";

const KEEPER_EVERY = 5;
const TURNS_WITH_PICKER = 3;

export async function play(agents, world, input, hooks = {}) {
  const x = begin(agents, world, input, hooks);

  const ruling = await rule(x);
  if (ruling.kind === "ask_player" || ruling.kind === "out_of_story") return answer(x, ruling);

  const result = await roll(x, ruling);
  const witnesses = change(x, ruling, result);
  await invent(x);
  const timePassed = passTime(x);
  let actor = ruling.kind === "cannot" ? null : await pick(x, witnesses, timePassed);
  for (let turns = 1; actor; turns++) {
    const acted = await act(x, actor, witnesses);
    actor = acted && anotherTurn(x, turns) ? await pick(x, witnesses, timePassed) : null;
  }
  checkEnding(x);
  return tell(x);
  // Step 9, remember, runs on its own while the player reads.
}

export function begin(agents, world, input, hooks) {
  const w = W.clone(world);
  if (!w.described && w.beat) W.markDescribed(w); // a game from before this was kept
  return { w, input, told: [], log: [], dice: null, looksAt: [], before: { at: W.pc(w).at, health: W.pc(w).health }, agents, hooks };
}

// ---- 1. Rule: the referee works out what the character does and what follows ----

async function rule(x) {
  x.hooks.onStep?.("referee");
  const prompt = P.refereePrompt(x.w, x.input, { threat: x.w.threat, deathMove: x.w.glory });
  const { form, problems } = await ask(x.agents, "referee", prompt, (f) => checkRuling(x.w, f, x.input));
  x.log.push({ role: "Rule: referee", form, problems });
  if (!R.KINDS.includes(form?.kind)) throw new Error("The referee gave no usable ruling. Try again, or say it another way.");
  x.looksAt = arr(form.reading?.looks_at);
  return form;
}

// Outside the story the referee answers the player directly, and can put a mistake right.
function answer(x, ruling) {
  const outside = ruling.kind === "out_of_story";
  if (outside) {
    W.applyEffects(x.w, ruling.result?.effects);
    const late = x.w.entities[ruling.nudge];
    if (late?.kind === "person" && late.id !== W.PC) late.overdue = true;
  }
  const done = finish(x, String(ruling.say || "").trim() || "…", true);
  return { ...done, aside: true, wish: outside ? String(ruling.wish || "").trim() : "" };
}

// ---- 2. Roll: the dice choose between the results the referee wrote down ----

async function roll(x, ruling) {
  if (ruling.kind === "cannot") return { ...ruling.result, effects: [], noticed: [] };
  if (ruling.kind !== "roll") return ruling.result || {};

  const { w, hooks } = x, form = ruling.roll, threat = w.threat;
  const danger = R.dangerOf(form, threat);
  if ((danger !== "low" || threat) && !w.agreement.death && hooks.chooseDeath) w.agreement.death = await hooks.chooseDeath();

  const odds = R.settleLevel(form.level, form.shifts, danger);
  if (odds.auto === "impossible") return { perceived: "This cannot work this way until the situation changes. The character can tell, and nothing is lost by it." };
  if (odds.auto === "success") return form.success;

  x.dice = { ...R.roll(odds.level, hooks.die), danger, hidden: !!form.hidden && !threat, action: ruling.reading?.action || "" };
  if (!x.dice.hidden) hooks.onRoll?.(x.dice);
  w.rulings.push({ action: x.dice.action, level: odds.level, danger, outcome: x.dice.outcome, beat: w.beat });
  return R.resultOf(form, x.dice, threat);
}

// ---- 3. Change: code carries out the result, and refuses what is not possible ----

function change(x, ruling, result) {
  const { w, told } = x, cannot = ruling.kind === "cannot";
  if (!cannot) w.threat = null;
  // Without a roll the player's character cannot be harmed.
  const refused = applyAndLog(x, result.effects, { danger: x.dice?.danger });
  if (result.perceived) told.push(String(result.perceived));
  if (refused.length) told.push("Not all of this came about. Do not tell any change of place, possession or doors that the character's situation above does not show.");
  if (ruling.reading?.left_over && !cannot) told.push(`The player also wanted to: ${ruling.reading.left_over}. That has not happened yet.`);

  const witnesses = new Map(arr(result.noticed).filter((n) => n?.sees && W.canAct(w, n.who)).map((n) => [n.who, n]));
  witnesses.forEach((n) => W.learn(w, n.who, `Saw: ${n.sees}`));
  return witnesses;
}

function applyAndLog(x, effects, limits) {
  const refused = W.applyEffects(x.w, effects, limits);
  if (refused.length) x.log.push({ role: "Change: refused by the software", form: refused });
  return refused;
}

// ---- 4. Invent: what is there, now that play has got there ----

async function invent(x) {
  const { w, told } = x, place = W.here(w);
  if (!place.sketched) {
    x.hooks.onStep?.("inventor");
    const { form } = await ask(x.agents, "inventor", P.inventorPrompt(w, place.id), (f) => (f.place?.brief ? [] : [`"place.brief" is missing`]));
    x.log.push({ role: "Invent: inventor", form });
    W.fillPlace(w, place.id, form?.place || {});
  }
  if (place.id !== x.before.at) told.push(`The character is now in: ${place.name}. ${w.described?.includes(place.id) ? "They have been here before: tell only what is different." : "Describe it."}`);
}

// ---- 5. Pass time: the plans of others move on ----

function passTime(x) {
  const passed = (x.w.elapsed || 0) > 0;
  const moves = W.movePlans(x.w);
  moves.filter((m) => m.noticeable).forEach((m) => x.told.push(`Something can be noticed, as far as it fits this place: ${m.sign}`));
  if (passed || moves.length) x.log.push({ role: "Pass time", form: { time: x.w.clock, plans_moved: moves } });
  return passed;
}

// ---- 6. Pick: who responds before the player does again ----

// By rule: someone who noticed and has a reason to, or else someone nearby who has been quiet for too long.
// Nearby is in the same place, or just beyond a way out of it.
async function pick(x, witnesses, timePassed) {
  const { w } = x, at = W.pc(w).at;
  const quiet = (p) => w.beat + 1 - (p.lastActed || 0);
  const near = W.people(w).filter((p) => p.at === at || W.wayTo(w, at, p.at)).sort((a, b) => quiet(b) - quiet(a));
  const reasons = [
    ["the player found that they should have acted by now", (p) => p.overdue],
    ["noticed it and has a reason to respond", (p) => witnesses.get(p.id)?.reacts],
    ["noticed it, in a conflict", (p) => w.mode === "conflict" && p.at === at && witnesses.has(p.id)],
    ["was quiet for too long", (p) => p.lastActed && quiet(p) >= (timePassed ? 2 : 3)],
  ];
  let actor = null, why = "nobody had a reason to act";
  for (const [reason, holds] of reasons) {
    actor = near.find(holds);
    if (actor) { why = reason; break; }
  }

  // The experiment: an agent chooses. Not in a conflict, which has its own turn order, nor when the player asked for someone.
  const byAgent = x.hooks.picker && w.mode !== "conflict" && !actor?.overdue;
  if (byAgent) {
    const candidates = near.filter((p) => witnesses.has(p.id) || reasons.some(([, holds]) => holds(p)));
    actor = await askPicker(x, candidates.map((p) => ({ id: p.id, name: p.name, noticed: witnesses.get(p.id)?.sees, meant_to: p.intends || undefined, exchanges_since_they_acted: p.lastActed ? quiet(p) : undefined })));
    why = candidates.length ? "chosen by the turn picker" : "nobody noticed anything";
  }

  if (near.length) x.log.push({ role: byAgent ? "Pick: turn picker" : "Pick", form: {
    picked: actor?.name || "nobody", why,
    nearby: near.map((p) => ({ name: p.name, noticed: witnesses.get(p.id)?.sees || "nothing", last_acted: p.lastActed ? `${quiet(p)} exchanges ago` : "never" })),
  } });
  return actor && { id: actor.id, sees: witnesses.get(actor.id)?.sees || "Nothing new.", since: actor.lastActed ? quiet(actor) : 0 };
}

// The turn picker sees everything, and says only who is next.
async function askPicker(x, candidates) {
  if (!candidates.length) return null;
  const allowed = [...candidates.map((c) => c.id), "player"];
  const { form, problems } = await ask(x.agents, "picker", P.pickerPrompt(x.w, x.input, x.told, candidates), (f) => (allowed.includes(f.next) ? [] : [`"next" must be one of ${allowed.join(", ")}`]));
  return problems.length ? null : x.w.entities[form.next] || null;
}

// By rule one character responds. With the turn picker the talk can go on, until someone attacks or the player has waited long enough.
const anotherTurn = (x, turns) => x.hooks.picker && x.w.mode !== "conflict" && turns < TURNS_WITH_PICKER;

// ---- 7. Act: the character decides, from their own view only ----

async function act(x, { id, sees, since }, witnesses) {
  const { w, told } = x, p = w.entities[id], limits = { actor: id };
  x.hooks.onStep?.("character");
  const { form } = await ask(x.agents, "character", P.characterPrompt(w, id, sees, since), (f) => W.applyEffects(W.clone(w), f.effects, limits));
  if (!form) return false;
  x.log.push({ role: `Act: ${p.name}`, form });

  const playerAt = W.pc(w).at, from = p.at;
  const refused = applyAndLog(x, form.effects, limits);
  W.rememberActing(w, id, form);
  const where = from === playerAt ? "" : ` (not in sight, but beyond ${W.wayTo(w, playerAt, from)?.via || "the way"}; tell only what can be perceived from here)`;
  if (form.does) told.push(`${p.name}${where}: ${form.does}${refused.length ? " (but it does not succeed)" : ""}`);
  if (form.says) told.push(`${p.name}${where} says exactly: "${form.says}"`);
  if (from === playerAt && p.at !== from) told.push(`${p.name} leaves.`);
  if (from !== playerAt && p.at === playerAt) told.push(`${p.name} comes to where the character is.`);

  if (form.attack?.how && p.at === playerAt) {
    w.threat = R.threatOf(id, form.attack);
    w.mode = "conflict";
    told.push(`${p.name} attacks: ${w.threat.how}. Stop just before it lands, so that the player can respond.`);
  }
  if (x.hooks.picker) overheard(x, witnesses, p, from, form);
  return true;
}

// Those in the same place notice what the character did, so that they can respond to it in turn.
function overheard(x, witnesses, p, from, form) {
  witnesses.delete(p.id);
  const sees = [form.does, form.says && `says: "${form.says}"`].filter(Boolean).join(" ");
  if (!sees || p.conditions.includes("unseen")) return;
  W.people(x.w).filter((o) => o.id !== p.id && [from, p.at].includes(o.at)).forEach((o) => {
    const before = witnesses.get(o.id);
    witnesses.set(o.id, { ...before, sees: [before?.sees, `${p.name}: ${sees}`].filter(Boolean).join("\nThen ") });
    W.learn(x.w, o.id, `Saw ${p.name}: ${sees}`);
  });
}

// ---- 8. Tell: only after everything is settled ----

export async function tell(x, heard = x.input) {
  x.hooks.onStep?.("narrator");
  const text = await x.agents.text("narrator", P.narratorPrompt(x.w, heard, x.told, x.looksAt), x.hooks.onText);
  return finish(x, text);
}

function finish(x, text, aside = false) {
  if (!text?.trim()) throw new Error("The narrator said nothing. Try again.");
  const { w } = x;
  w.beat++;
  const beat = { n: w.beat, player: x.input, text: text.trim(), aside, roll: x.dice, forms: x.log };
  if (!aside) {
    w.recent = [...w.recent, { player: x.input, text: beat.text }].slice(-10);
    W.markDescribed(w);
    w.unrecorded = { n: beat.n, input: x.input, text: beat.text };
  }
  return { world: w, beat };
}

// ---- 9. Remember: what the telling added. Runs before the next exchange ----

// Gives the new world, and what was recorded, for the exchange with number n.
export async function remember(agents, world) {
  if (!world.unrecorded) return { world, log: [] };
  const w = W.clone(world), log = [];
  const { n, input, text } = w.unrecorded;
  const { form } = await ask(agents, "remember", P.rememberPrompt(w, input, text), () => []);
  if (form) {
    W.record(w, form);
    log.push({ role: "Remember: record keeper", form });
  }
  delete w.unrecorded;

  // The slower loop: now and then someone looks at the whole.
  if (w.beat - (w.kept || 0) >= KEEPER_EVERY && !w.ended) {
    const { form: whole } = await ask(agents, "keeper", P.keeperPrompt(w), (f) => (f.chronicle ? [] : [`"chronicle" is missing`]));
    if (whole?.chronicle) {
      W.recordWhole(w, whole);
      log.push({ role: "Remember: story keeper", form: whole });
    }
  }
  return { world: w, n, log };
}
