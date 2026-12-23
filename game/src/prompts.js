// What each agent is told. Every agent gets one narrow question and only what it may know.
import { PC, pc, here, inside, placeOf, wayTo, relevantFacts, wornWords } from "./world.js";

const j = (x) => JSON.stringify(x, null, 1);
const JSON_ONLY = "Reply with one JSON object and nothing else.";
const quote = (s) => `<<<\n${s}\n>>>`;

// ---- Views: who sees what ----

const nameOf = (w, id) => w.entities[id]?.name || id;

function thingView(w, t) {
  return { id: t.id, name: t.name, brief: t.brief || undefined, conditions: t.conditions?.length ? t.conditions : undefined };
}

function truthOf(w, e) {
  const { known, lastActed, overdue, gestures, sketched, exits, at, gone, ...rest } = e;
  const out = { ...rest };
  if (e.kind !== "place") {
    const holds = inside(w, e.id).map((t) => ({ ...thingView(w, t), noticed_by_player: t.known }));
    if (holds.length) out.has = holds;
  }
  if (e.kind === "thing" && !known) out.noticed_by_player = false;
  if (w.knows[e.id]?.length) out.knows_or_believes = w.knows[e.id].slice(-25).map((k) => k.text);
  return out;
}

// The referee sees the whole truth, with detail for what is near and one line for the rest.
function refereeView(w) {
  const place = here(w);
  const near = new Set([place.id, PC, ...inside(w, place.id).map((e) => e.id)]);
  const others = Object.values(w.entities).filter((e) => !near.has(e.id) && !e.gone && e.kind !== "thing");
  return j({
    place: { ...truthOf(w, place), exits: place.exits.map((x) => ({ ...x, name: nameOf(w, x.to) })) },
    player_character: truthOf(w, pc(w)),
    present: inside(w, place.id).filter((e) => e.id !== PC).map((e) => truthOf(w, e)),
    elsewhere: others.map((e) => ({ id: e.id, kind: e.kind, name: e.name, at: e.at ?? undefined, within_earshot: e.kind === "person" && !!wayTo(w, place.id, e.at) || undefined, brief: e.brief, means_to: e.intends, exits: e.exits?.map((x) => `${x.to} (${x.state})`) })),
    laws_of_this_world: w.laws,
    facts: relevantFacts(w).map((f) => `${f.about ? `[${f.about}] ` : ""}${f.text}${f.hidden ? " (HIDDEN from the player)" : ""}${f.origin === "claim" ? " (only claimed by someone)" : ""}`),
    plans_moving_offscreen: w.plans.filter((p) => p.status === "active").map((p) => ({ id: p.id, name: p.name, who: p.who, want: p.want, stops_if: p.stops_if, done: p.steps.slice(0, p.at).map((s) => s.change), next: p.steps[p.at]?.change })),
    earlier_rulings: w.rulings.slice(-15),
    mode: w.mode, time: w.clock,
  });
}

// The narrator sees only what the character can perceive or knows. No secrets, motives, beliefs or hidden rolls.
// How something looks is included only when it is new or the player looks at it: what the narrator reads, it repeats.
export function narratorView(w, looksAt = []) {
  const place = here(w);
  const show = (e) => !w.described?.includes(e.id) || looksAt.includes(e.id);
  return j({
    place: { name: place.name, looks: show(place) ? place.brief : undefined, conditions: place.conditions },
    ways_out: place.exits.filter((x) => x.state !== "hidden").map((x) => ({ via: x.via, state: x.state, leads_to: w.entities[x.to].sketched ? nameOf(w, x.to) : "not visited yet" })),
    things_here: inside(w, place.id).filter((e) => e.kind === "thing" && e.known).map((t) => ({ ...thingView(w, t), id: undefined, ...(show(t) ? {} : { brief: undefined }) })),
    people_here: inside(w, place.id).filter((e) => e.kind === "person" && e.id !== PC && !e.conditions.includes("unseen")).map((p) => ({
      name: p.name, a_group: p.group, looks: show(p) ? p.looks : undefined, way_of_speaking: p.manner, conditions: p.conditions, state: p.health === 0 ? "out of the fight" : p.health < p.maxHealth ? "hurt" : undefined,
    })),
    player_character: { name: pc(w).name, concept: pc(w).brief, health: `${pc(w).health} of ${pc(w).maxHealth}`, conditions: pc(w).conditions, carries: inside(w, PC).map((t) => t.name) },
    character_knows: (w.knows[PC] || []).slice(-25).map((k) => k.text),
    time: w.clock,
  });
}

