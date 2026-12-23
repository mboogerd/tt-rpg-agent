// Drafting a note. This is the pipeline: gather the notes around the spot, ask Claude, add a version.
//
//   draft    { type, selection, qualities, leftOut, of, versions, at }
//              selection: [{ id, as }]    the notes you selected; as: how the new note relates to each, or null to leave it open
//              of: the id of the note that is drafted further, or null for a new note
//   version  { title, text, questions, answers, ignored, instructions }
//              text: paragraphs, each a list of { text, from }
//              from: the title of a gathered note, "you" or "invented"
import * as P from "./prompts.js";
import { gather, settle } from "./relations.js";
import { LOOSE, addNote, dimensionOf, isA, meant, note as noteOf, noteMeant, notesIn, placing, premise, relationNamed, retitle, state, type, ways } from "./world.js";

const OPEN = 3; // questions that are always open

const blank = { title: "", text: [], questions: [], answers: [], ignored: [], instructions: [] };
export const newDraft = (type, ids = []) => ({ type, selection: ids.map((id) => ({ id, as: null })), qualities: [], leftOut: [], of: null, versions: [blank], at: 0 });

// Takes up a note again: to write out a sketch or a bare name, or to go on with a note you kept.
export function further(w, note) {
  const from = (note.sketch && noteOf(w, note.seededBy[0])?.title) || "you";
  const text = note.body.split(/\n\s*\n/).filter(Boolean).map((p) => p.split(/(?<=[.!?]) /).map((s) => ({ text: s, from })));
  return { ...newDraft(note.type), of: note.id, qualities: note.qualities, versions: [{ ...blank, title: note.title, text, ignored: note.ignored, sketch: note.sketch || !note.body }] };
}

export const current = (draft) => draft.versions[draft.at];

// Every change makes a new version, so that you can always go back.
export function change(draft, changes) {
  draft.versions = [...draft.versions, { ...current(draft), ...changes }];
  draft.at = draft.versions.length - 1;
}

export const gathered = (w, draft) => gather(w, draft).filter((g) => !draft.leftOut.includes(g.note.id));

// ---- The two ways to draft, and instructing ----

// Writes the whole note at once. It also finishes a note that was begun with questions.
export async function propose(ask, w, draft, instruction) {
  const v = instructed(current(draft), instruction);
  const form = await ask(P.propose(w, draft, gathered(w, draft), v), checkNote);
  change(draft, { ...v, ...note(form), questions: [], sketch: false });
}

// Opens the first questions.
export async function inquire(ask, w, draft, instruction) {
  const v = instructed(current(draft), instruction);
  change(draft, { ...v, questions: await moreQuestions(ask, w, draft, v) });
}

// Works in one or more answers: [{ question, answer }].
export async function answer(ask, w, draft, answers) {
  const v = current(draft);
  await rewrite(ask, w, draft, {
    ...v, answers: [...v.answers, ...answers], questions: v.questions.filter((q) => !answers.some((a) => a.question === q.question)),
  });
}

// The note itself stays as it is; the question is remembered as a direction of no interest.
export async function ignore(ask, w, draft, question) {
  const v = current(draft);
  const next = { ...v, ignored: [...v.ignored, question], questions: v.questions.filter((q) => q.question !== question) };
  change(draft, { ...next, questions: inPlace(v.questions, next.questions, await moreQuestions(ask, w, draft, next)) });
}

// Steers the note, and the open questions if there are any.
export async function instruct(ask, w, draft, instruction) {
  const v = current(draft);
  await (v.questions.length ? rewrite(ask, w, draft, instructed(v, instruction)) : propose(ask, w, draft, instruction));
}
const instructed = (v, instruction) => (instruction ? { ...v, instructions: [...v.instructions, instruction] } : v);

// Suggests other titles for the note as it is now, from the same details as the note itself.
export async function titles(ask, w, draft, before = []) {
  const v = current(draft), others = notesIn(w, dimensionOf(w, draft.type)).filter((n) => n.id !== draft.of).map((n) => n.title);
  const usable = (f) => list(f.titles).filter(filled).map((t) => t.trim())
    .filter((t, i, all) => !meant([...others, ...before, v.title, ...all.slice(0, i)], t));
  const form = await ask(P.titles(w, draft, gathered(w, draft), v, before), (f) => (usable(f).length ? [] : ["there is no title in it that is new and not taken by another note"]));
  return usable(form);
}

// Where the text uses the old title as a name, the new one takes its place.
export const renamed = (text, old, title) => {
  const letter = "[\\p{L}\\p{N}]", literal = old.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return old ? text.replace(new RegExp(`(?<!${letter})${literal}(?!${letter})`, "gu"), () => title) : text;
};
export function entitle(draft, title) {
  const v = current(draft);
  change(draft, { title, text: v.text.map((p) => p.map((s) => ({ ...s, text: renamed(s.text, v.title, title) }))) });
}

