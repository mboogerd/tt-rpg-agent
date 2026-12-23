// The page. It shows the state, passes on what you do, and saves. What happens is in src/, starting with drafting.js.
import * as W from "./src/world.js";
import * as D from "./src/drafting.js";
import { describe, gather, placing, placings, readChain, undescribed } from "./src/relations.js";
import { asker, trouble } from "./src/claude.js";
import { filesOf, openStore } from "./src/store.js";
import { fileName, toFile } from "./src/files.js";
import { exampleWorld } from "./src/example.js";

const $ = (id) => document.getElementById(id);
function el(tag, props = {}, ...children) {
  const { data, aria, ...rest } = props;
  const e = Object.assign(document.createElement(tag), rest);
  Object.assign(e.dataset, data);
  for (const [k, v] of Object.entries(aria || {})) e.setAttribute(`aria-${k}`, v);
  e.append(...children.filter((c) => c != null && c !== false));
  return e;
}
const fill = (parent, ...children) => parent.replaceChildren(...children.filter(Boolean));
const button = (text, onclick, props = {}) => el("button", { type: "button", textContent: text, onclick, ...props });
const options = (names, chosen, none) => [...(none ? [el("option", { value: "", textContent: none, selected: !chosen })] : []), ...names.map((n) => el("option", { value: n, textContent: n, selected: n === chosen }))];
const a = (word) => `${/^[aeiou]/i.test(word) ? "an" : "a"} ${word}`;

// ---- State ----

const opening = openStore();
let store, id = null, world = null, saved = new Map();
let draft = null, busy = null, message = "", bad = false, asked = "";
let editing = false, source = "";       // the draft is being edited by hand; where the last clicked sentence came from
let kept = null;                        // the id of the note you just kept
let titles = [];                        // suggested titles for the draft
const picked = new Map();               // answers on their way to Claude, by question
const typed = {};                       // free answers that are not sent yet
const open = new Set(["space", "time"]); // unfolded dimensions

// The draft is only remembered in this browser. Kept notes go to the store.
const memory = {
  save() { try { localStorage.setItem(`explorer-draft-${id}`, JSON.stringify(draft)); } catch { /* the draft is then lost on reload */ } },
  load() { try { return JSON.parse(localStorage.getItem(`explorer-draft-${id}`)); } catch { return null; } },
};

let saving = Promise.resolve();
function save() {
  const [at, copy] = [id, structuredClone(world)];
  saving = saving.then(async () => { const done = await store.save(at, copy, saved); if (at === id) saved = done; })
    .catch(() => { say("This could not be saved. Try again in a moment; your work is still on this page.", true); });
}
function say(text, isBad = false) { message = text; bad = isBad; renderStatus(); }

// ---- Start ----

async function start() {
  $("start").hidden = false; $("desk").hidden = true;
  let last; try { last = localStorage.getItem("explorer-world"); } catch { /* no memory in this browser */ }
  store = await opening;
  if (last && await openWorld(last).catch(() => false)) return;
  await listWorlds();
}

async function listWorlds() {
  try {
    const all = await store.list();
    $("none").hidden = all.length > 0;
    $("none").textContent = "None yet. The example world is a quick way to try things out.";
    $("worlds").replaceChildren(...all.map((w) => el("li", {},
      button(w.title, () => openWorld(w.id), { className: "text" }), el("span", { className: "soft", textContent: `${w.count} ${w.count === 1 ? "note" : "notes"}` }),
      button("Delete", () => confirmBox(`Delete "${w.title}" and all its notes?`, "Delete the world", async () => { await store.remove(w.id); await listWorlds(); }), { className: "text" }))));
  } catch { $("none").hidden = false; $("none").textContent = "Your saved worlds could not be loaded. Reload the page to try again."; }
}

async function createWorld(w) {
  store = await opening;
  const at = `w${Date.now().toString(36)}`;
  await store.save(at, w);
  await openWorld(at);
}

async function openWorld(at) {
  const w = await store.load(at);
  if (!w) return false;
  id = at; world = w; saved = filesOf(w);
  try { localStorage.setItem("explorer-world", at); } catch { /* it then opens on the list */ }
  draft = fitting(memory.load()) || firstDraft();
  kept = null; titles = []; picked.clear();
  message = ""; asked = "";
  $("start").hidden = true; $("desk").hidden = false;
  render();
  return true;
}

const firstDraft = () => D.newDraft(world.types[0].name, W.partition(W.dimension(world, "space") || { partitions: [] }, "The world") ? { space: ["The world"] } : {});

