// The page: shows the game, asks Claude on the viewer's account, and saves after every exchange.
import * as W from "./src/world.js";
import * as R from "./src/rules.js";
import * as G from "./src/game.js";
import { openStore } from "./src/store.js";

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const button = (text, on, cls) => { const b = el("button", cls, text); b.type = "button"; b.onclick = on; return b; };

const SEEDS = [
  "A lighthouse that has been dark for a year. Tonight it is lit, and I have the only key.",
  "The last train through a flooded city, and someone on board is not on the passenger list.",
  "I inherited a village inn. The guests in room four checked in ninety years ago.",
];
const STEPS = {
  referee: "The game master weighs it up…", inventor: "A new place takes shape…", character: "The world answers…", narrator: "The game master speaks…",
};
const TROUBLE = {
  not_granted: "The game needs your permission to use Claude. Reload the page to be asked again.",
  sampling_disabled: "Claude is not available for this account.",
  rate_limited: "Claude needs a break: too many requests, or your usage limit is reached. Try again later.",
  session_expired: "You have been signed out. Sign in and reload the page.",
  refused: "Claude declined this one. Try saying it another way.",
  invalid_json: "The game master lost the thread. Try again.",
};
const trouble = (e) => TROUBLE[e?.code] || (e?.code ? "The connection to Claude failed. Nothing is lost, so try again." : e?.message || "Something went wrong. Nothing is lost, so try again.");

// ---- Claude ----

const QUICK = ["remember", "picker"]; // small questions, for a small model
let ctl = null, turn = null; // the call under way, and the player's exchange it may belong to
const agents = {
  // Quick answers matter at the table, so agents think briefly. Growing a world may take longer.
  options: (role) => ({ cache: false, signal: ctl?.signal, ...(QUICK.includes(role) ? { modelTier: "quick" } : { effort: role === "setup" ? "medium" : "low" }) }),
  async json(role, prompt) { return timed(role, async () => (await sample()).json(prompt, this.options(role))); },
  async text(role, prompt, onText) {
    return timed(role, async (first) => (await (await sample())(prompt, { ...this.options(role), onText: ({ text }) => { first(); onText?.(text); } })).text);
  },
};

// How long each question to Claude took, in milliseconds, failed ones included.
let calls = [];
async function timed(role, ask) {
  const start = performance.now(), call = { role }, since = () => Math.round(performance.now() - start);
  calls.push(call);
  try { return await ask(() => { call.first ??= since(); }); } finally { call.ms = since(); }
}
async function sample() {
  const s = await window.claude?.use("sample");
  if (!s) throw new Error("Claude can't be reached from here. Open this page on claude.ai while signed in.");
  return s;
}

// ---- State ----

let opening, store, id = null, world = null, beats = [], busy = false, screen = false, recording = null;
const mem = { get: (k) => { try { return localStorage.getItem(`s2s-${k}`) || ""; } catch { return ""; } }, set: (k, v) => { try { localStorage.setItem(`s2s-${k}`, v); } catch {} } };

function show(name) { for (const v of ["start", "ready", "game"]) $(v).hidden = v !== name; }
function setBusy(on, text = "") {
  busy = on;
  $("status").textContent = text;
  $("send").hidden = on; $("stop").hidden = !on;
  $("undo").disabled = on || beats.length < 2;
  $("home").disabled = on;
}

// ---- Start ----

SEEDS.forEach((s) => $("seeds").append(button(s, () => { $("seed").value = s; mem.set("seed", s); $("seed").focus(); })));
[["", "Ask me at the first real danger", ""], ...Object.entries(R.DEATH).map(([k, d]) => [k, d.name, d.text])].forEach(([k, name, text]) => {
  const l = el("label", "pick"), i = el("input"), t = el("span", "", name);
  Object.assign(i, { type: "radio", name: "death", value: k, id: `death-${k || "ask"}`, checked: !k });
  if (text) t.append(el("span", "soft", ` ${text}`));
  l.append(i, t);
  $("death").append(l);
});
for (const f of ["seed", "character", "tone", "out", "input"]) { $(f).value = mem.get(f); $(f).addEventListener("input", () => mem.set(f, $(f).value)); }