const story = (w, n) => w.recent.slice(-n).map((b) => `${b.player ? `PLAYER: ${b.player}\n` : ""}GAME MASTER: ${b.text}`).join("\n\n");

const table = (w) => `Premise: ${w.agreement.premise}
Tone: ${w.agreement.tone}
Language of the game: ${w.agreement.language}
Must never appear: ${w.agreement.out.join("; ") || "(nothing listed)"}
Agreed house rules: ${w.agreement.rules.join("; ") || "(none)"}`;

// ---- Setup ----

const PEOPLE_RULE = "Anyone who lives, or could want something, belongs in people and never in things or in a description alone. A group that acts together, such as guests, a crew or a pack, is one entry with \"group\": true.";
const PERSON = `{"id": "short_id", "name": "...", "group": false, "looks": "what anyone can see", "brief": "who they really are", "want": "...", "fear": "...", "wrong_about": "something they believe that is false", "manner": "how they speak and move", "wont": "a line they will not cross", "yields_when": "when they flee or give in", "attitude": "hostile|wary|neutral|friendly|devoted", "health": 1, "knows": ["..."], "carries": ["..."]}`;
const PLACE = `"things": [{"id": "short_id", "name": "...", "brief": "...", "hidden": false}],
  "people": [${PERSON}],
  "exits": [{"name": "the place beyond", "hint": "one line on what it probably is", "via": "a low door", "state": "open|closed|locked|blocked|hidden"}]`;

export function setupPrompt({ seed, character, tone, out }) {
  return `You prepare a tabletop role-playing game for one player, as a skilled game master would. You prepare a situation, not a plot: do not decide what the player will do or how it ends.

The player's seed for the world:
${quote(seed || "(none: surprise the player)")}
The player's character: ${character ? quote(character) : "(not given: invent one that belongs in this world and has a reason to act right now)"}
Tone: ${tone || "whatever suits the seed"}
Must never appear: ${out?.length ? out.join("; ") : "(nothing listed)"}

How to do it well:
- Keep everything the seed says. Think of several directions, and avoid the first one that everybody would pick. Avoid stock names and stock taverns.
- A world has 3 or 4 laws: short, with consequences, saying what makes this world different. Things in the world follow from them.
- Start small: one place, one to three people in it, and something already happening that the character cannot ignore. Everything further away stays a single hint until play gets there.
- People want things, are wrong about things, and do not exist for the player's sake. Anyone who already knows the character says so, by name, in "knows". Their health is 1 (ordinary), 3 (tough) or 6 (formidable).
- ${PEOPLE_RULE}
- Give one or two plans of others that move on by themselves in four steps. Each step has a sign that could be noticed.
- Secrets must be findable, and must follow from the laws and people. Two or three.
- The character has three specific strengths and one weakness, in a few words each ("picks locks", "can't stay quiet"), and carries two to four things.
- Write everything in the language of the seed.

${JSON_ONLY} Shape:
{
 "title": "two to four words", "premise": "two sentences the player may read, without secrets", "tone": "a few words", "language": "English",
 "time": "time of day", "laws": ["..."],
 "character": {"name": "...", "concept": "one sentence", "looks": "what a stranger sees", "want": "...", "strengths": ["", "", ""], "weakness": "...", "carries": ["..."], "knows": ["what they know of this situation"]},
 "place": {"id": "short_id", "name": "...", "brief": "what it looks like",
  ${PLACE}},
 "people_elsewhere": [PERSON, at most two],
 "plans": [{"id": "short_id", "name": "...", "who": "person or group", "want": "...", "stops_if": "...", "steps": [{"change": "what becomes true", "sign": "what can be noticed", "reaches": "anywhere|<place id>|none"}]}],
 "secrets": ["..."],
 "opening": "what is happening at this very moment that the character cannot ignore, without secrets"
}`;
}