// A draft may point at things that have since been renamed or removed.
function fitting(d) {
  if (!d?.versions?.length) return null;
  if (!W.type(world, d.type)) d.type = world.types[0].name;
  if (d.of && !world.notes.some((n) => n.id === d.of)) return null;
  for (const [name, chosen] of Object.entries(d.selection)) {
    const dim = W.dimension(world, name);
    d.selection[name] = dim ? chosen.filter((p) => W.partition(dim, p)) : [];
    if (!d.selection[name].length) delete d.selection[name];
  }
  return d;
}

// ---- Asking Claude ----

async function work(text, step) {
  if (busy) return false;
  busy = new AbortController();
  const mine = busy;
  asked = ""; titles = [];
  say(text); render();
  let done = false;
  try {
    const target = structuredClone(draft);
    await step(asker(mine.signal, (what, text) => { asked += `${asked ? "\n\n" : ""}=== ${what} ===\n${text}`; }), world, target);
    if (busy !== mine) return false; // stopped, or another world was opened
    draft = target; done = true; source = ""; message = "";
    memory.save();
  } catch (e) { if (busy === mine) say(trouble(e), true); }
  if (busy === mine) { busy = null; render(); }
  return done;
}
const stop = () => { busy?.abort(); busy = null; picked.clear(); say("Stopped."); render(); };

// ---- Rendering ----

// Rebuilds the page from the state, and leaves you in the field where you were typing.
function render() {
  const at = document.activeElement, where = at?.id, caret = [at?.selectionStart, at?.selectionEnd];
  $("title").textContent = world.title;
  renderTabs(); renderLeft(); renderSpot(); renderSheet(); renderSteer(); renderRight(); renderStatus();
  const back = where && $(where);
  if (back && back !== document.activeElement) { back.focus({ preventScroll: true }); if (caret[0] != null) try { back.setSelectionRange(...caret); } catch { /* not a text field */ } }
}

function renderStatus() {
  $("status").textContent = message;
  $("status").className = bad ? "bad" : "";
  $("asked").textContent = asked;
  $("screen").hidden = !asked;
}

function renderTabs() {
  const tab = $("desk").dataset.tab;
  $("tabs").replaceChildren(...[["left", "Dimensions"], ["middle", "Draft"], ["right", "Notes"]].map(([to, text]) =>
    button(text, () => { $("desk").dataset.tab = to; renderTabs(); }, { data: { to }, aria: { pressed: tab === to } })));
}

function renderLeft() {
  $("left").replaceChildren(
    ...world.dimensions.map((d) => {
      const chosen = draft.selection[d.name] || [], fixed = !!ownNote()?.opens[d.name];
      const rows = (within, depth) => W.inside(d, within).flatMap((p) => [
        button(p.name, () => toggle(d.name, p.name), { id: `part-${d.name}-${p.name}`, className: `part${marks(W.describing(world, d.name, p.name))}`, style: `padding-left:${6 + depth * 18}px`, disabled: !!busy || fixed, aria: { pressed: chosen.includes(p.name) || (fixed && ownNote().opens[d.name] === p.name) } }),
        ...rows(p.name, depth + 1)]);
      const box = el("details", { open: open.has(d.name) },
        el("summary", {}, el("span", { className: "name", textContent: d.name }), chosen.length > 0 && el("span", { className: "count", textContent: chosen.length })),
        ...rows(null, 0),
        !d.partitions.length && el("p", { className: "soft", textContent: "Nothing here yet." }),
        button("Change this dimension", () => editDimension(d), { className: "text" }));
      box.ontoggle = () => (box.open ? open.add(d.name) : open.delete(d.name));
      return box;
    }),
    connectionsBox(),
    el("div", { className: "row", style: "margin-top:12px" }, button("New dimension", newDimension), button("Note types", editTypes)));
}

const ownNote = () => world.notes.find((n) => n.id === draft.of);
const marks = (note) => (!note ? "" : note.sketch ? " sketch" : " noted");

// The notes themselves, to put a new note in connection with one of them.
function connectionsBox() {
  const chosen = draft.selection[W.CONNECTIONS] || [];
  const box = el("details", { open: open.has(W.CONNECTIONS) },
    el("summary", {}, el("span", { className: "name", textContent: "connections" }), chosen.length > 0 && el("span", { className: "count", textContent: chosen.length })),
    el("p", { className: "soft", textContent: "Select a note to connect the new one with it." }),
    ...world.notes.filter((n) => n.id !== draft.of).sort((x, y) => x.title.localeCompare(y.title)).map((n) =>
      button(n.title, () => toggle(W.CONNECTIONS, n.title), { id: `part-connections-${n.title}`, className: `part${marks(n)}`, disabled: !!busy, aria: { pressed: chosen.includes(n.title) } })));
  box.ontoggle = () => (box.open ? open.add(W.CONNECTIONS) : open.delete(W.CONNECTIONS));
  return box;
}

