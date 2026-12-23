// What Claude is told. Every question starts with the same description of the spot and the notes around it.
import { describe, placing, readChain, spot } from "./relations.js";
import { CONNECTIONS, containers, dimension, type } from "./world.js";

const lines = (items, f) => items.map((x) => `- ${f(x)}`).join("\n");
const block = (title, text) => (text ? `\n\n## ${title}\n${text}` : "");
const block2 = (title, text) => (text ? `\n${title}:\n${text}` : "");
const connectionsOf = (w, note) => lines(dimension(w, CONNECTIONS).links.filter((l) => l.from === note.title || l.to === note.title), (l) => readChain([l]));
const quote = (s) => JSON.stringify(s);

function setting(w, draft, gathered, v) {
  const t = type(w, draft.type);
  return `You help someone build an imaginary world, one note at a time. The world is called ${quote(w.title)}. Now you work on a note of type "${t.name}".
A good note of this type settles: ${t.settles || "what matters most about it"}.`
    + block("Where the note sits", lines(spot(w, draft), (p) => `${p.dimension.name}: ${place(w, draft, p)}${linked(p)}`) || "Nowhere in particular yet.")
    + block("Notes around it", gathered.map(({ note, relations }) =>
      `### ${note.title} (${note.type}${note.sketch ? ", only sketched so far" : ""})\n${relations.length ? `How it relates to the new note:\n${lines(relations, describe)}` : "It says what the world as a whole is like."}${block2("How it is connected to other notes", connectionsOf(w, note))}\n\n${note.body}`).join("\n\n"))
    + (gathered.length ? `\n\nThese notes are inputs that steer your imagination. They are not rules: carry something over, contrast with it, or leave it aside. Pay attention to how each one relates to the new note. What is above it is its surroundings, what is below it is a detail within it, and what is apart from it is a neighbour, a predecessor or something else, as its links say. Where notes pull in different directions, that tension is often the most interesting material. Never make the new note a summary or an average of them. If you need someone or something that is already there, consider using it before you invent another. The new note may just as well stand on its own: tie it to the others where that adds something, and let the world be larger than what has been written so far.` : "")
    + block("Chosen so far", lines(v.answers, (a) => `${a.question} Answer: ${a.answer}`))
    + block("Directions that did not interest them", v.ignored.length ? `${lines(v.ignored, String)}\nLeave these points out of the note, and do not ask about them or anything close to them again.` : "")
    + block("Their instructions, oldest first", v.instructions.length ? `${lines(v.instructions, String)}\nWhere two of them clash, the later one counts.` : "")
    + block("The note as it is now", v.text.length ? JSON.stringify({ title: v.title, paragraphs: v.text }) : "");
}

// The links of the partitions the note sits in, also when nobody has written about the other end.
const linked = ({ dimension: d, at }) => (d.name === CONNECTIONS ? "" : d.links.filter((l) => at.includes(l.from) || at.includes(l.to)).map((l) => ` (${readChain([l])})`).join(""));

function place(w, draft, { dimension: d, at, opens }) {
  if (d.name === CONNECTIONS) return draft.of ? `the note itself, ${at[0]}` : `something new, connected to ${draft.selection[CONNECTIONS].join(" and ")}`;
  const itself = d.name === type(w, draft.type).opens && (draft.of || placing(w, draft) === "itself") ? "the note describes this itself: " : "";
  if (!opens) return itself + at.map((p) => [p, ...containers(d, p)].join(", in ")).join(" and ");
  const chosen = draft.selection[d.name] || [];
  const how = { inside: `inside ${chosen[0]}`, beside: `next to ${chosen.join(" and ")}`, new: "not inside anything" }[placing(w, draft)];
  const around = containers(d, at[0]).filter((c) => !chosen.includes(c));
  return `something new, ${how}${around.length ? `, in ${around.join(", in ")}` : ""}`;
}

const STYLE = `Write plainly and concretely: particular people, things and habits, not moods and generalities. Leave room for play, so prefer something unresolved over something finished. Whoever reads this note knows the notes around it, so do not repeat what they say, such as what the world is like, unless it means something particular here. Use the language of the notes and instructions.`;

