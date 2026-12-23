import test from "node:test";
import assert from "node:assert/strict";
import * as W from "../src/world.js";
import * as R from "../src/rules.js";
import { setup, open, play, remember, chooseFate } from "../src/game.js";

const FORM = {
  title: "Cell", premise: "A prison.", tone: "grim", language: "English", time: "night", laws: ["A written name gives power"],
  character: { name: "Ash", concept: "a thief", looks: "thin", want: "out", strengths: ["picks locks"], weakness: "loud", carries: ["splinter"] },
  place: { id: "cell", name: "Cell", brief: "Damp.", things: [{ id: "loose_stone", name: "loose stone", hidden: true }],
    people: [{ id: "jan", name: "Jan", looks: "a guard", brief: "SECRET-BRIEF", want: "SECRET-WANT", manner: "curt", health: 1, carries: [{ id: "key", name: "iron key" }] }],
    exits: [{ name: "Corridor", hint: "dark", via: "cell door", state: "locked" }] },
  plans: [{ id: "search", name: "Search", who: "guards", want: "order", steps: [{ change: "SECRET-STEP", sign: "a bell", reaches: "anywhere" }, { change: "b", sign: "", reaches: "none" }] }],
  secrets: ["SECRET-FACT"], opening: "The bell rings.",
};
const result = (perceived, effects = [], noticed = []) => ({ perceived, effects, noticed });

// Plays back prepared answers per role, and keeps the prompts.
function fake(script) {
  const seen = [];
  const next = (role, prompt) => {
    seen.push({ role, prompt });
    const a = script[role]?.shift();
    if (a === undefined) throw new Error(`no answer left for ${role}`);
    return a;
  };
  return { seen, json: async (r, p) => next(r, p), text: async (r, p, on) => { const t = next(r, p); on?.(t); return t; } };
}
const world = async (over = {}) => ({ ...(await setup(fake({ setup: [structuredClone(FORM)] }), { seed: "x" })), ...over });
const dice = (...n) => () => n.shift();
const told = { narrator: ["Told."] };

test("setup builds a consistent world", async () => {
  const w = await world();
  assert.equal(W.here(w).name, "Cell");
  assert.equal(w.entities.key.at, "jan");
  assert.equal(w.entities.corridor.sketched, false);
  assert.equal(w.entities.loose_stone.known, false);
});

test("the narrator never receives secrets", async () => {
  const a = fake({ narrator: ["Hi."] });
  await open(a, await world());
  assert.doesNotMatch(a.seen[0].prompt, /SECRET|loose stone|iron key/);
});

test("a locked door cannot be walked through, and the referee gets one chance to correct", async () => {
  const w = await world();
  const bad = { kind: "just_happens", result: result("You walk out", [{ type: "move", who: "pc", to: "corridor" }]) };
  const good = { kind: "cannot", result: result("Locked.") };
  const a = fake({ referee: [bad, good], ...structuredClone(told) });
  const { world: after } = await play(a, w, "I walk out");
  assert.equal(W.pc(after).at, "cell");
  assert.match(a.seen[1].prompt, /no open way/);

  const b = fake({ referee: [bad, bad], ...structuredClone(told) });
  const { world: still } = await play(b, w, "I walk out");
  assert.equal(W.pc(still).at, "cell");
  assert.match(b.seen.at(-1).prompt, /Not all of this came about/);
});

const pick = (extra = {}) => ({ kind: "roll", reading: { action: "pick the lock" }, roll: {
  level: "hard", shifts: [{ why: "picks locks", by: 1 }], danger: "medium", hidden: false,
  success: result("Click.", [{ type: "exit", from: "cell", to: "corridor", state: "closed" }, { type: "move", who: "pc", to: "corridor" }]),
  cost: { perceived: "It screeches.", effects: [{ type: "time", amount: "hours" }] },
  failure: result("Stuck."), twist: { perceived: "A cut.", effects: [{ type: "harm", who: "pc", level: "severe" }] }, ...extra } });