function toggle(dim, name) {
  const chosen = draft.selection[dim] || [];
  draft.selection[dim] = chosen.includes(name) ? chosen.filter((p) => p !== name) : [...chosen, name];
  if (!draft.selection[dim].length) delete draft.selection[dim];
  changed();
}
function changed() { memory.save(); render(); }

const PLACES = {
  inside: (c) => `Something new inside ${c[0]}`, beside: (c) => `Something new next to ${c.join(" and ")}`, itself: (c) => `${c[0]} itself`,
};

function renderSpot() {
  const own = ownNote(), words = Object.values(draft.selection).flat();
  const places = placings(world, draft), opens = W.type(world, draft.type).opens, missing = undescribed(world, draft);
  fill($("spot"),
    own && el("p", { className: "soft", textContent: own.sketch ? "Writing out a sketch" : "Going on with a note you kept" }),
    own && el("h2", {}, el("em", { textContent: own.title })),
    !own && el("h2", {}, `${a(draft.type).replace(/^a/, "A")}${words.length ? ", at " : ""}`, ...words.flatMap((w, i) => [i ? " × " : "", el("em", { textContent: w })])),
    el("div", { className: "pick", role: "group", ariaLabel: "Type of note" }, ...world.types.map((t) =>
      button(t.name, () => { draft.type = t.name; changed(); }, { id: `type-${t.name}`, disabled: !!busy || (!!own && t.opens !== opens), aria: { pressed: t.name === draft.type } }))),
    places.length > 0 && places[0] !== "new" && el("div", { className: "pick", role: "group", ariaLabel: "Where it goes" }, ...places.map((p) =>
      button(PLACES[p](draft.selection[opens]), () => { draft.place = p; changed(); }, { id: `place-${p}`, disabled: !!busy, aria: { pressed: p === placing(world, draft) } }))),
    places[0] === "new" && el("p", { className: "soft", textContent: `It becomes a new part of ${opens}. Select something in ${opens} to place it inside or next to that.` }),
    missing && !own && !D.current(draft).title && el("div", { className: "hint" }, `${missing} has no note of its own yet.`, button("Describe it first", () => { draft.place = "itself"; changed(); }, { className: "text", disabled: !!busy })));
}

function renderSheet() {
  const v = D.current(draft), begun = draft.versions.length > 1;
  const parts = [];
  if (!begun) {
    const begin = async (text, step) => { const wish = $("instruction").value.trim(); if (await work(text, (...args) => step(...args, wish))) { $("instruction").value = ""; kept = null; render(); } };
    if (kept && !draft.of) parts.push(...keptNote());
    if (W.premise(world) && world.notes.length === 1) parts.push(el("div", { className: "hint" }, "There is hardly anywhere to start yet.", button("Suggest first places and groups", suggestBeginnings, { id: "beginnings", disabled: !!busy })));
    if (v.text.length) parts.push(el("h2", { textContent: v.title }), ...v.text.map((p) => el("p", { textContent: p.map((s) => s.text).join(" ") })));
    parts.push(el("div", { className: "row" },
      button("Propose", () => begin("Writing a note…", D.propose), { className: "go", id: "propose", disabled: !!busy }),
      button("Inquisitive", () => begin("Thinking of questions…", D.inquire), { className: "go", id: "inquire", disabled: !!busy }),
      draft.of && !v.sketch && button("Find what it introduces", keepDraft, { disabled: !!busy }),
      draft.of && button("Leave it as it is", fresh, { className: "text", disabled: !!busy })),
    el("p", { className: "soft", textContent: "Propose writes the whole note at once. Inquisitive builds it from your answers to its questions." }));
  } else if (editing) parts.push(...editForm(v));
  else {
    parts.push(el("div", { className: "row" },
      button("‹", () => go(-1), { ariaLabel: "Earlier version", disabled: !!busy || draft.at < 2 }),
      el("span", { className: "soft", textContent: `Version ${draft.at} of ${draft.versions.length - 1}` }),
      button("›", () => go(1), { ariaLabel: "Later version", disabled: !!busy || draft.at === draft.versions.length - 1 })));
    if (v.text.length) {
      const kinds = { you: "you", invented: "" };
      parts.push(el("div", { className: "row" }, el("h2", { textContent: v.title }), button("Suggest titles", suggestTitles, { id: "titles", className: "text", disabled: !!busy })),
        titles.length > 0 && el("div", { className: "pick", role: "group", ariaLabel: "Suggested titles" }, ...titles.map((t) =>
          button(t, () => { if (t !== v.title) D.entitle(draft, t); changed(); }, { disabled: !!busy, aria: { pressed: t === v.title } }))),
        ...v.text.map((p) => el("p", {}, ...p.flatMap((s) => [el("span", { className: `s ${kinds[s.from] ?? "carried"}`, textContent: s.text, onclick: () => { source = s.from === "you" ? "Chosen by you." : s.from === "invented" ? "Invented." : `Carried over from ${s.from}.`; render(); } }), " "]))),
        el("p", { className: "soft key" }, ...(source ? [source] : [el("span", { className: "s carried", textContent: "Carried over" }), el("span", { className: "s you", textContent: "Chosen by you" }), "The rest is invented. Click a sentence to see where it came from."])));
    } else parts.push(el("p", { className: "soft", textContent: "The note appears here once you answer a question." }));
    parts.push(el("div", { className: "row" },
      v.text.length > 0 && button("Keep this note", keepDraft, { className: "go", disabled: !!busy }),
      v.questions.length > 0 && button("Propose the rest", () => work("Finishing the note…", D.propose), { disabled: !!busy }),
      !v.questions.length && button("Ask me questions", () => work("Thinking of questions…", D.inquire), { disabled: !!busy }),
      v.text.length > 0 && button("Edit", () => { editing = true; render(); }, { disabled: !!busy }),
      button("Drop", () => confirmBox("Drop this draft and all its versions?", "Drop it", fresh), { className: "text", disabled: !!busy })));
    parts.push(...v.questions.map((q, i) => questionBox(q, i)));
  }
  fill($("sheet"), ...parts);
}

