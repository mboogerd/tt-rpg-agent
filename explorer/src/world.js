// A world: notes, types, relations and qualities. Everything that is known is a note, or a statement on a note.
//
//   type       { name, kindOf, abstract, settles }     kindOf: the type it is a kind of, or null
//                abstract: it only brings its kinds together, such as "time" for events and periods
//   relation   { name, reverse, between: [{ from, to }], carries, wider, single }
//                between: the types it can connect ("anything" and "statement" also count)
//                carries: a-b and b-c make a-c    wider: also holds for what the object is inside
//                single: only one at a time
//   note       { id, title, type, sketch, qualities, statements, seededBy, ignored, body }
//                sketch: another note introduced it, and nobody has written it out yet
//                an empty body: nothing but a name so far
//   statement  { relation, to, words, about: [{ relation, to }] }    the note it stands on is its subject
//                to: the id of a note, or another statement, which then has its own subject: { of, relation, to, … }
//                about: what is said about the statement itself, such as the period it holds in
//   now, whole                                         the ids of the present period, and of the world as a whole
//   overlap    { ids, why, different }                 two notes that may be the same; different: you said they aren't
//
// Three rules (see the spec): both ends of a statement can be a statement; what stands on a note is true in the
// world, and what is only mentioned inside another statement is not; what has a story becomes a note.
import { TYPES, RELATIONS, QUALITIES } from "./start.js";

const same = (a, b) => a.toLowerCase() === b.toLowerCase();
const clone = structuredClone;

export function newWorld(title) {
  const w = { title, whole: null, now: null, types: clone(TYPES), relations: clone(RELATIONS), qualities: [...QUALITIES], notes: [], overlaps: [] };
  w.whole = addNote(w, { title: "The world", type: "location" }).id;
  const [past, memory, now] = ["Long ago", "Living memory", "Now"].map((t) => addNote(w, { title: t, type: "period" }));
  state(w, past.id, "before", memory.id);
  state(w, memory.id, "before", now.id);
  w.now = now.id;
  return w;
}

// ---- Types: every type is also a dimension, together with its kinds ----

export const type = (w, name) => w.types.find((t) => t.name === name);
export const isA = (w, name, wanted) => wanted === "anything" || name === wanted || (!!type(w, name)?.kindOf && isA(w, type(w, name).kindOf, wanted));
export const dimensionOf = (w, name) => (type(w, name)?.kindOf ? dimensionOf(w, type(w, name).kindOf) : name);
export const dimensions = (w) => w.types.filter((t) => !t.kindOf).map((t) => t.name);
export const notesIn = (w, dimension) => w.notes.filter((n) => dimensionOf(w, n.type) === dimension);

function freshName(list, name, what) {
  name = String(name || "").trim();
  if (!name) throw new Error(`Give the ${what} a name.`);
  if (["anything", "statement"].includes(name.toLowerCase()) || list.some((x) => same(x.name, name))) throw new Error(`There is already a ${what} called "${name}".`);
  return name;
}

// A new type either joins the dimension of another type, or is a dimension of its own.
export function addType(w, { name, settles = "", kindOf = null, nests = false }) {
  name = freshName(w.types, name, "type");
  w.types.push({ name, kindOf: kindOf || null, abstract: false, settles: settles.trim() });
  if (nests && !kindOf) w.relations.find(nesting).between.push({ from: [name], to: [name] });
}

export function removeType(w, name) {
  if (w.notes.some((n) => n.type === name)) throw new Error(`There are still notes of type "${name}".`);
  if (w.types.some((t) => t.kindOf === name)) throw new Error(`There are still types that are a kind of "${name}".`);
  w.types = w.types.filter((t) => t.name !== name);
  for (const r of w.relations) r.between = r.between.map((b) => ({ from: b.from.filter((t) => t !== name), to: b.to.filter((t) => t !== name) })).filter((b) => b.from.length && b.to.length);
}

// ---- Relations ----

export const relationNamed = (w, name) => w.relations.find((r) => r.name === name);
export const nesting = (r) => r.carries && r.single;           // builds the tree of a dimension
export const placing = (r) => nesting(r) || r.wider;           // says where something belongs
export const LOOSE = "related to";                             // always possible

// Whether a relation can connect a note of one type to a note of another, or to a statement.
export const fits = (w, r, from, to) => {
  const ok = (type, list) => list.some((x) => (type === "statement" || x === "statement" ? type === x : isA(w, type, x)));
  return r.between.some((b) => ok(from, b.from) && ok(to, b.to));
};

// The ways to connect two types, each with its name as read from the first one.
export const ways = (w, from, to) => w.relations.flatMap((r) => [
  ...(fits(w, r, from, to) ? [{ relation: r.name, reversed: false, name: r.name }] : []),
  ...(fits(w, r, to, from) && r.reverse !== r.name ? [{ relation: r.name, reversed: true, name: r.reverse }] : []),
]);

