// Asking Claude to fill in a form, on the account of whoever has the page open.
//
// The form is offered to Claude as a tool. Its input always arrives as proper data, so quotation marks
// in the prose can't break it, and a problem goes straight back to Claude, which then corrects the form.

const TROUBLE = {
  not_granted: "The explorer needs your permission to use Claude. Reload the page to be asked again.",
  sampling_disabled: "Claude is not available for this account.",
  rate_limited: "Too many requests, or your usage limit is reached. Try again later.",
  session_expired: "You have been signed out. Sign in and reload the page.",
  refused: "Claude declined this one. Try choosing or saying something else.",
};
export const trouble = (e) => TROUBLE[e?.code] || (e?.code ? "The connection to Claude failed. Nothing is lost, so try again." : e?.message || "Something went wrong. Nothing is lost.");
const unusable = (why) => new Error(`Claude's answer could not be used: ${why}. Nothing is lost, so try again.`);

// Returns ask({ prompt, form }, check). check lists what is wrong with a filled-in form.
// seen(what, text) shows the question and every answer, also the ones that could not be used.
export function asker(signal, seen = () => {}) {
  return async ({ prompt, form }, check) => {
    const sample = await globalThis.claude?.use("sample");
    if (!sample) throw new Error("Claude can't be reached from here. Open this page on claude.ai while signed in.");
    const limits = await sample.limits?.().catch(() => null);
    seen("Asked", prompt);
    return limits?.tools ? byTool(sample, prompt, form, check, signal, seen) : byText(sample, prompt, form, check, signal, seen);
  };
}

async function byTool(sample, prompt, form, check, signal, seen) {
  const call = new AbortController();
  signal?.addEventListener("abort", () => call.abort());
  let answer, problems = ["it did not fill in the form"];
  const tool = {
    name: "fill_in", description: "Hands in the filled-in form. This is the only way to answer. Call it once.", inputSchema: form,
    execute(input) {
      if (answer) return "Already handed in.";
      seen("Answered", JSON.stringify(input, null, 1));
      problems = check(input);
      if (problems.length) { seen("Sent back", problems.join("; ")); throw new Error(`${problems.join("; ")}. Correct this and hand it in again.`); }
      answer = input;
      call.abort(); // the form is all we need, so no further round is spent on a closing remark
      return "Thank you.";
    },
  };
  try {
    const { text } = await sample(`${prompt}\n\nAnswer only by calling fill_in.`, { tools: [tool], signal: call.signal, cache: false });
    if (!answer) seen("Said instead", text);
  } catch (e) { if (!answer) throw e; }
  if (!answer) throw unusable(problems.join("; "));
  return answer;
}

// For a viewer that can't offer tools: the same form, as JSON in the text of the answer.
async function byText(sample, prompt, form, check, signal, seen) {
  let answer;
  try {
    answer = await sample.json(`${prompt}\n\nAnswer with one JSON object only, following this schema. Escape every quotation mark inside a text.\n${JSON.stringify(form)}`, { cache: false, signal });
  } catch (e) {
    if (e?.code !== "invalid_json") throw e;
    seen("Answered", e.text || "");
    throw unusable("it was not proper JSON");
  }
  seen("Answered", JSON.stringify(answer, null, 1));
  const problems = answer && typeof answer === "object" ? check(answer) : ["it was not a form"];
  if (problems.length) throw unusable(problems.join("; "));
  return answer;
}