// ---- The forms ----

const text = (description) => ({ type: "string", description });
const list = (items, description) => ({ type: "array", items, ...(description && { description }) });
const object = (properties) => ({ type: "object", properties, required: Object.keys(properties) });

const NOTE = {
  title: text("A short name for what the note is about"),
  paragraphs: list(list(object({
    text: text("One or two sentences"),
    from: text('Where this comes from: the exact title of a note around it if all of it was already in that note, "you" if the person chose or instructed it, and "invented" as soon as anything in it is new'),
  })), "The text of the note: a list of paragraphs, each a list of sentences"),
};
const TITLES = { titles: list({ type: "string" }, "The titles, the best one first") };
const NEW_QUESTIONS = { questions: list(object({ question: text("One short question"), options: list({ type: "string" }, "Two to four options") }), "The new questions") };
const OPEN_QUESTIONS = { open_questions: list(object({
  number: { type: "integer" },
  keep: { type: "boolean", description: "false if the question has become pointless" },
  options: list({ type: "string" }, "The two to four options it should have now: repeat those that still fit, replace the others"),
}), "Every question that is still open, looked at again") };

const INTRODUCTIONS = {
  introduced: list(object({
    name: text("Its name. Without a name, what it is and how it relates to the note, such as: The harbour master of the Salt Famine"),
    type: text("One of the types of notes"),
    text: text("One or two sentences with only what the note says about it. Invent nothing"),
    connection: text('Words that read well between its name and the title of the note, such as "owes money to" or "brought an end to"'),
    places: list(object({ dimension: { type: "string" }, partition: { type: "string" } }), "Where it belongs, only as far as the note says so. Often empty"),
  })),
  known: list(object({ title: text("The exact title of an existing note"), connection: text("Words that read well between the title of this note and that title") })),
  overlaps: list(object({ one: text("The exact title of an existing note"), other: text("The exact title of another"), why: text("Why they may be the same, in one short sentence") }), "Usually empty"),
};

const BEGINNINGS = {
  partitions: list(object({
    dimension: text("The exact name of a dimension"), name: text("A short name"),
    in: text("The partition it is inside, existing or new. Empty if it is not inside anything"),
  })),
  links: list(object({ dimension: text("The exact name of a dimension"), from: { type: "string" }, says: text('Words that read well between the two names, such as "a bridge to"'), to: { type: "string" } }), "How partitions of one dimension are linked. Often empty"),
};

// ---- The questions to Claude ----

const QUESTIONS = `Good questions ask first about what would change the note most: what its type should settle, and where the notes around it disagree. Each question is about one thing, in one short sentence. Its two to four options are short, specific, and differ in kind, not in degree. No option says "other" or "none", because the person can always answer freely.
A new question is about a clearly different matter than every question that is open, answered or ignored. The same question in other words is not new.`;

export const propose = (w, draft, gathered, v) => ({ form: object(NOTE), prompt: `${setting(w, draft, gathered, v)}

## Your task
${v.sketch
    ? `So far this note is only a sketch, made when another note mentioned it. Write it out, in 80 to 180 words unless the instructions ask otherwise. Keep what the sketch says, but give it a proper name as its title if it only has a description. Choose one strong idea and make it particular to this spot.`
    : v.text.length
    ? `Revise the note. Follow the instructions, most of all the last one, and keep everything that was chosen. Where they leave a sentence alone, repeat it word for word, with the same origin. If the note is still thin, complete it.`
    : `Write the note, in 80 to 180 words unless the instructions ask otherwise. Choose one strong idea and make it particular to this spot, so that the note would read differently anywhere else.`}
${STYLE}` });

export const questions = (w, draft, gathered, v, count) => ({ form: object(NEW_QUESTIONS), prompt: `${setting(w, draft, gathered, v)}${block("Questions already open", lines(v.questions, (q) => q.question))}

## Your task
The person builds this note by answering questions. Think of ${count} new ${count === 1 ? "question" : "questions"} for them, building on everything chosen so far${v.questions.length ? " and different from the ones already open" : ""}.
${QUESTIONS}
Use the language of the notes and instructions.` });

