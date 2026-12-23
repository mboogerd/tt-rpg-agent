import test from "node:test";
import assert from "node:assert/strict";
import * as W from "../src/world.js";
import { describe, gather, placings, relation, readChain } from "../src/relations.js";
import * as D from "../src/drafting.js";
import * as P from "../src/prompts.js";
import { fromFile, toFile } from "../src/files.js";
import { asker } from "../src/claude.js";
import { exampleWorld } from "../src/example.js";

const w = exampleWorld();
const space = W.dimension(w, "space"), time = W.dimension(w, "time");
const near = (draft, world = w) => Object.fromEntries(gather(world, draft).map((g) => [g.note.title, g.relations.map(describe)]));
const text = (from = "invented") => [[{ text: "One.", from }, { text: "Two.", from: "Vessen" }]];
const q = (n) => ({ question: `Question ${n}?`, options: ["a", "b"] });
const review = (...keep) => keep.map((k, i) => ({ number: i + 1, keep: k, options: [] }));

test("exactly one relation holds between two partitions", () => {
  assert.equal(relation(space, "Vessen", "Vessen").is, "same");
  assert.equal(relation(space, "The world", "Old Town").is, "above");
  assert.equal(relation(space, "Old Town", "Vessen").is, "below");
  const r = relation(space, "Harbour quarter", "Old Town");
  assert.equal(r.is, "apart");
  assert.equal(r.shared, "Vessen");
  assert.equal(readChain(r.steps), "Harbour quarter, a covered bridge to Salt market, a steep stair up to Old Town");
});

test("a chain reads the same from both ends, and larger partitions lend their links", () => {
  assert.equal(readChain(relation(space, "Old Town", "Harbour quarter").steps), "Harbour quarter, a covered bridge to Salt market, a steep stair up to Old Town");
  assert.equal(readChain(relation(time, "Salt Famine", "Now").steps), "Living memory, followed by Now");
  assert.equal(readChain([{ from: "A", says: "sees", to: "B" }, { from: "C", says: "owns", to: "B" }]), "A, sees B; C, owns B");
  assert.equal(relation(W.dimension(w, "tone"), "Grim", "Eerie").steps, null);
});

test("a new location sits inside, beside or at the chosen partition", () => {
  const draft = D.newDraft("location", { space: ["Vessen"] });
  assert.deepEqual(near(draft).Vessen, ["space: above (Vessen contains the new location)"]);
  assert.deepEqual(near(draft)["Harbour quarter"], ["space: apart (Harbour quarter and the new location, no known link; both in Vessen)"]);
  const beside = { ...D.newDraft("location", { space: ["Harbour quarter"] }), place: "beside" };
  assert.deepEqual(near(beside)["Harbour quarter"], ["space: apart (the new location, next to Harbour quarter; both in Vessen)"]);
  assert.deepEqual(placings(w, D.newDraft("location", { space: ["Old Town"] })), ["inside", "beside", "itself"]);
  assert.deepEqual(placings(w, D.newDraft("location", { space: ["Old Town", "Salt market"] })), ["beside"]);
  assert.deepEqual(placings(w, D.newDraft("person", { space: ["Old Town"] })), []);
});

test("notes are gathered when they are near in any dimension, and tell all their relations", () => {
  const found = near(D.newDraft("person", { space: ["Old Town"], culture: ["Hill clans"] }));
  assert.deepEqual(Object.keys(found).sort(), ["Harbour quarter", "Hill clans", "Salt Famine", "Tidefolk", "Vessen"]);
  assert.equal(found["Harbour quarter"].length, 2);
  assert.deepEqual(near(D.newDraft("person", { tone: ["Grim"] })), {});
});

test("a note survives the trip to a file and back", () => {
  const note = { id: "x", title: 'The "salt": seller', type: "person", sketch: true, opens: {}, connections: [{ to: "Jan: the, elder", says: "owes: money to" }, { to: "Vessen", says: "lives in" }], links: { space: ["Vessen", "A, B [c]"], "who owes: whom": ["Jan"] }, seededBy: ["Vessen", 'Say "hi", you'], ignored: ["What: now?", "Why"], body: "One.\n\n---\n# Two" };
  assert.deepEqual(fromFile("x", toFile(note)), note);
  for (const n of w.notes) assert.deepEqual(fromFile(n.id, toFile(n)), n);
});