test("success at a cost: dice, effects, a new place, a moving plan, in that order", async () => {
  const w = await world();
  const a = fake({ referee: [pick()], inventor: [{ place: { brief: "Long and dark.", exits: [], hidden: ["SECRET-NEW"] } }], ...structuredClone(told) });
  const { world: after, beat } = await play(a, w, "I pick the lock", { die: dice(5, 6), chooseDeath: async () => "taken" });
  assert.equal(beat.roll.level, "fair");
  assert.equal(beat.roll.outcome, "success_cost");
  assert.equal(W.here(after).name, "Corridor");
  assert.equal(after.agreement.death, "taken");
  assert.deepEqual(a.seen.map((s) => s.role), ["referee", "inventor", "narrator"]);
  assert.match(a.seen[2].prompt, /a bell/);
  assert.doesNotMatch(a.seen[2].prompt, /SECRET/);
  assert.equal(W.pc(w).at, "cell", "the caller's world is untouched");
});

test("danger caps harm", async () => {
  const a = fake({ referee: [pick()], ...structuredClone(told) });
  const { world: after } = await play(a, await world(), "I pick the lock", { die: dice(1, 2), chooseDeath: async () => "taken" });
  assert.equal(W.pc(after).health, 4);
});

test("a character sees only their own view, and an attack waits for the player's response", async () => {
  const w = await world();
  const swing = { thinks: "PRIVATE", says: "Oi!", does: "raises a club", effects: [{ type: "move", who: "pc", to: "cell" }], attack: { how: "swings", level: "serious" } };
  const a = fake({ referee: [{ kind: "just_happens", result: result("You spit.", [], [{ who: "jan", sees: "a spit", reacts: true }]) }], character: [swing, swing], narrator: ["n"] });
  const { world: w2 } = await play(a, w, "I spit");
  const jan = a.seen.filter((s) => s.role === "character");
  assert.doesNotMatch(jan[0].prompt, /SECRET-FACT|SECRET-STEP|a thief/);
  assert.equal(w2.threat.by, "jan");
  assert.equal(w2.mode, "conflict");
  assert.equal(W.pc(w2).health, 6);
  assert.doesNotMatch(a.seen.at(-1).prompt, /PRIVATE/);

  const dodge = { kind: "roll", roll: { level: "fair", danger: "low", success: result("Missed."), failure: result("Hit.") } };
  const b = fake({ referee: [{ kind: "just_happens", result: result("I dodge") }, dodge], narrator: ["n"] });
  const { world: w3 } = await play(b, w2, "I duck", { die: dice(3, 2), chooseDeath: async () => "move" });
  assert.equal(W.pc(w3).health, 4);
  assert.equal(w3.threat, null);
});

test("remembering stores claims apart from facts, and promises", async () => {
  const w = { ...(await world()), unrecorded: { input: "", text: "t" } };
  const { world: after } = await remember(fake({ remember: [{ facts: [{ text: "the captain is leaving", origin: "claim" }], learned: ["x"], things: [{ name: "stool" }], promises: ["the scar"] }] }), w);
  assert.equal(after.facts.at(-1).origin, "claim");
  assert.equal(after.entities.stool.at, "cell");
  assert.equal(after.promises[0].status, "open");
  assert.equal(after.unrecorded, undefined);
});

test("zero health follows the chosen module", async () => {
  const w = await world({ threat: { by: "jan", how: "stabs", level: "serious" } });
  W.pc(w).health = 2; w.agreement.death = "move";
  const hit = { kind: "roll", roll: { level: "fair", danger: "low", success: result("a"), failure: result("b") } };
  const { world: down } = await play(fake({ referee: [hit], ...structuredClone(told) }), w, "I duck", { die: dice(3, 2) });
  assert.equal(down.dying, "move");
  const { world: up } = await chooseFate(fake({ narrator: ["n"] }), down, "risk", { die: dice(9, 3) });
  assert.equal(W.pc(up).health, 2);
  const { world: dead } = await chooseFate(fake({ narrator: ["n"] }), down, "risk", { die: dice(3, 9) });
  assert.equal(dead.ended, true);
});