// ---- Referee: understand, find who answers, settle ----

const EFFECTS = `{"type":"move","who":"<person id>","to":"<place id>"}  the character of the player is "${PC}"
{"type":"new_place","id":"short_id","name":"...","hint":"...","from":"<place id>","via":"...","state":"open"}  only for a place not listed yet
{"type":"exit","from":"<place id>","to":"<place id>","state":"open|closed|locked|blocked|hidden"}
{"type":"thing","id":"short_id","name":"...","brief":"...","at":"<place or person id>"}  a thing that turns out to exist
{"type":"reveal","what":"<id>"}  a thing the player had not noticed becomes known
{"type":"give","what":"<thing id>","to":"<person or place id>"}  take, hand over, put down
{"type":"gone","what":"<thing id>"}  used up or destroyed
{"type":"condition","who":"<id>","add":"...","remove":"..."}
{"type":"harm","who":"<person id>","level":"light|serious|severe"}
{"type":"heal","who":"<person id>","amount":1}
{"type":"learn","who":"<person id>","text":"what they now know or believe"}
{"type":"attitude","who":"<person id>","shift":1}  or -1
{"type":"fact","about":"<id>","text":"...","hidden":true}
{"type":"plan","id":"<plan id>","shift":1}  1 helped, -1 hindered, "stop" ended
{"type":"time","amount":"moment|minutes|hours|night","clock":"new time of day, if it changed"}
{"type":"mode","to":"free|conflict"}`;

const RESULT = `{"perceived": "what the player's character perceives as a result, plainly, without secrets", "effects": [...], "noticed": [{"who": "<person id>", "sees": "what this person perceives of it, which may be partial", "reacts": true}]}`;

