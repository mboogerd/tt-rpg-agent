// A world: dimensions divided into partitions, types of notes, and the kept notes.
//
// Partitions, dimensions and types are referred to by name, so that a note reads well as a file.
//   dimension  { name, partitions: [{ name, in }], links: [{ from, says, to }] }
//   type       { name, settles, opens }                opens: the dimension it adds a partition to, or null
//   note       { id, title, type, sketch, opens, links, connections, seededBy, ignored, body }
//                sketch: another note introduced it, and nobody has written it out yet
//                opens: { dimension: partition }        the partition this note describes
//                links: { dimension: [partitions] }     where else it belongs
//                connections: [{ says, to }]            how it is tied to other notes, by title
//
// One dimension is built in: connections. Its partitions are the notes, and its links are their connections.
//   overlap    { ids, why, different }                  two notes that may be the same; different: you said they aren't
export const CONNECTIONS = "connections";

const same = (a, b) => a.toLowerCase() === b.toLowerCase();
const chain = (names, says) => names.slice(1).map((to, i) => ({ from: names[i], says, to }));
const flat = (names) => names.map((name) => ({ name, in: null }));

const TIMES = ["Long ago", "Living memory", "Now"];
const STANDINGS = ["Outcast", "Poor", "Ordinary", "Well-off", "Powerful"];
const TONES = ["Grim", "Eerie", "Tense", "Hopeful", "Playful", "Wondrous"];

export function newWorld(title) {
  return {
    title,
    dimensions: [
      { name: "space", partitions: flat(["The world"]), links: [] },
      { name: "time", partitions: flat(TIMES), links: chain(TIMES, "followed by") },
      { name: "culture", partitions: [], links: [] },
      { name: "race", partitions: [], links: [] },
      { name: "membership", partitions: [], links: [] },
      { name: "standing", partitions: flat(STANDINGS), links: chain(STANDINGS, "one step below") },
      { name: "tone", partitions: flat(TONES), links: [] },
    ],
    types: [
      { name: "person", opens: null, settles: "what they want, what stands in their way, who they are tied to" },
      { name: "location", opens: "space", settles: "what it is for, who is there, what you notice first" },
      { name: "quest", opens: null, settles: "who wants what, what is in the way, what happens if nobody acts" },
      { name: "item", opens: null, settles: "what it does, who has it, why it matters to someone" },
      { name: "organization", opens: "membership", settles: "what it is after, who belongs, how it gets its way" },
      { name: "lore", opens: null, settles: "what is believed or known, by whom, whether it is true" },
      { name: "event", opens: null, settles: "what happened, who was involved, what it changed" },
      { name: "period", opens: "time", settles: "what sets it apart, how it began, how it ended" },
      { name: "culture", opens: "culture", settles: "what its people value, what they do differently, what they disagree on among themselves" },
      { name: "race", opens: "race", settles: "what sets their bodies and lives apart, where they come from, how others see them" },
    ],
    notes: [],
    overlaps: [],
  };
}

// ---- Looking things up ----

export const dimension = (w, name) => (name === CONNECTIONS ? connections(w) : w.dimensions.find((d) => d.name === name));
const connections = (w) => ({
  name: CONNECTIONS, partitions: w.notes.map((n) => ({ name: n.title, in: null })),
  links: w.notes.flatMap((n) => n.connections.map((c) => ({ from: n.title, says: c.says, to: c.to }))),
});
export const type = (w, name) => w.types.find((t) => t.name === name);
export const partition = (d, name) => d.partitions.find((p) => p.name === name);
export const inside = (d, name) => d.partitions.filter((p) => p.in === name);
export const describing = (w, dim, name) => w.notes.find((n) => n.opens[dim] === name);

// Finds a name that is meant to be the same: capitals and a leading article make no difference.
const loose = (name) => String(name || "").trim().toLowerCase().replace(/^(the|an?|de|het|een) /, "");
export const meant = (names, name) => names.find((n) => n === name) ?? names.find((n) => loose(n) === loose(name));

// The note that says what the world as a whole is like: it describes the first, outermost partition of space.
export const premise = (w) => { const d = dimension(w, "space"); return d && describing(w, "space", inside(d, null)[0]?.name); };