test("the dice match the odds in the spec", () => {
  const odds = Object.fromEntries(R.LEVELS.map((l) => {
    let n = 0;
    for (let a = 1; a <= 12; a++) for (let b = 1; b <= 12; b++) n += R.roll(l, dice(a, b)).success;
    return [l, Math.round((n / 144) * 100)];
  }));
  assert.deepEqual(odds, { easy: 88, fair: 72, hard: 50, extreme: 25 });
});

test("a character cannot open a locked way without something that opens it", async () => {
  const w = await world();
  const e = { type: "exit", from: "cell", to: "corridor", state: "open" };
  assert.equal(W.applyEffects(W.clone(w), [e], { actor: "jan" }).length, 1);
  assert.deepEqual(W.applyEffects(W.clone(w), [{ ...e, with: "key" }], { actor: "jan" }), []);
});

test("travel only through open ways and known places", async () => {
  const w = await world();
  assert.deepEqual(W.applyEffects(w, [{ type: "exit", from: "cell", to: "corridor", state: "open" }, { type: "move", who: "pc", to: "corridor" }]), []);
  assert.equal(W.applyEffects(w, [{ type: "move", who: "pc", to: "nowhere" }]).length, 1);
  assert.equal(W.applyEffects(w, [{ type: "give", what: "key", to: "pc" }]).length, 1, "Jan is in another place");
});

// Jan goes into the corridor and stays there; the player waits in the cell.
async function apart(over = {}) {
  const w = await world();
  Object.assign(w.entities.jan, { at: "corridor", lastActed: 1, intends: "call Ash in", ...over });
  w.beat = 3;
  return w;
}
const waits = (noticed = []) => ({ kind: "just_happens", result: result("You wait.", [{ type: "time", amount: "minutes" }], noticed) });