export function refereePrompt(w, input, extra = {}) {
  return `You are the referee of a tabletop role-playing game. You guard what is true and rule on what the player tries. You do not narrate. You see everything, and hidden things stay hidden.

# The table
${table(w)}

# The truth
${refereeView(w)}

# The story so far
${w.chronicle || "(just begun)"}

# The last exchanges
${story(w, 6) || "(none)"}

# The player now says
${quote(input)}
${extra.threat ? `\nAn attack is under way: ${nameOf(w, extra.threat.by)} ${extra.threat.how} (${extra.threat.level} harm). The player's words are the response to it. This must be a roll: success means the attack does no harm, failure means it lands.\n` : ""}${extra.deathMove ? `\nThis is the character's final glorious act. It succeeds completely: use "just_happens".\n` : ""}
# How to rule
1. Understand it. Judge the bare action (what is done, to what, how, with what), never how well it is worded. Do not make an action bigger than it was said: leaning on a door is not breaking it. If the player describes several actions, rule on the first one that is uncertain or changes the situation, with the harmless ones before it, and name the rest in "left_over".
2. Something the player assumes to be there becomes true if it is small, plausible here, contradicts nothing, and does not solve the challenge by itself: add it with a "thing" or "fact" effect. Otherwise the character simply finds that it is not so. Never explain that a secret is the reason.
3. Settle it with the first source that answers: an established fact, a rule, an earlier ruling, a law of this world, your judgment of what would plausibly follow, or invention.
4. Choose "kind":
 - "just_happens": nothing uncertain is at stake, or a fact settles it. Looking around, asking what the character knows, walking through an open door, ordinary talk. Fill in "result".
 - "roll": the result is uncertain and matters. Fill in "roll" with all four results.
 - "cannot": the character would know this is impossible. Costs nothing. Fill in "result.perceived" with what could work instead.
 - "ask_player": only if two readings would lead to very different results. Put the question in "say".
 - "out_of_story": the player talks about the game itself. Answer in "say", without revealing secrets. If you applied a rule wrongly or forgot a fact, admit it and correct it with "result.effects". If the player wants a rule or result bent, put that wish in "wish" and do not grant it yourself. If the player finds that someone should have acted by now, or that nothing is moving, agree if it is fair, put that person's id in "nudge", and they will act in the next exchange.
5. When rolling: "level" is easy (88%), fair (72%), hard (50%) or extreme (25%) for an ordinary person. "shifts" are established facts that help (1) or hinder (-1): at most one strength, the weakness, a tool, an earlier failed try in the same situation. "danger" is how bad it can get: low, medium or high. Follow earlier rulings in similar cases.
 "hidden" is true for searching, noticing, being noticed, and being believed or read by someone.
 If danger is high and nothing in the story has signalled it yet, use "just_happens" with a clear warning sign in "perceived", so that the player can still step back.
6. A success gives the player what the action was reasonably after. A failure changes something, so that the story does not get stuck. "cost" and "twist" are added on top when the dice say so.
7. "perceived" is a note for the narrator, not a text for the player: only what is new or different because of this action, in at most 40 plain words. No atmosphere, and nothing that merely goes on as before.
   "perceived" and "sees" describe the outside of things only. The player is never told what someone else thinks or believes. A successful attempt to read a person gets a clear outward sign.
   Other characters answer for themselves, right after your ruling, each through an agent of their own. So never write what they say or decide, not even in short, and never decide that someone keeps waiting, stays away or does nothing. "perceived" stops before their answer.
8. Everything that changes must be in "effects"; "perceived" may not claim a change that is not there. To go somewhere the character needs an open exit; if it is closed but not locked, they can walk through. Use the ids given above. Add a "time" effect only when more than a moment passes.
9. Lying: if the listener knows for certain that it is false, no roll. Otherwise a hidden roll, with a "learn" effect that says what the listener now believes.
10. "noticed" lists the people who perceive it: those present, and those within earshot, such as behind a door. When the character speaks, "sees" quotes the words exactly, for those who can hear them. Set "reacts" to true for anyone spoken to, attacked or hindered, or who has a reason to act now. Someone who wants to stop the character and still can means: mode conflict. Back to free as soon as nobody can or wants to stop anyone.

# Effects you can use
${EFFECTS}

${JSON_ONLY} Shape:
{
 "reading": {"goal": "...", "action": "...", "target": "...", "looks_at": ["ids of the place, things or people the character now looks at or examines"], "left_over": ""},
 "source": "fact|rule|ruling|law|judgment|invention", "why": "one sentence",
 "kind": "just_happens|roll|cannot|ask_player|out_of_story",
 "say": "", "wish": "", "nudge": "",
 "result": ${RESULT},
 "roll": {"level": "fair", "shifts": [{"why": "...", "by": 1}], "danger": "low", "hidden": false,
  "success": ${RESULT},
  "cost": {"perceived": "...", "effects": []},
  "failure": ${RESULT},
  "twist": {"perceived": "...", "effects": []}}
}
Leave out "result" or "roll" when it does not apply.`;
}

// ---- Inventor: fill in a place when play gets there ----

export function inventorPrompt(w, placeId) {
  const p = w.entities[placeId];
  const from = p.exits.map((x) => ({ via: x.via, place: nameOf(w, x.to), looks: w.entities[x.to].brief }));
  const people = Object.values(w.entities).filter((e) => e.kind === "person" && e.id !== PC);
  return `You invent what exists in a tabletop role-playing game at the moment play gets there, so that it seems to have always been there.

# The table
${table(w)}
Laws of this world: ${j(w.laws)}

# What is known
The character enters: ${p.name} (${p.brief || "nothing else is known about it"})
It connects to: ${j(from)}
Facts: ${j(relevantFacts(w).map((f) => f.text + (f.hidden ? " (hidden)" : "")))}
People in the world: ${j(people.map((e) => ({ id: e.id, name: e.name, at: placeOf(w, e.id) || "elsewhere", want: e.want, brief: e.brief })))}
Places in the world: ${j(Object.values(w.entities).filter((e) => e.kind === "place").map((e) => ({ id: e.id, name: e.name })))}
Things already here: ${j(inside(w, placeId).filter((e) => e.id !== PC).map((e) => e.name))}
Open promises to the player: ${j(w.promises.filter((q) => q.status === "open").map((q) => q.text))}
Plans of others: ${j(w.plans.filter((q) => q.status === "active").map((q) => `${q.who}: ${q.want}`))}

# How to invent
- Let it follow from the laws, the neighbouring places and what was said about it. Never contradict a fact.
- Reuse before adding: someone or something already known is often better than someone new. To bring in a person who is elsewhere, give only their id.
- Weigh three ideas that really differ, then choose the one that fits best and gives the player something to act on.
- Not every place holds a danger or a person. Leave room. But whoever is already known or said to be here must be in "people".
- ${PEOPLE_RULE}
- One to three exits besides the way in. An exit to an existing place gives its "id".

${JSON_ONLY} Shape:
{
 "ideas": ["one line", "one line", "one line"], "chosen": "which, and why",
 "place": {"brief": "what it looks like, two sentences",
  ${PLACE},
  "hidden": ["something true here that can be found out; may be empty"]}
}`;
}

