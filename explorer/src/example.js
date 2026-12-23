// A small world to try things out in.
import { addNote, newWorld, noteMeant, state, statement } from "./world.js";

export function exampleWorld() {
  const w = newWorld("The Vessen coast");
  const add = (title, type, body = "", statements = []) => { const n = addNote(w, { title, type, body }); for (const [relation, to, words] of statements) state(w, n.id, relation, at(to), { words }); return n; };
  const at = (title) => noteMeant(w.notes, title).id;

  add("Tidefolk", "culture", "They give their dead to the sea, packed in salt so that the body sinks slowly and has time to say goodbye. A promise made below the tideline does not count. They argue about whether a drowned person has been buried or stolen.");
  add("Hill clans", "culture", "Herders who come down twice a year. They count wealth in animals and debts in stones, which they carry with them until paid. To be buried where no goat can graze is the worst they can imagine.", [["related to", "Tidefolk", "buy their salt from, and don't trust"]]);
  add("Vessen", "location", "A port town built on its own old hulls: when a ship can no longer sail, it is dragged ashore and becomes a house. Streets follow the way the keels were laid. Everyone can tell you which ship they live in, and most are lying.", [["inside", "The world"]]);
  add("Old Town", "location", "", [["inside", "Vessen"]]);
  add("Salt market", "location", "", [["inside", "Vessen"], ["next to", "Old Town", "up a steep stair"]]);
  add("Harbour quarter", "location", "The newest houses, still smelling of tar. Lamps hang at the waterline, one for each boat that is out. Nobody takes down a lamp, so some have burned for years.", [["inside", "Vessen"], ["next to", "Salt market", "over a covered bridge"], ["belongs to", "Tidefolk"]]);
  add("Salt Famine", "period", "Three summers of rain kept the salt pans from drying. Fish rotted on the quay, and a sack of salt bought a boat. It ended when the harbour master opened a store that nobody knew was full.", [["inside", "Living memory"], ["in", "Vessen"]]);
  state(w, at("Hill clans"), "believes", statement(w, at("Tidefolk"), "related to", at("Salt Famine"), { words: "caused" }));
  return w;
}
