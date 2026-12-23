// The world: plain JSON, changed only by the small set of effects below.
// Agents propose effects; this file decides whether they are legal and carries them out.

export const PC = "pc";
export const PLAN_PACE = 4;
const TIME = { moment: 0, minutes: 1, hours: 4, night: 8 };
const HARM = { light: 1, serious: 2, severe: 3 };
const HARM_CAP = { low: 1, medium: 2, high: 3 };
export const EXIT_STATES = ["open", "closed", "locked", "blocked", "hidden"];
const ATTITUDES = ["hostile", "wary", "neutral", "friendly", "devoted"];

export const clone = (x) => JSON.parse(JSON.stringify(x));
const list = (x) => (Array.isArray(x) ? x.filter(Boolean) : []);
const str = (x, max = 600) => (x == null ? "" : String(x)).trim().slice(0, max);

export function slug(name, taken = {}) {
  const base = str(name, 40).normalize("NFD").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "thing";
  let id = base, n = 2;
  while (Object.hasOwn(taken, id)) id = `${base}_${n++}`;
  return id;
}

// ---- Building the world from the setup form ----

export function createWorld(form, agreement) {
  const w = {
    version: 1,
    title: str(form.title, 80) || "Untitled",
    agreement: {
      premise: str(form.premise), tone: str(form.tone, 200), language: str(form.language, 40) || "English",
      out: list(agreement.out).map((x) => str(x, 200)), death: agreement.death || null, rules: [],
    },
    laws: list(form.laws).map((x) => str(x, 300)).slice(0, 7),
    entities: {}, facts: [], knows: {}, promises: [], plans: [], rulings: [], recent: [],
    chronicle: "", beat: 0, scene: 1, mode: "free", threat: null, clock: str(form.time, 80) || "daytime", ended: false,
  };
  const pc = form.character || {};
  w.entities[PC] = {
    id: PC, kind: "person", name: str(pc.name, 60) || "You", brief: str(pc.concept), looks: str(pc.looks, 300), want: str(pc.want),
    strengths: list(pc.strengths).map((x) => str(x, 80)).slice(0, 3), weakness: str(pc.weakness, 80),
    health: 6, maxHealth: 6, conditions: [], known: true, at: null,
  };
  const start = addPlace(w, form.place || {}, true);
  w.entities[PC].at = start;
  list(pc.carries).forEach((t) => addThing(w, typeof t === "string" ? { name: t } : t, PC, true));
  fillPlace(w, start, form.place || {});
  // People and plans elsewhere in the world, whom the character has not met yet.
  list(form.people_elsewhere).forEach((p) => addPerson(w, p, null));
  list(form.plans).slice(0, 3).forEach((p) => addPlan(w, p));
  list(form.secrets).forEach((t) => addFact(w, { text: t, hidden: true, origin: "setup" }));
  list(pc.knows).forEach((t) => learn(w, PC, t, "background"));
  return w;
}

function addPlace(w, p, sketched) {
  const id = slug(p.id || p.name, w.entities);
  w.entities[id] = { id, kind: "place", name: str(p.name, 80) || "Somewhere", brief: str(p.brief), sketched, exits: [], conditions: [] };
  return id;
}

export function fillPlace(w, id, p) {
  const place = w.entities[id];
  place.sketched = true;
  if (p.brief) place.brief = str(p.brief);
  list(p.things).slice(0, 8).forEach((t) => addThing(w, t, id, !t.hidden));
  list(p.people).slice(0, 5).forEach((q) => {
    const old = q.id && w.entities[q.id];
    if (old?.kind === "person" && old.id !== PC) old.at = id;
    else addPerson(w, q, id);
  });
  list(p.exits).slice(0, 5).forEach((x) => {
    const to = x.id && w.entities[x.id]?.kind === "place" ? x.id : addPlace(w, { name: x.name, brief: x.hint }, false);
    if (to !== id && !place.exits.some((e) => e.to === to)) link(w, id, to, x.via, x.state);
  });
  list(p.hidden).forEach((t) => addFact(w, { about: id, text: t, hidden: true, origin: "invented" }));
}