async function suggestTitles() {
  const before = titles;
  let found;
  if (await work("Thinking of titles…", async (ask, w, target) => { found = await D.titles(ask, w, target, before); })) titles = found; else titles = before;
  render();
}

function go(step) { draft.at += step; source = ""; titles = []; changed(); }

function fresh() {
  draft = D.newDraft(draft.type, structuredClone(draft.selection));
  clearDraft();
  changed();
}
function clearDraft() {
  for (const k of Object.keys(typed)) delete typed[k];
  $("instruction").value = ""; editing = false; source = ""; asked = ""; titles = [];
}

function editForm(v) {
  const title = el("input", { type: "text", id: "edit-title", value: v.title, ariaLabel: "Title" });
  const text = el("textarea", { id: "edit-text", rows: 12, value: D.plainText(v.text), ariaLabel: "Text" });
  return [title, text, el("div", { className: "row" },
    button("Done", () => { D.edit(draft, title.value.trim() || v.title, text.value); editing = false; changed(); }, { className: "go" }),
    button("Cancel", () => { editing = false; render(); }))];
}

// While Claude works an answer in, you can answer the other questions. Those go together in the next round.
async function sendAnswer(question, said) {
  if (!said.trim() || picked.has(question) || (busy && !picked.size)) return;
  picked.set(question, said.trim());
  render();
  if (busy) return;
  while (picked.size) {
    const round = [...picked];
    const done = await work("Working your answer in…", (...args) => D.answer(...args, round.map(([question, answer]) => ({ question, answer }))));
    if (!done) { picked.clear(); break; }
    for (const [q] of round) { picked.delete(q); delete typed[q]; }
  }
  render();
}

function questionBox({ question, options }, i) {
  const send = (said) => sendAnswer(question, said);
  const said = picked.get(question), locked = said != null || (!!busy && !picked.size);
  const free = el("input", { type: "text", id: `free-${i}`, value: typed[question] || "", placeholder: "Or answer in your own words", ariaLabel: `Your own answer to: ${question}`, oninput: (e) => { typed[question] = e.target.value; } });
  free.onkeydown = (e) => { if (e.key === "Enter") send(free.value); };
  return el("div", { className: "q" }, el("b", { textContent: question }),
    el("div", { className: "pick" }, ...options.map((o) => button(o, () => send(o), { disabled: locked, aria: { pressed: o === said } }))),
    el("div", { className: "free" }, free, button("Answer", () => send(free.value), { disabled: locked }),
      button("Ignore", () => work("Thinking of another question…", (...args) => D.ignore(...args, question)), { className: "text", disabled: !!busy })));
}

function renderSteer() {
  const v = D.current(draft);
  $("steer").hidden = editing;
  $("instructions").replaceChildren(...v.instructions.map((text, i) => el("span", { className: "chip" }, text,
    button("×", () => { D.change(draft, { instructions: v.instructions.filter((_, j) => j !== i) }); changed(); }, { ariaLabel: `Remove: ${text}`, disabled: !!busy }))));
  $("instruction").placeholder = v.questions.length ? "Steer the note or the questions, such as: ask me about her family, not her trade" : v.text.length ? "Such as: make her older, and say more about the debt" : "Such as: someone who profits from the famine";
  $("tell").disabled = !!busy; $("tell").hidden = draft.versions.length < 2;
  $("steer").querySelector("label").textContent = $("tell").hidden ? "Anything in particular you want?" : "Tell it what you want"; $("stop").hidden = !busy;
}

