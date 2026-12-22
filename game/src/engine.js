// One exchange, step by step. Code owns the order, the dice, the records and what each agent gets to see.
//
// `agents` is the only thing the engine needs from outside:
//   agents.json(role, prompt)            -> parsed object
//   agents.text(role, prompt, onText)    -> string
import * as W from "./world.js";
import * as P from "./prompts.js";
import * as R from "./rules.js";

const KINDS = ["just_happens", "roll", "cannot", "ask_player", "out_of_story"];
const KEEPER_EVERY = 5;

// Asks an agent to fill in a form, and once more with the objections if the form cannot be carried out.
async function ask(agents, role, prompt, check) {
  let problems = [];
  let form;
  for (let attempt = 0; attempt < 2; attempt++) {
    const again = problems.length ? `\n\nYour previous answer could not be carried out:\n${problems.map((p) => `- ${p}`).join("\n")}\nAnswer again, corrected.` : "";
    try {
      form = await agents.json(role, prompt + again);
      problems = form && typeof form === "object" ? check(form) : ["not a JSON object"];
    } catch (e) {
      if (e?.code !== "invalid_json" || attempt) throw e;
      problems = ["it was not one valid JSON object, or it was too long"];
      form = null;
    }
    if (!problems.length) return { form, problems };
  }
  return { form, problems };
}

export async function setup(agents, wishes) {
  const { form, problems } = await ask(agents, "setup", P.setupPrompt(wishes), (f) =>
    [!f.place?.name && "the starting place is missing", !f.character?.name && "the character is missing", !f.opening && "the opening is missing"].filter(Boolean));
  if (problems.length) throw new Error(problems.join("; "));
  const world = W.createWorld(form, { out: wishes.out, death: wishes.death });
  world.opening = String(form.opening);
  return world;
}

export async function open(agents, world, hooks = {}) {
  const w = W.clone(world);
  const text = await agents.text("narrator", P.narratorPrompt(w, "", [w.opening]), hooks.onText);
  return finish(w, "", text, [], null);
}

// Plays one exchange on a copy of the world. If anything fails, the world the caller holds is unchanged.
// hooks: onText(text), onStep(name), onRoll(roll), chooseDeath() -> id of a death module
export async function play(agents, world, input, hooks = {}) {
  const w = W.clone(world);
  if (!w.described) W.markDescribed(w); // a game from before this was kept
  const step = hooks.onStep || (() => {});
  const forms = [];
  const told = [];

  // Understand, find who answers, and settle what each result of the dice would mean.
  step("referee");
  const threat = w.threat;
  const { form: f, problems } = await ask(agents, "referee", P.refereePrompt(w, input, { threat, deathMove: w.glory }), (form) => [...checkRuling(w, form, threat), ...speaksForOthers(form, input)]);
  forms.push({ role: "Referee", form: f, problems });
  if (!f || !KINDS.includes(f.kind)) throw new Error("The referee gave no usable ruling. Try again, or say it another way.");

  if (f.kind === "ask_player" || f.kind === "out_of_story") {
    const text = String(f.say || "").trim() || "…";
    if (f.kind === "out_of_story") {
      W.applyEffects(w, f.result?.effects);
      if (w.entities[f.nudge]?.kind === "person" && f.nudge !== W.PC) w.entities[f.nudge].overdue = true;
    }
    const done = finish(w, input, text, forms, null, true);
    return { ...done, aside: true, wish: f.kind === "out_of_story" ? String(f.wish || "").trim() : "" };
  }

  // Settle.
  let result = f.result || {}, rolled = null, danger = null;
  if (f.kind === "roll") {
    danger = ["low", "medium", "high"].includes(f.roll.danger) ? f.roll.danger : "low";
    if (threat) danger = { light: "low", serious: "medium", severe: "high" }[threat.level];
    if ((danger !== "low" || threat) && !w.agreement.death && hooks.chooseDeath) w.agreement.death = await hooks.chooseDeath();
    const odds = R.settleLevel(f.roll.level, f.roll.shifts, danger);
    if (odds.auto === "impossible") {
      result = { perceived: "This cannot work this way until the situation changes. The character can tell, and nothing is lost by it.", effects: [], noticed: [] };
    } else if (odds.auto === "success") {
      result = f.roll.success;
    } else {
      rolled = { ...R.roll(odds.level, hooks.die), danger, hidden: !!f.roll.hidden && !threat, action: f.reading?.action || "" };
      if (!rolled.hidden) hooks.onRoll?.(rolled);
      result = combine(f.roll, rolled.outcome);
      if (threat) result.effects = [...result.effects.filter((e) => !(e?.type === "harm" && e.who === W.PC)), ...(rolled.success ? [] : [{ type: "harm", who: W.PC, level: threat.level }])];
      w.rulings.push({ action: rolled.action, level: odds.level, danger, outcome: rolled.outcome, beat: w.beat });
    }
  }
  if (f.kind === "cannot") result = { ...result, effects: [], noticed: [] };
  if (f.kind !== "cannot") w.threat = null;

  const placeBefore = W.pc(w).at, healthBefore = W.pc(w).health;
  // Rules cap harm by danger; without a roll the player's character cannot be harmed at all.
  const failed = W.applyEffects(w, result.effects, { danger: rolled ? danger : null });
  if (failed.length) forms.push({ role: "Refused by the software", form: failed });
  if (result.perceived) told.push(String(result.perceived));
  if (failed.length) told.push("Not all of this came about. Do not tell any change of place, possession or doors that the character's situation above does not show.");
  if (f.reading?.left_over && f.kind !== "cannot") told.push(`The player also wanted to: ${f.reading.left_over}. That has not happened yet.`);

  // Invent what is there, now that play has got there.
  if (!W.here(w).sketched) {
    step("inventor");
    await sketch(agents, w, forms);
  }
  if (W.pc(w).at !== placeBefore) told.push(`The character is now in: ${W.here(w).name}. ${w.described.includes(W.here(w).id) ? "They have been here before: tell only what is different." : "Describe it."}`);

  // The world moves by itself.
  const timePassed = (w.elapsed || 0) > 0;
  W.movePlans(w).forEach((s) => told.push(`Something can be noticed, as far as it fits this place: ${s}`));

  // Someone who noticed may act, from their own view only.
  const actor = f.kind === "cannot" ? null : whoActs(w, result.noticed, timePassed);
  if (actor) {
    step("character");
    await react(agents, w, actor, forms, told);
  }

  // Zero health.
  const dying = W.pc(w).health === 0 && healthBefore > 0;
  if (dying) fallAtZero(w, told);
  if (w.glory) { w.glory = false; w.ended = true; told.push("This was the character's last act. They die. Give the ending its due."); }

  // Tell, only after everything is settled.
  step("narrator");
  const text = await agents.text("narrator", P.narratorPrompt(w, input, told, arr(f.reading?.looks_at)), hooks.onText);
  return finish(w, input, text, forms, rolled);
}