// Updates the note from the answers, looks at the open questions again, and brings them back to three.
async function rewrite(ask, w, draft, v) {
  const check = (f) => [...checkNote(f), ...checkQuestions(f, v, OPEN - reviewed(f, v).length)];
  const form = await ask(P.rewrite(w, draft, gathered(w, draft), v, OPEN), check);
  change(draft, { ...v, ...note(form), questions: inPlace(current(draft).questions, reviewed(form, v), newQuestions(form, v)) });
}

// A new question takes the place of the one that went, so the others stay where they were.
function inPlace(before, still, fresh) {
  const rest = [...fresh];
  return [...before.map((q) => still.find((s) => s.question === q.question) || rest.shift()).filter(Boolean), ...rest].slice(0, OPEN);
}

async function moreQuestions(ask, w, draft, v) {
  const missing = OPEN - v.questions.length;
  const form = await ask(P.questions(w, draft, gathered(w, draft), v, missing), (f) => checkQuestions(f, v, missing));
  return newQuestions(form, v).slice(0, missing);
}

// ---- The first places and groups ----

// Suggests names to start from, and how they are related, from what the world as a whole is like. They have no text yet.
export async function beginnings(ask, w) {
  const usable = (f) => list(f.names).filter((x) => filled(x?.name) && writable(w, x.type) && !noteMeant(notesIn(w, dimensionOf(w, x.type)), x.name));
  const form = await ask(P.beginnings(w, premise(w)), (f) => (usable(f).length ? [] : ["there are no new names in it"]));
  return { names: usable(form), statements: list(form.statements).filter((s) => filled(s?.relation)) };
}
const writable = (w, name) => type(w, name) && !type(w, name).abstract;

// Adds the ones you chose. A place that is inside something you left out goes inside the world as a whole.
export function begin(w, { names, statements }) {
  const added = names.filter((x) => !noteMeant(notesIn(w, dimensionOf(w, x.type)), x.name)).map((x) => ({ x, note: addNote(w, { title: x.name, type: x.type }) }));
  for (const { x, note } of added) {
    const around = noteMeant(notesIn(w, dimensionOf(w, x.type)), x.inside) || (isA(w, x.type, "location") && noteOf(w, w.whole));
    if (around && around !== note) attempt(w, note.id, "inside", around.id);
  }
  for (const s of statements) attempt(w, noteMeant(w.notes, s.from)?.id, s.relation, noteMeant(w.notes, s.to)?.id, s.words);
}

// States what Claude came up with. If its relation does not fit the two notes, its words still say how they are related.
function attempt(w, of, relation, to, words = "") {
  if (!of || !to || of === to) return;
  words = filled(words) ? words : "";
  try { state(w, of, relation, to, { words }); } catch { if (words) state(w, of, LOOSE, to, { words }); }
}

// ---- What a note introduces ----

const SKETCHES = 3; // at most, for each kept note

// Finds who and what the draft mentions: new things, which become sketches, and notes that exist already.
// While it reads all titles anyway, it also points out notes that may be about the same thing.
export async function introductions(ask, w, draft) {
  const v = current(draft), others = w.notes.filter((n) => n.id !== draft.of);
  const taken = (x) => (writable(w, x?.type) ? notesIn(w, dimensionOf(w, x.type)).find((n) => n.body && n.title === meant([n.title], x.name)) || (dimensionOf(w, x.type) === dimensionOf(w, draft.type) && meant([v.title], x.name) && { title: v.title }) : null);
  const form = await ask(P.introductions(w, draft, v, SKETCHES), (f) => list(f.introduced).filter(taken)
    .map((x) => `there is already a note called "${taken(x).title}", so it belongs under "known" or nowhere`));
  const find = (title) => noteMeant(others, title);
  return {
    introduced: list(form.introduced).filter((x) => filled(x?.name) && filled(x.text) && writable(w, x.type) && !taken(x))
      .map((x) => ({ ...x, name: x.name.trim(), places: [...new Set(list(x.places).map(find).filter(Boolean))].map((n) => n.id) }))
      .filter((x, i, all) => !meant(all.slice(0, i).map((y) => y.name), x.name)).slice(0, SKETCHES),
    known: list(form.known).filter((x) => find(x?.title) && (filled(x.words) || filled(x.relation))).map((x) => ({ ...x, id: find(x.title).id, title: find(x.title).title })),
    overlaps: list(form.overlaps).map((o) => ({ ids: [find(o?.one)?.id, find(o?.other)?.id], why: o?.why || "" }))
      .filter(({ ids }) => ids[0] && ids[1] && ids[0] !== ids[1] && !w.overlaps.some((o) => ids.every((id) => o.ids.includes(id)))),
  };
}