function renderRight() {
  const found = gather(world, draft), near = new Set(found.map((g) => g.note.id));
  const card = (note, relations) => {
    const out = draft.leftOut.includes(note.id);
    return el("div", { className: `near${out && relations ? " out" : ""}` },
      button(note.title, () => showNote(note), { className: "title" }), el("span", { className: "soft", textContent: ` ${note.type}${note.sketch ? ", sketch" : ""}` }),
      relations && !relations.length && el("p", { className: "soft", textContent: "What the world as a whole is like" }),
      relations && el("ul", {}, ...relations.map((r) => { const [dim, ...rest] = describe(r).split(": "); return el("li", {}, el("b", { textContent: `${dim}: ` }), rest.join(": ")); })),
      relations && button(out ? "Use it again" : "Leave it out", () => { draft.leftOut = out ? draft.leftOut.filter((x) => x !== note.id) : [...draft.leftOut, note.id]; changed(); }, { className: "soft", disabled: !!busy }));
  };
  const others = world.notes.filter((n) => !near.has(n.id)).sort((x, y) => x.title.localeCompare(y.title));
  fill($("right"),
    ...overlapCards(),
    el("h2", { textContent: "Around this spot" }),
    el("p", { className: "soft", textContent: found.length ? "These notes steer the draft, each with its relation to the new note." : "No notes near here yet. The draft then starts from your selection alone." }),
    ...found.map((g) => card(g.note, g.relations)),
    others.length > 0 && el("h2", { textContent: "Other notes", style: "margin-top:28px" }),
    ...others.map((n) => card(n)));
}

// ---- Keeping, and kept notes ----

// A list to untick what you don't want.
const choices = (items, text) => items.map((x) => {
  const tick = el("input", { type: "checkbox", checked: true });
  return { x, tick, row: el("label", { className: "choice" }, tick, el("span", {}, ...text(x))) };
});
const ticked = (list) => list.filter((c) => c.tick.checked).map((c) => c.x);

async function suggestBeginnings() {
  let found;
  if (!await work("Thinking of places and groups to start with…", async (ask, w) => { found = await D.beginnings(ask, w); })) return;
  const rows = choices(found.partitions, (p) => [el("b", { textContent: p.name }), ` ${p.dimension}`, p.in && el("span", { className: "soft", textContent: `In ${p.in}` })].filter(Boolean));
  box(el("h2", { textContent: "Somewhere to start" }), ...rows.map((c) => c.row),
    button("Add these", () => alter((w) => D.begin(w, { partitions: ticked(rows), links: found.links }), () => {
      for (const { x } of rows) open.add(x.dimension);
      $("dialog").close(); render();
    }), { className: "go" }));
}

// The note you just kept, to read it and go on from there.
function keptNote() {
  const note = world.notes.find((n) => n.id === kept);
  if (!note) return [];
  const sketches = world.notes.filter((n) => n.sketch && n.seededBy.includes(note.title));
  return [el("section", { className: "kept" },
    el("h2", { textContent: note.title }), ...note.body.split(/\n\s*\n/).map((p) => el("p", { textContent: p })),
    el("div", { className: "row" },
      ...sketches.map((n) => button(`Write out "${n.title}"`, () => takeUp(n), { disabled: !!busy })),
      button("Connect something new to it", () => { draft.selection[W.CONNECTIONS] = [note.title]; open.add(W.CONNECTIONS); changed(); }, { disabled: !!busy || draft.selection[W.CONNECTIONS]?.includes(note.title) }),
      button("Open it", () => showNote(note), { className: "text" })))];
}

function takeUp(note) {
  const go = () => { $("dialog").close(); draft = D.further(note); clearDraft(); say(""); $("desk").dataset.tab = "middle"; changed(); };
  if (draft.versions.length > 1) confirmBox("Drop the draft you are working on?", "Drop it", go); else go();
}