function link(w, a, b, via, state) {
  const s = EXIT_STATES.includes(state) ? state : "open";
  const v = str(via, 80) || "a way";
  w.entities[a].exits.push({ to: b, via: v, state: s });
  if (!w.entities[b].exits.some((e) => e.to === a)) w.entities[b].exits.push({ to: a, via: v, state: s });
}

function addThing(w, t, at, known) {
  const id = slug(t.id || t.name, w.entities);
  w.entities[id] = { id, kind: "thing", name: str(t.name, 80) || "something", brief: str(t.brief), at, known: known !== false, conditions: [] };
  return id;
}

function addPerson(w, p, at) {
  const id = slug(p.id || p.name, w.entities);
  const h = [1, 3, 6].includes(p.health) ? p.health : 1;
  w.entities[id] = {
    id, kind: "person", group: p.group ? true : undefined, name: str(p.name, 80) || "Someone", looks: str(p.looks, 300), brief: str(p.brief), at,
    want: str(p.want, 200), fear: str(p.fear, 200), wrong_about: str(p.wrong_about, 200), manner: str(p.manner, 200),
    wont: str(p.wont, 200), yields_when: str(p.yields_when, 200), attitude: ATTITUDES.includes(p.attitude) ? p.attitude : "neutral",
    health: h, maxHealth: h, conditions: [], lastActed: 0,
  };
  list(p.knows).forEach((t) => learn(w, id, t, "background"));
  list(p.carries).forEach((t) => addThing(w, typeof t === "string" ? { name: t } : t, id, false));
  return id;
}

// Someone the telling introduced. Who they are inside is decided when they first act.
export function meet(w, p, at) {
  const name = slug(p?.name);
  if (!p?.name || Object.values(w.entities).some((e) => slug(e.name) === name)) return;
  addPerson(w, { name: p.name, looks: p.looks, group: p.group }, at);
}

export function addPlan(w, p) {
  const steps = list(p.steps).slice(0, 8).map((s) => ({ change: str(s.change, 300), sign: str(s.sign, 300), reaches: str(s.reaches, 60) || "none" }));
  if (!steps.length) return;
  w.plans.push({ id: slug(p.id || p.name, Object.fromEntries(w.plans.map((q) => [q.id, 1]))), name: str(p.name, 80), who: str(p.who, 80), want: str(p.want, 200), stops_if: str(p.stops_if, 200), steps, at: 0, progress: 0, status: "active" });
}

export function addFact(w, f) {
  const text = str(f.text, 400);
  if (!text || w.facts.some((g) => g.text === text)) return;
  w.facts.push({ about: w.entities[f.about] ? f.about : null, text, hidden: !!f.hidden, origin: f.origin || "play", beat: w.beat });
}

export function learn(w, who, text, source = "play") {
  const t = str(text, 400);
  if (!t) return;
  const known = (w.knows[who] ||= []);
  if (!known.some((k) => k.text === t)) known.push({ text: t, source, beat: w.beat });
}

// ---- Looking things up ----

export const pc = (w) => w.entities[PC];
export const here = (w) => w.entities[pc(w).at];
export const people = (w) => Object.values(w.entities).filter((e) => e.kind === "person" && e.id !== PC && e.health > 0);
export const canAct = (w, id) => people(w).some((p) => p.id === id);
export const inside = (w, id) => Object.values(w.entities).filter((e) => e.at === id && !e.gone);

export function placeOf(w, id) {
  const seen = new Set();
  let e = w.entities[id];
  while (e && e.kind !== "place" && !seen.has(e.id)) { seen.add(e.id); e = w.entities[e.at]; }
  return e?.kind === "place" ? e.id : null;
}

// The way between two places that touch, or null. What happens beyond it may be heard, even when it is shut.
export const wayTo = (w, from, to) => w.entities[from]?.exits?.find((x) => x.to === to && x.state !== "hidden") || null;

// What an agent needs to know of the recorded facts: every secret, however old, then what is near, then the latest.
export function relevantFacts(w) {
  const near = new Set([PC, pc(w).at, ...inside(w, pc(w).at).map((e) => e.id), ...inside(w, PC).map((e) => e.id)]);
  const open = w.facts.filter((f) => !f.hidden);
  const keep = new Set([
    ...w.facts.filter((f) => f.hidden && f.origin !== "plan"),
    ...w.facts.filter((f) => f.hidden && f.origin === "plan").slice(-10),
    ...open.filter((f) => near.has(f.about)).slice(-35),
    ...open.slice(-25),
  ]);
  return w.facts.filter((f) => keep.has(f));
}