async function home() {
  show("start");
  id = null; mem.set("game", "");
  await listGames();
}

async function listGames() {
  $("games").replaceChildren();
  try {
    const all = await store.list();
    $("nosaves").textContent = all.length ? (store.local ? "Saved in this browser only." : "") : "None yet. Your games are saved here as you play.";
    for (const g of all) {
      const li = el("li"), open = button("", () => load(g.id));
      open.append(el("b", "", g.title), el("span", "soft", `${g.ended ? "Ended" : g.beat ? `${g.beat} exchanges` : "Not started"}, ${new Date(g.updated).toLocaleDateString()}`));
      const del = button("Delete", async () => {
        if (del.dataset.sure) { del.disabled = true; await store.remove(g.id); return listGames(); }
        del.dataset.sure = 1; del.textContent = "Really delete?";
      }, "text");
      li.append(open, del);
      $("games").append(li);
    }
  } catch { $("nosaves").textContent = "Your saved games can't be reached right now."; }
}

$("seedform").onsubmit = async (e) => {
  e.preventDefault();
  if (busy) return;
  busy = true; ctl = new AbortController();
  $("make").disabled = true; $("stopmake").hidden = false;
  $("makestatus").textContent = "Growing a world. This takes a minute or so.";
  try {
    store = await opening; // a world that cannot be saved is not worth waiting for
    world = await G.setup(agents, {
      seed: $("seed").value.trim(), character: $("character").value.trim(), tone: $("tone").value.trim(),
      out: $("out").value.split(",").map((x) => x.trim()).filter(Boolean),
      death: document.querySelector("[name=death]:checked").value || null,
    });
    id = `g${Date.now().toString(36)}`; beats = [];
    await store.save(id, world);
    mem.set("game", id);
    $("makestatus").textContent = "";
    ready();
  } catch (err) { $("makestatus").textContent = err?.code === "cancelled" ? "" : trouble(err); }
  busy = false; $("make").disabled = false; $("stopmake").hidden = true;
};
$("stopmake").onclick = () => ctl?.abort();

// The agreement, read back before play starts.
function ready() {
  const p = W.pc(world), a = world.agreement, box = $("ready"), dl = el("dl");
  [["You are", `${p.name}. ${p.brief}`], ["You want", p.want], ["You are good at", p.strengths.join(", ")], ["Your weakness", p.weakness],
    ["You carry", W.inside(world, W.PC).map((t) => t.name).join(", ")], ["Tone", a.tone], ["Never appears", a.out.join(", ")],
    ["If you could die", a.death ? R.DEATH[a.death].name : "You choose at the first real danger"]]
    .forEach(([k, v]) => v && dl.append(el("dt", "", k), el("dd", "", v)));
  const row = el("div", "row"), note = el("p", "soft");
  const go = button("Begin", async () => {
    if (busy) return;
    showGame();
    await exchange("", (hooks) => G.open(agents, world, hooks));
    if (!beats.length) { ready(); $("ready").querySelector(".soft").textContent = $("status").textContent || "That did not work. Try again."; }
  }, "go");
  row.append(go, button("Grow another", async () => { const old = id; await home(); await store.remove(old); listGames(); }));
  box.replaceChildren(el("h1", "", world.title), el("p", "", a.premise), dl, row, note);
  show("ready");
  scrollTo(0, 0);
}

// ---- Play ----

async function load(game) {
  const g = await store.load(game);
  if (!g) return home();
  id = game; world = g.world; beats = g.beats; mem.set("game", id);
  if (!beats.length) return ready();
  showGame();
  record();
}

function showGame() {
  show("game");
  $("title").textContent = world.title;
  $("log").replaceChildren();
  beats.forEach(drawBeat);
  after();
}

