// Asking Claude to fill in a form, on the account of whoever has the page open.

const TROUBLE = {
  not_granted: "The explorer needs your permission to use Claude. Reload the page to be asked again.",
  sampling_disabled: "Claude is not available for this account.",
  rate_limited: "Too many requests, or your usage limit is reached. Try again later.",
  session_expired: "You have been signed out. Sign in and reload the page.",
  refused: "Claude declined this one. Try choosing or saying something else.",
  invalid_json: "Claude's answer could not be read. Try again.",
};
export const trouble = (e) => TROUBLE[e?.code] || (e?.code ? "The connection to Claude failed. Nothing is lost, so try again." : e?.message || "Something went wrong. Nothing is lost.");

// Returns ask(prompt, check). If the form has problems, Claude gets one chance to correct them.
export function asker(signal, onAsk) {
  return async (prompt, check) => {
    const sample = await globalThis.claude?.use("sample");
    if (!sample) throw new Error("Claude can't be reached from here. Open this page on claude.ai while signed in.");
    let problems = [];
    for (let attempt = 0; attempt < 2; attempt++) {
      const again = problems.length ? `\n\nYour previous answer could not be used: ${problems.join("; ")}. Answer again, corrected.` : "";
      onAsk?.(prompt + again);
      try {
        const form = await sample.json(prompt + again, { cache: false, signal });
        problems = form && typeof form === "object" ? check(form) : ["it was not a JSON object"];
        if (!problems.length) return form;
      } catch (e) {
        if (e?.code !== "invalid_json" || attempt) throw e;
        problems = ["it was not one valid JSON object"];
      }
    }
    throw Object.assign(new Error(problems.join("; ")), { code: "invalid_json" });
  };
}
