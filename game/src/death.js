// What happens at zero health. The player chose the rule; see DEATH in rules.js.
import * as W from "./world.js";
import * as R from "./rules.js";

// Comes after everyone has acted, just before the telling. `x` is the exchange in progress, see exchange.js.
export function checkEnding(x) {
  const { w, told } = x;
  if (W.pc(w).health === 0 && x.before.health > 0) fall(w, told);
  if (w.glory) { w.glory = false; w.ended = true; told.push("This was the character's last act. They die. Give the ending its due."); }
}

function fall(w, told) {
  w.threat = null;
  const rule = w.agreement.death || "choice";
  if (rule === "dead") { w.ended = true; told.push("The character dies. Tell it plainly and with respect."); return; }
  if (rule === "taken") { rise(w, 1, "beaten"); told.push("The character is out of the fight and loses consciousness. The winning side decides: captured, robbed or left behind, whatever fits. Tell what the character finds on waking."); return; }
  w.dying = rule;
  told.push("The character goes down, and it could be the end. Stop at that moment. Do not say whether they live.");
}

function rise(w, health, condition) {
  W.pc(w).health = health;
  if (condition) W.applyEffects(w, [{ type: "condition", who: W.PC, add: condition }]);
  w.mode = "free";
}

// What a player can choose at zero health, under the two modules that leave it to them.
export const DEATH_CHOICES = {
  choice: [["survive", "Survive, with a consequence"], ["die", "This is the moment I die"]],
  move: [["glory", "Go out in glory"], ["survive", "Avoid death, at a price"], ["risk", "Risk it all on the dice"]],
};

export function settleFate(x, choice) {
  const { w, told, hooks } = x;
  delete w.dying;
  if (choice === "die") { w.ended = true; told.push("The player decides that the character dies here. Give the ending its due."); }
  if (choice === "survive") { rise(w, 1, "badly wounded"); told.push("The character survives, but is out of the scene. Time passes, and the situation has become worse in a way that fits. Tell what they find on waking."); W.applyEffects(w, [{ type: "time", amount: "hours" }]); }
  if (choice === "glory") { w.glory = true; W.pc(w).health = 1; told.push("The character gathers everything for one final act. It will succeed, and then they die. Stop there: the player says what the act is."); }
  if (choice === "risk") {
    x.dice = R.rollFate(hooks.die);
    hooks.onRoll?.(x.dice);
    if (x.dice.success) { rise(w, x.dice.light === x.dice.dark ? W.pc(w).maxHealth : 2); told.push("Against all odds the character gets back up."); }
    else { w.ended = true; told.push("The gamble fails, and the character dies. Give the ending its due."); }
  }
}