// First looks for what the note introduces. If there is anything, you choose what comes along.
async function keepDraft() {
  try { W.checkTitle(world, D.current(draft).title, ownNote()); } catch (e) { say(`${e.message} Use Edit to change the title.`, true); return; }
  let found = {};
  const done = await work("Looking for who and what this note introduces…", async (...args) => { found = await D.introductions(...args); });
  if (!done && !bad) return; // stopped
  const title = D.current(draft).title;
  const introduced = choices(found.introduced || [], (x) => [el("b", { textContent: x.name }), ` ${x.type}`, el("span", { className: "soft", textContent: `${x.text}${x.places.length ? ` In ${x.places.map((p) => p.partition).join(", ")}.` : ""}` })]);
  const known = choices(found.known || [], (x) => [`${title}, ${x.connection} `, el("b", { textContent: x.title })]);
  const finish = () => {
    alter((w) => { kept = D.keep(w, draft, { introduced: ticked(introduced), known: ticked(known), overlaps: found.overlaps }).id; }, () => { $("dialog").close(); fresh(); say(`Kept. "${title}" is part of the world.`); });
  };
  if (done && !introduced.length && !known.length) { box(); finish(); return; }
  box(el("h2", { textContent: `Keep "${title}"` }),
    !done && el("p", { textContent: `${message} You can keep the note without this, and look later by drafting it further.` }),
    introduced.length > 0 && el("h3", { textContent: "It introduces" }),
    introduced.length > 0 && el("p", { className: "soft", textContent: "Each becomes a sketch that says only this, until you write it out." }),
    ...introduced.map((c) => c.row),
    known.length > 0 && el("h3", { textContent: "It is connected to" }), ...known.map((c) => c.row),
    button("Keep the note", finish, { className: "go" }));
}

// Two notes that may be the same. You decide.
function overlapCards() {
  const find = (at) => world.notes.find((n) => n.id === at);
  const cards = world.overlaps.filter((o) => !o.different).map((o) => {
    const [one, other] = o.ids.map(find), same = (x) => o.ids.every((at) => x.ids.includes(at));
    return el("div", { className: "near" }, button(one.title, () => showNote(one), { className: "title" }), " and ", button(other.title, () => showNote(other), { className: "title" }),
      el("p", { className: "soft", textContent: o.why }),
      el("div", { className: "row" },
        W.mergeable(world, one, other) && button("Merge them", () => mergeBox(one, other), { className: "small", disabled: !!busy }),
        button("They are different", () => alter((w) => { w.overlaps.find(same).different = true; }), { className: "small", disabled: !!busy })));
  });
  return cards.length ? [el("h2", { textContent: "Perhaps the same" }), ...cards, el("div", { style: "height:28px" })] : [];
}

function mergeBox(one, other) {
  const into = (stay, go) => button(`Keep the name "${stay.title}"`, () => alter((w) => W.merge(w, w.notes.find((n) => n.id === stay.id), w.notes.find((n) => n.id === go.id)), () => showNote(stay)), { className: "go" });
  box(el("h2", { textContent: "Merge these notes" }), el("p", { textContent: "Everything known about both comes together in one note. This can't be undone." }), into(one, other), into(other, one));
}

// Runs a change on the world. If it is not allowed, says why and changes nothing.
function alter(change, then) {
  const next = structuredClone(world);
  try { change(next); } catch (e) { $("error").textContent = e.message; return; }
  world = next; draft = fitting(draft) || firstDraft(); save(); changed(); then?.();
}

function box(...children) {
  $("box").replaceChildren(...children.filter(Boolean), el("p", { id: "error", role: "alert" }), el("div", { className: "row" }, button("Close", () => $("dialog").close())));
  if (!$("dialog").open) $("dialog").showModal();
}
function confirmBox(question, yes, act) {
  box(el("h2", { textContent: question }), button(yes, async () => { $("dialog").close(); await act(); }, { className: "go" }));
}