function drawBeat(b) {
  const log = $("log");
  if (b.player) log.append(el("p", "said", b.player));
  if (b.roll && !b.roll.hidden) log.append(rollLine(b.roll));
  log.append(el("div", b.aside ? "aside" : "told", b.text));
  if (screen) {
    log.append(behind(b));
  }
}

// What each step of an exchange decided, how long it took, and what was recorded afterwards.
function behind(b) {
  const d = el("details"); d.dataset.n = b.n; d.append(el("summary", "", "Behind the screen"));
  if (b.roll) d.append(el("pre", "", `${b.roll.hidden ? "Hidden roll" : "Roll"}: ${b.roll.action || ""}\n${b.roll.light} light + ${b.roll.dark} dark = ${b.roll.total} against ${b.roll.target} (${b.roll.level}, danger ${b.roll.danger || "none"}): ${R.OUTCOME_WORDS[b.roll.outcome]}`));
  if (b.timing) d.append(el("pre", "", `Waited ${sec(b.timing.firstText)} for the first words, ${sec(b.timing.total)} in all${b.timing.notes > 500 ? `, of which ${sec(b.timing.notes)} for notes on the exchange before` : ""}\n${b.timing.calls.map((c) => `${c.role}: ${sec(c.ms)}`).join("\n")}`));
  (b.forms || []).forEach((f) => { d.append(el("div", "", f.role), el("pre", "", JSON.stringify(f.form, null, 2))); });
  return d;
}

const sec = (ms) => `${(ms / 1000).toFixed(1)} s`;

function rollLine(r) {
  const d = el("div", "roll");
  d.append(el("span", "die l", r.light), el("span", "die d", r.dark), el("span", "", r.fate ? (r.success ? "The light die holds" : "The dark die wins") : `${r.total} against ${r.target}. ${R.OUTCOME_WORDS[r.outcome]}`));
  return d;
}

// What stands ready after an exchange: the side panel, and any choice the player has to make.
function after() {
  drawSide();
  setBusy(false, world.mode === "conflict" && !world.ended ? "Conflict: your turn" : "");
  $("log").querySelectorAll(".card").forEach((c) => c.remove());
  $("say").hidden = !!(world.dying || world.ended);
  if (world.dying) choice("Your character is down", G.DEATH_CHOICES[world.dying]).then((k) => exchange("", (hooks) => G.chooseFate(agents, world, k, hooks)));
  if (world.ended) $("log").append(el("p", "soft", "The story of this character has ended. You can still take back the last exchange."));
  bottom();
}
const bottom = () => { $("log").scrollTop = $("log").scrollHeight; };

function choice(title, options, signal) {
  return new Promise((done, stop) => {
    const c = el("div", "card");
    c.append(el("h3", "", title));
    options.forEach(([k, name, text]) => {
      const b = button(name, () => { c.remove(); done(k); });
      if (text) b.append(el("small", "", text));
      c.append(b);
    });
    signal?.addEventListener("abort", () => { c.remove(); stop({ code: "cancelled" }); });
    $("log").append(c);
    bottom();
  });
}

