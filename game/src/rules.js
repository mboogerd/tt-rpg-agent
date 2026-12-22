// The starter rules: two twelve-sided dice, four levels. A rule system is a guest here, so it stays in one file.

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

export const OUTCOME_WORDS = {
  success: "Success", success_cost: "Success, at a cost", failure: "Failure", failure_twist: "Failure, with a twist",
};

export const DEATH = {
  choice: { name: "Only by choice", text: "At zero health the character is out of the scene, with a consequence that fits. They die only if you say this is the moment." },
  move: { name: "Death move", text: "At zero health you choose: one last glorious act and then death, survive while things get worse, or risk it all on the dice." },
  taken: { name: "Taken out", text: "At zero health the winning side decides what happens: captured, robbed, left behind. Death only if their deadly intent was clear beforehand." },
  dead: { name: "Dead at zero", text: "At zero health the character dies. Danger is at its sharpest." },
};
