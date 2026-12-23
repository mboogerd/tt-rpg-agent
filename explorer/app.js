// The page. It shows the state, passes on what you do, and saves. What happens is in src/, starting with drafting.js.
import * as W from "./src/world.js";
import * as D from "./src/drafting.js";
import { choices, describe, gather, moment, sentence, spot, undescribed } from "./src/relations.js";
import { convert, isOld, ownDimensions } from "./src/convert.js";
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
const open = new Set(["location", "time"]); // unfolded dimensions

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
  tell("Looking for saved worlds…");
  try {
    const all = await store.list();
    const current = all.filter((w) => !isOld(w)), old = all.filter(isOld);
    $("none").hidden = all.length > 0;
    $("none").textContent = "None yet. The example world is a quick way to try things out.";
    const row = (w, open) => el("li", {},
      button(w.title, open, { className: "text" }), el("span", { className: "soft", textContent: `${w.count} ${w.count === 1 ? "note" : "notes"}` }),
      button("Delete", () => confirmBox(`Delete "${w.title}" and all its notes?`, "Delete the world", async () => { await store.remove(w.id); await listWorlds(); }), { className: "text" }));
    $("worlds").replaceChildren(...current.map((w) => row(w, () => whileOpening(w.title, () => openWorld(w.id)))));
    $("older").hidden = !old.length;
    $("old").replaceChildren(...old.map((w) => row(w, () => whileOpening(w.title, () => openOld(w.id, current)))));
  } catch { $("none").hidden = false; $("none").textContent = "Your saved worlds could not be loaded. Reload the page to try again."; }
}

async function createWorld(w, at = `w${Date.now().toString(36)}`, before = [], progress) {
  store = await opening;
  await store.save(at, w, new Map(before.map((n) => [n.id, n.file])), progress);
  await openWorld(at);
}

// Opening takes a moment, and can fail. Either way the list says so.
const tell = (text) => { $("none").hidden = !text; $("none").textContent = text; };
async function whileOpening(title, step) {
  if ($("start").inert) return;
  $("start").inert = true;
  tell(`Opening "${title}"…`);
  try { if ((await step()) === false) throw new Error("it is no longer there"); tell(""); }
  catch (e) { tell(`"${title}" could not be opened (${e?.code || e?.message || "unknown reason"}). Nothing was lost. Try again in a moment.`); }
  finally { $("start").inert = false; }
}