// What the player has already been shown, so that the narrator does not describe it again.
export function markDescribed(w) {
  const at = pc(w).at;
  w.described = [...new Set([...(w.described || []), at, ...inside(w, at).filter((e) => e.known !== false).map((e) => e.id)])];
}

// Words that keep coming back in the last passages: the images that have worn out. Names do not count.
export function wornWords(w, passages = 6, often = 3) {
  const names = new Set(Object.values(w.entities).filter((e) => e.kind === "person").flatMap((e) => words(e.name)));
  const count = new Map();
  w.recent.slice(-passages).forEach((b) => new Set(words(b.text)).forEach((x) => count.set(x, (count.get(x) || 0) + 1)));
  return [...count].filter(([x, n]) => n >= often && !names.has(x)).sort((a, b) => b[1] - a[1]).slice(0, 30).map(([x]) => x);
}
const words = (s) => String(s).toLowerCase().match(/\p{L}{3,}/gu)?.filter((x) => !PLAIN.has(x)) || [];
// Words without an image in them. English and Dutch; in another language a few of these end up in the list, which does no harm.
const PLAIN = new Set(`the and you your yours his her hers him she they them their its our who whose what which when where why how that this these those there here then than
with without into onto from for but not nor yet out off over under through between against beside behind before after above below beneath toward towards around across along near back away down
are was were has have had does did done can could will would shall should may might must been being isn don doesn won one two three first last once again still just only even very too more most less little few some any all both each every other another
like about while until though although because goes come comes came went gets got takes took keeps kept says said say tell tells look looks looking turn turns turned move moves stand stands close
nothing something someone nobody everything now never always slowly faintly low long hand hands side way room place
een het van voor met zonder naar niet maar ook nog wel dan toen als bij uit aan over onder door tegen tussen achter boven beneden langs terug weg zijn haar hem hun jij jou jouw jullie zij wij ons onze deze die dat dit wat wie waar hoe
heeft hebt hebben had was waren wordt worden werd kan kunnen kon zal zou moet mag gaat komt kwam staat staan zegt zei kijkt kijk doet een twee drie eerste laatste weer nu nooit altijd iets iemand niets niemand alles alleen even zich zijn meer veel weinig langzaam hand handen kant kamer plek`.split(/\s+/));

export function route(w, from, to) {
  const queue = [from], came = { [from]: null };
  while (queue.length) {
    const at = queue.shift();
    if (at === to) return true;
    for (const x of w.entities[at]?.exits || []) {
      if (!["open", "closed"].includes(x.state) || Object.hasOwn(came, x.to)) continue;
      came[x.to] = at;
      // Travel goes through places that are known; the last step may lead somewhere new.
      if (x.to === to || w.entities[x.to].sketched) queue.push(x.to);
    }
  }
  return false;
}

// ---- Effects ----

// Applies effects in order to w. Returns the ones that are not legal, with the reason.
// `limits.danger` caps harm to the player's character; `limits.actor` restricts what another character may do.
export function applyEffects(w, effects, limits = {}) {
  const errors = [];
  for (const e of list(effects).slice(0, 10)) {
    const handler = Object.hasOwn(EFFECTS, e.type) ? EFFECTS[e.type] : null;
    const why = handler ? (limits.actor && actorMayNot(w, e, limits.actor)) || handler(w, e, limits) : `unknown effect type "${e.type}"`;
    if (why) errors.push(`${JSON.stringify(e)}: ${why}`);
  }
  return errors;
}

function actorMayNot(w, e, actor) {
  if (!["move", "give", "exit", "attitude", "learn", "condition", "thing"].includes(e.type)) return "a character cannot do this directly";
  if (e.type === "move" && e.who !== actor) return "a character can only move themselves";
  if (e.type === "condition" && e.who !== actor) return "a character can only change their own condition; use attack against others";
  if (e.type === "attitude" && e.who !== actor) return "a character can only change their own attitude";
  if (e.type === "learn" && e.who !== actor) return "a character can only change their own beliefs";
  if (e.type === "exit") {
    const now = w.entities[e.from]?.exits?.find((x) => x.to === e.to)?.state;
    if (["locked", "blocked", "hidden"].includes(now) && w.entities[e.with]?.at !== actor) return `that way is ${now}; opening it needs "with": the id of something carried that would really open it. Otherwise only say what you try`;
  }
  if (e.type === "give" && w.entities[e.what]?.at === PC) return "taking something from the player's character needs an attack";
}

