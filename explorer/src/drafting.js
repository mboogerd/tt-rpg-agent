// Drafting a note. This is the pipeline: gather the notes around the spot, ask Claude, add a version.
//
//   draft    { type, selection, place, leftOut, versions, at }
//   version  { title, text, questions, answers, ignored, instructions }
//              text: paragraphs, each a list of { text, from }
//              from: the title of a gathered note, "you" or "invented"
import * as P from "./prompts.js";
import { gather, placing, spot } from "./relations.js";
import { addNote, addPartition, checkTitle, dimension, link, type } from "./world.js";

const OPEN = 3; // questions that are always open

const blank = { title: "", text: [], questions: [], answers: [], ignored: [], instructions: [] };
export const newDraft = (type, selection) => ({ type, selection, place: "inside", leftOut: [], versions: [blank], at: 0 });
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
  change(draft, { ...v, ...note(form), questions: [] });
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

// Makes the draft part of the world: its partition, if it opens one, and the note itself.
export function keep(w, draft) {
  const v = current(draft);
  const title = v.title.trim();
  checkTitle(w, title);
  const opens = type(w, draft.type).opens;
  const links = structuredClone(draft.selection);
  for (const d of Object.keys(links)) if (!links[d].length) delete links[d];
  const described = {};
  if (opens) {
    if (placing(w, draft) === "itself") described[opens] = draft.selection[opens][0];
    else {
      const d = dimension(w, opens);
      const planned = spot(w, draft, title).find((p) => p.opens).dimension;
      addPartition(d, title, planned.partitions.at(-1).in);
      for (const l of planned.links.slice(d.links.length)) link(d, l.from, l.says, l.to);
      described[opens] = title;
    }
    delete links[opens];
  }
  return addNote(w, {
    title, type: draft.type, opens: described, links, ignored: v.ignored,
    seededBy: gathered(w, draft).map((g) => g.note.title), body: plainText(v.text),
  });
}