async function exchange(input, run) {
  if (busy) return;
  setBusy(true, STEPS.narrator);
  const sent = performance.now();
  let firstText = 0, choosing = 0, notes = 0;
  const log = $("log"), own = (turn = new AbortController());
  const said = input && el("p", "said", input), told = el("div", "told");
  if (said) log.append(said);
  bottom();
  const parts = [said, told];
  try {
    if (world.unrecorded && !recording) record();
    if (recording) { $("status").textContent = "The game master finishes a note…"; await recording; }
    notes = Math.round(performance.now() - sent);
    calls = [];
    if (own.signal.aborted) throw { code: "cancelled" };
    ctl = own;
    const start = world; // recording may have added to it
    const r = await run({
      onStep: (s) => { $("status").textContent = STEPS[s]; },
      onRoll: (x) => { const line = rollLine(x); parts.push(line); log.append(line); bottom(); },
      onText: (t) => {
        firstText ||= Math.round(performance.now() - sent - choosing);
        const near = log.scrollHeight - log.scrollTop - log.clientHeight < 120;
        if (!told.isConnected) log.append(told);
        told.textContent = t;
        if (near) bottom();
      },
      chooseDeath: async () => { const asked = performance.now(); const k = await choice("Before it gets dangerous: what happens if your character could die?", Object.entries(R.DEATH).map(([k, d]) => [k, d.name, d.text]), own.signal); choosing = performance.now() - asked; return k; },
    });
    // What the player waited for: until the first words, until the last, and per question. The death choice is the player's own time.
    r.beat.timing = { firstText, total: Math.round(performance.now() - sent - choosing), notes, calls: calls.slice() };
    const saved = await store.saveBeat(id, start, r.world, r.beat).then(() => true, () => false);
    world = r.world; beats.push(r.beat);
    parts.forEach((p) => p?.remove?.());
    drawBeat(r.beat);
    after();
    if (!saved) $("status").textContent = "This exchange could not be saved. You can play on; the next save will try again.";
    if (r.wish) offer(r.wish);
    record();
    return true;
  } catch (err) {
    parts.forEach((p) => p?.remove?.());
    if (input) { $("input").value = input; mem.set("input", input); }
    after();
    if (err?.code !== "cancelled") $("status").textContent = trouble(err);
    if (!err?.code) console.error(err);
    return false;
  }
}

// Writes down what the telling added, while the player reads.
function record() {
  if (!world.unrecorded) return;
  const game = id, w = world;
  ctl = new AbortController();
  recording = G.remember(agents, w).then(async ({ world: next, n, log }) => {
    if (id !== game || world !== w) return;
    await store.save(game, next);
    world = next;
    drawSide();
    const beat = beats.find((b) => b.n === n);
    if (!beat || !log.length) return;
    beat.forms = [...(beat.forms || []), ...log];
    const shown = $("log").querySelector(`details[data-n="${n}"]`);
    if (shown) { const d = behind(beat); d.open = shown.open; shown.replaceWith(d); }
    await store.updateBeat(game, beat);
  }).catch((e) => console.warn("Not recorded yet, will be tried again", e?.code || e)).finally(() => { recording = null; });
}

// Bending a rule is a deliberate step, outside the story.
async function offer(wish) {
  const game = id;
  const k = await choice(`Change how this game works? “${wish}”`, [["yes", "Yes, from now on"], ["no", "No, play on"]]);
  if (k !== "yes" || id !== game) return;
  if (recording) await recording;
  world = G.agree(world, wish);
  await store.save(id, world);
}

$("say").onsubmit = (e) => {
  e.preventDefault();
  const text = $("input").value.trim();
  if (!text || busy) return;
  $("log").querySelectorAll(".card").forEach((c) => c.remove());
  $("input").value = ""; mem.set("input", ""); grow();
  exchange(text, (hooks) => G.play(agents, world, text, { ...hooks, picker }));
};
$("stop").onclick = () => { turn?.abort(); ctl?.abort(); };
const grow = () => { const t = $("input"); t.style.height = "auto"; t.style.height = `${t.scrollHeight + 3}px`; };
$("input").addEventListener("input", grow);
$("input").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); $("say").requestSubmit(); } });

