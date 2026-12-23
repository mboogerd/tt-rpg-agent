// Drafting a note. This is the pipeline: gather the notes around the spot, ask Claude, add a version.
//
//   draft    { type, selection, place, leftOut, of, versions, at }
//              of: the id of the note that is drafted further, or null for a new note
//   version  { title, text, questions, answers, ignored, instructions }
//              text: paragraphs, each a list of { text, from }
//              from: the title of a gathered note, "you" or "invented"
import * as P from "./prompts.js";
import { gather, placing, spot } from "./relations.js";
import { CONNECTIONS, addNote, addPartition, checkTitle, connect, connected, describing, dimension, link, partition, retitle, type } from "./world.js";

const OPEN = 3; // questions that are always open

const blank = { title: "", text: [], questions: [], answers: [], ignored: [], instructions: [] };
export const newDraft = (type, selection) => ({ type, selection, place: "inside", leftOut: [], of: null, versions: [blank], at: 0 });

// Takes up a note again, most often a sketch, to write it out.
export function further(note) {
  const from = note.sketch ? note.seededBy[0] || "you" : "you";
  const text = note.body.split(/\n\s*\n/).filter(Boolean).map((p) => p.split(/(?<=[.!?]) /).map((s) => ({ text: s, from })));
  return { ...newDraft(note.type, structuredClone(note.links)), of: note.id, versions: [{ ...blank, title: note.title, text, ignored: note.ignored, sketch: note.sketch }] };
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

export async function answer(ask, w, draft, question, said) {
  const v = current(draft);
  await rewrite(ask, w, draft, {
    ...v, answers: [...v.answers, { question, answer: said }], questions: v.questions.filter((q) => q.question !== question),
  });
}

// The note itself stays as it is; the question is remembered as a direction of no interest.
export async function ignore(ask, w, draft, question) {
  const v = current(draft);
  const next = { ...v, ignored: [...v.ignored, question], questions: v.questions.filter((q) => q.question !== question) };
  change(draft, { ...next, questions: [...next.questions, ...await moreQuestions(ask, w, draft, next)] });
}

// Steers the note, and the open questions if there are any.
export async function instruct(ask, w, draft, instruction) {
  const v = current(draft);
  await (v.questions.length ? rewrite(ask, w, draft, instructed(v, instruction)) : propose(ask, w, draft, instruction));
}
const instructed = (v, instruction) => (instruction ? { ...v, instructions: [...v.instructions, instruction] } : v);

// Updates the note from the answers, looks at the open questions again, and brings them back to three.
async function rewrite(ask, w, draft, v) {
  const check = (f) => [...checkNote(f), ...checkQuestions(f, v, OPEN - reviewed(f, v).length)];
  const form = await ask(P.rewrite(w, draft, gathered(w, draft), v, OPEN), check);
  change(draft, { ...v, ...note(form), questions: [...reviewed(form, v), ...newQuestions(form, v)].slice(0, OPEN) });
}

async function moreQuestions(ask, w, draft, v) {
  const missing = OPEN - v.questions.length;
  const form = await ask(P.questions(w, draft, gathered(w, draft), v, missing), (f) => checkQuestions(f, v, missing));
  return newQuestions(form, v).slice(0, missing);
}

// ---- What a note introduces ----

// Finds who and what the draft mentions: new things, which become sketches, and notes that exist already.
// While it reads all titles anyway, it also points out notes that may be about the same thing.
export async function introductions(ask, w, draft) {
  const v = current(draft);
  const form = await ask(P.introductions(w, draft, v), (f) => list(f.introduced).filter((x) => taken(w, x?.name) || x?.name === v.title)
    .map((x) => `there is already a note called "${x.name}", so it belongs under "known" or nowhere`));
  const find = (title) => w.notes.find((n) => n.title === title && n.id !== draft.of);
  return {
    introduced: list(form.introduced).filter((x) => filled(x?.name) && filled(x.text) && filled(x.connection) && type(w, x.type))
      .map((x) => ({ ...x, places: list(x.places).filter((p) => p?.dimension !== CONNECTIONS && dimension(w, p?.dimension) && partition(dimension(w, p.dimension), p.partition)) })),
    known: list(form.known).filter((x) => find(x?.title) && filled(x.connection)),
    overlaps: list(form.overlaps).map((o) => ({ ids: [find(o?.one)?.id, find(o?.other)?.id], why: o?.why || "" }))
      .filter(({ ids }) => ids[0] && ids[1] && ids[0] !== ids[1] && !w.overlaps.some((o) => ids.every((id) => o.ids.includes(id)))),
  };
}
const taken = (w, name) => w.notes.some((n) => n.title.toLowerCase() === String(name).trim().toLowerCase());

// A sketch says only what the note that introduced it said. It is not detailed any further, so it introduces nothing itself.
function sketch(w, note, { name, type: kind, text, connection, places }) {
  const opens = type(w, kind).opens, title = name.trim();
  const links = {}, described = {};
  for (const p of places) (links[p.dimension] ||= []).push(p.partition);
  if (opens) {
    const d = dimension(w, opens), around = links[opens]?.[0] || null;
    delete links[opens];
    if (!partition(d, title)) addPartition(d, title, around);
    if (!describing(w, opens, title)) described[opens] = title;
  }
  addNote(w, { title, type: kind, sketch: true, opens: described, links, connections: [{ says: connection.trim(), to: note.title }], seededBy: [note.title], body: text });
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

// Makes the draft part of the world, together with what it introduces and what it is connected to.
export function keep(w, draft, { introduced = [], known = [], overlaps = [] } = {}) {
  const own = w.notes.find((n) => n.id === draft.of);
  const seeds = gathered(w, draft).map((g) => g.note.title);
  const note = own ? update(w, draft, own, seeds) : add(w, draft, seeds);
  for (const x of introduced) sketch(w, note, x);
  for (const x of known) connect(w, note, x.connection, x.title);
  for (const title of draft.selection[CONNECTIONS] || []) if (!connected(note, w.notes.find((n) => n.title === title))) connect(w, note, "connected to", title);
  w.overlaps.push(...overlaps.map((o) => ({ ...o, different: false })));
  return note;
}

const linksOf = (draft, opens) => Object.fromEntries(Object.entries(structuredClone(draft.selection)).filter(([d, chosen]) => chosen.length && d !== opens && d !== CONNECTIONS));

// A new note also adds its partition, if its type opens one.
function add(w, draft, seededBy) {
  const v = current(draft), title = v.title.trim(), opens = type(w, draft.type).opens;
  checkTitle(w, title);
  const described = {};
  if (opens && placing(w, draft) === "itself") described[opens] = draft.selection[opens][0];
  else if (opens) {
    const d = dimension(w, opens);
    const planned = spot(w, draft, title).find((p) => p.opens).dimension;
    addPartition(d, title, planned.partitions.at(-1).in);
    for (const l of planned.links.slice(d.links.length)) link(d, l.from, l.says, l.to);
    described[opens] = title;
  }
  return addNote(w, { title, type: draft.type, opens: described, links: linksOf(draft, opens), ignored: v.ignored, seededBy, body: plainText(v.text) });
}

function update(w, draft, note, seededBy) {
  const v = current(draft), body = plainText(v.text);
  retitle(w, note, v.title);
  const changed = body !== plainText(further(note).versions[0].text);
  return Object.assign(note, {
    type: draft.type, body, ignored: v.ignored, links: linksOf(draft, type(w, draft.type).opens),
    sketch: note.sketch && !changed, seededBy: changed ? [...new Set([...note.seededBy, ...seededBy])] : note.seededBy,
  });
}