test("someone behind a door reacts, and what they saw is remembered", async () => {
  const a = fake({ referee: [waits([{ who: "jan", sees: "a shout", reacts: true }])], character: [{ says: "Come!", does: "", intends: "eat" }], narrator: ["n"] });
  const { world: after } = await play(a, await apart({ lastActed: 3 }), "I shout");
  assert.match(a.seen[1].prompt, /just beyond cell door \(locked\)/);
  assert.match(a.seen[2].prompt, /Jan \(not in sight.*says exactly: "Come!"/);
  assert.ok(after.knows.jan.some((k) => k.text === "Saw: a shout"));
  assert.equal(after.entities.jan.intends, "eat");
});

test("someone nearby who is quiet too long takes the initiative, also when the referee expects nothing", async () => {
  const w = await apart();
  w.entities.cell.exits[0].state = w.entities.corridor.exits[0].state = "closed";
  const a = fake({ referee: [waits([{ who: "jan", sees: "nothing", reacts: false }])], character: [{ says: "", does: "opens the door", effects: [{ type: "move", who: "jan", to: "cell" }] }], narrator: ["n"] });
  const { world: after } = await play(a, w, "I wait");
  assert.match(a.seen[1].prompt, /You had in mind: call Ash in[^]*3 exchanges since/);
  assert.equal(after.entities.jan.at, "cell");
  assert.match(a.seen[2].prompt, /Jan comes to where the character is/);
});

test("nobody far away, or unmet, takes the initiative", async () => {
  for (const over of [{ at: null }, { lastActed: 0 }]) {
    const a = fake({ referee: [waits()], narrator: ["n"] });
    await play(a, await apart(over), "I wait");
    assert.deepEqual(a.seen.map((s) => s.role), ["referee", "narrator"]);
  }
});

test("a remark about the wait makes that person act next", async () => {
  const a = fake({ referee: [{ kind: "out_of_story", say: "Fair.", nudge: "jan" }, { kind: "just_happens", result: result("You sit.") }], character: [{ says: "Well?" }], narrator: ["n"] });
  const { world: w } = await play(a, await apart({ lastActed: 3 }), "Shouldn't Jan be back?");
  const { world: after } = await play(a, w, "I sit");
  assert.equal(a.seen.filter((s) => s.role === "character").length, 1);
  assert.equal(after.entities.jan.overdue, undefined);
});

test("the referee may repeat the player's words, but not speak for someone else", async () => {
  const noticed = [{ who: "jan", sees: "a question", reacts: true }];
  const mine = { kind: "just_happens", result: result('You ask: "What is that hum, Jan?" It\'s cold, and Jan\'s eyes narrow at the captain\'s name.', [], noticed) };
  for (const theirs of ['Jan says, "Those are only old timbers."', "'That? That's the guests, Master Ash.' He looks away."]) {
    const bad = { kind: "just_happens", result: result(theirs, [], noticed) };
    const a = fake({ referee: [bad, mine], character: [{ says: "The guests." }], narrator: ["n"] });
    await play(a, await world(), 'I ask: "What is that hum, Jan?"');
    assert.deepEqual(a.seen.map((s) => s.role), ["referee", "referee", "character", "narrator"]);
  }
});

test("secrets stay in view however long the story gets, and the prompt does not grow without end", async () => {
  const w = await world();
  for (let i = 0; i < 300; i++) W.addFact(w, { about: i % 2 ? "cell" : null, text: `detail ${i}` });
  const facts = W.relevantFacts(w);
  assert.ok(facts.some((f) => f.text === "SECRET-FACT"));
  assert.ok(facts.length < 80);
});

test("people and groups in the telling become characters, who decide who they are when they first act", async () => {
  const w = { ...(await world()), unrecorded: { input: "", text: "t" } };
  const { world: met } = await remember(fake({ remember: [{ people: [{ name: "The guests", looks: "pale", group: true }, { name: "Jan" }] }] }), w);
  assert.equal(met.entities.the_guests.group, true);
  assert.equal(Object.values(met.entities).filter((e) => e.name === "Jan").length, 1);
  const a = fake({ referee: [{ kind: "just_happens", result: result("You bow.", [], [{ who: "the_guests", sees: "a bow", reacts: true }]) }], character: [{ does: "lean in", become: { want: "to be fed", brief: "old hosts" } }], narrator: ["n"] });
  const { world: after } = await play(a, met, "I bow");
  assert.match(a.seen[1].prompt, /a group of characters/);
  assert.equal(after.entities.the_guests.want, "to be fed");
});

test("a place is described once, and again only when the player looks", async () => {
  const w = await world();
  const { world: w1 } = await open(fake({ narrator: ["A cell."] }), w);
  const quiet = fake({ referee: [{ kind: "just_happens", result: result("You sit.") }], narrator: ["n"] });
  await play(quiet, w1, "I sit");
  assert.doesNotMatch(quiet.seen[1].prompt, /Damp\./);
  const look = fake({ referee: [{ kind: "just_happens", reading: { looks_at: ["cell"] }, result: result("The cell.") }], narrator: ["n"] });
  await play(look, w1, "I look around");
  assert.match(look.seen[1].prompt, /Damp\./);
});

test("images that keep coming back are named as worn out, names are not", async () => {
  const w = await world();
  w.recent = ["Jan coughs. It smells of iodine.", "Iodine again, and Jan.", "Jan waits in the iodine air.", "A bell."].map((text) => ({ text }));
  assert.deepEqual(W.wornWords(w), ["iodine"]);
});

test("behind the screen: which plans moved, who was picked and why, and what was recorded", async () => {
  const w = await world();
  const a = fake({ referee: [{ kind: "just_happens", result: result("You wait.", [{ type: "time", amount: "hours" }], [{ who: "jan", sees: "a yawn", reacts: true }]) }], character: [{ says: "Up!" }], narrator: ["n"], remember: [{ learned: ["Jan is awake"] }] });
  const { world: w1, beat } = await play(a, w, "I wait");
  assert.deepEqual(beat.forms.map((f) => f.role), ["Rule: referee", "Pass time", "Pick", "Act: Jan"]);
  assert.equal(beat.forms[1].form.plans_moved[0].change, "SECRET-STEP");
  assert.equal(beat.forms[2].form.picked, "Jan");
  const { n, log } = await remember(a, w1);
  assert.equal(n, beat.n);
  assert.deepEqual(log[0].form.learned, ["Jan is awake"]);
});

// Jan and the captain are both in the cell.
async function company() {
  const w = await world();
  w.entities.captain = { ...W.clone(w.entities.jan), id: "captain", name: "Captain", brief: "SECRET-CAPTAIN" };
  return w;
}
const asked = () => ({ kind: "just_happens", result: result("You ask.", [], [{ who: "jan", sees: "a question", reacts: true }, { who: "captain", sees: "a question", reacts: false }]) });

test("with the turn picker characters can respond to each other, for three turns at most", async () => {
  const w = await company();
  const a = fake({ referee: [asked()], picker: [{ next: "jan" }, { next: "captain" }, { next: "jan" }], character: [{ says: "No.", thinks: "PRIVATE" }, { says: "What is so funny?" }, { says: "Nothing." }], narrator: ["n"] });
  const { world: after, beat } = await play(a, w, "I ask", { picker: true });
  assert.deepEqual(a.seen.map((s) => s.role), ["referee", "picker", "character", "picker", "character", "picker", "character", "narrator"]);
  assert.match(a.seen[1].prompt, /SECRET-CAPTAIN/, "the picker sees everything");
  assert.match(a.seen[4].prompt, /a question\nThen Jan: says: "No\."/);
  assert.doesNotMatch(a.seen[4].prompt, /PRIVATE|SECRET-BRIEF/, "a character still sees only their own view");
  assert.doesNotMatch(a.seen[6].prompt.split("What you perceive right now")[1], /a question/, "only what is new since their last turn");
  assert.match(a.seen.at(-1).prompt, /"No\."[^]*"What is so funny\?"[^]*"Nothing\."/);
  assert.ok(after.knows.captain.some((k) => k.text.includes("No.")));
  assert.equal(beat.forms.filter((f) => f.role === "Pick: turn picker").length, 3);
});

test("the turn picker can give the turn to the player, and cannot pick someone who noticed nothing", async () => {
  const quiet = fake({ referee: [asked()], picker: [{ next: "player" }], narrator: ["n"] });
  await play(quiet, await company(), "I ask", { picker: true });
  assert.deepEqual(quiet.seen.map((s) => s.role), ["referee", "picker", "narrator"]);

  const one = asked(); one.result.noticed.pop();
  const wrong = fake({ referee: [one], picker: [{ next: "captain" }, { next: "captain" }], narrator: ["n"] });
  await play(wrong, await company(), "I ask", { picker: true });
  assert.deepEqual(wrong.seen.map((s) => s.role), ["referee", "picker", "picker", "narrator"]);
});

test("an attack ends the turns, and in a conflict the rule decides", async () => {
  const a = fake({ referee: [asked()], picker: [{ next: "jan" }], character: [{ attack: { how: "swings", level: "light" } }], narrator: ["n"] });
  const { world: after } = await play(a, await company(), "I ask", { picker: true });
  assert.equal(after.threat.by, "jan");
  assert.equal(a.seen.length, 4);
  const b = fake({ referee: [asked()], character: [{ says: "Stop!" }], narrator: ["n"] });
  await play(b, { ...(await company()), mode: "conflict" }, "I ask", { picker: true });
  assert.deepEqual(b.seen.map((s) => s.role), ["referee", "character", "narrator"]);
});