// A world from before the present model is converted into a new one. The old one stays until you delete it.
async function openOld(at, current) {
  const done = current.find((w) => w.from === at);
  if (done) return openWorld(done.id);
  const [old, files] = await store.old(at), own = ownDimensions(old);
  // The new version always gets the same id, so that a conversion that was cut short is finished by opening it again.
  const next = `${at}-new`, [, before] = await store.old(next);
  const go = (asTypes) => createWorld({ ...convert(old, files, asTypes), from: at }, next, before, (done, all) => tell(`Converting "${old.title}": ${done} of ${all} notes saved…`));
  if (!own.length) return go([]);
  const rows = tickList(own, (name) => [el("b", { textContent: name }), el("span", { className: "soft", textContent: old.dimensions.find((d) => d.name === name).partitions.map((p) => p.name).join(", ") })]);
  box(el("h2", { textContent: "Your own dimensions" }), el("p", { textContent: "Tick those whose parts are things in the world, which you could write about. The others become qualities: words that a note can have." }),
    ...rows.map((c) => c.row), button("Convert this world", async () => { $("dialog").close(); await whileOpening(old.title, () => go(ticked(rows))); }, { className: "go" }));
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

const writable = () => world.types.filter((t) => !t.abstract);
const firstDraft = () => D.newDraft(writable()[0].name, [world.whole]);

// A draft may point at things that have since been renamed or removed.
function fitting(d) {
  if (!d?.versions?.length) return null;
  if (!writable().some((t) => t.name === d.type)) d.type = writable()[0].name;
  if (d.of && !W.note(world, d.of)) return null;
  d.selection = d.selection.filter(({ id }) => W.note(world, id) && id !== d.of);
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
  $("tabs").replaceChildren(...[["left", "World"], ["middle", "Draft"], ["right", "Notes"]].map(([to, text]) =>
    button(text, () => { $("desk").dataset.tab = to; renderTabs(); }, { data: { to }, aria: { pressed: tab === to } })));
}

function renderLeft() {
  const when = moment(world, draft), chosen = draft.selection.map((c) => c.id);
  $("left").replaceChildren(
    ...(when !== world.now ? [el("p", { className: "soft", textContent: `Shown as it was at the time of ${W.note(world, when).title}.` })] : []),
    ...W.dimensions(world).map((dimension) => {
      const notes = W.notesIn(world, dimension), up = new Map(notes.map((n) => [n.id, W.container(world, n.id, when)]));
      const rows = (within, depth) => notes.filter((n) => up.get(n.id) === within).flatMap((n) => [
        button(n.title, () => toggle(n.id), { id: `part-${n.id}`, className: `part${n.sketch ? " sketch" : n.body ? " noted" : ""}`, style: `padding-left:${6 + depth * 18}px`, disabled: !!busy || n.id === draft.of, aria: { pressed: chosen.includes(n.id) || n.id === draft.of } }),
        ...rows(n.id, depth + 1)]);
      const count = notes.filter((n) => chosen.includes(n.id)).length;
      return fold(dimension, count, ...rows(null, 0), !notes.length && el("p", { className: "soft", textContent: "Nothing here yet." }), button("Add a name", () => addName(dimension), { className: "text" }));
    }),
    fold("qualities", draft.qualities.length, ...world.qualities.map((q) => button(q, () => { draft.qualities = draft.qualities.includes(q) ? draft.qualities.filter((x) => x !== q) : [...draft.qualities, q]; changed(); },
      { className: "part", disabled: !!busy, aria: { pressed: draft.qualities.includes(q) } })), button("Change the qualities", editQualities, { className: "text" })),
    el("div", { className: "row", style: "margin-top:12px" }, button("Types", editTypes), button("Relations", editRelations)));
}

function fold(name, count, ...children) {
  const box = el("details", { open: open.has(name) },
    el("summary", {}, el("span", { className: "name", textContent: name }), count > 0 && el("span", { className: "count", textContent: count })), ...children);
  box.ontoggle = () => (box.open ? open.add(name) : open.delete(name));
  return box;
}

const ownNote = () => W.note(world, draft.of);

function toggle(id) {
  draft.selection = draft.selection.some((c) => c.id === id) ? draft.selection.filter((c) => c.id !== id) : [...draft.selection, { id, as: null }];
  changed();
}
function changed() { memory.save(); render(); }

function renderSpot() {
  const own = ownNote(), chosen = choices(world, draft), missing = undescribed(world, draft);
  fill($("spot"),
    own && el("p", { className: "soft", textContent: own.sketch ? "Writing out a sketch" : own.body ? "Going on with a note you kept" : "Writing about a name that is there" }),
    own ? el("h2", {}, el("em", { textContent: own.title })) : el("h2", {}, a(draft.type).replace(/^a/, "A"), ...chosen.flatMap((c, i) => [i ? " × " : ", ", `${c.as} `, el("em", { textContent: W.note(world, c.id).title })])),
    el("div", { className: "pick", role: "group", ariaLabel: "Type of note" }, ...writable().map((t) =>
      button(t.name, () => { draft.type = t.name; for (const c of draft.selection) c.as = null; changed(); }, { id: `type-${t.name}`, disabled: !!busy || (!!own && W.dimensionOf(world, own.type) !== W.dimensionOf(world, t.name)), aria: { pressed: t.name === draft.type } }))),
    chosen.length > 0 && el("div", { className: "chosen" }, ...chosen.map((c, i) => {
      const title = W.note(world, c.id).title;
      return el("div", {}, el("select", { id: `as-${c.id}`, ariaLabel: `How it relates to ${title}`, disabled: !!busy, onchange: (e) => { draft.selection[i].as = e.target.value; changed(); } }, ...options(c.ways, c.as)),
        el("span", { textContent: title }), button("×", () => toggle(c.id), { ariaLabel: `Take ${title} out`, disabled: !!busy }));
    })),
    missing && !own && !D.current(draft).title && el("div", { className: "hint" }, `Nothing is written about ${missing.title} yet.`, button("Write that first", () => takeUp(missing), { className: "text", disabled: !!busy })));
}

function renderSheet() {
  const v = D.current(draft), begun = draft.versions.length > 1;
  const parts = [];
  if (!begun) {
    const begin = async (text, step) => { const wish = $("instruction").value.trim(); if (await work(text, (...args) => step(...args, wish))) { $("instruction").value = ""; kept = null; render(); } };
    if (kept && !draft.of) parts.push(...keptNote());
    if (W.premise(world) && world.notes.filter((n) => n.body).length === 1 && W.notesIn(world, "location").length === 1) parts.push(el("div", { className: "hint" }, "There is hardly anywhere to start yet.", button("Suggest first places and groups", suggestBeginnings, { id: "beginnings", disabled: !!busy })));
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
  draft = { ...D.newDraft(draft.type), selection: structuredClone(draft.selection), qualities: draft.qualities };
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
  const found = gather(world, draft), { w: at } = spot(world, draft), near = new Set(found.map((g) => g.note.id));
  const card = (note, relations) => {
    const out = draft.leftOut.includes(note.id);
    return el("div", { className: `near${out && relations ? " out" : ""}` },
      button(note.title, () => showNote(note), { className: "title" }), el("span", { className: "soft", textContent: ` ${note.type}${note.sketch ? ", sketch" : ""}` }),
      relations && !relations.length && el("p", { className: "soft", textContent: "What the world as a whole is like" }),
      relations && el("ul", {}, ...relations.map((r) => { const [dim, ...rest] = describe(at, r).split(": "); return el("li", {}, el("b", { textContent: `${dim}: ` }), rest.join(": ")); })),
      relations && button(out ? "Use it again" : "Leave it out", () => { draft.leftOut = out ? draft.leftOut.filter((x) => x !== note.id) : [...draft.leftOut, note.id]; changed(); }, { className: "soft", disabled: !!busy }));
  };
  const others = world.notes.filter((n) => n.body && !near.has(n.id)).sort((x, y) => x.title.localeCompare(y.title));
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
const tickList = (items, text) => items.map((x) => {
  const tick = el("input", { type: "checkbox", checked: true });
  return { x, tick, row: el("label", { className: "choice" }, tick, el("span", {}, ...text(x))) };
});
const ticked = (list) => list.filter((c) => c.tick.checked).map((c) => c.x);

async function suggestBeginnings() {
  let found;
  if (!await work("Thinking of places and groups to start with…", async (ask, w) => { found = await D.beginnings(ask, w); })) return;
  const rows = tickList(found.names, (x) => [el("b", { textContent: x.name }), ` ${x.type}`, x.inside && el("span", { className: "soft", textContent: `Inside ${x.inside}` })].filter(Boolean));
  box(el("h2", { textContent: "Somewhere to start" }), ...rows.map((c) => c.row),
    button("Add these", () => alter((w) => D.begin(w, { names: ticked(rows), statements: found.statements }), () => {
      for (const { x } of rows) open.add(W.dimensionOf(world, x.type));
      $("dialog").close(); render();
    }), { className: "go" }));
}

// The note you just kept, to read it and go on from there.
function keptNote() {
  const note = W.note(world, kept);
  if (!note) return [];
  const sketches = world.notes.filter((n) => n.sketch && n.seededBy.includes(note.id));
  return [el("section", { className: "kept" },
    el("h2", { textContent: note.title }), ...note.body.split(/\n\s*\n/).map((p) => el("p", { textContent: p })),
    el("div", { className: "row" },
      ...sketches.map((n) => button(`Write out "${n.title}"`, () => takeUp(n), { disabled: !!busy })),
      button("Start something new from it", () => { draft.selection = [{ id: note.id, as: null }]; changed(); }, { disabled: !!busy || (draft.selection.length === 1 && draft.selection[0].id === note.id) }),
      button("Open it", () => showNote(note), { className: "text" })))];
}

function takeUp(note) {
  const go = () => { $("dialog").close(); draft = D.further(world, note); clearDraft(); say(""); $("desk").dataset.tab = "middle"; changed(); };
  if (draft.versions.length > 1) confirmBox("Drop the draft you are working on?", "Drop it", go); else go();
}

// First looks for what the note introduces. If there is anything, you choose what comes along.
async function keepDraft() {
  try { W.checkTitle(world, D.current(draft).title, draft.type, ownNote()); } catch (e) { say(`${e.message} Use Edit to change the title.`, true); return; }
  let found = {};
  const done = await work("Looking for who and what this note introduces…", async (...args) => { found = await D.introductions(...args); });
  if (!done && !bad) return; // stopped
  const title = D.current(draft).title;
  const introduced = tickList(found.introduced || [], (x) => [el("b", { textContent: x.name }), ` ${x.type}`, el("span", { className: "soft", textContent: `${x.text}${x.places.length ? ` At ${x.places.map((id) => W.note(world, id).title).join(", ")}.` : ""}` })]);
  const known = tickList(found.known || [], (x) => [`${title}, ${x.words || x.relation} `, el("b", { textContent: x.title })]);
  const finish = () => {
    alter((w) => { kept = D.keep(w, draft, { introduced: ticked(introduced), known: ticked(known), overlaps: found.overlaps }).id; }, () => { $("dialog").close(); fresh(); say(`Kept. "${title}" is part of the world.`); });
  };
  if (done && !introduced.length && !known.length) { box(); finish(); return; }
  box(el("h2", { textContent: `Keep "${title}"` }),
    !done && el("p", { textContent: `${message} You can keep the note without this, and look later by drafting it further.` }),
    introduced.length > 0 && el("h3", { textContent: "It introduces" }),
    introduced.length > 0 && el("p", { className: "soft", textContent: "Each becomes a sketch that says only this, until you write it out." }),
    ...introduced.map((c) => c.row),
    known.length > 0 && el("h3", { textContent: "It is related to" }), ...known.map((c) => c.row),
    button("Keep the note", finish, { className: "go" }));
}

// Two notes that may be the same. You decide.
function overlapCards() {
  const find = (at) => W.note(world, at);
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
  const into = (stay, go) => button(`Keep the name "${stay.title}"`, () => alter((w) => W.merge(w, W.note(w, stay.id), W.note(w, go.id)), () => showNote(stay)), { className: "go" });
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
function confirmBox(question, yes, act, stay) {
  box(el("h2", { textContent: question }), button(yes, async () => { if (!stay) $("dialog").close(); await act(); }, { className: "go" }));
}
const words = (text) => [...new Set(text.split(",").map((x) => x.trim()).filter(Boolean))];

function showNote({ id: at }) {
  const note = W.note(world, at);
  const again = (change) => alter((w) => change(W.note(w, at), w), () => showNote(note));
  const file = toFile(world, note);
  const body = el("textarea", { id: "note-body", rows: 8, value: note.body, ariaLabel: "Text" });
  const title = el("input", { type: "text", id: "note-title", value: note.title, ariaLabel: "Title" });
  const suggested = el("div", { className: "pick", role: "group", ariaLabel: "Suggested titles" });
  const unwritten = note.sketch || !note.body;
  let before = [];
  const suggest = button("Suggest titles", async () => {
    suggest.disabled = true; suggest.textContent = "Thinking of titles…"; $("error").textContent = "";
    try {
      const now = D.further(world, { ...note, body: body.value });
      before = [...before, ...await D.titles(asker(), world, now, before)];
      suggested.replaceChildren(...before.map((t) => button(t, () => { body.value = D.renamed(body.value, title.value, t); title.value = t; })));
    } catch (e) { if (suggest.isConnected) $("error").textContent = trouble(e); }
    suggest.disabled = false; suggest.textContent = "Suggest titles";
  }, { className: "text", disabled: !!busy });
  const qualities = el("input", { type: "text", id: "note-qualities", value: note.qualities.join(", "), placeholder: "Such as: poor, eerie", ariaLabel: "Qualities, separated by commas" });
  const copied = el("span", { className: "soft" }), lost = W.statementsOn(world, at).filter((s) => s.of !== at).length;
  box(el("p", { className: "soft", textContent: note.sketch ? `A sketch of ${a(note.type)}` : note.body ? a(note.type).replace(/^a/, "A") : `${a(note.type).replace(/^a/, "A")}. Nothing is written about it yet.` }),
    title, el("div", { className: "row" }, suggest), suggested, body, el("div", {}, el("label", { htmlFor: "note-qualities", textContent: "Qualities" }), qualities),
    button(unwritten ? "Write it out" : "Draft it further", () => takeUp(note), { className: unwritten ? "go" : "", disabled: !!busy }),
    button("Save changes", () => again((n, w) => { W.retitle(w, n, title.value); n.body = body.value.trim(); n.qualities = words(qualities.value); }), { className: unwritten ? "" : "go" }),
    el("h3", { textContent: "What is known" }),
    el("div", { className: "known" }, ...W.statementsOn(world, at).map((s) => button(sentence(world, s), () => showStatement(s, note), { className: s.of === at ? "" : "soft" }))),
    ...statementForm(note),
    el("details", {}, el("summary", { textContent: `The file, ${fileName(note)}` }), el("pre", { textContent: file }),
      el("div", { className: "row" }, button("Copy", () => navigator.clipboard.writeText(file).then(() => { copied.textContent = "Copied."; }, () => { copied.textContent = "Copying is blocked here. Select the text instead."; })), copied)),
    button("Delete this note", () => confirmBox(`Delete "${note.title}"${lost ? `, and ${lost} ${lost === 1 ? "statement" : "statements"} of other notes about it` : ""}?`, "Delete it", () => alter((w) => W.removeNote(w, at), () => $("dialog").close()), true), { className: "text" }));
}

// ---- Statements ----

const byTitle = (notes) => notes.map((n) => [n.id, n.title]).sort((x, y) => x[1].localeCompare(y[1]));
const pick = (id, label, pairs, none) => el("select", { id, ariaLabel: label }, none && el("option", { value: "", textContent: none }), ...pairs.map(([value, textContent]) => el("option", { value, textContent })));
const periods = () => pick("say-when", "When", byTitle(world.notes.filter((n) => W.isA(world, n.type, "period"))), "always");
const during = (when) => (when.value ? [{ relation: "during", to: when.value }] : []);
// The relations that someone can have to a statement, such as "believes", and who can have them.
const views = () => world.relations.filter((r) => r.between.some((b) => b.to.includes("statement"))).map((r) => [r.name, r.name]);
const viewers = () => byTitle(world.notes.filter((n) => world.relations.some((r) => W.fits(world, r, n.type, "statement"))));

// Says something new about a note: as a fact, or as what someone believes, says or knows.
function statementForm(note) {
  const others = world.notes.filter((n) => n !== note);
  const whom = pick("say-to", "To what", byTitle(others)), how = el("select", { id: "say-how", ariaLabel: "Relation" });
  const fit = () => { const was = how.value, ways = whom.value ? W.ways(world, note.type, W.note(world, whom.value).type).map((x) => x.name) : []; how.replaceChildren(...options(ways, was)); };
  whom.onchange = fit; fit();
  const own = el("input", { type: "text", id: "say-words", placeholder: "In your own words, if you like", ariaLabel: "In your own words" });
  const when = periods(), who = pick("say-who", "According to whom", viewers(), "It is true"), view = pick("say-view", "How they hold it", views());
  view.hidden = true; who.onchange = () => { view.hidden = !who.value; };
  return [el("h3", { textContent: `Say something about ${note.title}` }),
    el("div", { className: "say" }, how, whom, own, when, who, view),
    button("Add this", () => alter((w) => {
      const more = { words: own.value, about: during(when) };
      if (who.value) W.state(w, who.value, view.value, W.statement(w, note.id, how.value, whom.value, more)); else W.state(w, note.id, how.value, whom.value, more);
    }, () => showNote(note)))];
}

// One statement: when it holds, and who holds it. That is again a statement, so it also works for a belief.
function showStatement(s, note) {
  const when = periods(), who = pick("say-who", "Who", viewers()), view = pick("say-view", "How they hold it", views());
  const { of, ...inner } = s, back = () => showNote(note);
  when.value = s.about[0]?.to || "";
  box(el("h2", { textContent: sentence(world, s) }),
    el("h3", { textContent: "When does this hold?" }),
    el("div", { className: "line" }, when, el("span"), button("Save", () => alter((w) => { W.unstate(w, s); W.state(w, of, s.relation, s.to, { words: s.words, about: during(when) }); }, back))),
    viewers().length > 0 && el("h3", { textContent: "Who has a view on this?" }),
    viewers().length > 0 && el("div", { className: "line" }, who, view, button("Add", () => alter((w) => W.state(w, who.value, view.value, { of, ...inner }), back))),
    el("div", { className: "row" }, button("Remove this statement", () => alter((w) => W.unstate(w, s), back), { className: "text" }), button(`Back to ${note.title}`, back, { className: "text" })));
}

// ---- Names, qualities, types and relations ----

// A name is a note without text. You can write about it whenever you like.
function addName(dimension) {
  const kinds = writable().filter((t) => W.dimensionOf(world, t.name) === dimension).map((t) => t.name);
  const name = el("input", { type: "text", id: "name-new" }), kind = el("select", { id: "name-type" }, ...options(kinds));
  const within = pick("name-in", "Inside", byTitle(W.notesIn(world, dimension).filter((n) => W.fits(world, world.relations.find(W.nesting), kinds[0], n.type))), "not inside anything");
  box(el("h2", { textContent: "Add a name" }), el("p", { className: "soft", textContent: "You can write about it later, or let something new refer to it right away." }),
    el("div", {}, el("label", { htmlFor: "name-new", textContent: "Name" }), name),
    kinds.length > 1 && el("div", {}, el("label", { htmlFor: "name-type", textContent: "What is it?" }), kind),
    within.options.length > 1 && el("div", {}, el("label", { htmlFor: "name-in", textContent: "Inside" }), within),
    button("Add it", () => alter((w) => { const n = W.addNote(w, { title: name.value, type: kind.value }); if (within.value) W.state(w, n.id, w.relations.find(W.nesting).name, within.value); }, () => { open.add(dimension); $("dialog").close(); render(); }), { className: "go" }));
}

function editQualities() {
  const text = el("textarea", { id: "qualities", rows: 5, value: world.qualities.join(", ") });
  box(el("h2", { textContent: "Qualities" }), el("p", { textContent: "Words that things can share without being related, such as grim or poor." }),
    el("div", {}, el("label", { htmlFor: "qualities", textContent: "Separated by commas" }), text),
    button("Save", () => alter((w) => { w.qualities = words(text.value); }, () => $("dialog").close()), { className: "go" }));
}

function editTypes() {
  const again = (change) => alter(change, editTypes);
  const name = el("input", { type: "text", id: "type-name", placeholder: "Such as: dungeon, ritual", ariaLabel: "Name of the type" });
  const settles = el("textarea", { id: "type-settles", rows: 2, placeholder: "Such as: who built it, what guards it, why someone goes in", ariaLabel: "What a good note of this type settles" });
  const kindOf = el("select", { id: "type-kind" }, ...options(world.types.map((t) => t.name), null, "nothing else: it gets a list of its own"));
  const nests = el("input", { type: "checkbox" }), nestRow = el("label", { className: "choice" }, nests, el("span", { textContent: "One of these can be inside another" }));
  kindOf.onchange = () => { nestRow.hidden = !!kindOf.value; };
  box(el("h2", { textContent: "Types" }),
    ...world.types.map((t) => {
      const text = el("textarea", { rows: 2, value: t.settles, ariaLabel: `What a ${t.name} settles`, onchange: (e) => again((w) => { W.type(w, t.name).settles = e.target.value.trim(); }) });
      return el("div", {}, el("div", { className: "row" }, el("h3", { className: "name", textContent: t.name }), t.kindOf && el("span", { className: "soft", textContent: `a kind of ${t.kindOf}` }), t.abstract && el("span", { className: "soft", textContent: "one timeline for events and periods" }),
        !t.abstract && button("×", () => again((w) => W.removeType(w, t.name)), { className: "text", ariaLabel: `Remove ${t.name}`, disabled: writable().length < 2 })), !t.abstract && text);
    }),
    el("h3", { textContent: "A new type" }), name,
    el("div", {}, el("label", { htmlFor: "type-settles", textContent: "What does a good note of this type settle?" }), settles),
    el("div", {}, el("label", { htmlFor: "type-kind", textContent: "It is a kind of" }), kindOf), nestRow,
    button("Add it", () => again((w) => W.addType(w, { name: name.value.trim().toLowerCase(), settles: settles.value, kindOf: kindOf.value, nests: nests.checked })), { className: "go" }));
}

function editRelations() {
  const again = (change) => alter(change, editRelations);
  const kinds = ["anything", ...world.types.map((t) => t.name)];
  const field = (id, placeholder) => el("input", { type: "text", id, placeholder, ariaLabel: placeholder });
  const name = field("rel-name", "Such as: owes money to"), reverse = field("rel-reverse", "The other way round, such as: is owed money by");
  const from = el("select", { id: "rel-from", ariaLabel: "From" }, ...options(kinds)), to = el("select", { id: "rel-to", ariaLabel: "To" }, ...options([...kinds, "statement"]));
  const ask = (text) => { const tick = el("input", { type: "checkbox" }); return { tick, row: el("label", { className: "choice" }, tick, el("span", { textContent: text })) }; };
  const carries = ask("It carries on: if A is before B, and B before C, then A is before C"), wider = ask("It reaches wider: whoever is in the harbour is also in the town around it");
  box(el("h2", { textContent: "Relations" }),
    ...world.relations.map((r) => el("div", { className: "relation" },
      el("div", {}, el("b", { textContent: r.reverse === r.name ? r.name : `${r.name} / ${r.reverse}` }),
        el("p", { className: "soft", textContent: [...r.between.map((b) => `${b.from.join(", ")} → ${b.to.join(", ")}`), ...[r.carries && "carries on", r.wider && "reaches wider", r.single && "one at a time"].filter(Boolean)].join(" · ") })),
      r.name !== W.LOOSE && !W.nesting(r) && button("×", () => again((w) => W.removeRelation(w, r.name)), { className: "text", ariaLabel: `Remove ${r.name}` }))),
    el("h3", { textContent: "A new relation" }), name, reverse,
    el("div", { className: "say" }, from, to), carries.row, wider.row,
    button("Add it", () => again((w) => W.addRelation(w, { name: name.value, reverse: reverse.value, from: from.value, to: to.value, carries: carries.tick.checked, wider: wider.tick.checked })), { className: "go" }));
}

// ---- What does not get redrawn ----

$("create").onsubmit = (e) => {
  e.preventDefault();
  const w = W.newWorld($("world-name").value.trim() || "A nameless world"), idea = $("world-idea").value.trim();
  W.note(w, w.whole).body = idea;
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
