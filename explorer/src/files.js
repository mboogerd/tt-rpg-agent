// A note as a markdown file, and back. In a world notes refer to each other by id, and in files by title.
//
// The values are a small part of YAML: words, [lists] and { key: value }. A statement is a list:
//   [next to, Salt market, {words: a covered bridge}]
//   [believes, [Utrecht, inside, Netherlands, {during: Golden Age}]]     what is believed has its own subject
import { note, relationNamed } from "./world.js";

// ---- Values ----

const plain = /^[\p{L}\p{N}][\p{L}\p{N} _'’.?!-]*$/u;
const write = (x) => {
  if (Array.isArray(x)) return `[${x.map(write).join(", ")}]`;
  if (typeof x === "object") return `{${Object.entries(x).map(([k, v]) => `${write(k)}: ${write(v)}`).join(", ")}}`;
  return plain.test(x) && x === x.trim() ? x : JSON.stringify(x);
};

function read(text) {
  let at = 0;
  const skip = () => { while (text[at] === " ") at++; };
  const many = (end, one) => {
    const all = [];
    for (at++, skip(); text[at] !== end; skip()) { if (at >= text.length) throw new Error(`Missing ${end}`); all.push(one()); skip(); if (text[at] === ",") at++; }
    at++;
    return all;
  };
  const value = () => {
    skip();
    if (text[at] === "[") return many("]", value);
    if (text[at] === "{") return Object.fromEntries(many("}", () => { const key = value(); skip(); at++; return [key, value()]; }));
    const [found] = text.slice(at).match(/^(?:"(?:\\.|[^"\\])*"|[^,:[\]{}]+)/) || [""];
    if (!found) throw new Error("Nothing here");
    at += found.length;
    return found[0] === '"' ? JSON.parse(found) : found.trim();
  };
  return value();
}

// ---- Files ----

export const fileName = (n) => `${n.title.toLowerCase().normalize("NFD").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "note"}.md`;

// A title that several notes share comes with its type: "Vask (culture)".
const refer = (w, id) => { const n = note(w, id); return w.notes.some((x) => x !== n && x.title === n.title) ? `${n.title} (${n.type})` : n.title; };

function pack(w, s) {
  const about = Object.fromEntries((s.about || []).map((x) => [x.relation, refer(w, x.to)]));
  const more = { ...(s.words && { words: s.words }), ...about };
  return [...(s.of ? [refer(w, s.of)] : []), s.relation, typeof s.to === "string" ? refer(w, s.to) : pack(w, s.to), ...(Object.keys(more).length ? [more] : [])];
}

export function toFile(w, n) {
  const list = (name, items) => (items.length ? [`${name}:`, ...items.map((x) => `  - ${write(x)}`)] : []);
  return ["---", `type: ${write(n.type)}`, ...(n.sketch ? ["sketch: yes"] : []),
    ...(n.qualities.length ? [`qualities: ${write(n.qualities)}`] : []),
    ...list("statements", n.statements.map((s) => pack(w, s))),
    ...(n.seededBy.length ? [`seeded by: ${write(n.seededBy.map((id) => refer(w, id)))}`] : []),
    ...list("ignored", n.ignored), "---", `# ${n.title}`, "", n.body, ""].join("\n");
}

// Reads all files of a world together, because they refer to each other. What refers to a note that is gone, is left out.
export function fromFiles(w, files) {
  const raw = files.map(({ id, file }) => {
    const [, head, title, body] = file.match(/^---\n([\s\S]*?)\n---\n# (.*)\n\n?([\s\S]*)$/);
    const values = { statements: [], ignored: [], qualities: [], "seeded by": [] };
    let list;
    for (const line of head.split("\n")) {
      if (line.startsWith("  - ")) { values[list].push(read(line.slice(4))); continue; }
      const [, key, value] = line.match(/^([^:]+):\s*(.*)$/);
      if (value) values[key] = read(value); else list = key;
    }
    return { id, title, body: body.trim(), values };
  });
  w = { ...w, notes: raw.map(({ id, title, body, values }) => ({ id, title, type: values.type, sketch: values.sketch === "yes", qualities: values.qualities, statements: [], seededBy: [], ignored: values.ignored, body })) };

  const find = (title) => {
    const same = w.notes.find((n) => n.title === title);
    if (same) return same.id;
    const [, bare, type] = title.match(/^(.*) \(([^()]*)\)$/) || [];
    return w.notes.find((n) => n.title === bare && n.type === type)?.id;
  };
  const unpack = ([name, to, more = {}], of) => {
    const { words = "", ...about } = more;
    const s = { ...(of && { of }), relation: name, to: typeof to === "string" ? find(to) : unpack(to.slice(1), find(to[0])), words, about: Object.entries(about).map(([relation, x]) => ({ relation, to: find(x) })) };
    if (!s.to || (typeof to !== "string" && !s.to.of) || !relationNamed(w, name) || s.about.some((x) => !x.to)) throw new Error("It refers to something that is gone.");
    return s;
  };
  raw.forEach(({ values }, i) => {
    w.notes[i].seededBy = values["seeded by"].map(find).filter(Boolean);
    for (const s of values.statements) try { w.notes[i].statements.push(unpack(s)); } catch { /* left out */ }
  });
  return w;
}