// Everything that contains a partition, from the smallest outwards.
export function containers(d, name) {
  const up = partition(d, name)?.in;
  return up ? [up, ...containers(d, up)] : [];
}

// Where a note sits in a dimension: the partition it describes, or else the ones it is linked to.
export const positions = (note, dim) => (dim === CONNECTIONS ? [note.title] : note.opens[dim] ? [note.opens[dim]] : note.links[dim] || []);

// ---- Changing dimensions and types ----

function freshName(list, name, what) {
  name = String(name || "").trim();
  if (!name) throw new Error(`Give the ${what} a name.`);
  if (list.some((x) => same(x.name, name))) throw new Error(`There is already a ${what} called "${name}".`);
  return name;
}

export function addDimension(w, name, partitions = []) {
  const d = { name: freshName([...w.dimensions, { name: CONNECTIONS }], name, "dimension"), partitions: [], links: [] };
  for (const p of partitions) addPartition(d, p);
  w.dimensions.push(d);
  return d;
}

export function removeDimension(w, name) {
  w.dimensions = w.dimensions.filter((d) => d.name !== name);
  for (const t of w.types) if (t.opens === name) t.opens = null;
  for (const n of w.notes) { delete n.opens[name]; delete n.links[name]; }
}

export function renameDimension(w, old, name) {
  const d = dimension(w, old);
  name = freshName([...w.dimensions.filter((x) => x !== d), { name: CONNECTIONS }], name, "dimension");
  d.name = name;
  for (const t of w.types) if (t.opens === old) t.opens = name;
  for (const n of w.notes) for (const part of [n.opens, n.links]) if (name !== old && part[old]) { part[name] = part[old]; delete part[old]; }
}

export function addPartition(d, name, within = null) {
  d.partitions.push({ name: freshName(d.partitions, name, "partition"), in: within });
}

export function movePartition(d, name, within) {
  if (within === name || (within && containers(d, within).includes(name))) throw new Error(`"${name}" can't go inside itself.`);
  partition(d, name).in = within;
}

export function renamePartition(w, d, old, name) {
  name = freshName(d.partitions.filter((p) => p.name !== old), name, "partition");
  for (const p of d.partitions) { if (p.name === old) p.name = name; if (p.in === old) p.in = name; }
  for (const l of d.links) { if (l.from === old) l.from = name; if (l.to === old) l.to = name; }
  for (const n of w.notes) {
    if (n.opens[d.name] === old) n.opens[d.name] = name;
    if (n.links[d.name]) n.links[d.name] = n.links[d.name].map((p) => (p === old ? name : p));
  }
}

// What was inside a removed partition moves up to what contained it.
export function removePartition(w, d, name) {
  const note = describing(w, d.name, name);
  if (note) throw new Error(`The note "${note.title}" describes ${name}. Delete that note first.`);
  const up = partition(d, name).in;
  for (const p of inside(d, name)) p.in = up;
  d.partitions = d.partitions.filter((p) => p.name !== name);
  d.links = d.links.filter((l) => l.from !== name && l.to !== name);
  for (const n of w.notes) unlinkNote(n, d.name, name);
}

export function link(d, from, says, to) {
  says = String(says || "").trim();
  if (!says) throw new Error("Say in a few words how the two are linked.");
  if (!partition(d, from) || !partition(d, to) || from === to) throw new Error("Choose two different partitions.");
  d.links.push({ from, says, to });
}

export function addType(w, name, settles, opens) {
  w.types.push({ name: freshName(w.types, name, "type"), settles: String(settles || "").trim(), opens: opens || null });
}

export function removeType(w, name) {
  if (w.notes.some((n) => n.type === name)) throw new Error(`There are still notes of type "${name}".`);
  w.types = w.types.filter((t) => t.name !== name);
}

// ---- Changing notes ----