export function addRelation(w, { name, reverse, from, to, carries = false, wider = false }) {
  const names = w.relations.flatMap((r) => [{ name: r.name }, { name: r.reverse }]);
  name = freshName(names, name, "relation");
  if (name === "words") throw new Error('A relation can\'t be called "words".');
  reverse = String(reverse || "").trim() || name;
  if (reverse !== name) freshName(names, reverse, "relation");
  w.relations.splice(-1, 0, { name, reverse, between: [{ from: [from], to: [to] }], carries, wider, single: false });
}

export function removeRelation(w, name) {
  if (name === LOOSE || nesting(relationNamed(w, name))) throw new Error(`The explorer can't do without "${name}".`);
  const uses = (s) => s.relation === name || s.about?.some((x) => x.relation === name) || (typeof s.to === "object" && uses(s.to));
  if (w.notes.some((n) => n.statements.some(uses))) throw new Error(`There are still statements with "${name}".`);
  w.relations = w.relations.filter((r) => r.name !== name);
}

// ---- Statements ----

export const note = (w, id) => w.notes.find((n) => n.id === id);
const mentions = (s, id) => s.of === id || s.to === id || (typeof s.to === "object" && mentions(s.to, id)) || !!s.about?.some((x) => x.to === id);

// Everything that is said by or about a note, each with the note it stands on.
export const statementsOn = (w, id) => w.notes.flatMap((n) => n.statements.filter((s) => n.id === id || mentions(s, id)).map((s) => ({ of: n.id, ...s })));

// Whether a statement holds at a moment: always, or when that moment is in a period it is said to hold in.
export const holds = (w, s, when) => { const at = periods(w, s); return !at.length || at.some((p) => when === p || containers(w, when).includes(p)); };
const periods = (w, s) => (s.about || []).filter((x) => note(w, x.to) && dimensionOf(w, note(w, x.to).type) === "time").map((x) => x.to);

// What is true in the world at a moment: { of, relation, to, words }, between notes only.
export const facts = (w, when = w.now) => w.notes.flatMap((n) => n.statements.filter((s) => typeof s.to === "string" && holds(w, s, when)).map((s) => ({ of: n.id, ...s })));

// Makes a statement true in the world. The name of a relation may also be its reverse, and then the ends swap.
export function state(w, of, name, to, { words = "", about = [] } = {}) {
  const s = statement(w, of, name, to, { words, about });
  const { of: subject, ...rest } = s, n = note(w, subject), r = relationNamed(w, s.relation), key = JSON.stringify(s.about);
  if (r.carries && typeof s.to === "string") {
    const when = periods(w, s)[0] || w.now;
    if (reaches(w, r, s.to, subject, when)) throw new Error(`"${n.title}" can't be ${r.name} "${note(w, s.to).title}", because it is the other way round already.`);
  }
  if (r.single) n.statements = n.statements.filter((x) => x.relation !== r.name || JSON.stringify(x.about) !== key);
  if (!n.statements.some((x) => JSON.stringify(x) === JSON.stringify(rest))) n.statements.push(rest);
}

// The same, without claiming that it is true: to be used inside another statement.
export function statement(w, of, name, to, { words = "", about = [] } = {}) {
  const r = relationNamed(w, name) || w.relations.find((x) => x.reverse === name);
  if (!r) throw new Error("Choose how the two are related.");
  if (r.name !== name) [of, to] = [to, of];
  const kind = (x) => (typeof x === "string" ? note(w, x)?.type : "statement");
  if (!kind(of) || !kind(to) || of === to) throw new Error("Choose two different notes.");
  if (!fits(w, r, kind(of), kind(to))) throw new Error(`"${r.name}" can't connect these two.`);
  return { of, relation: r.name, to, words: words.trim(), about };
}

export function unstate(w, { of, ...s }) {
  const n = note(w, of), at = n.statements.findIndex((x) => JSON.stringify(x) === JSON.stringify(s));
  if (at >= 0) n.statements.splice(at, 1);
}

function reaches(w, r, from, goal, when, seen = new Set()) {
  if (from === goal) return true;
  if (seen.has(from)) return false;
  seen.add(from);
  return note(w, from).statements.some((s) => s.relation === r.name && typeof s.to === "string" && holds(w, s, when) && reaches(w, r, s.to, goal, when, seen));
}

// ---- Where things are ----

// What directly contains a note. A statement about a particular period goes before one that always holds.
export function container(w, id, when = w.now) {
  const inside = note(w, id)?.statements.filter((s) => nesting(relationNamed(w, s.relation)) && holds(w, s, dimensionOf(w, note(w, id).type) === "time" ? null : when)) || [];
  return (inside.find((s) => s.about.length) || inside[0])?.to || null;
}