function checkRuling(w, f, threat) {
  if (!KINDS.includes(f.kind)) return [`"kind" must be one of ${KINDS.join(", ")}`];
  if (f.kind === "ask_player" || f.kind === "out_of_story") return f.say ? [] : [`"say" is missing`];
  if (threat && f.kind === "just_happens" && !w.glory) return ["an attack is under way, so the response must be a roll"];
  if (f.kind !== "roll") return f.result?.perceived ? W.applyEffects(W.clone(w), f.kind === "cannot" ? [] : f.result.effects) : [`"result.perceived" is missing`];
  const r = f.roll;
  if (!r?.success?.perceived || !r?.failure?.perceived) return [`"roll" needs "success" and "failure", each with "perceived"`];
  if (!R.LEVELS.includes(r.level)) return [`"level" must be one of ${R.LEVELS.join(", ")}`];
  return ["success", "success_cost", "failure", "failure_twist"].flatMap((o) => W.applyEffects(W.clone(w), combine(r, o).effects, { danger: r.danger || "low" }).map((p) => `${o}: ${p}`));
}

const arr = (x) => (Array.isArray(x) ? x : []);
function combine(r, outcome) {
  const main = outcome.startsWith("success") ? r.success : r.failure;
  const extra = outcome === "success_cost" ? r.cost : outcome === "failure_twist" ? r.twist : null;
  return {
    perceived: [main.perceived, extra?.perceived].filter(Boolean).join(" Also: "),
    effects: [...arr(main.effects), ...arr(extra?.effects)],
    noticed: [...arr(main.noticed), ...arr(extra?.noticed)],
  };
}

async function sketch(agents, w, forms) {
  const id = W.here(w).id;
  const { form } = await ask(agents, "inventor", P.inventorPrompt(w, id), (f) => (f.place?.brief ? [] : [`"place.brief" is missing`]));
  forms.push({ role: "Inventor", form });
  W.fillPlace(w, id, form?.place || {});
}

