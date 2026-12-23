// How a kept note relates to the spot a new note will take, and which notes are gathered for it.
import { CONNECTIONS, premise, containers, dimension, partition, positions, addPartition, link, type } from "./world.js";

const STEPS = 2;  // notes further away than this are not gathered
const MOST = 30;  // more notes than this do not help, and make the question to Claude slow

// Between two partitions of one dimension exactly one of these holds. Apart comes with the links between them.
export function relation(d, from, to) {
  if (from === to) return { is: "same" };
  if (containers(d, to).includes(from)) return { is: "above" };
  if (containers(d, from).includes(to)) return { is: "below" };
  const shared = containers(d, from).find((c) => containers(d, to).includes(c)) || null;
  return { is: "apart", shared, steps: shortestChain(d, from, to) };
}

// The links from one partition to another. A link of a larger partition also counts for what is inside it.
function shortestChain(d, from, to) {
  const only = (a, b) => [a, ...containers(d, a).filter((c) => !containers(d, b).includes(c))];
  const goals = only(to, from);
  const seen = new Set(only(from, to));
  let reached = [...seen].map((at) => ({ at, steps: [] }));
  while (reached.length) {
    const next = [];
    for (const { at, steps } of reached) {
      if (goals.includes(at)) return steps;
      for (const l of d.links) {
        const other = l.from === at ? l.to : l.to === at ? l.from : null;
        if (!other || seen.has(other)) continue;
        seen.add(other);
        next.push({ at: other, steps: [...steps, l] });
      }
    }
    reached = next;
  }
  return null;
}

// "Harbour, a bridge to Market, a road to Old Town". Every link is read in the direction it was made.
export function readChain(steps) {
  const forward = steps.length > 1 && steps[0].from === steps[1].to ? [...steps].reverse() : steps;
  return forward.reduce((text, l, i) => {
    if (i && forward[i - 1].to === l.from) return `${text}, ${l.says} ${l.to}`;
    return `${text}${i ? "; " : ""}${l.from}, ${l.says} ${l.to}`;
  }, "");
}

export function describe(r) {
  const where = `${r.dimension}: `;
  if (r.is === "same") return `${where}same (${r.from})`;
  if (r.is === "above") return `${where}above (${r.from} contains ${r.to})`;
  if (r.is === "below") return `${where}below (${r.from} is inside ${r.to})`;
  const how = r.steps ? readChain(r.steps) : `${r.from} and ${r.to}, no known link`;
  return `${where}apart (${how}${r.shared ? `; both in ${r.shared}` : ""})`;
}

// ---- The spot of a draft ----

// The ways a note of this type can take its place in the dimension that it opens a partition in.
export function placings(w, draft) {
  const opens = type(w, draft.type)?.opens;
  if (!opens || draft.of) return [];
  const chosen = draft.selection[opens] || [];
  if (!chosen.length) return ["new"];
  if (chosen.length > 1) return ["beside"];
  const described = w.notes.some((n) => n.opens[opens] === chosen[0]);
  return described ? ["inside", "beside"] : ["inside", "beside", "itself"];
}
export const placing = (w, draft) => { const p = placings(w, draft); return p.includes(draft.place) ? draft.place : p[0]; };

// A larger partition that nobody has described yet. It is worth describing before what is inside it.
export function undescribed(w, draft) {
  const opens = type(w, draft.type)?.opens;
  const [around] = (placing(w, draft) === "inside" && draft.selection[opens]) || [];
  return around && !w.notes.some((n) => n.opens[opens] === around) ? around : null;
}

// The dimensions of the selection, each with the partitions the note sits in.
// A new note that opens a partition sits in that new partition, so it is added here, on a copy.
// The same goes for the connections with other notes. A note that is drafted further already has its places.
export function spot(w, draft, name = `the new ${draft.type}`) {
  const opens = type(w, draft.type)?.opens;
  const place = placing(w, draft);
  const own = w.notes.find((n) => n.id === draft.of);
  const parts = Object.entries(draft.selection).filter(([dim, chosen]) => chosen.length && dim !== CONNECTIONS && !own?.opens[dim])
    .map(([dim, chosen]) => ({ dimension: structuredClone(dimension(w, dim)), at: chosen }));

  const others = draft.selection[CONNECTIONS] || [];
  if (own || others.length) {
    const d = dimension(w, CONNECTIONS), at = own ? own.title : name;
    if (!own) addPartition(d, at);
    for (const o of others) link(d, at, "connected to", o);
    parts.push({ dimension: d, at: [at] });
  }
  if (own) return [...Object.entries(own.opens).map(([dim, p]) => ({ dimension: dimension(w, dim), at: [p] })), ...parts];
  if (!opens || place === "itself") return parts;

  const chosen = draft.selection[opens] || [];
  const d = structuredClone(dimension(w, opens));
  addPartition(d, name, place === "inside" ? chosen[0] : place === "beside" ? around(d, chosen) : null);
  if (place === "beside") for (const c of chosen) link(d, name, "next to", c);
  return [{ dimension: d, at: [name], opens: true }, ...parts.filter((p) => p.dimension.name !== opens)];
}

// The smallest partition that holds all of these.
const around = (d, names) => containers(d, names[0]).find((c) => names.every((n) => containers(d, n).includes(c))) || null;

// ---- Gathering ----

function close(d, r) {
  if (r.is !== "apart") return true;
  const container = partition(d, r.from).in;
  return (r.steps && r.steps.length <= STEPS) || (!!container && container === partition(d, r.to).in);
}

// Every kept note that is near the spot in at least one dimension, with all its relations to the spot.
// What the world as a whole is like always comes along, also when the spot says nothing about space.
export function gather(w, draft) {
  const parts = spot(w, draft), whole = premise(w);
  const found = w.notes.filter((note) => note.id !== draft.of)
    .map((note) => {
      const relations = parts.flatMap(({ dimension: d, at }) => positions(note, d.name).flatMap((from) => at.map((to) => {
        const r = { dimension: d.name, from, to, ...relation(d, from, to) };
        return { ...r, close: close(d, r) };
      }))).filter((r) => r.dimension !== CONNECTIONS || r.close); // that two notes are not connected says nothing
      return { note, relations, near: relations.filter((r) => r.close).length };
    })
    .filter((g) => g.near)
    .sort((a, b) => b.near - a.near)
    .slice(0, MOST);
  if (whole && whole.id !== draft.of && !found.some((g) => g.note === whole)) found.push({ note: whole, relations: [], near: 0 });
  return found;
}