test("asking: answers write the note, ignored questions are stored, three stay open", async () => {
  const draft = D.newDraft("person", { space: ["Vessen"] });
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
  const draft = D.newDraft("person", {});
  await assert.rejects(D.instruct(async () => { throw new Error("no"); }, w, draft, "Older"));
  assert.equal(draft.versions.length, 1);
  assert.deepEqual(D.current(draft).instructions, []);
});

test("keeping a location opens its partition and links it to its neighbour", () => {
  const world = exampleWorld();
  const draft = { ...D.newDraft("location", { space: ["Harbour quarter"], time: ["Now"], tone: [] }), place: "beside" };
  D.change(draft, { title: "Rope walk", text: text(), ignored: ["Why?"] });
  const note = D.keep(world, draft);
  const d = W.dimension(world, "space");
  assert.equal(W.partition(d, "Rope walk").in, "Vessen");
  assert.deepEqual(d.links.at(-1), { from: "Rope walk", says: "next to", to: "Harbour quarter" });
  assert.deepEqual([note.opens, note.links, note.ignored], [{ space: "Rope walk" }, { time: ["Now"] }, ["Why?"]]);
  assert.ok(note.seededBy.includes("Harbour quarter"));
  assert.throws(() => D.keep(world, draft), /already a note/);
});

test("describing a partition that exists adds none", () => {
  const world = exampleWorld();
  const draft = { ...D.newDraft("location", { space: ["Old Town"] }), place: "itself" };
  D.change(draft, { title: "The old town", text: text() });
  const before = W.dimension(world, "space").partitions.length;
  assert.deepEqual(D.keep(world, draft).opens, { space: "Old Town" });
  assert.equal(W.dimension(world, "space").partitions.length, before);
});

test("editing keeps the marks of sentences that are still there", () => {
  const draft = D.newDraft("person", {});
  D.change(draft, { title: "Jan", text: text() });
  D.edit(draft, "Jan", "One. Mine. Two.\n\nMore.");
  assert.deepEqual(D.current(draft).text, [[{ text: "One.", from: "invented" }, { text: "Mine.", from: "you" }, { text: "Two.", from: "Vessen" }], [{ text: "More.", from: "you" }]]);
});

test("renaming and removing keep the world whole", () => {
  const world = exampleWorld(), d = W.dimension(world, "space");
  W.renamePartition(world, d, "Vessen", "Vesse");
  assert.equal(W.partition(d, "Old Town").in, "Vesse");
  assert.equal(world.notes[0].opens.space, "Vesse");
  assert.throws(() => W.removePartition(world, d, "Vesse"), /Delete that note first/);
  assert.throws(() => W.movePartition(d, "Vesse", "Old Town"), /inside itself/);
  W.renameDimension(world, "time", "ages");
  assert.equal(W.type(world, "period").opens, "ages");
  W.removeDimension(world, "culture");
  assert.equal(W.type(world, "culture").opens, null);
  assert.ok(world.notes.every((n) => !n.links.culture));
});