// Everything that contains a note, from the smallest outwards.
export function containers(w, id, when = w.now) {
  const found = [];
  for (let up = container(w, id, when); up && up !== id && !found.includes(up); up = container(w, up, when)) found.push(up);
  return found;
}

// Where a note sits in a dimension: itself, or the notes that it belongs to there.
export function positions(w, id, dimension, when = w.now) {
  const n = note(w, id);
  if (dimensionOf(w, n.type) === dimension) return [id];
  return [...new Set(n.statements.filter((s) => relationNamed(w, s.relation).wider && typeof s.to === "string" && holds(w, s, when) && dimensionOf(w, note(w, s.to).type) === dimension).map((s) => s.to))];
}

// The note that says what the world as a whole is like, if anything is written there.
export const premise = (w) => (note(w, w.whole)?.body ? note(w, w.whole) : null);

// ---- Notes ----

// Finds the note that is meant: capitals and a leading article make no difference.
const loose = (name) => String(name || "").trim().toLowerCase().replace(/^(the|an?|de|het|een) /, "");
export const meant = (names, name) => names.find((n) => n === name) ?? names.find((n) => loose(n) === loose(name));
export const noteMeant = (list, title) => { const t = meant(list.map((n) => n.title), title); return list.find((n) => n.title === t); };

let count = 0;
export function addNote(w, { title, type, sketch = false, qualities = [], statements = [], seededBy = [], ignored = [], body = "" }) {
  checkTitle(w, title, type);
  const id = `n${Date.now().toString(36)}${(count++).toString(36).padStart(3, "0")}${Math.random().toString(36).slice(2, 5)}`; // in the order they were made
  const n = { id, title: title.trim(), type, sketch, qualities, statements, seededBy, ignored, body: body.trim() };
  w.notes.push(n);
  return n;
}

// A title is unique within its dimension. A culture and an organization may share one.
export function checkTitle(w, title, type, except) {
  if (!String(title || "").trim()) throw new Error("Give the note a title.");
  if (notesIn(w, dimensionOf(w, type)).some((n) => n !== except && same(n.title, title.trim()))) throw new Error(`There is already a note called "${title.trim()}".`);
}

export function retitle(w, n, title) {
  checkTitle(w, title, n.type, n);
  n.title = title.trim();
}

// Statements that mention a removed note go with it.
export function removeNote(w, id) {
  if (id === w.now) throw new Error("The explorer needs this period to know what is true now.");
  if (id === w.whole) throw new Error("This is the world as a whole, so it can't be deleted.");
  w.notes = w.notes.filter((n) => n.id !== id);
  for (const n of w.notes) {
    n.statements = n.statements.filter((s) => !mentions(s, id));
    n.seededBy = n.seededBy.filter((x) => x !== id);
  }
  w.overlaps = w.overlaps.filter((o) => !o.ids.includes(id));
}

// Only notes in the same dimension can be one and the same.
export const mergeable = (w, a, b) => a !== b && dimensionOf(w, a.type) === dimensionOf(w, b.type);

// Everything that is known about the second note goes to the first.
export function merge(w, stay, gone) {
  if (!mergeable(w, stay, gone)) throw new Error(`"${stay.title}" and "${gone.title}" are different kinds of things.`);
  const swap = (x) => (x === gone.id ? stay.id : x && typeof x === "object" ? moved(x) : x);
  const moved = (s) => ({ ...s, ...(s.of && { of: swap(s.of) }), to: swap(s.to), about: (s.about || []).map((x) => ({ ...x, to: swap(x.to) })) });
  const all = [stay, gone, ...w.notes.filter((n) => n !== stay && n !== gone)].flatMap((n) => n.statements.splice(0).map((s) => moved({ of: n.id, ...s })));
  const kept = new Set();
  for (const { of, relation, to, words, about } of all) {
    const key = JSON.stringify([of, relation, about]);
    if (relationNamed(w, relation).single && kept.has(key)) continue; // of two places, the first note's one stays
    try { state(w, of, relation, to, { words, about }); kept.add(key); } catch { /* it now says something about itself */ }
  }
  stay.body = [stay.body, gone.body].filter(Boolean).join("\n\n");
  stay.sketch = stay.sketch && gone.sketch;
  for (const list of ["qualities", "ignored", "seededBy"]) stay[list] = [...new Set([...stay[list], ...gone[list]])].filter((x) => x !== stay.id && x !== gone.id);
  for (const n of w.notes) if (n !== stay && n !== gone && n.seededBy.includes(gone.id)) n.seededBy = [...new Set(n.seededBy.map(swap))];
  for (const key of ["now", "whole"]) if (w[key] === gone.id) w[key] = stay.id;
  removeNote(w, gone.id);
}