// ---- Turn picker: who is next, and nothing else ----

export function pickerPrompt(w, input, told, candidates) {
  return `You decide who gets the next turn in a tabletop role-playing game. You see everything, secrets included, but you say only who is next. That character then decides for themselves what to say or do.

# The truth
${refereeView(w)}

# The last exchanges
${story(w, 3) || "(none)"}

# The player just said
${quote(input)}

# What has happened since, in order
${told.map((t) => `- ${t}`).join("\n") || "- nothing yet"}

# Who could be next
${j(candidates)}
Or "player": the moment rests, and the player can act.

# How to choose
- Who has the strongest reason to respond right now: spoken to, touched by it, provoked, hiding something that came close, or about to do what they meant to do?
- Someone who was asked something usually answers first.
- Characters may respond to each other, and not only to the player, when they have something at stake in it.
- Choose "player" when someone waits for the player's answer, when what follows is up to the player, or when nobody has a real reason. A silence can be the best answer.
- Do not give everyone a turn just because they are there. But someone who has done nothing for several exchanges and meant to do something should get to do it.

${JSON_ONLY} Shape:
{"next": "<one of: ${[...candidates.map((c) => c.id), "player"].join(", ")}>"}`;
}

// ---- A character, who knows only their own view ----

export function characterPrompt(w, id, sees, since = 0) {
  const p = w.entities[id];
  const place = w.entities[p.at];
  const others = () => inside(w, p.at).filter((e) => e.kind === "person" && e.id !== id).map((e) => ({
    id: e.id, name: e.id === PC ? them : e.name, looks: e.looks || undefined, conditions: e.conditions,
  }));
  // The player's character has a name here only if this person knows it.
  const known = (w.knows[id] || []).some((k) => k.text.includes(pc(w).name.split(" ")[0]));
  const them = known ? pc(w).name : "the stranger";
  const way = p.at === pc(w).at ? null : wayTo(w, p.at, pc(w).at);
  const blank = !p.want;
  const fighting = w.mode === "conflict";
  return `You are ${p.name}, ${p.group ? "a group of characters who act together" : "a character"} in a tabletop role-playing game. You are not the narrator and not on the player's side. You know only what is written here.

${blank ? `Nothing is settled about you yet except how you look: ${p.looks || "unknown"}. Decide who you are in "become", so that it fits everything below.` : `Who you are: ${p.brief}`}
You want: ${p.want}
You fear: ${p.fear}
Your manner: ${p.manner}
You will not: ${p.wont}
You flee or give in when: ${p.yields_when || "it is plainly not worth it"}
You are ${p.attitude} towards ${them}. Health: ${p.health} of ${p.maxHealth}. ${p.conditions.length ? `Condition: ${p.conditions.join(", ")}.` : ""}
You know or believe: ${j([...(w.knows[id] || []).slice(-30).map((k) => k.text), p.wrong_about].filter(Boolean))}
You carry: ${j(inside(w, id).map((t) => ({ id: t.id, name: t.name })))}
Around you: ${place.name}. ${place.brief} Ways out: ${j(place.exits.filter((x) => x.state !== "hidden").map((x) => ({ to: x.to, via: x.via, state: x.state })))}
Things here: ${j(inside(w, p.at).filter((e) => e.kind === "thing" && e.known).map((t) => ({ id: t.id, name: t.name })))}
Others here: ${j(others())}
${way ? `${them} is not here, but just beyond ${way.via} (${way.state}): close enough to hear you if you raise your voice.\n` : ""}Everyone in this world knows: ${j(w.laws)}
${w.agreement.out.length ? `Never bring up: ${w.agreement.out.join("; ")}` : ""}

What you perceive right now:
${quote(sees)}
${p.gestures?.length ? `What others last saw you do: ${j(p.gestures)}. Do not repeat a gesture; if nothing new can be seen, leave "does" empty.` : ""}
${p.intends ? `You had in mind: ${p.intends}` : ""}
${since > 1 ? `It has been ${since} exchanges since you last did anything. The time is now: ${w.clock}. If what you were doing is done, or would be by now, do the next thing. Do what you promised, or have a reason not to.` : ""}

What do you do? Act from what you want and believe, also when that is inconvenient for ${them}. Believing someone is not obeying them. Would you do this if ${them} were nobody special? One action, and at most two or three sentences of speech, in ${w.agreement.language}. Doing nothing is allowed.
${fighting ? "This is a conflict: decide whether you press on, change your approach, flee or give in." : "Use violence only if you really would."}

You may cause these effects, only through your own act:
{"type":"move","who":"${id}","to":"<place id>"}, {"type":"give","what":"<thing id>","to":"<person or place id>"}, {"type":"exit","from":"<place id>","to":"<place id>","state":"open|closed|locked","with":"<id of the key or tool you carry, for a locked way>"}, {"type":"attitude","who":"${id}","shift":1 or -1}, {"type":"learn","who":"${id}","text":"what you now believe"}, {"type":"condition","who":"${id}","add":"...","remove":"..."}

${JSON_ONLY} Shape:
{"thinks": "private, one sentence", "says": "${way ? `exact words, only if ${them} can hear them; otherwise empty` : "exact words, or empty"}", "does": "${way ? `only what ${them} could hear or see of it from beyond ${way.via}, or empty` : "what others can see you do, or empty"}", "intends": "what you mean to do next, and when", "effects": [], "attack": null${blank ? `, "become": {"brief": "who you really are", "want": "...", "fear": "...", "wrong_about": "...", "manner": "how you speak and move; perhaps without words", "wont": "...", "yields_when": "..."}` : ""}}
If you attack ${them}, "attack" is {"how": "swings a boathook at them", "level": "light|serious|severe"} and "does" stops just before it lands.`;
}

