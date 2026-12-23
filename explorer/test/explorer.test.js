import test from "node:test";
import assert from "node:assert/strict";
import * as W from "../src/world.js";
import { choices, describe, gather, readChain, relation, sentence, spot } from "../src/relations.js";
import * as D from "../src/drafting.js";
import * as P from "../src/prompts.js";
import { fromFiles, toFile } from "../src/files.js";
import { asker } from "../src/claude.js";
import { convert, ownDimensions } from "../src/convert.js";
import { patiently } from "../src/store.js";
import { exampleWorld } from "../src/example.js";

const w = exampleWorld();
const byTitle = (world, title) => W.noteMeant(world.notes, title);
const at = (title, world = w) => byTitle(world, title).id;
const near = (draft, world = w) => Object.fromEntries(gather(world, draft).map((g) => [g.note.title, g.relations.map((r) => describe(spot(world, draft).w, r))]));
const add = (world, title, type, body = "") => W.addNote(world, { title, type, body }).id;
const reread = (world) => fromFiles({ ...world, notes: [] }, world.notes.map((n) => ({ id: n.id, file: toFile(world, n) })));
const text = (from = "invented") => [[{ text: "One.", from }, { text: "Two.", from: "Vessen" }]];
const q = (n) => ({ question: `Question ${n}?`, options: ["a", "b"] });
const review = (...keep) => keep.map((k, i) => ({ number: i + 1, keep: k, options: [] }));

// ---- Statements ----

test("exactly one relation holds between two notes of a dimension, and a chain reads the same from both ends", () => {
  assert.equal(relation(w, at("Vessen"), at("Vessen")).is, "same");
  assert.equal(relation(w, at("The world"), at("Old Town")).is, "above");
  assert.equal(relation(w, at("Old Town"), at("Vessen")).is, "below");
  const there = relation(w, at("Harbour quarter"), at("Old Town")), back = relation(w, at("Old Town"), at("Harbour quarter"));
  assert.deepEqual([there.is, there.shared], ["apart", at("Vessen")]);
  assert.equal(readChain(w, there.steps), "Harbour quarter, next to Salt market (over a covered bridge), next to Old Town (up a steep stair)");
  assert.equal(readChain(w, back.steps), readChain(w, there.steps));
  assert.equal(readChain(w, relation(w, at("Salt Famine"), at("Now")).steps), "Living memory, before Now", "what is larger lends its ties");
});

test("what holds in a period holds in everything inside that period, and nowhere else", () => {
  const w = exampleWorld(), v = at("Vessen", w), famine = at("Salt Famine", w);
  const [duchy, coast] = [add(w, "The Duchy", "location"), add(w, "The Free Coast", "location")];
  const flood = add(w, "The flood", "event");
  W.state(w, flood, "inside", famine);
  W.state(w, v, "inside", duchy, { about: [{ relation: "during", to: famine }] });
  W.state(w, v, "inside", coast);
  assert.equal(W.container(w, v), coast);
  assert.equal(W.container(w, v, famine), duchy);
  assert.equal(W.container(w, v, flood), duchy);
  assert.equal(W.container(w, v, at("Long ago", w)), coast);
  W.state(w, v, "inside", at("The world", w));
  assert.equal(W.note(w, v).statements.filter((s) => s.relation === "inside").length, 2, "only one at a time");
  assert.deepEqual(near(D.newDraft("person", [v, flood]), w).Vessen, ["location: same (Vessen)"]);
  assert.deepEqual(reread(w), w);
});

test("what someone believes is told but never true, and a belief can be about a belief", () => {
  const w = exampleWorld(), [ann, ben, v] = [add(w, "Ann", "person"), add(w, "Ben", "person"), at("Vessen", w)];
  const sea = add(w, "The sea", "location"), more = { about: [{ relation: "during", to: at("Long ago", w) }] };
  W.state(w, ben, "believes", W.statement(w, v, "inside", sea, more));
  W.state(w, ann, "believes", { of: ben, ...W.note(w, ben).statements[0] });
  assert.equal(W.container(w, v), at("The world", w));
  assert.ok(!W.facts(w).some((f) => f.of === ann || f.of === ben));
  assert.equal(sentence(w, { of: ann, ...W.note(w, ann).statements[0] }), "Ann believes [Ben believes [Vessen, inside The sea, during Long ago]]");
  assert.equal(W.statementsOn(w, sea).length, 2);
  assert.match(toFile(w, W.note(w, ann)), /- \[believes, \[Ben, believes, \[Vessen, inside, The sea, \{during: Long ago\}\]\]\]/);
  assert.deepEqual(reread(w), w);
  W.removeNote(w, sea);
  assert.deepEqual([W.note(w, ann).statements, W.note(w, ben).statements], [[], []]);
});