const person = (w, id) => (w.entities[id]?.kind === "person" ? w.entities[id] : null);

const EFFECTS = {
  move(w, e) {
    const who = person(w, e.who);
    const to = w.entities[e.to];
    if (!who) return "no such person";
    if (to?.kind !== "place") return "no such place; create it first with new_place";
    if (who.at === to.id) return;
    if (who.at && !route(w, who.at, to.id)) return "no open way leads there; an exit is locked, blocked, hidden or missing";
    who.at = to.id;
    if (e.who === PC) w.scene++;
  },
  new_place(w, e) {
    const from = w.entities[e.from || pc(w).at];
    if (from?.kind !== "place") return "unknown 'from' place";
    if (!e.name) return "a new place needs a name";
    if (e.id && w.entities[e.id]) return "that id exists already";
    const id = addPlace(w, { id: e.id, name: e.name, brief: e.hint }, false);
    link(w, from.id, id, e.via, e.state);
  },
  exit(w, e) {
    const from = w.entities[e.from], to = w.entities[e.to];
    if (!EXIT_STATES.includes(e.state)) return `state must be one of ${EXIT_STATES.join(", ")}`;
    const pairs = [[from, e.to], [to, e.from]].map(([p, id]) => p?.exits?.find((x) => x.to === id));
    if (!pairs[0]) return "no such exit; use new_place for a new one";
    pairs.forEach((x) => x && (x.state = e.state));
  },
  thing(w, e) {
    if (!e.name) return "a thing needs a name";
    if (e.id && w.entities[e.id]) return "that id exists already";
    const at = e.at || pc(w).at;
    if (!w.entities[at]) return "unknown location";
    addThing(w, e, at, true);
  },
  give(w, e) {
    const t = w.entities[e.what], to = w.entities[e.to];
    if (t?.kind !== "thing" || t.gone) return "no such thing; create it first with thing";
    if (!to || to.id === t.id) return "no such holder or place";
    if (placeOf(w, t.id) !== placeOf(w, to.id)) return "the thing and its new holder are not in the same place";
    t.at = to.id;
    if (to.id === PC || placeOf(w, t.id) === pc(w).at) t.known = true;
  },
  gone(w, e) {
    const t = w.entities[e.what];
    if (t?.kind !== "thing") return "only things can be used up or destroyed";
    t.gone = true;
  },
  condition(w, e) {
    const x = w.entities[e.who];
    if (!x) return "nobody and nothing by that id";
    x.conditions = x.conditions.filter((c) => c !== e.remove);
    if (e.add && !x.conditions.includes(e.add)) x.conditions.push(str(e.add, 120));
  },
  harm(w, e, limits) {
    const x = person(w, e.who);
    if (!x) return "no such person";
    if (!HARM[e.level]) return "level must be light, serious or severe";
    let n = HARM[e.level];
    if (e.who === PC) {
      if (!limits.danger) return "the player's character is only harmed through a roll";
      n = Math.min(n, HARM_CAP[limits.danger]);
    }
    x.health = Math.max(0, x.health - n);
  },
  heal(w, e) {
    const x = person(w, e.who);
    if (!x) return "no such person";
    x.health = Math.min(x.maxHealth, x.health + Math.max(1, Math.min(6, Number(e.amount) || 1)));
  },
  learn(w, e) {
    if (!person(w, e.who)) return "no such person";
    if (!e.text) return "what is learned is missing";
    learn(w, e.who, e.text);
  },
  attitude(w, e) {
    const x = person(w, e.who);
    if (!x || x.id === PC) return "only other characters have an attitude";
    const i = ATTITUDES.indexOf(x.attitude) + (Number(e.shift) > 0 ? 1 : -1);
    x.attitude = ATTITUDES[Math.max(0, Math.min(4, i))];
  },
  fact(w, e) {
    if (!e.text) return "the fact is missing";
    addFact(w, e);
  },
  reveal(w, e) {
    const t = w.entities[e.what];
    if (!t) return "nothing by that id";
    t.known = true;
  },
  plan(w, e) {
    const p = w.plans.find((q) => q.id === e.id);
    if (!p) return "no such plan";
    if (e.shift === "stop") p.status = "stopped";
    else p.progress = Math.max(0, p.progress + (Number(e.shift) > 0 ? PLAN_PACE : -PLAN_PACE));
  },
  time(w, e) {
    if (!Object.hasOwn(TIME, e.amount)) return `amount must be one of ${Object.keys(TIME).join(", ")}`;
    w.elapsed = (w.elapsed || 0) + TIME[e.amount];
    if (e.clock) w.clock = str(e.clock, 80);
    if (e.amount === "night") pc(w).health = pc(w).maxHealth;
    else if (e.amount === "hours") pc(w).health = Math.min(pc(w).maxHealth, pc(w).health + 2);
  },
  mode(w, e) {
    if (!["free", "conflict"].includes(e.to)) return "mode is free or conflict";
    w.mode = e.to;
  },
};