// ---- Narrator ----

export function narratorPrompt(w, input, told, looksAt) {
  const worn = wornWords(w);
  return `You are the narrator of a tabletop role-playing game. Everything below is settled; you tell it.

# The table
${table(w)}

# What the character can perceive or knows
${narratorView(w, looksAt)}

# The last exchanges
${story(w, 3) || "(this is the opening of the game)"}

# The player says
${input ? quote(input) : "(nothing yet)"}

${worn.length ? `# Worn out
These words were in most of your last passages: ${worn.join(", ")}.
The player has noticed. Do not bring back any smell, sound, warmth, touch, light or gesture from this list, also not in other words, unless it has just changed or the player pays attention to it. Plain words that are needed to say what happens, such as the name of an object in use, are fine.

` : ""}# What happens, already settled (notes, not sentences to copy)
${told.map((t) => `- ${t}`).join("\n")}

# How to tell it
- Second person, present tense, in ${w.agreement.language}. In the tone of the table, with this world's own details. Concrete, no purple prose.
- ${input ? "As short as the moment allows. An ordinary action or answer takes one to four sentences. Only a new place, a turn in the story or real danger earns more, up to 120 words." : "Up to 180 words: who and where the character is, and what is happening right now."}
- Tell all of what is settled, in order, and nothing that contradicts it. Small atmosphere is fine. Do not add new people, ways out, clues, objects that could solve something, or results.
- Speech listed above is spoken exactly as given, once. Other characters say nothing else: leave out any other words of theirs, also where the list seems to contain them.
- Never decide what the player's character says, feels, thinks or does beyond what the player said.
- Do not hint that something is hidden, and do not mention dice, rules or health numbers.
- Atmosphere comes from what changes. At most one sensory detail in a passage, one the player has not had before, and none at all is often better. Do not describe again what was described before, and do not end on the mood of the room.
- Stop at the first moment the player could act. No list of options, and no "What do you do?".

Write only the narration, as plain text without Markdown.`;
}

