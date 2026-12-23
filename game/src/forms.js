// Agents answer by filling in a form. This file asks for one, and checks a ruling before it is used.
import * as W from "./world.js";
import * as R from "./rules.js";

export const arr = (x) => (Array.isArray(x) ? x : []);

// Asks an agent to fill in a form, and once more with the objections if the form cannot be carried out.
export async function ask(agents, role, prompt, check) {
  let problems = [];
  let form;
  for (let attempt = 0; attempt < 2; attempt++) {
    const again = problems.length ? `\n\nYour previous answer could not be carried out:\n${problems.map((p) => `- ${p}`).join("\n")}\nAnswer again, corrected.` : "";
    try {
      form = await agents.json(role, prompt + again);
      problems = form && typeof form === "object" ? check(form) : ["not a JSON object"];
    } catch (e) {
      if (e?.code !== "invalid_json" || attempt) throw e;
      problems = ["it was not one valid JSON object, or it was too long"];
      form = null;
    }
    if (!problems.length) return { form, problems };
  }
  return { form, problems };
}

// The objections to a ruling: something is missing, impossible, or not for the referee to decide.
export function checkRuling(w, f, input) {
  return [...incomplete(w, f), ...speaksForOthers(f, input)];
}

function incomplete(w, f) {
  if (!R.KINDS.includes(f.kind)) return [`"kind" must be one of ${R.KINDS.join(", ")}`];
  if (f.kind === "ask_player" || f.kind === "out_of_story") return f.say ? [] : [`"say" is missing`];
  if (w.threat && f.kind === "just_happens" && !w.glory) return ["an attack is under way, so the response must be a roll"];
  const tryOut = (effects, limits) => W.applyEffects(W.clone(w), effects, limits);
  if (f.kind !== "roll") return f.result?.perceived ? tryOut(f.kind === "cannot" ? [] : f.result.effects) : [`"result.perceived" is missing`];
  const r = f.roll;
  if (!r?.success?.perceived || !r?.failure?.perceived) return [`"roll" needs "success" and "failure", each with "perceived"`];
  if (!R.LEVELS.includes(r.level)) return [`"level" must be one of ${R.LEVELS.join(", ")}`];
  return R.OUTCOMES.flatMap((o) => tryOut(R.combine(r, o).effects, { danger: r.danger || "low" }).map((p) => `${o}: ${p}`));
}

// Words in a ruling that the player did not say are someone else's, and only their own agent may choose those.
function speaksForOthers(f, input) {
  const plain = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const said = plain(input);
  const results = f.kind === "roll" ? [f.roll?.success, f.roll?.failure] : [f.result];
  const spoken = results.some((r) => arr(r?.noticed).some((n) => n?.reacts)
    && [...String(r.perceived || "").matchAll(/["“”«]([^"“”»]{12,})["“”»]|(?<![\p{L}\p{N}])[‘']([^‘’'](?:[^‘’']|['’](?=\p{L})){12,})[’'](?!\p{L})/gu)].some((m) => !said.includes(plain(m[1] || m[2]))));
  return spoken ? ['"perceived" contains words spoken by another character; leave them out, because that character answers for themselves'] : [];
}