test("relations only connect what they can connect", () => {
  const w = exampleWorld(), v = at("Vessen", w), old = at("Old Town", w), jan = add(w, "Jan", "person"), event = add(w, "The fire", "event");
  assert.throws(() => W.state(w, v, "inside", old), /other way round/);
  assert.throws(() => W.state(w, jan, "inside", v), /can't connect/);
  assert.throws(() => W.state(w, at("Salt Famine", w), "inside", event), /can't connect/, "an event contains nothing");
  assert.throws(() => W.state(w, jan, "enemy of", jan), /two different/);
  W.state(w, v, "contains", add(w, "New pier", "location"));
  assert.equal(W.container(w, at("New pier", w)), v, "a reverse name swaps the ends");
  W.addType(w, { name: "dungeon", kindOf: "location" });
  const pit = add(w, "The pit", "dungeon");
  W.state(w, pit, "inside", v);
  assert.equal(W.positions(w, pit, "location")[0], pit);
  assert.throws(() => add(w, "vessen", "dungeon"), /already a note/);
  W.addRelation(w, { name: "owes money to", reverse: "is owed money by", from: "person", to: "person" });
  assert.throws(() => W.addRelation(w, { name: "Contains", from: "person", to: "person" }), /already/);
  assert.deepEqual(W.ways(w, "person", "person").map((x) => x.name), ["parent of", "child of", "enemy of", "owes money to", "is owed money by", "related to"]);
  assert.throws(() => W.removeRelation(w, "inside"), /do without/);
  assert.throws(() => W.removeType(w, "location"), /still notes/);
});

test("two dimensions may share a title, and files still tell them apart", () => {
  const w = exampleWorld(), c = add(w, "Vask", "culture"), o = add(w, "Vask", "organization"), jan = add(w, 'Jan: "the", [elder]', "person");
  W.state(w, jan, "belongs to", c); W.state(w, jan, "member of", o, { words: 'his {"last"} wish, he says' });
  Object.assign(W.note(w, jan), { sketch: true, qualities: ["Poor", "well, off"], ignored: ["What: now?", "Why"], seededBy: [o], body: "One.\n\n---\n# Two" });
  assert.match(toFile(w, W.note(w, jan)), /Vask \(culture\)/);
  assert.deepEqual(reread(w), w);
});

// ---- The spot, and gathering ----

test("a new note takes its place by the first relation that says where it belongs", () => {
  const as = (type, ...titles) => choices(w, D.newDraft(type, titles.map((t) => at(t)))).map((c) => c.as);
  assert.deepEqual(as("person", "Vessen", "Salt Famine", "Tidefolk"), ["in", "during", "belongs to"]);
  assert.deepEqual(as("location", "Vessen", "Old Town", "Salt Famine"), ["inside", "related to", "during"]);
  assert.deepEqual(as("event", "Salt Famine", "Vessen"), ["inside", "in"]);
  const draft = D.newDraft("location", [at("Harbour quarter")]);
  assert.deepEqual(near(draft)["Harbour quarter"], ["location: above (Harbour quarter contains the new location)"]);
  draft.selection[0].as = "next to";
  assert.deepEqual(near(draft)["Harbour quarter"], ["location: apart (the new location, next to Harbour quarter; both in Vessen)"]);
});

test("notes are gathered when they are near in any dimension or tied to the draft, and bare names are not", () => {
  const found = near(D.newDraft("person", [at("Old Town"), at("Hill clans")]));
  assert.deepEqual(Object.keys(found).sort(), ["Harbour quarter", "Hill clans", "Salt Famine", "Tidefolk", "Vessen"]);
  assert.equal(found["Harbour quarter"].length, 2);
  assert.deepEqual(Object.keys(near({ ...D.newDraft("person"), qualities: ["Grim"] })), []);
  const w = exampleWorld(), [a, b, c] = ["Ann", "Ben", "Cor"].map((t) => add(w, t, "person", "Text."));
  W.state(w, a, "parent of", b); W.state(w, at("Tidefolk", w), "related to", a, { words: "drove out" });
  const people = near(D.newDraft("quest", [a]), w);
  assert.deepEqual(people.Ann, ["tied: the new quest, related to Ann"]);
  assert.deepEqual(people.Ben, ["tied: the new quest, related to Ann, parent of Ben"]);
  assert.deepEqual(people.Tidefolk, ["tied: Tidefolk, drove out Ann; the new quest, related to Ann"]);
  assert.ok(!people.Cor);
  assert.ok(!near(D.further(w, W.note(w, a)), w).Cor && near(D.further(w, W.note(w, a)), w).Ben);
});

// ---- Drafting ----

test("asking: answers write the note, ignored questions are stored, three stay open", async () => {
  const draft = D.newDraft("person", [at("Vessen")]);
  const prompts = [];
  const ask = (form) => async ({ prompt }, check) => { prompts.push(prompt); assert.deepEqual(check(form), []); return form; };
  await D.inquire(ask({ questions: [q(1), q(2), q(3)] }), w, draft);
  await D.answer(ask({ title: "Jan", paragraphs: text("you"), open_questions: review(true, false), questions: [q(4), q(5)] }), w, draft, [{ question: "Question 1?", answer: "a" }]);
  assert.deepEqual(D.current(draft).questions.map((x) => x.question), ["Question 4?", "Question 2?", "Question 5?"]);
  assert.match(prompts[1], /Question 1\? Answer: a/);
  await D.ignore(ask({ questions: [q(6)] }), w, draft, "Question 4?");
  assert.deepEqual(D.current(draft).ignored, ["Question 4?"]);
  assert.equal(D.current(draft).title, "Jan");
  assert.equal(D.current(draft).questions.length, 3);
  await D.instruct(ask({ title: "Jan", paragraphs: text(), open_questions: [], questions: [q(9)] }), w, draft, "Make him older");
  assert.match(prompts[3], /Make him older/);
  assert.match(prompts[3], /did not interest them\n- Question 4\?/);
  assert.equal(D.current(draft).questions.length, 3);
  draft.at = 1;
  assert.equal(D.current(draft).title, "", "earlier versions stay");
});

test("a failed question to Claude changes nothing", async () => {
  const draft = D.newDraft("person");
  await assert.rejects(D.instruct(async () => { throw new Error("no"); }, w, draft, "Older"));
  assert.equal(draft.versions.length, 1);
  assert.deepEqual(D.current(draft).instructions, []);
});

test("keeping a note states its place, and marks what it was built on", () => {
  const w = exampleWorld(), draft = { ...D.newDraft("location", [at("Vessen", w), at("Harbour quarter", w)]), qualities: ["Eerie"] };
  draft.selection[1].as = "next to";
  D.change(draft, { title: "Rope walk", text: text(), ignored: ["Why?"] });
  const note = D.keep(w, draft);
  assert.deepEqual(note.statements.map((s) => [s.relation, W.note(w, s.to).title]), [["inside", "Vessen"], ["next to", "Harbour quarter"]]);
  assert.deepEqual([note.qualities, note.ignored, note.seededBy.includes(at("Harbour quarter", w))], [["Eerie"], ["Why?"], true]);
  assert.throws(() => D.keep(w, draft), /already a note/);
});

test("a bare name is written about in place", async () => {
  const w = exampleWorld(), draft = D.further(w, byTitle(w, "Old Town")), count = w.notes.length;
  assert.match(P.propose(w, draft, D.gathered(w, draft), D.current(draft)).prompt, /the note itself is Old Town\n[^]*- Salt market, next to Old Town[^]*only a name, "Old Town"[^]*Keep the name/);
  await D.propose(async () => ({ title: "Old Town", paragraphs: text() }), w, draft);
  const note = D.keep(w, draft);
  assert.deepEqual([w.notes.length, note.body, W.container(w, note.id)], [count, "One. Two.", at("Vessen", w)]);
});

test("merging brings everything together and leaves nothing behind", () => {
  const w = exampleWorld(), store = add(w, "The hidden store", "location", "It was full."), room = add(w, "Back room", "location"), quay = at("Harbour quarter", w);
  W.state(w, store, "inside", at("Salt market", w)); W.state(w, room, "inside", store); W.state(w, at("Hill clans", w), "in", store);
  W.state(w, store, "next to", quay);
  W.state(w, at("Hill clans", w), "believes", W.statement(w, store, "inside", at("Old Town", w)));
  w.notes[0].seededBy = [store];
  assert.throws(() => W.merge(w, byTitle(w, "Tidefolk"), W.note(w, store)), /different kinds/);
  W.merge(w, W.note(w, quay), W.note(w, store));
  assert.deepEqual([W.container(w, room), W.container(w, quay)], [quay, at("Vessen", w)]);
  assert.match(W.note(w, quay).body, /It was full/);
  assert.ok(!JSON.stringify(w).includes(store));
  assert.ok(W.statementsOn(w, quay).some((s) => sentence(w, s) === "Hill clans believes [Harbour quarter, inside Old Town]"));
});

test("prompts are well formed", () => {
  const draft = { ...D.newDraft("location", [at("Vessen"), at("Salt Famine")]), qualities: ["Eerie"] }, g = gather(w, draft);
  const v = { ...D.current(draft), title: "X", text: text(), questions: [q(1), q(2)], answers: [{ question: "Q?", answer: "A" }], ignored: ["I?"], instructions: ["Do"] };
  const all = [P.propose(w, draft, g, D.current(draft)), P.propose(w, draft, g, v), P.questions(w, draft, g, v, 1), P.rewrite(w, draft, g, v, 3), P.titles(w, draft, g, v, []), P.introductions(w, draft, v, 3), P.beginnings(w, byTitle(w, "Vessen"))];
  for (const p of all) {
    assert.doesNotMatch(p.prompt, /undefined|\[object|null/);
    assert.ok(JSON.stringify(p.form).length < 4000, "a form may be at most 4 KB");
  }
  assert.match(all[0].prompt, /- inside Vessen, inside The world[^]*as it was at the time of Salt Famine[^]*Eerie/);
  assert.match(all[0].prompt, /Hill clans believes \[Tidefolk, caused Salt Famine\]/);
  if (process.env.SHOW) for (const p of all) console.log(p.prompt, "\n=======\n");
});

test("editing keeps the marks of sentences that are still there", () => {
  const draft = D.newDraft("person");
  D.change(draft, { title: "Jan", text: text() });
  D.edit(draft, "Jan", "One. Mine. Two.\n\nMore.");
  assert.deepEqual(D.current(draft).text, [[{ text: "One.", from: "invented" }, { text: "Mine.", from: "you" }, { text: "Two.", from: "Vessen" }], [{ text: "More.", from: "you" }]]);
});

// Stands in for the page's way to reach Claude: hands each answer to the tool, and goes on until one is accepted.
function fakeClaude(answers, { tools = true, text = "Sorry." } = {}) {
  const sample = async (_, { tools: [tool], signal }) => {
    for (const a of answers) {
      try { await tool.execute(a, {}); } catch { continue; }
      if (signal.aborted) throw { code: "cancelled" };
    }
    return { text, truncated: false };
  };
  sample.limits = async () => (tools ? { tools: { maxCount: 8 } } : {});
  sample.json = async () => { throw { code: "invalid_json", text: '{"title": "The "salt" seller"}' }; };
  globalThis.claude = { use: async () => sample };
}
const good = { title: 'The "salt" seller', paragraphs: [{ text: 'She says "no".' }, "Flat."] };

test("a form with a problem goes back, and the corrected one is used", async () => {
  fakeClaude([{ title: "" }, good]);
  const seen = [], draft = D.newDraft("person");
  await D.propose(asker(null, (what) => seen.push(what)), w, draft);
  assert.equal(D.current(draft).title, 'The "salt" seller');
  assert.deepEqual(D.current(draft).text, [[{ text: 'She says "no".', from: "invented" }], [{ text: "Flat.", from: "invented" }]]);
  assert.deepEqual(seen, ["Asked", "Answered", "Sent back", "Answered"]);
});

test("an answer that can't be used says why, and shows itself", async () => {
  const seen = [];
  fakeClaude([]);
  await assert.rejects(D.propose(asker(null, (what, text) => seen.push(text)), w, D.newDraft("person")), /did not fill in the form/);
  assert.equal(seen.at(-1), "Sorry.");
  fakeClaude([], { tools: false });
  await assert.rejects(D.propose(asker(null, (what, text) => seen.push(text)), w, D.newDraft("person")), /not proper JSON/);
  assert.match(seen.at(-1), /"salt"/);
});

test("stopping reaches Claude", async () => {
  const stop = new AbortController();
  const sample = (_, { signal }) => new Promise((_, no) => signal.addEventListener("abort", () => no({ code: "cancelled" })));
  sample.limits = async () => ({ tools: { maxCount: 8 } });
  globalThis.claude = { use: async () => sample };
  setTimeout(() => stop.abort(), 5);
  await assert.rejects(D.propose(asker(stop.signal), w, D.newDraft("person")), { code: "cancelled" });
});

test("a question is not asked twice, and open questions get options that fit", async () => {
  const draft = D.newDraft("person");
  const ruin = "What does this person want most from the Ruin?";
  const open = [{ question: "Who depends on them?", options: ["A son", "A priest"] }, { question: ruin, options: ["Gold", "Silence"] }];
  D.change(draft, { questions: [{ question: "Are they alive?", options: ["Yes", "No"] }, ...open] });
  const form = { ...good, open_questions: [{ number: 1, keep: true, options: ["A ghost", "A priest"] }, { number: 2, keep: true, options: [] }] };
  fakeClaude([
    { ...form, questions: [{ question: "What does this person want from the Ruin?", options: ["x", "y"] }] },
    { ...form, questions: [{ question: "are they alive", options: ["x", "y"] }] },
    { ...form, questions: [{ question: "What does this person fear most in the Ruin?", options: ["x", "y"] }] },
  ]);
  const seen = [];
  await D.answer(asker(null, (what) => seen.push(what)), w, draft, [{ question: "Are they alive?", answer: "No" }]);
  assert.equal(seen.filter((x) => x === "Sent back").length, 2);
  assert.deepEqual(D.current(draft).questions.map((x) => [x.question, x.options[0]]),
    [["What does this person fear most in the Ruin?", "x"], ["Who depends on them?", "A ghost"], [ruin, "Gold"]]);
});

// ---- What a note introduces ----

test("what a note introduces becomes a sketch in its place, and a bare name is used before a new one is made", async () => {
  const w = exampleWorld(), draft = D.newDraft("person", [at("Vessen", w)]);
  D.change(draft, { title: "Mother Brine", text: text("you") });
  const master = { name: "The harbour master of the famine", type: "person", text: "Sells her the salt.", relation: "enemy of", words: "sells salt to", places: ["the Vessen", "Nowhere"] };
  fakeClaude([
    { introduced: [{ ...master, name: "tidefolk", type: "culture" }], known: [], overlaps: [] },
    { introduced: [master, { name: "old town", type: "location", text: "She hides there.", relation: "inside", words: "hides", places: ["Salt market"] }, { ...master, name: "the harbour master of the Famine" }, { ...master, name: "A" }, { ...master, name: "B" }],
      known: [{ title: "Salt Famine", relation: "before", words: "profits from" }, { title: "Unknown", relation: "related to", words: "x" }], overlaps: [{ one: "Tidefolk", other: "Hill clans", why: "Both bury." }, { one: "Vessen", other: "Vessen", why: "" }] },
  ]);
  const seen = [], found = await D.introductions(asker(null, (what) => seen.push(what)), w, draft);
  assert.ok(seen.includes("Sent back"), "a name that is written about goes back");
  assert.deepEqual(found.introduced.map((x) => x.name), ["The harbour master of the famine", "old town", "A"]);
  const count = w.notes.length;
  const brine = D.keep(w, draft, found), sketch = byTitle(w, "The harbour master of the famine"), old = byTitle(w, "Old Town");
  assert.equal(w.notes.length, count + 3);
  const told = (n) => n.statements.map((s) => sentence(w, { of: n.id, ...s }));
  assert.deepEqual([sketch.sketch, sketch.seededBy, told(sketch)], [true, [brine.id], ["The harbour master of the famine, in Vessen", "The harbour master of the famine, enemy of Mother Brine (sells salt to)"]]);
  assert.deepEqual([old.sketch, old.body, told(old)], [true, "She hides there.", ["Old Town, inside Vessen", "Old Town, hides Mother Brine"]], "a relation that does not fit leaves its words");
  assert.deepEqual(told(brine), ["Mother Brine, in Vessen", "Mother Brine, profits from Salt Famine"]);
  assert.equal(w.overlaps.length, 1);
  assert.deepEqual(reread(w), w);
});

const osk = () => { const w = W.newWorld("The Well of Osk"); W.note(w, w.whole).body = "A city down a dry well."; return w; };

test("what the world is like always comes along, unless it is left out", () => {
  const w = osk(), draft = D.newDraft("culture", [w.now]);
  const asked = () => P.propose(w, draft, D.gathered(w, draft), D.current(draft)).prompt;
  assert.match(asked(), /what the world as a whole is like\.\n\nA city down a dry well/);
  draft.selection.push({ id: w.whole, as: null });
  assert.equal(D.gathered(w, draft).length, 1);
  draft.leftOut = [w.whole];
  assert.doesNotMatch(asked(), /dry well/);
  assert.equal(D.gathered(w, D.further(w, W.note(w, w.whole))).length, 0);
  assert.throws(() => W.removeNote(w, w.whole), /can't be deleted/);
});

test("several answers go together, and new questions take the places of the answered ones", async () => {
  const w = osk(), draft = D.newDraft("person");
  D.change(draft, { questions: ["Who is it?", "What do they fear?", "Where do they sleep?"].map((question) => ({ question, options: ["a", "b"] })) });
  const fresh = ["Which debt is unpaid?", "How did the war end?"].map((question) => ({ question, options: ["a", "b"] }));
  await D.answer(async (p, check) => { const f = { title: "T", paragraphs: text("you"), open_questions: [{ number: 1, options: ["c", "d"] }], questions: fresh }; assert.deepEqual(check(f), []); return f; },
    w, draft, [{ question: "Who is it?", answer: "Jan" }, { question: "Where do they sleep?", answer: "Here" }]);
  const v = D.current(draft);
  assert.deepEqual(v.questions.map((q) => q.question), ["Which debt is unpaid?", "What do they fear?", "How did the war end?"]);
  assert.equal(v.answers.length, 2);
});

test("the first places and groups come from what the world is like", async () => {
  const w = osk(), x = (type, name, inside = "") => ({ type, name, inside });
  const found = await D.beginnings(async (q, check) => {
    assert.equal(check({ names: [x("location", "the World"), x("time", "Ever")] }).length, 1);
    return { names: [x("location", "Gallery", "Mirror Ring"), x("location", "Mirror Ring", "The world"), x("location", "Cell", "Lost"), x("organization", "Wardens"), x("nothing", "X")],
      statements: [{ from: "the Mirror Ring", relation: "next to", words: "above", to: "Cell" }, { from: "Wardens", relation: "rules", words: "", to: "Cell" }, { from: "Gone", relation: "next to", to: "Cell" }] };
  }, w);
  D.begin(w, found);
  const up = (t) => W.note(w, W.container(w, at(t, w)))?.title;
  assert.deepEqual(["Gallery", "Mirror Ring", "Cell", "Wardens"].map(up), ["Mirror Ring", "The world", "The world", undefined]);
  assert.deepEqual(W.statementsOn(w, at("Cell", w)).map((s) => sentence(w, s)), ["Mirror Ring, next to Cell (above)", "Cell, inside The world", "Cell, ruled by Wardens"]);
});

test("other titles are suggested from the same details, and a new one goes into the text", async () => {
  const w = osk(), draft = D.newDraft("person", [w.now]);
  W.addNote(w, { title: "Ann", type: "person", body: "B." });
  D.change(draft, { title: "Jan (old)", text: [[{ text: "Jan (old) fears Jan (older).", from: "you" }]] });
  const found = await D.titles(async ({ prompt }, check) => {
    assert.match(prompt, /dry well[^]*Jan \(old\) fears[^]*did not convince them\n- Jan \(old\)\n- Piet\n[^]*taken\n- Ann/);
    assert.equal(check({ titles: ["ann", "Jan (old)", "Piet"] }).length, 1);
    return { titles: ["Ann", " Kees ", "kees", "Piet", "Old $& Bo"] };
  }, w, draft, ["Piet"]);
  assert.deepEqual(found, ["Kees", "Old $& Bo"]);
  D.entitle(draft, found[1]);
  assert.deepEqual([D.current(draft).title, D.current(draft).text[0][0].text, D.current(draft).text[0][0].from], ["Old $& Bo", "Old $& Bo fears Jan (older).", "you"]);
  assert.equal(draft.versions.length, 3);
});

test("saving waits when the database is asked too much, and gives up on anything else", async () => {
  let left = 2;
  assert.equal(await patiently(async () => { if (left--) throw { code: "resource_exhausted" }; return "saved"; }, [1, 1, 1]), "saved");
  await assert.rejects(patiently(async () => { throw { code: "invalid_argument" }; }, [1, 1]), { code: "invalid_argument" });
});

// ---- Worlds from before ----

test("an old world is converted: a partition and its note become one, and everything keeps its place", () => {
  const dim = (name, names, links = []) => ({ name, partitions: names.map((n) => (Array.isArray(n) ? { name: n[0], in: n[1] } : { name: n, in: null })), links });
  const kind = (name, opens = null) => ({ name, opens, settles: `${name}!` });
  const old = { title: "Old", overlaps: [{ ids: ["n1", "n2"], why: "x", different: true }],
    dimensions: [dim("space", ["The world", ["Vessen", "The world"], ["Pier", "Vessen"]], [{ from: "Pier", says: "a rope to", to: "Vessen" }]), dim("time", ["Long ago", "Now"], [{ from: "Long ago", says: "followed by", to: "Now" }]),
      dim("culture", ["Tidefolk"]), dim("tone", ["Grim"]), dim("who knows", ["One daughter"]), dim("weather", ["Fog"]), dim("rite", ["Salting"])],
    types: [kind("person"), kind("location", "space"), kind("event"), kind("period", "time"), kind("culture", "culture"), kind("dungeon", "space"), kind("ritual", "rite")] };
  const files = [
    { id: "n1", file: "---\ntype: location\nopens:\n  space: Vessen\nlinks:\n  culture: Tidefolk\n---\n# Port of Vessen\n\nHulls.\n" },
    { id: "n2", file: '---\ntype: person\nsketch: yes\nlinks:\n  space: [Vessen, Pier]\n  time: Now\n  tone: Grim\n  who knows: One daughter\n  weather: Fog\nconnected to:\n  - Port of Vessen: "hates: truly"\nseeded by: [Port of Vessen, Gone]\nignored:\n  - Why?\n---\n# Jan\n\nOld.\n' },
    { id: "n3", file: "---\ntype: event\nlinks:\n  time: Long ago\n---\n# The breach\n\nBoom.\n" }];
  assert.deepEqual(ownDimensions(old), ["who knows", "weather"]);
  const before = JSON.stringify([old, files]), w = convert(old, files, ["who knows"]);
  assert.equal(JSON.stringify([old, files]), before);
  const told = (t) => byTitle(w, t).statements.map((s) => sentence(w, { of: at(t, w), ...s }));
  assert.deepEqual(told("Port of Vessen"), ["Port of Vessen, inside The world", "Port of Vessen, belongs to Tidefolk"]);
  assert.deepEqual(told("Pier"), ["Pier, inside Port of Vessen", "Pier, a rope to Port of Vessen"]);
  assert.deepEqual(told("Jan"), ["Jan, in Port of Vessen", "Jan, in Pier", "Jan, during Now", "Jan, belongs to One daughter", "Jan, hates: truly Port of Vessen"]);
  assert.deepEqual([told("The breach"), told("Long ago")], [["The breach, inside Long ago"], ["Long ago, before Now"]]);
  const jan = byTitle(w, "Jan");
  assert.deepEqual([jan.id, jan.qualities, jan.seededBy, jan.ignored, jan.sketch], ["n2", ["Grim", "Fog"], ["n1"], ["Why?"], true]);
  assert.deepEqual([W.type(w, "dungeon").kindOf, W.type(w, "who knows").kindOf, byTitle(w, "Salting").type, w.now, w.whole], ["location", null, "ritual", at("Now", w), at("The world", w)]);
  assert.equal(w.overlaps.length, 1);
  assert.deepEqual(reread(w), w);
});