export const rewrite = (w, draft, gathered, v, open) => ({ form: object({ ...NOTE, ...OPEN_QUESTIONS, ...NEW_QUESTIONS }), prompt: `${setting(w, draft, gathered, v)}${block("Questions still open", v.questions.map((q, i) => `${i + 1}. ${q.question} Options: ${q.options.join(" / ")}`).join("\n"))}

## Your task
The person builds this note by answering questions and giving instructions. Do three things.
1. Update the note. It says only what they chose or instructed and what the notes around it already establish. Invent nothing else, unless an instruction asks you to; what is not settled stays out. Keep sentences that still hold. Write it as one coherent note, not as a list of answers.
2. Look at every open question again, in the light of where the note is now heading. Drop it if it has become pointless, is already settled, or asks nearly the same as another. If you keep it, replace each option that is incompatible with what was chosen, or has become uninteresting, by one that grows out of the note as it is now. Leave options that still fit as they are.
3. Think of new questions, so that ${open} are open again: ${open - v.questions.length} new, plus one for each one you dropped. Build on everything chosen so far.
${QUESTIONS}
${STYLE}` });

export const introductions = (w, draft, v, most) => ({ form: object(INTRODUCTIONS), prompt: `You help someone build an imaginary world, one note at a time. The world is called ${quote(w.title)}. They are about to keep this note of type "${draft.type}":

## ${v.title}
${v.text.map((p) => p.map((s) => s.text).join(" ")).join("\n\n")}${block("Existing notes", lines(w.notes.filter((n) => n.id !== draft.of), (n) => `${n.title} (${n.type}${n.sketch ? ", sketch" : ""}): ${n.body.length > 240 ? `${n.body.slice(0, 240)}…` : n.body.replace(/\s+/g, " ")}`))}${block("Dimensions and their partitions", lines(w.dimensions.filter((d) => d.partitions.length), (d) => `${d.name}: ${d.partitions.map((p) => p.name).join(", ")}`))}${block("Types of notes", lines(w.types, (t) => `${t.name}: ${t.settles}`))}

## Your task
1. introduced: list who and what this note brings into the world that has no note yet, and that someone may want to know more about. Only particular ones, such as "the harbour master" or "a hidden salt store", not general ones, such as "fishermen" or "a boat". At most ${most}, and only what this note leans on or leaves open: a passing mention does not count. Often there is just one, or none.
2. known: list the existing notes that this note mentions or is directly tied to. If something it mentions is probably the same as an existing note, it belongs here. Being in the same place or time is not enough.
3. overlaps: list pairs of existing notes that are probably about one and the same person, place or thing. Leave out any doubtful pair.
Use the language of the note.` });

export const beginnings = (w, whole) => ({ form: object(BEGINNINGS), prompt: `You help someone build an imaginary world, one note at a time. The world is called ${quote(w.title)}. This is what it is like:

${whole.body}${block("Its dimensions, with their partitions so far", lines(w.dimensions, (d) => `${d.name}: ${d.partitions.map((p) => p.name).join(", ") || "none yet"}`))}

## Your task
Suggest the first partitions, so that there is somewhere to start: 4 to 8 in all. Begin with what the description names or clearly implies, such as its places, groups, peoples and periods. Then add only what it calls for. Leave a dimension alone if the description says nothing about it. Link partitions where the way they are connected matters. Give names only, because the notes about them come later.
Use the language of the description.` });

export const titles = (w, draft, gathered, v, before) => ({ form: object(TITLES), prompt: `${setting(w, draft, gathered, v)}${block("Titles that did not convince them", lines([v.title, ...before].filter(Boolean), String))}${block("Titles of other notes, which are taken", lines(w.notes.filter((n) => n.id !== draft.of), (n) => n.title))}

## Your task
Suggest 5 other titles for the note as it is now. A title is the name of what the note is about, as people in this world would say it: a person's own name, what a place is called, what an event is remembered as. Keep each one short, make them differ in kind, and let them sound as if they belong beside the names around it. Do not change the note itself.
Use the language of the note.` });
