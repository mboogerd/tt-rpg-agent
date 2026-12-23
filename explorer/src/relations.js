// How a kept note relates to the spot a new note will take, and which notes are gathered for it.
import { LOOSE, container, containers, dimensionOf, dimensions, facts, note, nesting, placing, positions, premise, relationNamed, state, ways } from "./world.js";

const STEPS = 2;  // notes further away than this are not gathered
const MOST = 30;  // more notes than this do not help, and make the question to Claude slow

// ---- The spot of a draft ----

// How the new note relates to each selected note: as you chose, or else the first relation that says where it belongs.
export function choices(w, draft) {
  const used = [];
  return draft.selection.map(({ id, as }) => {
    const all = ways(w, draft.type, note(w, id).type);
    const places = all.find((x) => { const r = relationNamed(w, x.relation); return !x.reversed && placing(r) && !(r.single && used.includes(r.name)); });
    const way = all.find((x) => x.name === as) || places || all.find((x) => x.name === LOOSE);
    used.push(way.relation);
    return { id, as: way.name, ways: all.map((x) => x.name) };
  });
}

// The moment the draft is about: the first period or event you selected, or else now.
export const moment = (w, draft) => draft.selection.find(({ id }) => dimensionOf(w, note(w, id).type) === "time")?.id || w.now;

// Gives the note its place. Next to something, it is also inside what surrounds that, unless you said where it is.
export function settle(w, draft, id) {
  const chosen = choices(w, draft), beside = chosen.find((c) => c.as === "next to");
  for (const c of chosen) state(w, id, c.as, c.id);
  const around = beside && container(w, beside.id);
  if (around && !container(w, id)) state(w, id, "inside", around);
}

// A copy of the world in which the new note already has its place, so that everything can be worked out from there.
export function spot(w, draft) {
  const copy = structuredClone(w), id = draft.of || "new";
  if (!draft.of) copy.notes.push({ id, title: `the new ${draft.type}`, type: draft.type, sketch: false, qualities: [], statements: [], seededBy: [], ignored: [], body: "" });
  settle(copy, draft, id);
  return { w: copy, id, when: moment(w, draft) };
}

// Something larger that you selected, with nothing written about it yet. It is worth describing before what is in it.
export const undescribed = (w, draft) => choices(w, draft).filter((c) => w.relations.some((r) => r.name === c.as && placing(r))).map((c) => note(w, c.id)).find((n) => !n.body) || null;

// ---- Between two notes ----

// In one dimension exactly one of these holds. Apart comes with the chain between them.
export function relation(w, from, to, when = w.now) {
  if (from === to) return { is: "same" };
  const [around, about] = [containers(w, from, when), containers(w, to, when)];
  if (about.includes(from)) return { is: "above" };
  if (around.includes(to)) return { is: "below" };
  return { is: "apart", shared: around.find((c) => about.includes(c)) || null, steps: shortestChain(w, from, to, when) };
}

// The statements that lead from one note to another. What is said of something larger also counts for what is inside it.
// Belonging to the same place or period is no step, or everything would be two steps from everything else.
export function shortestChain(w, from, to, when = w.now) {
  const links = facts(w, when).filter((s) => !placing(relationNamed(w, s.relation)));
  const only = (a, b) => [a, ...containers(w, a, when).filter((c) => !containers(w, b, when).includes(c))];
  const goals = only(to, from), seen = new Set(only(from, to));
  let reached = [...seen].map((at) => ({ at, steps: [] }));
  while (reached.length) {
    const next = [];
    for (const { at, steps } of reached) {
      if (goals.includes(at)) return steps;
      for (const s of links) {
        const other = s.of === at ? s.to : s.to === at ? s.of : null;
        if (!other || seen.has(other)) continue;
        seen.add(other);
        next.push({ at: other, steps: [...steps, s] });
      }
    }
    reached = next;
  }
  return null;
}

// ---- In words ----