test("prompts are well formed", () => {
  const draft = D.newDraft("location", { space: ["Vessen"], tone: ["Eerie"] });
  const g = gather(w, draft);
  const v = { ...D.current(draft), title: "X", text: text(), questions: [q(1), q(2)], answers: [{ question: "Q?", answer: "A" }], ignored: ["I?"], instructions: ["Do"] };
  for (const p of [P.propose(w, draft, g, D.current(draft)), P.propose(w, draft, g, v), P.questions(w, draft, g, v, 1), P.rewrite(w, draft, g, v, 3)]) {
    assert.doesNotMatch(p.prompt, /undefined|\[object/);
    assert.ok(JSON.stringify(p.form).length < 4000, "a form may be at most 4 KB");
  }
  if (process.env.SHOW) console.log(P.propose(w, draft, g, D.current(draft)).prompt, "\n=======\n", P.rewrite(w, draft, g, v, 3).prompt);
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
  const seen = [], draft = D.newDraft("person", {});
  await D.propose(asker(null, (what) => seen.push(what)), w, draft);
  assert.equal(D.current(draft).title, 'The "salt" seller');
  assert.deepEqual(D.current(draft).text, [[{ text: 'She says "no".', from: "invented" }], [{ text: "Flat.", from: "invented" }]]);
  assert.deepEqual(seen, ["Asked", "Answered", "Sent back", "Answered"]);
});

test("an answer that can't be used says why, and shows itself", async () => {
  const seen = [];
  fakeClaude([]);
  await assert.rejects(D.propose(asker(null, (what, text) => seen.push(text)), w, D.newDraft("person", {})), /did not fill in the form/);
  assert.equal(seen.at(-1), "Sorry.");
  fakeClaude([], { tools: false });
  await assert.rejects(D.propose(asker(null, (what, text) => seen.push(text)), w, D.newDraft("person", {})), /not proper JSON/);
  assert.match(seen.at(-1), /"salt"/);
});

test("stopping reaches Claude", async () => {
  const stop = new AbortController();
  const sample = (_, { signal }) => new Promise((_, no) => signal.addEventListener("abort", () => no({ code: "cancelled" })));
  sample.limits = async () => ({ tools: { maxCount: 8 } });
  globalThis.claude = { use: async () => sample };
  setTimeout(() => stop.abort(), 5);
  await assert.rejects(D.propose(asker(stop.signal), w, D.newDraft("person", {})), { code: "cancelled" });
});

test("a question is not asked twice, and open questions get options that fit", async () => {
  const draft = D.newDraft("person", {});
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

// ---- Sketches and connections ----

const keptSeller = async () => {
  const world = exampleWorld(), draft = D.newDraft("person", { space: ["Vessen"] });
  D.change(draft, { title: "Mother Brine", text: text("you") });
  const master = { name: "The harbour master of the famine", type: "person", text: "Sells her the salt.", connection: "sells salt to", places: [{ dimension: "space", partition: "Vessen" }, { dimension: "space", partition: "Nowhere" }] };
  fakeClaude([
    { introduced: [{ ...master, name: "tidefolk" }], known: [], overlaps: [] },
    { introduced: [master, { name: "The hidden store", type: "location", text: "It was full.", connection: "supplies", places: [{ dimension: "space", partition: "Salt market" }] }],
      known: [{ title: "Salt Famine", connection: "profits from" }, { title: "Unknown", connection: "x" }], overlaps: [{ one: "Tidefolk", other: "Hill clans", why: "Both bury." }, { one: "Vessen", other: "Vessen", why: "" }] },
  ]);
  const seen = [];
  const found = await D.introductions(asker(null, (what) => seen.push(what)), world, draft);
  assert.ok(seen.includes("Sent back"), "a known name goes back");
  D.keep(world, draft, found);
  return world;
};
const byTitle = (world, title) => world.notes.find((n) => n.title === title);

test("what a note introduces becomes a sketch of the right type, in its place, connected to the note", async () => {
  const world = await keptSeller();
  const master = byTitle(world, "The harbour master of the famine"), hidden = byTitle(world, "The hidden store");
  assert.deepEqual([master.sketch, master.links, master.connections], [true, { space: ["Vessen"] }, [{ says: "sells salt to", to: "Mother Brine" }]]);
  assert.deepEqual(hidden.opens, { space: "The hidden store" });
  assert.equal(W.partition(W.dimension(world, "space"), "The hidden store").in, "Salt market");
  assert.deepEqual(byTitle(world, "Mother Brine").connections, [{ says: "profits from", to: "Salt Famine" }]);
  assert.equal(world.overlaps.length, 1);
  for (const n of world.notes) assert.deepEqual(fromFile(n.id, toFile(n)), n);
});

test("connected notes are gathered with the chain between them", async () => {
  const world = await keptSeller();
  const found = near(D.newDraft("quest", { connections: ["The harbour master of the famine"] }), world);
  assert.deepEqual(found["The harbour master of the famine"], ["connections: apart (the new quest, connected to The harbour master of the famine)"]);
  assert.deepEqual(found["Mother Brine"], ["connections: apart (the new quest, connected to The harbour master of the famine, sells salt to Mother Brine)"]);
  const draft = D.newDraft("quest", { connections: ["Mother Brine"] });
  D.change(draft, { title: "Find the salt", text: text() });
  assert.deepEqual(D.keep(world, draft).connections, [{ says: "connected to", to: "Mother Brine" }]);
});

test("a sketch is written out in place, and its new name goes everywhere", async () => {
  const world = await keptSeller();
  const draft = D.further(byTitle(world, "The hidden store"));
  assert.match(P.propose(world, draft, gather(world, draft), D.current(draft)).prompt, /only a sketch/);
  const found = near(draft, world);
  assert.ok(!found["The hidden store"]);
  assert.deepEqual(found["Mother Brine"].at(-1), "connections: apart (The hidden store, supplies Mother Brine)");
  const count = world.notes.length;
  await D.propose(async () => ({ title: "Saint's Cellar", paragraphs: text() }), world, draft);
  const note = D.keep(world, draft);
  assert.deepEqual([world.notes.length, note.sketch, note.opens.space], [count, false, "Saint's Cellar"]);
  assert.equal(W.partition(W.dimension(world, "space"), "Saint's Cellar").in, "Salt market");
  assert.deepEqual(note.connections, [{ says: "supplies", to: "Mother Brine" }]);
});

test("merging brings everything together and leaves nothing behind", async () => {
  const world = await keptSeller(), d = () => W.dimension(world, "space");
  W.addPartition(d(), "Back room", "The hidden store");
  W.linkNote(byTitle(world, "Tidefolk"), "space", "The hidden store");
  W.connect(world, byTitle(world, "Tidefolk"), "guard", "The hidden store");
  assert.throws(() => W.merge(world, byTitle(world, "Mother Brine"), byTitle(world, "The hidden store")), /different kinds/);
  W.merge(world, byTitle(world, "Harbour quarter"), byTitle(world, "The hidden store"));
  assert.equal(W.partition(d(), "Back room").in, "Harbour quarter");
  assert.equal(W.partition(d(), "The hidden store"), undefined);
  assert.deepEqual(byTitle(world, "Tidefolk").links.space, ["Harbour quarter"]);
  assert.equal(byTitle(world, "Tidefolk").connections[0].to, "Harbour quarter");
  assert.match(byTitle(world, "Harbour quarter").body, /It was full/);
  assert.doesNotMatch(JSON.stringify(world.notes.map((n) => [n.links, n.opens, n.connections]).concat(d())), /hidden store/);
});

test("deleting a sketch takes its unused partition along", async () => {
  const world = await keptSeller();
  W.removeNote(world, byTitle(world, "The hidden store"));
  assert.equal(W.partition(W.dimension(world, "space"), "The hidden store"), undefined);
  W.removeNote(world, byTitle(world, "Hill clans"));
  assert.ok(W.partition(W.dimension(world, "culture"), "Hill clans"));
  assert.equal(world.overlaps.length, 0);
  assert.throws(() => W.addDimension(world, "Connections"), /already/);
});

test("the question about introductions is well formed", async () => {
  const world = await keptSeller(), draft = D.further(byTitle(world, "Mother Brine"));
  const p = P.introductions(world, draft, D.current(draft), 3);
  assert.doesNotMatch(p.prompt, /undefined|\[object/);
  assert.ok(JSON.stringify(p.form).length < 4000);
  if (process.env.SHOW) console.log(p.prompt, "\n=====\n", P.propose(world, D.further(byTitle(world, "The hidden store")), gather(world, D.further(byTitle(world, "The hidden store"))), D.current(D.further(byTitle(world, "The hidden store")))).prompt);
});

// ---- What the first evaluation brought ----

const osk = () => {
  const w = W.newWorld("The Well of Osk");
  W.addNote(w, { title: "The world", type: "location", opens: { space: "The world" }, body: "A city down a dry well." });
  return w;
};

test("what the world is like always comes along, also after a rename, unless it is left out", () => {
  const w = osk(), draft = D.newDraft("culture", { time: ["Now"] });
  const asked = () => P.propose(w, draft, D.gathered(w, draft), D.current(draft)).prompt;
  assert.match(asked(), /what the world as a whole is like\.\n\nA city down a dry well/);
  W.retitle(w, w.notes[0], "Osk");
  assert.match(asked(), /A city down a dry well/);
  draft.selection.space = ["Osk"];
  assert.equal(D.gathered(w, draft).length, 1);
  draft.leftOut = [w.notes[0].id];
  assert.doesNotMatch(asked(), /dry well/);
  assert.equal(D.gathered(w, D.further(w.notes[0])).length, 0);
});

test("a place that is there is not sketched a second time, and three sketches is the most", async () => {
  const w = osk(), draft = D.newDraft("person", {});
  W.addPartition(W.dimension(w, "space"), "Lantern Ring", "The world");
  D.change(draft, { title: "Keeper", text: text("you") });
  const x = (name, type = "person") => ({ name, type, text: "T.", connection: "knows", places: [{ dimension: "space", partition: "the lantern ring" }] });
  const found = await D.introductions(async () => ({ introduced: [x("the Lantern Ring", "location"), x("Ann"), x("ann"), x("Bo"), x("Cy")], known: [{ title: "the World", connection: "fears" }], overlaps: [] }), w, draft);
  assert.deepEqual(found.introduced.map((i) => i.name), ["Lantern Ring", "Ann", "Bo"]);
  D.keep(w, draft, found);
  assert.deepEqual(W.dimension(w, "space").partitions.map((p) => p.name), ["The world", "Lantern Ring"]);
  assert.deepEqual(byTitle(w, "Ann").links.space, ["Lantern Ring"]);
  assert.equal(byTitle(w, "Keeper").connections[0].to, "The world");
});

test("several answers go together, and new questions take the places of the answered ones", async () => {
  const w = osk(), draft = D.newDraft("person", {});
  D.change(draft, { questions: ["Who is it?", "What do they fear?", "Where do they sleep?"].map((question) => ({ question, options: ["a", "b"] })) });
  const fresh = ["Which debt is unpaid?", "How did the war end?"].map((question) => ({ question, options: ["a", "b"] }));
  await D.answer(async (p, check) => { const f = { title: "T", paragraphs: text("you"), open_questions: [{ number: 1, options: ["c", "d"] }], questions: fresh }; assert.deepEqual(check(f), []); return f; },
    w, draft, [{ question: "Who is it?", answer: "Jan" }, { question: "Where do they sleep?", answer: "Here" }]);
  const v = D.current(draft);
  assert.deepEqual(v.questions.map((q) => q.question), ["Which debt is unpaid?", "What do they fear?", "How did the war end?"]);
  assert.equal(v.answers.length, 2);
});

test("the first places and groups come from what the world is like", async () => {
  const w = osk();
  assert.doesNotMatch(P.beginnings(w, W.premise(w)).prompt, /undefined/);
  const p = (dimension, name, within) => ({ dimension, name, in: within });
  const found = await D.beginnings(async (q, check) => {
    assert.equal(check({ partitions: [p("space", "the World", "")] }).length, 1);
    return { partitions: [p("space", "Gallery", "Mirror Ring"), p("space", "Mirror Ring", "The world"), p("space", "Cell", "Lost"), p("membership", "Wardens", ""), p("nowhere", "X", "")],
      links: [{ dimension: "space", from: "the Mirror Ring", says: "above", to: "Cell" }, { dimension: "space", from: "Gone", says: "x", to: "Cell" }] };
  }, w);
  D.begin(w, found);
  const d = W.dimension(w, "space");
  assert.deepEqual(d.partitions.map((x) => [x.name, x.in]), [["The world", null], ["Mirror Ring", "The world"], ["Gallery", "Mirror Ring"], ["Cell", "The world"]]);
  assert.deepEqual(d.links, [{ from: "Mirror Ring", says: "above", to: "Cell" }]);
  assert.equal(W.partition(W.dimension(w, "membership"), "Wardens").in, null);
});

test("other titles are suggested from the same details, and a new one goes into the text", async () => {
  const w = osk(), draft = D.newDraft("person", { time: ["Now"] });
  W.addNote(w, { title: "Ann", type: "person", body: "B." });
  D.change(draft, { title: "Jan (old)", text: [[{ text: "Jan (old) fears Jan (older).", from: "you" }]] });
  const found = await D.titles(async ({ prompt }, check) => {
    assert.match(prompt, /dry well[^]*Jan \(old\) fears[^]*did not convince them\n- Jan \(old\)\n- Piet\n[^]*taken\n- The world\n- Ann/);
    assert.equal(check({ titles: ["ann", "Jan (old)", "Piet"] }).length, 1);
    return { titles: ["Ann", " Kees ", "kees", "Piet", "Old $& Bo"] };
  }, w, draft, ["Piet"]);
  assert.deepEqual(found, ["Kees", "Old $& Bo"]);
  D.entitle(draft, found[1]);
  assert.deepEqual([D.current(draft).title, D.current(draft).text[0][0].text, D.current(draft).text[0][0].from], ["Old $& Bo", "Old $& Bo fears Jan (older).", "you"]);
  assert.equal(draft.versions.length, 3);
});

test("the links of the chosen spot are told, also when nothing is written at the other end", () => {
  const w = osk(), d = W.dimension(w, "membership");
  W.addPartition(d, "Mirror Keepers"); W.addPartition(d, "Old Families");
  W.link(d, "Mirror Keepers", "ration the light of", "Old Families");
  const draft = { ...D.newDraft("organization", { membership: ["Mirror Keepers"] }), place: "itself" };
  assert.match(P.propose(w, draft, [], D.current(draft)).prompt, /describes this itself: Mirror Keepers \(Mirror Keepers, ration the light of Old Families\)/);
});