export function addNote(w, { title, type, sketch = false, opens = {}, links = {}, connections = [], seededBy = [], ignored = [], body }) {
  checkTitle(w, title);
  const id = `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const note = { id, title: title.trim(), type, sketch, opens, links, connections, seededBy, ignored, body: body.trim() };
  w.notes.push(note);
  return note;
}

export function checkTitle(w, title, except) {
  if (!String(title || "").trim()) throw new Error("Give the note a title.");
  if (w.notes.some((n) => n !== except && same(n.title, title.trim()))) throw new Error(`There is already a note called "${title.trim()}".`);
}

export function linkNote(note, dim, name) {
  const list = (note.links[dim] ||= []);
  if (!list.includes(name)) list.push(name);
}

export function unlinkNote(note, dim, name) {
  if (!note.links[dim]) return;
  note.links[dim] = note.links[dim].filter((p) => p !== name);
  if (!note.links[dim].length) delete note.links[dim];
}

// A new title also goes to the partition that the note opened, and to every note that refers to it.
export function retitle(w, note, title) {
  title = String(title || "").trim();
  checkTitle(w, title, note);
  const old = note.title;
  if (title === old) return;
  for (const [dim, p] of Object.entries(note.opens)) if (p === old) renamePartition(w, dimension(w, dim), old, title);
  note.title = title;
  for (const n of w.notes) {
    for (const c of n.connections) if (c.to === old) c.to = title;
    n.seededBy = n.seededBy.map((t) => (t === old ? title : t));
  }
}

export function connect(w, note, says, to) {
  says = String(says || "").trim();
  if (!says) throw new Error("Say in a few words how the two are connected.");
  if (to === note.title || !w.notes.some((n) => n.title === to)) throw new Error("Choose another note.");
  if (!note.connections.some((c) => c.to === to && same(c.says, says))) note.connections.push({ says, to });
}

export const connected = (a, b) => a.connections.some((c) => c.to === b.title) || b.connections.some((c) => c.to === a.title);

// A partition that only existed because of a sketch goes with it, unless it is used by now.
export function removeNote(w, note) {
  w.notes = w.notes.filter((n) => n !== note);
  for (const n of w.notes) n.connections = n.connections.filter((c) => c.to !== note.title);
  w.overlaps = w.overlaps.filter((o) => !o.ids.includes(note.id));
  if (!note.sketch) return;
  for (const [dim, p] of Object.entries(note.opens)) {
    const d = dimension(w, dim);
    if (p === note.title && !inside(d, p).length && !w.notes.some((n) => n.links[dim]?.includes(p))) removePartition(w, d, p);
  }
}

// Only notes that take the same kind of place can be one and the same.
export const mergeable = (w, a, b) => a !== b && type(w, a.type)?.opens === type(w, b.type)?.opens;

// Everything that is known about the second note goes to the first.
export function merge(w, note, other) {
  if (!mergeable(w, note, other)) throw new Error(`"${note.title}" and "${other.title}" are different kinds of things.`);
  for (const [dim, gone] of Object.entries(other.opens)) {
    if (note.opens[dim] && note.opens[dim] !== gone) mergePartition(w, dimension(w, dim), note.opens[dim], gone);
    else note.opens[dim] = gone;
    delete other.opens[dim];
  }
  for (const [dim, places] of Object.entries(other.links)) for (const p of places) if (note.opens[dim] !== p) linkNote(note, dim, p);
  for (const n of w.notes) for (const c of n.connections) if (c.to === other.title) c.to = note.title;
  for (const c of [...note.connections.splice(0), ...other.connections]) if (c.to !== note.title) connect(w, note, c.says, c.to);
  for (const n of w.notes) if (n !== note && n !== other) for (const c of n.connections.splice(0)) connect(w, n, c.says, c.to);
  note.body = [note.body, other.body].filter(Boolean).join("\n\n");
  note.sketch &&= other.sketch;
  note.seededBy = [...new Set([...note.seededBy, ...other.seededBy])].filter((t) => t !== note.title && t !== other.title);
  note.ignored = [...new Set([...note.ignored, ...other.ignored])];
  removeNote(w, other);
}

function mergePartition(w, d, name, gone) {
  if (containers(d, name).includes(gone)) movePartition(d, name, partition(d, gone).in);
  for (const p of inside(d, gone)) p.in = name;
  for (const l of d.links) { if (l.from === gone) l.from = name; if (l.to === gone) l.to = name; }
  d.links = d.links.filter((l) => l.from !== l.to);
  for (const n of w.notes) if (n.links[d.name]?.includes(gone)) { unlinkNote(n, d.name, gone); if (n.opens[d.name] !== name) linkNote(n, d.name, name); }
  d.partitions = d.partitions.filter((p) => p.name !== gone);
}