// Finds who acts now: someone who noticed and has a reason to, or else someone nearby who has been quiet for too long.
// Nearby means in the same place or just beyond a way out of it. At most one acts before the player does again.
function whoActs(w, noticed, timePassed) {
  const at = W.pc(w).at;
  const people = Object.values(w.entities).filter((p) => p.kind === "person" && p.id !== W.PC && p.health > 0);
  const saw = new Map(arr(noticed).filter((n) => n?.sees && people.some((p) => p.id === n.who)).map((n) => [n.who, n]));
  saw.forEach((n) => W.learn(w, n.who, `Saw: ${n.sees}`));
  const quiet = (p) => w.beat + 1 - (p.lastActed || 0);
  const near = people.filter((p) => p.at === at || W.wayTo(w, at, p.at)).sort((a, b) => quiet(b) - quiet(a));
  const actor = near.find((p) => p.overdue)
    || near.find((p) => saw.get(p.id)?.reacts)
    || (w.mode === "conflict" && near.find((p) => p.at === at && saw.has(p.id)))
    || near.find((p) => p.lastActed && quiet(p) >= (timePassed ? 2 : 3));
  return actor ? { who: actor.id, sees: saw.get(actor.id)?.sees || "Nothing new.", since: actor.lastActed ? quiet(actor) : 0 } : null;
}