$("undo").onclick = async () => {
  if (busy || beats.length < 2) return;
  setBusy(true, "Taking it back…");
  try {
    if (recording) { ctl?.abort(); await recording; }
    const last = beats.at(-1), old = await store.undo(id, last.n);
    if (old) { world = old; beats.pop(); if (last.player) { $("input").value = last.player; grow(); } }
    showGame();
    if (!old) $("status").textContent = "Only the last ten exchanges can be taken back.";
  } catch (e) { setBusy(false, "That could not be taken back right now."); }
};
$("copy").onclick = async () => {
  const text = beats.map((b) => `${b.player ? `> ${b.player}\n\n` : ""}${b.text}`).join("\n\n");
  try { await navigator.clipboard.writeText(`# ${world.title}\n\n${text}`); $("copy").textContent = "Copied"; } catch { $("copy").textContent = "Copying was blocked"; }
  setTimeout(() => { $("copy").textContent = "Copy the story"; }, 2000);
};
$("screen").onclick = () => {
  screen = !screen;
  $("screen").setAttribute("aria-pressed", screen);
  $("screen").textContent = screen ? "Close the screen" : "Look behind the screen";
  if (!busy) showGame();
};
// An experiment, off unless the player switches it on: an agent decides who responds, instead of a rule.
let picker = mem.get("picker") === "on";
const showPicker = () => { $("picker").textContent = `Turn picker (experiment): ${picker ? "on" : "off"}`; $("picker").setAttribute("aria-pressed", picker); };
$("picker").onclick = () => { picker = !picker; mem.set("picker", picker ? "on" : "off"); showPicker(); };
showPicker();
$("home").onclick = () => !busy && home();
$("toggle").onclick = () => { const on = $("game").classList.toggle("side"); $("toggle").textContent = on ? "Story" : "Map"; $("toggle").setAttribute("aria-expanded", on); if (!on) bottom(); };

// ---- The blue side: only what the character knows ----

function drawSide() {
  const here = W.here(world), p = W.pc(world), map = $("map");
  $("placename").textContent = here.name;
  const ways = here.exits.filter((x) => x.state !== "hidden").slice(0, 8);
  const spots = ways.map((x, i) => {
    const a = -Math.PI / 2 + (i / ways.length) * 2 * Math.PI + (ways.length === 2 ? Math.PI / 5 : 0);
    return { x, left: 50 + 34 * Math.cos(a), top: 50 + 39 * Math.sin(a) };
  });
  const shut = { locked: 1, blocked: 1 };
  const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg");
  spots.forEach((s) => {
    const l = document.createElementNS(NS, "line");
    Object.entries({ x1: "50%", y1: "50%", x2: `${s.left}%`, y2: `${s.top}%`, stroke: "#fff", "stroke-width": shut[s.x.state] ? 2 : 5, "stroke-dasharray": shut[s.x.state] ? "3 6" : "none" }).forEach(([k, v]) => l.setAttribute(k, v));
    svg.append(l);
  });
  const node = (cls, text, left, top) => { const d = el("div", cls, text); d.style.left = `${left}%`; d.style.top = `${top}%`; return d; };
  map.replaceChildren(svg, node("now", "You are here", 50, 50), ...spots.map((s) => {
    const to = world.entities[s.x.to];
    return node(to.sketched ? "" : "new", (to.sketched ? to.name : s.x.via) + (shut[s.x.state] ? ` (${s.x.state})` : ""), s.left, s.top);
  }));
  $("pcname").textContent = p.name;
  $("pcconcept").textContent = [p.brief, p.conditions.length ? `Right now: ${p.conditions.join(", ")}.` : ""].filter(Boolean).join(" ");
  $("health").replaceChildren(...Array.from({ length: p.maxHealth }, (_, i) => el("i", i < p.health ? "on" : "")));
  $("health").setAttribute("role", "img"); $("health").setAttribute("aria-label", `Health ${p.health} of ${p.maxHealth}`);
  const fill = (box, items, none) => $(box).replaceChildren(...(items.length ? items : [none]).map((t) => el("li", "", t)));
  fill("carry", W.inside(world, W.PC).map((t) => t.name), "Nothing");
  fill("known", (world.knows[W.PC] || []).slice(-8).map((k) => k.text).reverse(), "Nothing yet");
  $("undo").disabled = busy || beats.length < 2;
}

// ---- Go ----

show("start");
opening = openStore();
opening.then(async (s) => {
  store = s;
  const last = mem.get("game");
  await listGames();
  if (last && !busy && !id) await load(last);
}).catch(() => { $("nosaves").textContent = "Your saved games can't be reached. Reload to try again."; });
