// Drafting a note. This is the pipeline: gather the notes around the spot, ask Claude, add a version.
//
//   draft    { type, selection, place, leftOut, of, versions, at }
//              of: the id of the note that is drafted further, or null for a new note
//   version  { title, text, questions, answers, ignored, instructions }
//              text: paragraphs, each a list of { text, from }
//              from: the title of a gathered note, "you" or "invented"
import * as P from "./prompts.js";
import { gather, placing, spot } from "./relations.js";
import { CONNECTIONS, meant, premise, addNote, addPartition, checkTitle, connect, connected, describing, dimension, link, partition, retitle, type } from "./world.js";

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
  const v = current(draft), others = w.notes.filter((n) => n.id !== draft.of).map((n) => n.title);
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

// Suggests partitions, and links between them, from what the world as a whole is like.
export async function beginnings(ask, w) {
  const usable = (f) => list(f.partitions).filter((p) => filled(p?.name) && dimension(w, p.dimension) && p.dimension !== CONNECTIONS
    && !meant(names(dimension(w, p.dimension)), p.name));
  const form = await ask(P.beginnings(w, premise(w)), (f) => (usable(f).length ? [] : ["there are no new partitions in it"]));
  return { partitions: usable(form), links: list(form.links).filter((l) => dimension(w, l?.dimension) && filled(l.says)) };
}
const names = (d) => d.partitions.map((p) => p.name);

// Adds the ones you chose. What was inside something you left out goes to the outermost partition of space, or stands by itself.
export function begin(w, { partitions, links }) {
  const outermost = premise(w).opens.space;
  const todo = [...partitions];
  while (todo.length) {
    const ready = todo.findIndex((p) => meant(names(dimension(w, p.dimension)), p.in));
    const [p] = todo.splice(Math.max(ready, 0), 1), d = dimension(w, p.dimension);
    if (!meant(names(d), p.name)) addPartition(d, p.name.trim(), meant(names(d), p.in) || (p.dimension === "space" ? outermost : null));
  }
  for (const l of links) {
    const d = dimension(w, l.dimension), [from, to] = [l.from, l.to].map((n) => meant(names(d), n));
    if (from && to && from !== to) link(d, from, l.says.trim(), to);
  }
}

// ---- What a note introduces ----

const SKETCHES = 3; // at most, for each kept note

// Finds who and what the draft mentions: new things, which become sketches, and notes that exist already.
// While it reads all titles anyway, it also points out notes that may be about the same thing.
export async function introductions(ask, w, draft) {
  const v = current(draft);
  const titles = [...w.notes.map((n) => n.title), v.title];
  const form = await ask(P.introductions(w, draft, v, SKETCHES), (f) => list(f.introduced).filter((x) => meant(titles, x?.name))
    .map((x) => `there is already a note called "${meant(titles, x.name)}", so it belongs under "known" or nowhere`));
  const find = (title) => w.notes.find((n) => n.title === meant(titles, title) && n.id !== draft.of);
  const place = (p) => { const d = p?.dimension !== CONNECTIONS && dimension(w, p?.dimension); return { dimension: p?.dimension, partition: d && meant(names(d), p.partition) }; };
  const known = (dim, name) => (dim && meant(names(dimension(w, dim)), name)) || name.trim(); // a place that is there keeps its name
  return {
    introduced: list(form.introduced).filter((x) => filled(x?.name) && filled(x.text) && filled(x.connection) && type(w, x.type))
      .map((x) => ({ ...x, name: known(type(w, x.type).opens, x.name), places: list(x.places).map(place).filter((p) => p.partition) }))
      .filter((x, i, all) => !meant(all.slice(0, i).map((y) => y.name), x.name)).slice(0, SKETCHES),
    known: list(form.known).filter((x) => find(x?.title) && filled(x.connection)).map((x) => ({ ...x, title: find(x.title).title })),
    overlaps: list(form.overlaps).map((o) => ({ ids: [find(o?.one)?.id, find(o?.other)?.id], why: o?.why || "" }))
      .filter(({ ids }) => ids[0] && ids[1] && ids[0] !== ids[1] && !w.overlaps.some((o) => ids.every((id) => o.ids.includes(id)))),
  };
}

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