const name = (w, id) => note(w, id).title;
const predicate = (w, s) => (s.words && s.relation === LOOSE ? `${s.words} ${name(w, s.to)}` : `${s.relation} ${name(w, s.to)}${s.words ? ` (${s.words})` : ""}`);

// "Harbour quarter, next to Salt market, next to Old Town". Every statement is read in the direction it was made.
export function readChain(w, steps) {
  const forward = steps.length > 1 && steps[0].of === steps[1].to ? [...steps].reverse() : steps;
  return forward.reduce((text, s, i) => (i && forward[i - 1].to === s.of ? `${text}, ${predicate(w, s)}` : `${text}${i ? "; " : ""}${name(w, s.of)}, ${predicate(w, s)}`), "");
}

// One statement as a sentence, also when it is about another: Anna believes [Vessen, inside The Duchy, during The Regency].
export function sentence(w, s) {
  const inner = typeof s.to === "string" ? `, ${predicate(w, s)}` : ` ${s.relation} [${sentence(w, s.to)}]${s.words ? ` (${s.words})` : ""}`;
  return `${name(w, s.of)}${inner}${(s.about || []).map((x) => `, ${x.relation} ${name(w, x.to)}`).join("")}`;
}

export function describe(w, r) {
  const [from, to] = [name(w, r.from), name(w, r.to)], where = `${r.dimension}: `;
  if (r.is === "same") return `${where}same (${from})`;
  if (r.is === "above") return `${where}above (${from} contains ${to})`;
  if (r.is === "below") return `${where}below (${from} is inside ${to})`;
  if (r.is === "tied") return `tied: ${readChain(w, r.steps)}`;
  return `${where}apart (${r.steps ? readChain(w, r.steps) : `${from} and ${to}, no known link`}${r.shared ? `; both in ${name(w, r.shared)}` : ""})`;
}

// Where a note belongs at a moment, from near to far: "in Vessen, inside The world".
export function whereabouts(w, id, when = w.now) {
  return facts(w, when).filter((s) => s.of === id && placing(relationNamed(w, s.relation)))
    .filter((s) => !nesting(relationNamed(w, s.relation)) || s.to === container(w, id, when))
    .map((s) => ({ to: s.to, text: [predicate(w, s), ...containers(w, s.to, when).map((c) => `inside ${name(w, c)}`)].join(", ") }));
}

// ---- Gathering ----

function close(w, r, when) {
  if (r.is !== "apart") return true;
  const up = container(w, r.from, when);
  return (r.steps && r.steps.length <= STEPS) || (!!up && up === container(w, r.to, when));
}

// Every written note that is near the spot in at least one dimension, or tied to it, with all its relations to the spot.
// What the world as a whole is like always comes along, whatever you selected.
export function gather(w, draft) {
  const { w: at, id, when } = spot(w, draft), whole = premise(w);
  const places = dimensions(w).map((d) => ({ dimension: d, to: positions(at, id, d, when) })).filter((p) => p.to.length);
  const found = w.notes.filter((n) => n.id !== draft.of && n.body).map((n) => {
    const relations = places.flatMap(({ dimension, to }) => positions(at, n.id, dimension, when).flatMap((from) => to.map((x) => {
      const r = { dimension, from, to: x, ...relation(at, from, x, when) };
      return { ...r, close: close(at, r, when) };
    }))).filter((r) => r.close || !(r.from === n.id && r.to === id)); // two notes of a kind that have nothing to do with each other
    if (dimensionOf(w, n.type) !== dimensionOf(w, draft.type)) {
      const steps = shortestChain(at, n.id, id, when);
      if (steps?.length && steps.length <= STEPS) relations.push({ is: "tied", from: n.id, to: id, steps, close: true });
    }
    return { note: n, relations, near: relations.filter((r) => r.close).length };
  }).filter((g) => g.near).sort((a, b) => b.near - a.near).slice(0, MOST);
  if (whole && whole.id !== draft.of && !found.some((g) => g.note === whole)) found.push({ note: whole, relations: [], near: 0 });
  return found;
}