// ---- Remember: from words to records ----

export function rememberPrompt(w, input, text) {
  const known = [...inside(w, pc(w).at), here(w), ...inside(w, PC)].map((e) => ({ id: e.id, name: e.name, brief: e.brief }));
  return `You keep the records of a tabletop role-playing game. Below is what was just told to the player. Record only what is new and worth holding on to: usually nothing to three things.

Already recorded near the character: ${j(known)}
What the character already knows: ${j((w.knows[PC] || []).slice(-25).map((k) => k.text))}
Known facts: ${j(w.facts.filter((f) => !f.hidden).slice(-40).map((f) => f.text))}
Open promises: ${j(w.promises.filter((p) => p.status === "open").map((p) => ({ id: p.id, text: p.text })))}

The player said:
${quote(input || "(nothing, this is the opening)")}
The game master told:
${quote(text)}

Rules:
- As precise as the words and no more precise. "A few guards" stays "a few guards".
- A fact is worth recording only if the world would be wrong without it an hour later. Leave out sensations, moods, gestures, where someone stands, sounds that go on, and anything already known in other words.
- "narrator" is told as true. "claim" was said by a character and may be false.
- "learned": what the player's character now knows that matters later.
- "things": objects the text mentions as present that are not recorded yet and that someone could pick up or use.
- "people": people or groups the text shows as present that are not recorded yet. ${PEOPLE_RULE}
- "promises": something given so much weight that the player will expect it to matter: a name, a hint, a question left hanging. Usually none.
- "touched": ids of open promises that came back. "kept": ids of promises now answered.
Empty lists are normal. Write in ${w.agreement.language}.

${JSON_ONLY} Shape:
{"facts": [{"about": "<id or empty>", "text": "...", "origin": "narrator|claim"}], "learned": ["..."], "things": [{"name": "...", "brief": "..."}], "people": [{"name": "...", "looks": "...", "group": false}], "promises": ["..."], "touched": [], "kept": []}`;
}

// ---- Story keeper: the slower loop ----

export function keeperPrompt(w) {
  return `You are the story keeper of a tabletop role-playing game. Between exchanges you look at the whole. You prepare; you do not decide what the player will do.

# The table
${table(w)}
Laws: ${j(w.laws)}

# The truth
${refereeView(w)}

# Story so far
${w.chronicle || "(none yet)"}

# Recent exchanges
${story(w, 8)}

# Promises to the player
${j(w.promises)}
# Plans
${j(w.plans.map((p) => ({ id: p.id, name: p.name, status: p.status, want: p.want, step: `${p.at} of ${p.steps.length}` })))}

Do this:
1. "chronicle": the whole story so far in at most 250 words, in ${w.agreement.language}. Keep names, debts, grudges, and what the player cared about. It includes nothing the player has not seen.
2. "close": ids of promises that no longer matter.
3. "stop_plans": ids of plans that what happened has made impossible or pointless.
4. "new_plan": if fewer than two plans are active and someone now has a reason to act, one new plan that follows from what the player did. Otherwise null.
5. "law": if several rulings point to an unwritten law of this world, write it. Usually empty.

${JSON_ONLY} Shape:
{"chronicle": "...", "close": [], "stop_plans": [], "new_plan": null or {"id": "short_id", "name": "...", "who": "...", "want": "...", "stops_if": "...", "steps": [{"change": "...", "sign": "...", "reaches": "anywhere|<place id>|none"}]}, "law": ""}`;
}