// Lets time that has passed move the plans of others. Returns what moved, and whether its sign reaches the character.
export function movePlans(w) {
  const passed = w.elapsed || 0;
  w.elapsed = 0;
  const moves = [];
  for (const p of w.plans) {
    if (p.status !== "active") continue;
    p.progress += passed;
    if (p.progress < PLAN_PACE) continue;
    const step = p.steps[p.at];
    p.progress = 0;
    p.at++;
    if (step.change) addFact(w, { text: step.change, hidden: true, origin: "plan" });
    moves.push({ plan: p.name, change: step.change, sign: step.sign, noticeable: !!step.sign && (step.reaches === "anywhere" || step.reaches === pc(w).at) });
    if (p.at >= p.steps.length) p.status = "done";
  }
  return moves;
}

// ---- Remembering ----

// What a character did, so that they go on from there.
export function rememberActing(w, id, form) {
  const p = w.entities[id];
  p.lastActed = w.beat + 1;
  delete p.overdue;
  if (form.does) p.gestures = [...(p.gestures || []), str(form.does, 200)].slice(-3);
  p.intends = str(form.intends, 300);
  if (!p.want && form.become) for (const k of ["brief", "want", "fear", "wrong_about", "manner", "wont", "yields_when"]) p[k] = str(form.become[k], 300);
  if (form.says) learn(w, id, `I said: ${form.says}`);
  if (form.thinks) learn(w, id, `I thought: ${form.thinks}`);
}

// The record keeper's form: what one telling added.
export function record(w, f) {
  list(f.facts).slice(0, 4).forEach((x) => addFact(w, { about: x.about, text: x.text, origin: x.origin === "claim" ? "claim" : "narrator" }));
  list(f.learned).slice(0, 6).forEach((t) => learn(w, PC, t));
  applyEffects(w, list(f.things).slice(0, 4).map((t) => ({ type: "thing", name: t.name, brief: t.brief })));
  list(f.people).slice(0, 3).forEach((p) => meet(w, p, pc(w).at));
  list(f.promises).slice(0, 2).forEach((t) => w.promises.push({ id: `p${w.promises.length + 1}`, text: String(t), status: "open", made: w.beat, touched: w.beat }));
  w.promises.forEach((p) => {
    if (list(f.kept).includes(p.id)) p.status = "kept";
    if (list(f.kept).includes(p.id) || list(f.touched).includes(p.id)) p.touched = w.beat;
  });
}

// The story keeper's form: the whole story so far.
export function recordWhole(w, f) {
  w.kept = w.beat;
  w.chronicle = String(f.chronicle).slice(0, 3000);
  w.promises.forEach((p) => { if (list(f.close).includes(p.id) && p.status === "open") p.status = "closed"; });
  w.plans.forEach((p) => { if (list(f.stop_plans).includes(p.id)) p.status = "stopped"; });
  if (f.new_plan && w.plans.filter((p) => p.status === "active").length < 3) addPlan(w, f.new_plan);
  if (f.law && w.laws.length < 7) w.laws.push(str(f.law, 300));
}
