// A note as a markdown file, and back.

const plain = /^[\p{L}\p{N}][\p{L}\p{N} _'’.?!-]*$/u;
const word = (s) => (plain.test(s) ? s : JSON.stringify(s));
const list = (items) => `[${items.map(word).join(", ")}]`;
const unword = (s) => { s = s.trim(); return s.startsWith('"') ? JSON.parse(s) : s; };
const unlist = (s) => [...s.trim().slice(1, -1).matchAll(/\s*("(?:\\.|[^"\\])*"|[^,"]+)/g)].map((m) => unword(m[1])).filter(Boolean);

export const fileName = (note) => `${note.title.toLowerCase().normalize("NFD").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "note"}.md`;

export function toFile(note) {
  const lines = ["---", `type: ${word(note.type)}`];
  if (note.sketch) lines.push("sketch: yes");
  if (Object.keys(note.opens).length) lines.push("opens:", ...Object.entries(note.opens).map(([d, p]) => `  ${word(d)}: ${word(p)}`));
  if (Object.keys(note.links).length) lines.push("links:", ...Object.entries(note.links).map(([d, p]) => `  ${word(d)}: ${p.length === 1 ? word(p[0]) : list(p)}`));
  if (note.connections.length) lines.push("connected to:", ...note.connections.map((c) => `  - ${word(c.to)}: ${word(c.says)}`));
  if (note.seededBy.length) lines.push(`seeded by: ${list(note.seededBy)}`);
  if (note.ignored.length) lines.push("ignored:", ...note.ignored.map((q) => `  - ${word(q)}`));
  return [...lines, "---", `# ${note.title}`, "", note.body, ""].join("\n");
}

export function fromFile(id, text) {
  const [, head, title, body] = text.match(/^---\n([\s\S]*?)\n---\n# (.*)\n\n?([\s\S]*)$/);
  const note = { id, title, type: "", sketch: false, opens: {}, links: {}, connections: [], seededBy: [], ignored: [], body: body.trim() };
  let section = "";
  for (const line of head.split("\n")) {
    if (line.startsWith("  - ") && section === "ignored") { note.ignored.push(unword(line.slice(4))); continue; }
    const [, indent, key, value] = line.match(/^(\s*(?:- )?)("(?:\\.|[^"\\])*"|[^:]+):\s*(.*)$/);
    if (!indent) section = key;
    if (key === "type" && !indent) note.type = unword(value);
    else if (key === "sketch" && !indent) note.sketch = value === "yes";
    else if (indent && section === "connected to") note.connections.push({ to: unword(key), says: unword(value) });
    else if (key === "seeded by" && !indent) note.seededBy = unlist(value);
    else if (indent && section === "opens") note.opens[unword(key)] = unword(value);
    else if (indent && section === "links") note.links[unword(key)] = value.startsWith("[") ? unlist(value) : [unword(value)];
  }
  return note;
}