function showNote({ id: at }) {
  const note = world.notes.find((n) => n.id === at);
  const again = (change) => alter((w) => change(w.notes.find((n) => n.id === at), w), () => showNote(note));
  const file = toFile(note);
  const body = el("textarea", { id: "note-body", rows: 8, value: note.body, ariaLabel: "Text" });
  const title = el("input", { type: "text", id: "note-title", value: note.title, ariaLabel: "Title" });
  const suggested = el("div", { className: "pick", role: "group", ariaLabel: "Suggested titles" });
  let before = [];
  const suggest = button("Suggest titles", async () => {
    suggest.disabled = true; suggest.textContent = "Thinking of titles…"; $("error").textContent = "";
    try {
      const now = D.further({ ...note, body: body.value });
      before = [...before, ...await D.titles(asker(), world, now, before)];
      suggested.replaceChildren(...before.map((t) => button(t, () => { body.value = D.renamed(body.value, title.value, t); title.value = t; })));
    } catch (e) { if (suggest.isConnected) $("error").textContent = trouble(e); }
    suggest.disabled = false; suggest.textContent = "Suggest titles";
  }, { className: "text", disabled: !!busy });
  const free = world.dimensions.filter((d) => !note.opens[d.name]);
  const where = el("select", { id: "note-link", ariaLabel: "Link to" }, el("option", { value: "", textContent: "Link it to…" }), ...free.map((d) => el("optgroup", { label: d.name }, ...d.partitions.filter((p) => !note.links[d.name]?.includes(p.name)).map((p) => el("option", { value: JSON.stringify([d.name, p.name]), textContent: p.name })))));
  where.onchange = () => where.value && again((n) => W.linkNote(n, ...JSON.parse(where.value)));
  const how = el("input", { type: "text", id: "connect-says", placeholder: "How, such as: owes money to", ariaLabel: "How they are connected" });
  const whom = el("select", { id: "connect-to", ariaLabel: "Connect with" }, ...options(world.notes.filter((n) => n !== note).map((n) => n.title).sort()));
  const copied = el("span", { className: "soft" });
  box(el("p", { className: "soft", textContent: `${note.sketch ? "A sketch of" : ""} ${note.sketch ? a(note.type) : a(note.type).replace(/^a/, "A")}${Object.entries(note.opens).map(([d, p]) => `, describing ${p} in ${d}`).join("")}` }),
    title, el("div", { className: "row" }, suggest), suggested, body,
    button(note.sketch ? "Write it out" : "Draft it further", () => takeUp(note), { className: note.sketch ? "go" : "", disabled: !!busy }),
    button("Save changes", () => again((n, w) => { W.retitle(w, n, title.value); n.body = body.value.trim(); }), { className: note.sketch ? "" : "go" }),
    el("h3", { textContent: "Connected to" }),
    el("div", { className: "row" }, ...W.dimension(world, W.CONNECTIONS).links.filter((l) => l.from === note.title || l.to === note.title).map((l) => {
      const mine = l.from === note.title, other = world.notes.find((n) => n.title === (mine ? l.to : l.from));
      return el("span", { className: "chip" }, button(readChain([l]), () => showNote(other)), button("×", () => alter((w) => { const n = w.notes.find((x) => x.title === l.from); n.connections = n.connections.filter((c) => c.to !== l.to || c.says !== l.says); }, () => showNote(note)), { ariaLabel: `Disconnect from ${other.title}` }));
    })),
    world.notes.length > 1 && el("div", { className: "line" }, how, whom, button("Connect", () => again((n, w) => W.connect(w, n, how.value, whom.value)))),
    el("h3", { textContent: "Linked to" }),
    el("div", { className: "row" }, ...Object.entries(note.links).flatMap(([d, ps]) => ps.map((p) => el("span", { className: "chip" }, `${d}: ${p}`, button("×", () => again((n) => W.unlinkNote(n, d, p)), { ariaLabel: `Unlink ${p}` }))))),
    where,
    el("details", {}, el("summary", { textContent: `The file, ${fileName(note)}` }), el("pre", { textContent: file }),
      el("div", { className: "row" }, button("Copy", () => navigator.clipboard.writeText(file).then(() => { copied.textContent = "Copied."; }, () => { copied.textContent = "Copying is blocked here. Select the text instead."; })), copied)),
    button("Delete this note", () => confirmBox(`Delete "${note.title}"?`, "Delete it", () => alter((w) => W.removeNote(w, w.notes.find((n) => n.id === at)))), { className: "text" }));
}

// ---- Dimensions and types ----

function newDimension() {
  const name = el("input", { type: "text", id: "dim-name", placeholder: "Such as: wealth, weather, who owes whom" });
  const parts = el("textarea", { id: "dim-parts", rows: 5 });
  box(el("h2", { textContent: "New dimension" }),
    el("div", {}, el("label", { htmlFor: "dim-name", textContent: "Name" }), name),
    el("div", {}, el("label", { htmlFor: "dim-parts", textContent: "First partitions, one per line" }), parts),
    button("Create it", () => alter((w) => W.addDimension(w, name.value, parts.value.split("\n").map((p) => p.trim()).filter(Boolean)), () => {
      const d = world.dimensions.at(-1); open.add(d.name); render(); editDimension(d);
    }), { className: "go" }));
}

