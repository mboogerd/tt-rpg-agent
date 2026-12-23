// What every new world starts with. All of it is data: you can add types, relations and qualities in the world itself.

const type = (name, settles, kindOf = null) => ({ name, kindOf, abstract: false, settles });
export const TYPES = [
  type("person", "what they want, what stands in their way, who they are tied to"),
  type("location", "what it is for, who is there, what you notice first"),
  type("quest", "who wants what, what is in the way, what happens if nobody acts"),
  type("item", "what it does, who has it, why it matters to someone"),
  type("organization", "what it is after, who belongs, how it gets its way"),
  type("lore", "what is believed or known, by whom, whether it is true"),
  { name: "time", kindOf: null, abstract: true, settles: "" },
  type("event", "what happened, who was involved, what it changed", "time"),          // an instant
  type("period", "what sets it apart, how it began, how it ended", "time"),            // has a start and an end
  type("culture", "what its people value, what they do differently, what they disagree on among themselves"),
  type("race", "what sets their bodies and lives apart, where they come from, how others see them"),
];

const relation = (name, reverse, between, answers = {}) => ({ name, reverse, between: between.map(([from, to]) => ({ from, to })), carries: false, wider: false, single: false, ...answers });
const ACTORS = ["person", "organization", "culture", "race"];
export const RELATIONS = [
  relation("inside", "contains", [[["location"], ["location"]], [["time"], ["period"]], [["organization"], ["organization"]], [["culture"], ["culture"]], [["race"], ["race"]]], { carries: true, single: true }),
  relation("in", "is home to", [[["person", "quest", "item", "organization", "lore", "time", "culture", "race"], ["location"]]], { wider: true }),
  relation("during", "is the time of", [[["statement", "person", "location", "quest", "item", "organization", "lore", "culture", "race"], ["period"]]], { wider: true }),
  relation("member of", "has as a member", [[["person"], ["organization"]]], { wider: true }),
  relation("belongs to", "includes", [[["person", "location", "quest", "item", "organization", "lore"], ["culture", "race"]]], { wider: true }),
  relation("before", "after", [[["time"], ["time"]]], { carries: true }),
  relation("next to", "next to", [[["location"], ["location"]]]),
  relation("ruled by", "rules", [[["location", "organization"], ["person", "organization"]]]),
  relation("took part in", "involved", [[ACTORS, ["event"]]]),
  relation("parent of", "child of", [[["person"], ["person"]]]),
  relation("enemy of", "enemy of", [[ACTORS, ACTORS]]),
  relation("held by", "holds", [[["item"], ["person", "organization"]]]),
  relation("believes", "is believed by", [[ACTORS, ["statement"]]]),
  relation("says", "is said by", [[ACTORS, ["statement"]]]),
  relation("knows", "is known by", [[ACTORS, ["statement"]]]),
  relation("related to", "related to", [[["anything"], ["anything"]]]),
];

export const QUALITIES = ["Outcast", "Poor", "Well-off", "Powerful", "Grim", "Eerie", "Tense", "Hopeful", "Playful", "Wondrous"];
