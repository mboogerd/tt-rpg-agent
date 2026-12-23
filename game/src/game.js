// Everything the page can ask of a game. An exchange itself is in exchange.js.
import * as W from "./world.js";
import * as P from "./prompts.js";
import { ask } from "./forms.js";
import { begin, tell } from "./exchange.js";
import { settleFate } from "./death.js";
export { play, remember } from "./exchange.js";
export { DEATH_CHOICES } from "./death.js";

// Grows a world from the player's seed.
export async function setup(agents, wishes) {
  const { form, problems } = await ask(agents, "setup", P.setupPrompt(wishes), (f) =>
    [!f.place?.name && "the starting place is missing", !f.character?.name && "the character is missing", !f.opening && "the opening is missing"].filter(Boolean));
  if (problems.length) throw new Error(problems.join("; "));
  const world = W.createWorld(form, { out: wishes.out, death: wishes.death });
  world.opening = String(form.opening);
  return world;
}

// The first telling, before the player has said anything.
export async function open(agents, world, hooks = {}) {
  const x = begin(agents, world, "", hooks);
  x.told.push(x.w.opening);
  return tell(x);
}

// The player's choice at zero health, told as an exchange of its own.
export async function chooseFate(agents, world, choice, hooks = {}) {
  const x = begin(agents, world, "", hooks);
  settleFate(x, choice);
  W.movePlans(x.w).filter((m) => m.noticeable).forEach((m) => x.told.push(`Something can be noticed: ${m.sign}`));
  return tell(x, `(${choice})`);
}

// A rule bends only when the player deliberately confirms it.
export function agree(world, wish) {
  const w = W.clone(world);
  w.agreement.rules.push(String(wish).slice(0, 300));
  return w;
}
