// Worlds from before 23 December 2026 had dimensions divided into partitions, beside the notes. This makes one of the
// present kind out of them: a partition and the note that described it become one note. The old world is left as it is.
import { LOOSE, addNote, addType, checkTitle, dimensionOf, newWorld, note as noteOf, placing, state, type, ways, relationNamed } from "./world.js";

export const isOld = (doc) => !!doc.dimensions;

const DIMENSIONS = { space: "location", time: "period", culture: "culture", race: "race", membership: "organization" };
const QUALITIES = ["standing", "tone"];

// The dimensions you made yourself. For each you choose: its partitions are things in the world, or only qualities.
export const ownDimensions = (old) => old.dimensions.filter((d) => !DIMENSIONS[d.name] && !QUALITIES.includes(d.name) && !old.types.some((t) => t.opens === d.name)).map((d) => d.name);

export function convert(old, files, asTypes = ownDimensions(old)) {
  const w = { ...newWorld(old.title), notes: [], now: null, whole: null };
  const notes = files.map(({ id, file }) => ({ id, ...readOld(file) }));

  // Types, and for each dimension the type of its partitions.
  const kind = { ...DIMENSIONS };
  for (const t of old.types) if (t.opens && !kind[t.opens]) kind[t.opens] = t.name;
  for (const name of asTypes) kind[name] = name;
  const root = (dim) => (dim === "time" ? "time" : kind[dim]);
  for (const t of old.types) {
    if (type(w, t.name)) type(w, t.name).settles = t.settles;
    else addType(w, { name: t.name, settles: t.settles, kindOf: t.opens && kind[t.opens] !== t.name ? root(t.opens) : null, nests: !!t.opens });
  }
  for (const name of asTypes) if (!type(w, name)) addType(w, { name, nests: true });
  for (const d of old.dimensions) if (!kind[d.name]) w.qualities.push(...d.partitions.map((p) => p.name).filter((p) => !w.qualities.includes(p)));

  // Notes: first the ones there were, then a bare one for every partition that nobody had described.
  const at = {};  // dimension and partition → id
  const add = (n) => {
    let title = n.title;
    for (let i = 2; ; i++) try { checkTitle(w, title, n.type); break; } catch { title = `${n.title} ${i}`; }
    return addNote(w, { ...n, title });
  };
  for (const n of notes) {
    const made = add({ ...n, seededBy: [], statements: [], qualities: old.dimensions.filter((d) => !kind[d.name]).flatMap((d) => n.links[d.name] || []) });
    made.id = n.id;
    for (const [dim, p] of Object.entries(n.opens)) at[`${dim}/${p}`] = n.id;
  }
  for (const d of old.dimensions) if (kind[d.name]) for (const p of d.partitions) at[`${d.name}/${p.name}`] ??= add({ title: p.name, type: kind[d.name] }).id;
  w.now = at["time/Now"] || w.notes.find((n) => dimensionOf(w, n.type) === "time")?.id || add({ title: "Now", type: "period" }).id;

  const first = old.dimensions.find((d) => d.name === "space")?.partitions.find((p) => !p.in);
  w.whole = at[`space/${first?.name}`] || add({ title: "The world", type: "location" }).id;

  // Statements: what was inside what, how partitions were linked, where notes belonged, and how they were connected.
  const say = (of, relation, to, words) => { if (of && to && of !== to) try { state(w, of, relation, to, { words }); } catch { state(w, of, LOOSE, to, { words: words || relation }); } };
  const titled = (title) => notes.find((n) => n.title === title)?.id;
  for (const d of old.dimensions) if (kind[d.name]) {
    for (const p of d.partitions) if (p.in) say(at[`${d.name}/${p.name}`], "inside", at[`${d.name}/${p.in}`]);
    for (const l of d.links) say(at[`${d.name}/${l.from}`], root(d.name) === "time" && l.says === "followed by" ? "before" : l.says === "next to" ? "next to" : LOOSE, at[`${d.name}/${l.to}`], ["followed by", "next to"].includes(l.says) ? "" : l.says);
  }
  for (const n of notes) {
    const made = noteOf(w, n.id);
    for (const [dim, places] of Object.entries(n.links)) if (kind[dim]) for (const p of places) {
      const to = at[`${dim}/${p}`], way = to && ways(w, made.type, noteOf(w, to).type).find((x) => !x.reversed && placing(relationNamed(w, x.relation)));
      say(n.id, way?.relation || LOOSE, to, way ? "" : "belongs to");
    }
    for (const c of n.connections) say(n.id, LOOSE, titled(c.to), c.says);
    made.seededBy = n.seededBy.map(titled).filter(Boolean);
  }
  w.overlaps = (old.overlaps || []).filter((o) => o.ids.every((id) => noteOf(w, id)));
  return w;
}

// ---- Reading the old files ----

const unword = (s) => { s = s.trim(); return s.startsWith('"') ? JSON.parse(s) : s; };
const unlist = (s) => [...s.trim().slice(1, -1).matchAll(/\s*("(?:\\.|[^"\\])*"|[^,"]+)/g)].map((m) => unword(m[1])).filter(Boolean);

function readOld(text) {
  const [, head, title, body] = text.match(/^---\n([\s\S]*?)\n---\n# (.*)\n\n?([\s\S]*)$/);
  const n = { title, type: "", sketch: false, opens: {}, links: {}, connections: [], seededBy: [], ignored: [], body: body.trim() };
  let section = "";
  for (const line of head.split("\n")) {
    if (line.startsWith("  - ") && section === "ignored") { n.ignored.push(unword(line.slice(4))); continue; }
    const [, indent, key, value] = line.match(/^(\s*(?:- )?)("(?:\\.|[^"\\])*"|[^:]+):\s*(.*)$/);
    if (!indent) section = key;
    if (key === "type" && !indent) n.type = unword(value);
    else if (key === "sketch" && !indent) n.sketch = value === "yes";
    else if (indent && section === "connected to") n.connections.push({ to: unword(key), says: unword(value) });
    else if (key === "seeded by" && !indent) n.seededBy = unlist(value);
    else if (indent && section === "opens") n.opens[unword(key)] = unword(value);
    else if (indent && section === "links") n.links[unword(key)] = value.startsWith("[") ? unlist(value) : [unword(value)];
  }
  return n;
}
