// The starter rules: two twelve-sided dice, four levels. A rule system is a guest here, so it stays in one file.

export const KINDS = ["just_happens", "roll", "cannot", "ask_player", "out_of_story"];
export const OUTCOMES = ["success", "success_cost", "failure", "failure_twist"];
export const LEVELS = ["easy", "fair", "hard", "extreme"];
const TARGET = { easy: 8, fair: 11, hard: 14, extreme: 18 };

export const d12 = () => {
  const n = new Uint32Array(1);
  do globalThis.crypto.getRandomValues(n); while (n[0] >= 4294967292);
  return (n[0] % 12) + 1;
};

// Turns the referee's level and helping or hindering facts into what has to be rolled.
export function settleLevel(level, shifts = [], danger = "low") {
  const sum = (Array.isArray(shifts) ? shifts : []).reduce((n, s) => n + Math.sign(Number(s?.by) || 0), 0);
  const i = LEVELS.indexOf(level) - Math.max(-2, Math.min(2, sum)); // help makes it easier, by two steps at most
  if (i < 0 && danger === "low") return { auto: "success" };
  if (i > 3) return { auto: "impossible" };
  return { level: LEVELS[Math.max(0, i)] };
}

export function roll(level, die = d12) {
  const light = die(), dark = die();
  const target = TARGET[level], total = light + dark, double = light === dark;
  const success = double || total >= target;
  const dearly = !double && dark > light;
  return { light, dark, total, target, level, success, outcome: success ? (dearly ? "success_cost" : "success") : dearly ? "failure_twist" : "failure" };
}

// How bad it can get: what the referee says, or what is coming at the character.
export function dangerOf(form, threat) {
  if (threat) return { light: "low", serious: "medium", severe: "high" }[threat.level];
  return ["low", "medium", "high"].includes(form.danger) ? form.danger : "low";
}

export const threatOf = (by, attack) => ({ by, how: String(attack.how), level: ["light", "serious", "severe"].includes(attack.level) ? attack.level : "light" });

const arr = (x) => (Array.isArray(x) ? x : []);

// The result that belongs to an outcome: a success or failure, with its cost or twist on top.
export function combine(form, outcome) {
  const main = outcome.startsWith("success") ? form.success : form.failure;
  const extra = outcome === "success_cost" ? form.cost : outcome === "failure_twist" ? form.twist : null;
  return {
    perceived: [main.perceived, extra?.perceived].filter(Boolean).join(" Also: "),
    effects: [...arr(main.effects), ...arr(extra?.effects)],
    noticed: [...arr(main.noticed), ...arr(extra?.noticed)],
  };
}

// Against an attack, only the dice decide whether the character is harmed.
export function resultOf(form, dice, threat) {
  const result = combine(form, dice.outcome);
  if (!threat) return result;
  const effects = result.effects.filter((e) => !(e?.type === "harm" && e.who === "pc"));
  return { ...result, effects: dice.success ? effects : [...effects, { type: "harm", who: "pc", level: threat.level }] };
}

// The gamble at zero health: whichever die is higher decides.
export function rollFate(die) {
  const dice = roll("hard", die), success = dice.light >= dice.dark;
  return { ...dice, success, outcome: success ? "success" : "failure", action: "risk it all", hidden: false, fate: true };
}

export const OUTCOME_WORDS = {
  success: "Success", success_cost: "Success, at a cost", failure: "Failure", failure_twist: "Failure, with a twist",
};

export const DEATH = {
  choice: { name: "Only by choice", text: "At zero health the character is out of the scene, with a consequence that fits. They die only if you say this is the moment." },
  move: { name: "Death move", text: "At zero health you choose: one last glorious act and then death, survive while things get worse, or risk it all on the dice." },
  taken: { name: "Taken out", text: "At zero health the winning side decides what happens: captured, robbed, left behind. Death only if their deadly intent was clear beforehand." },
  dead: { name: "Dead at zero", text: "At zero health the character dies. Danger is at its sharpest." },
};