// A sketch says only what the note that introduced it said. It is not detailed any further, so it introduces nothing itself.
// If there was a bare name already, that is what gets the sketch.
function sketch(w, by, { name, type: kind, text, relation, words, places }) {
  const bare = noteMeant(notesIn(w, dimensionOf(w, kind)), name);
  const note = bare || addNote(w, { title: name, type: kind });
  Object.assign(note, { sketch: true, body: text.trim(), seededBy: [by.id] });
  for (const id of places) {
    const way = ways(w, note.type, noteOf(w, id).type).find((x) => !x.reversed && placing(relationNamed(w, x.relation)));
    if (way && !note.statements.some((s) => s.relation === way.relation && !relationNamed(w, way.relation).wider)) attempt(w, note.id, way.relation, id);
  }
  attempt(w, note.id, relation, by.id, words);
}

// ---- Checking what Claude filled in ----

const filled = (x) => typeof x === "string" && x.trim() !== "";
const list = (x) => (Array.isArray(x) ? x : []);

// Reads the note generously: a paragraph may also come as one sentence, and a missing origin means invented.
const paragraphs = (f) => list(f.paragraphs)
  .map((p) => (Array.isArray(p) ? p : [p]).map((s) => (typeof s === "string" ? { text: s } : s)).filter((s) => filled(s?.text))
    .map((s) => ({ text: s.text.trim(), from: filled(s.from) ? s.from : "invented" })))
  .filter((p) => p.length);
const note = (f) => ({ title: f.title.trim(), text: paragraphs(f) });

// The open questions that stay, with the options that fit the note as it is now.
const reviewed = (f, v) => v.questions.flatMap((q, i) => {
  const now = list(f.open_questions).find((x) => Number(x?.number) === i + 1);
  if (now?.keep === false) return [];
  const options = list(now?.options).filter(filled);
  return [{ ...q, options: options.length > 1 ? options : q.options }];
});

// The new questions, without those that were asked before in nearly the same words.
function newQuestions(f, v) {
  const asked = [...v.questions, ...v.answers].map((q) => q.question).concat(v.ignored);
  const fresh = [];
  for (const q of list(f.questions)) {
    if (!filled(q?.question) || asked.some((old) => alike(old, q.question))) continue;
    asked.push(q.question);
    fresh.push({ question: q.question, options: list(q.options).filter(filled) });
  }
  return fresh;
}
function alike(a, b) {
  const [x, y] = [a, b].map((s) => new Set(s.toLowerCase().match(/[\p{L}\p{N}]+/gu)));
  const shared = [...x].filter((word) => y.has(word)).length;
  return shared / (x.size + y.size - shared) > 0.8;
}

const checkNote = (f) => [...(filled(f.title) ? [] : ["the title is missing"]), ...(paragraphs(f).length ? [] : ["the paragraphs are missing"])];
const checkQuestions = (f, v, least) => (newQuestions(f, v).length >= least ? [] : [`there must be at least ${least} new ${least === 1 ? "question" : "questions"}, clearly different from every question that is open, answered or ignored`]);

// ---- Editing and keeping ----

export const plainText = (text) => text.map((p) => p.map((s) => s.text).join(" ")).join("\n\n");

// After an edit by hand, sentences that are still there keep their mark. The rest is yours.
export function edit(draft, title, words) {
  const old = current(draft).text.flat();
  const text = words.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean).map((rest) => {
    const marked = [];
    const mine = (s) => { if (s.trim()) marked.push({ text: s.trim(), from: "you" }); };
    for (const s of old) {
      const at = rest.indexOf(s.text);
      if (at < 0) continue;
      mine(rest.slice(0, at));
      marked.push(s);
      rest = rest.slice(at + s.text.length);
    }
    mine(rest);
    return marked;
  });
  change(draft, { title, text });
}

// Makes the draft part of the world, together with what it introduces and what it is related to.
export function keep(w, draft, { introduced = [], known = [], overlaps = [] } = {}) {
  const own = noteOf(w, draft.of), v = current(draft), body = plainText(v.text);
  const seeds = gathered(w, draft).map((g) => g.note.id);
  const note = own || addNote(w, { title: v.title, type: draft.type });
  const changed = body !== note.body;
  if (own) retitle(w, own, v.title);
  Object.assign(note, {
    type: draft.type, body, ignored: v.ignored, qualities: draft.qualities,
    sketch: note.sketch && !changed, seededBy: changed ? [...new Set([...note.seededBy, ...seeds])] : note.seededBy,
  });
  settle(w, draft, note.id);
  for (const x of introduced) sketch(w, note, x);
  for (const x of known) attempt(w, note.id, x.relation, x.id, x.words);
  w.overlaps.push(...overlaps.map((o) => ({ ...o, different: false })));
  return note;
}