function editDimension({ name }) {
  const d = W.dimension(world, name), names = d.partitions.map((p) => p.name);
  const again = (change, now = name) => alter((w) => change(W.dimension(w, name), w), () => editDimension({ name: now }));
  const title = el("input", { type: "text", id: "dim-title", value: name, ariaLabel: "Name of the dimension" });
  title.onchange = () => again((_, w) => W.renameDimension(w, name, title.value), title.value.trim());
  const added = el("input", { type: "text", id: "part-new", placeholder: "New partition", ariaLabel: "New partition" });
  const within = el("select", { id: "part-in", ariaLabel: "Inside" }, ...options(names, null, "not inside anything"));
  const from = el("select", { id: "link-from", ariaLabel: "From" }, ...options(names)), to = el("select", { id: "link-to", ariaLabel: "To" }, ...options(names, names[1]));
  const says = el("input", { type: "text", id: "link-says", placeholder: "How, such as: a bridge to", ariaLabel: "How they are linked" });
  box(title,
    el("h3", { textContent: "Partitions" }),
    ...names.map((p) => {
      const rename = el("input", { type: "text", value: p, ariaLabel: `Name of ${p}`, onchange: (e) => again((x, w) => W.renamePartition(w, x, p, e.target.value)) });
      const move = el("select", { ariaLabel: `${p} is inside`, onchange: (e) => again((x) => W.movePartition(x, p, e.target.value || null)) }, ...options(names.filter((n) => n !== p), W.partition(d, p).in, "not inside anything"));
      return el("div", { className: "line" }, rename, move, button("×", () => again((x, w) => W.removePartition(w, x, p)), { ariaLabel: `Remove ${p}` }));
    }),
    el("div", { className: "line" }, added, within, button("Add", () => again((x) => W.addPartition(x, added.value, within.value || null)))),
    el("h3", { textContent: "Links" }),
    el("div", { className: "row" }, ...d.links.map((l, i) => el("span", { className: "chip" }, `${l.from}, ${l.says} ${l.to}`, button("×", () => again((x) => { x.links.splice(i, 1); }), { ariaLabel: "Remove this link" })))),
    names.length > 1 && el("div", { className: "line" }, from, to, button("Link", () => again((x) => W.link(x, from.value, says.value, to.value)))),
    names.length > 1 && says,
    button("Remove this dimension", () => confirmBox(`Remove "${name}"? Notes stay, but lose their place in it.`, "Remove it", () => alter((w) => W.removeDimension(w, name))), { className: "text" }));
}

const OWN = "(a new dimension with the same name)";
function editTypes() {
  const again = (change) => alter(change, editTypes);
  const name = el("input", { type: "text", id: "type-name", placeholder: "Such as: ritual", ariaLabel: "Name of the type" });
  const settles = el("textarea", { id: "type-settles", rows: 2, placeholder: "Such as: who performs it, what goes wrong if they don't", ariaLabel: "What a good note of this type settles" });
  const opens = el("select", { id: "type-opens" }, ...options([...world.dimensions.map((d) => d.name), OWN], null, "no dimension"));
  box(el("h2", { textContent: "Note types" }),
    ...world.types.map((t) => {
      const text = el("textarea", { rows: 2, value: t.settles, ariaLabel: `What a ${t.name} settles`, onchange: (e) => again((w) => { W.type(w, t.name).settles = e.target.value.trim(); }) });
      return el("div", {}, el("div", { className: "row" }, el("h3", { className: "name", textContent: t.name }), el("span", { className: "soft", textContent: t.opens ? `adds a partition to ${t.opens}` : "" }), button("×", () => again((w) => W.removeType(w, t.name)), { className: "text", ariaLabel: `Remove ${t.name}`, disabled: world.types.length < 2 })), text);
    }),
    el("h3", { textContent: "A new type" }), name,
    el("div", {}, el("label", { htmlFor: "type-settles", textContent: "What does a good note of this type settle?" }), settles),
    el("div", {}, el("label", { htmlFor: "type-opens", textContent: "Each note adds a partition to" }), opens),
    button("Add it", () => again((w) => {
      const dim = opens.value === OWN ? W.addDimension(w, name.value.trim().toLowerCase()).name : opens.value;
      W.addType(w, name.value.trim().toLowerCase(), settles.value, dim);
    }), { className: "go" }));
}

// ---- What does not get redrawn ----

$("create").onsubmit = (e) => {
  e.preventDefault();
  const w = W.newWorld($("world-name").value.trim() || "A nameless world"), idea = $("world-idea").value.trim();
  if (idea) W.addNote(w, { title: "The world", type: "location", opens: { space: "The world" }, body: idea });
  createWorld(w).catch(() => { $("none").hidden = false; $("none").textContent = "The world could not be saved. Try again."; });
};
$("example").onclick = () => createWorld(exampleWorld()).catch(() => { $("none").hidden = false; $("none").textContent = "The example could not be saved. Try again."; });
$("home").onclick = async () => {
  busy?.abort(); busy = null;
  await saving;
  id = null; world = null;
  try { localStorage.removeItem("explorer-world"); } catch { /* nothing to forget */ }
  $("desk").hidden = true; $("start").hidden = false;
  await listWorlds();
};
$("steer").onsubmit = async (e) => {
  e.preventDefault();
  const text = $("instruction").value.trim();
  if (text && await work("Following your instruction…", (...args) => D.instruct(...args, text))) $("instruction").value = "";
};
$("instruction").onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey && !$("tell").hidden) { e.preventDefault(); $("steer").requestSubmit(); } };
$("stop").onclick = stop;

start().catch(() => { $("none").textContent = "The page could not start. Reload it to try again."; });