// Words in a ruling that the player did not say are someone else's, and only their own agent may choose those.
function speaksForOthers(f, input) {
  const plain = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const said = plain(input);
  const results = f.kind === "roll" ? [f.roll?.success, f.roll?.failure] : [f.result];
  const spoken = results.some((r) => arr(r?.noticed).some((n) => n?.reacts)
    && [...String(r.perceived || "").matchAll(/["“”«]([^"“”»]{12,})["“”»]|(?<![\p{L}\p{N}])[‘']([^‘’'](?:[^‘’']|['’](?=\p{L})){12,})[’'](?!\p{L})/gu)].some((m) => !said.includes(plain(m[1] || m[2]))));
  return spoken ? ['"perceived" contains words spoken by another character; leave them out, because that character answers for themselves'] : [];
}

async function react(agents, w, { who, sees, since }, forms, told) {
  const p = w.entities[who];
  const limits = { actor: who };
  const { form } = await ask(agents, "character", P.characterPrompt(w, who, sees, since), (f) => W.applyEffects(W.clone(w), f.effects, limits));
  if (!form) return;
  forms.push({ role: p.name, form });
  p.lastActed = w.beat + 1;
  delete p.overdue;
  if (form.does) p.gestures = [...(p.gestures || []), String(form.does).slice(0, 200)].slice(-3);
  p.intends = String(form.intends || "").slice(0, 300);
  if (!p.want && form.become) for (const k of ["brief", "want", "fear", "wrong_about", "manner", "wont", "yields_when"]) p[k] = String(form.become[k] || "").slice(0, 300);
  const wasHere = p.at;
  const failed = W.applyEffects(w, form.effects, limits);
  if (failed.length) forms.push({ role: "Refused by the software", form: failed });
  const together = wasHere === W.pc(w).at;
  const from = together ? "" : ` (not in sight, but beyond ${W.wayTo(w, W.pc(w).at, wasHere)?.via || "the way"}; tell only what can be perceived from here)`;
  if (form.does) told.push(`${p.name}${from}: ${form.does}${failed.length ? " (but it does not succeed)" : ""}`);
  if (form.says) { told.push(`${p.name}${from} says exactly: "${form.says}"`); W.learn(w, who, `I said: ${form.says}`); }
  if (form.thinks) W.learn(w, who, `I thought: ${form.thinks}`);
  if (together && p.at !== wasHere) told.push(`${p.name} leaves.`);
  if (!together && p.at === W.pc(w).at) told.push(`${p.name} comes to where the character is.`);
  if (form.attack?.how && p.at === W.pc(w).at) {
    w.threat = { by: who, how: String(form.attack.how), level: ["light", "serious", "severe"].includes(form.attack.level) ? form.attack.level : "light" };
    w.mode = "conflict";
    told.push(`${p.name} attacks: ${w.threat.how}. Stop just before it lands, so that the player can respond.`);
  }
}

function fallAtZero(w, told) {
  w.threat = null;
  const rule = w.agreement.death || "choice";
  if (rule === "dead") { w.ended = true; told.push("The character dies. Tell it plainly and with respect."); return; }
  if (rule === "taken") { rise(w, 1, "beaten"); told.push("The character is out of the fight and loses consciousness. The winning side decides: captured, robbed or left behind, whatever fits. Tell what the character finds on waking."); return; }
  w.dying = rule;
  told.push("The character goes down, and it could be the end. Stop at that moment. Do not say whether they live.");
}

function rise(w, health, condition) {
  W.pc(w).health = health;
  if (condition) W.applyEffects(w, [{ type: "condition", who: W.PC, add: condition }]);
  w.mode = "free";
}

// What a player can choose at zero health, under the two modules that leave it to them.
export const DEATH_CHOICES = {
  choice: [["survive", "Survive, with a consequence"], ["die", "This is the moment I die"]],
  move: [["glory", "Go out in glory"], ["survive", "Avoid death, at a price"], ["risk", "Risk it all on the dice"]],
};

export async function chooseFate(agents, world, choice, hooks = {}) {
  const w = W.clone(world);
  delete w.dying;
  const told = [];
  let rolled = null;
  if (choice === "die") { w.ended = true; told.push("The player decides that the character dies here. Give the ending its due."); }
  if (choice === "survive") { rise(w, 1, "badly wounded"); told.push("The character survives, but is out of the scene. Time passes, and the situation has become worse in a way that fits. Tell what they find on waking."); W.applyEffects(w, [{ type: "time", amount: "hours" }]); }
  if (choice === "glory") { w.glory = true; W.pc(w).health = 1; told.push("The character gathers everything for one final act. It will succeed, and then they die. Stop there: the player says what the act is."); }
  if (choice === "risk") {
    rolled = { ...R.roll("hard", hooks.die), action: "risk it all", hidden: false, fate: true };
    rolled.success = rolled.light >= rolled.dark;
    rolled.outcome = rolled.success ? "success" : "failure";
    hooks.onRoll?.(rolled);
    if (rolled.success) { rise(w, rolled.light === rolled.dark ? W.pc(w).maxHealth : 2); told.push("Against all odds the character gets back up."); }
    else { w.ended = true; told.push("The gamble fails, and the character dies. Give the ending its due."); }
  }
  W.movePlans(w).forEach((s) => told.push(`Something can be noticed: ${s}`));
  hooks.onStep?.("narrator");
  const text = await agents.text("narrator", P.narratorPrompt(w, `(${choice})`, told), hooks.onText);
  return finish(w, "", text, [], rolled);
}

function finish(w, input, text, forms, rolled, aside = false) {
  if (!text?.trim()) throw new Error("The narrator said nothing. Try again.");
  w.beat++;
  const beat = { n: w.beat, player: input, text: text.trim(), aside, roll: rolled, forms };
  if (!aside) {
    w.recent.push({ player: input, text: beat.text });
    w.recent = w.recent.slice(-10);
    W.markDescribed(w);
    w.unrecorded = { input, text: beat.text };
  }
  return { world: w, beat };
}

// Remember what the telling added. Runs after the player already has the text, and before the next exchange.
export async function remember(agents, world) {
  if (!world.unrecorded) return world;
  const w = W.clone(world);
  const { input, text } = w.unrecorded;
  const { form: f } = await ask(agents, "remember", P.rememberPrompt(w, input, text), () => []);
  if (f) {
    arr(f.facts).slice(0, 4).forEach((x) => W.addFact(w, { about: x?.about, text: x?.text, origin: x?.origin === "claim" ? "claim" : "narrator" }));
    arr(f.learned).slice(0, 6).forEach((t) => W.learn(w, W.PC, t));
    W.applyEffects(w, arr(f.things).slice(0, 4).map((t) => ({ type: "thing", name: t?.name, brief: t?.brief })));
    arr(f.people).slice(0, 3).forEach((p) => W.meet(w, p, W.pc(w).at));
    arr(f.promises).slice(0, 2).forEach((t) => t && w.promises.push({ id: `p${w.promises.length + 1}`, text: String(t), status: "open", made: w.beat, touched: w.beat }));
    const mark = (ids, fn) => arr(ids).forEach((id) => w.promises.filter((p) => p.id === id).forEach(fn));
    mark(f.touched, (p) => { p.touched = w.beat; });
    mark(f.kept, (p) => { p.status = "kept"; p.touched = w.beat; });
  }
  delete w.unrecorded;
  if (w.beat - (w.kept || 0) >= KEEPER_EVERY && !w.ended) await keep(agents, w);
  return w;
}

async function keep(agents, w) {
  const { form: f } = await ask(agents, "keeper", P.keeperPrompt(w), (x) => (x.chronicle ? [] : [`"chronicle" is missing`]));
  if (!f?.chronicle) return;
  w.kept = w.beat;
  w.chronicle = String(f.chronicle).slice(0, 3000);
  w.promises.forEach((p) => { if (arr(f.close).includes(p.id) && p.status === "open") p.status = "closed"; });
  w.plans.forEach((p) => { if (arr(f.stop_plans).includes(p.id)) p.status = "stopped"; });
  if (f.new_plan && w.plans.filter((p) => p.status === "active").length < 3) W.addPlan(w, f.new_plan);
  if (f.law && w.laws.length < 7) w.laws.push(String(f.law).slice(0, 300));
}

// A rule bends only when the player deliberately confirms it.
export function agree(world, wish) {
  const w = W.clone(world);
  w.agreement.rules.push(String(wish).slice(0, 300));
  return w;
}
