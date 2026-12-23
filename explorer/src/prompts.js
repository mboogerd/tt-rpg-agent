// What Claude is told. Every question starts with the same description of the spot and the notes around it.
import { describe, placing, spot } from "./relations.js";
import { containers, type } from "./world.js";

const lines = (items, f) => items.map((x) => `- ${f(x)}`).join("\n");
const block = (title, text) => (text ? `\n\n## ${title}\n${text}` : "");
const quote = (s) => JSON.stringify(s);

function setting(w, draft, gathered, v) {
  const t = type(w, draft.type);
  return `You help someone build an imaginary world, one note at a time. The world is called ${quote(w.title)}. Now you work on a note of type "${t.name}".
A good note of this type settles: ${t.settles || "what matters most about it"}.`
    + block("Where the note sits", lines(spot(w, draft), (p) => `${p.dimension.name}: ${place(w, draft, p)}`) || "Nowhere in particular yet.")
    + block("Notes around it", gathered.map(({ note, relations }) =>
      `### ${note.title} (${note.type})\nHow it relates to the new note:\n${lines(relations, describe)}\n\n${note.body}`).join("\n\n"))
    + (gathered.length ? `\n\nThese notes are inputs that steer your imagination. They are not rules: carry something over, contrast with it, or leave it aside. Pay attention to how each one relates to the new note. What is above it is its surroundings, what is below it is a detail within it, and what is apart from it is a neighbour, a predecessor or something else, as its links say. Where notes pull in different directions, that tension is often the most interesting material. Never make the new note a summary or an average of them.` : "")
    + block("Chosen so far", lines(v.answers, (a) => `${a.question} Answer: ${a.answer}`))
    + block("Directions that did not interest them", v.ignored.length ? `${lines(v.ignored, String)}\nLeave these points out of the note, and do not ask about them or anything close to them again.` : "")
    + block("Their instructions, oldest first", v.instructions.length ? `${lines(v.instructions, String)}\nWhere two of them clash, the later one counts.` : "")
    + block("The note as it is now", v.text.length ? JSON.stringify({ title: v.title, paragraphs: v.text }) : "");
}

function place(w, draft, { dimension: d, at, opens }) {
  const itself = d.name === type(w, draft.type).opens && placing(w, draft) === "itself" ? "the note describes this itself: " : "";
  if (!opens) return itself + at.map((p) => [p, ...containers(d, p)].join(", in ")).join(" and ");
  const chosen = draft.selection[d.name] || [];
  const how = { inside: `inside ${chosen[0]}`, beside: `next to ${chosen.join(" and ")}`, new: "not inside anything" }[placing(w, draft)];
  const around = containers(d, at[0]).filter((c) => !chosen.includes(c));
  return `something new, ${how}${around.length ? `, in ${around.join(", in ")}` : ""}`;
}

const STYLE = `Write plainly and concretely: particular people, things and habits, not moods and generalities. Leave room for play, so prefer something unresolved over something finished. Use the language of the notes and instructions.`;

// ---- The forms ----

const text = (description) => ({ type: "string", description });
const list = (items, description) => ({ type: "array", items, ...(description && { description }) });
const object = (properties) => ({ type: "object", properties, required: Object.keys(properties) });

const NOTE = {
  title: text("A short name for what the note is about"),
  paragraphs: list(list(object({
    text: text("One or two sentences"),
    from: text('Where this comes from: the exact title of a note around it if it carries something over from that note, "you" if the person chose or instructed it, and "invented" otherwise'),
  })), "The text of the note: a list of paragraphs, each a list of sentences"),
};
const NEW_QUESTIONS = { questions: list(object({ question: text("One short question"), options: list({ type: "string" }, "Two to four options") }), "The new questions") };
const OPEN_QUESTIONS = { open_questions: list(object({
  number: { type: "integer" },
  keep: { type: "boolean", description: "false if the question has become pointless" },
  options: list({ type: "string" }, "The two to four options it should have now: repeat those that still fit, replace the others"),
}), "Every question that is still open, looked at again") };

// ---- The questions to Claude ----

const QUESTIONS = `Good questions ask first about what would change the note most: what its type should settle, and where the notes around it disagree. Each question is about one thing, in one short sentence. Its two to four options are short, specific, and differ in kind, not in degree. No option says "other" or "none", because the person can always answer freely.
A new question is about a clearly different matter than every question that is open, answered or ignored. The same question in other words is not new.`;

export const propose = (w, draft, gathered, v) => ({ form: object(NOTE), prompt: `${setting(w, draft, gathered, v)}

## Your task
${v.text.length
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
1. Update the note. It says only what they chose or instructed and what the notes around it already establish. Invent nothing else, unless an instruction asks you to; what is not settled stays out. Keep sentences that still hold.
2. Look at every open question again, in the light of where the note is now heading. Drop it if it has become pointless, is already settled, or asks nearly the same as another. If you keep it, replace each option that is incompatible with what was chosen, or has become uninteresting, by one that grows out of the note as it is now. Leave options that still fit as they are.
3. Think of new questions, so that ${open} are open again: ${open - v.questions.length} new, plus one for each one you dropped. Build on everything chosen so far.
${QUESTIONS}
${STYLE}` });
