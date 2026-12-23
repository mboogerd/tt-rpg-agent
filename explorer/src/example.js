// A small world to try things out in.
import { addNote, addPartition, dimension, link, newWorld } from "./world.js";

export function exampleWorld() {
  const w = newWorld("The Vessen coast");
  const space = dimension(w, "space"), time = dimension(w, "time"), culture = dimension(w, "culture");
  addPartition(space, "Vessen", "The world");
  addPartition(space, "Harbour quarter", "Vessen");
  addPartition(space, "Salt market", "Vessen");
  addPartition(space, "Old Town", "Vessen");
  link(space, "Harbour quarter", "a covered bridge to", "Salt market");
  link(space, "Salt market", "a steep stair up to", "Old Town");
  addPartition(time, "Salt Famine", "Living memory");
  addPartition(culture, "Tidefolk");
  addPartition(culture, "Hill clans");
  link(culture, "Hill clans", "buy their salt from, and don't trust", "Tidefolk");

  addNote(w, { title: "Vessen", type: "location", opens: { space: "Vessen" }, body: "A port town built on its own old hulls: when a ship can no longer sail, it is dragged ashore and becomes a house. Streets follow the way the keels were laid. Everyone can tell you which ship they live in, and most are lying." });
  addNote(w, { title: "Harbour quarter", type: "location", opens: { space: "Harbour quarter" }, links: { culture: ["Tidefolk"] }, seededBy: ["Vessen", "Tidefolk"], body: "The newest houses, still smelling of tar. Lamps hang at the waterline, one for each boat that is out. Nobody takes down a lamp, so some have burned for years." });
  addNote(w, { title: "Salt Famine", type: "period", opens: { time: "Salt Famine" }, links: { space: ["Vessen"] }, body: "Three summers of rain kept the salt pans from drying. Fish rotted on the quay, and a sack of salt bought a boat. It ended when the harbour master opened a store that nobody knew was full." });
  addNote(w, { title: "Tidefolk", type: "culture", opens: { culture: "Tidefolk" }, body: "They give their dead to the sea, packed in salt so that the body sinks slowly and has time to say goodbye. A promise made below the tideline does not count. They argue about whether a drowned person has been buried or stolen." });
  addNote(w, { title: "Hill clans", type: "culture", opens: { culture: "Hill clans" }, body: "Herders who come down twice a year. They count wealth in animals and debts in stones, which they carry with them until paid. To be buried where no goat can graze is the worst they can imagine." });
  return w;
}
