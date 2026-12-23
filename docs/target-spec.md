# Target specification

Status: draft. This document describes the world model the game master works within. It states *what* the system must be able to represent and enforce, not *how* it is implemented.

## 1. Progressive disclosure (agile world-building)

The universe is not authored up front. It is sketched as play explores it: only what players touch, or what the story needs, gets defined, and only to the detail the moment needs. Undefined parts of the universe are open, not empty. They may be filled in later, as long as what is filled in agrees with what already exists (see §6).

> Relates to the earlier "just-in-time world" idea: an unknown object referenced by a move is crystallised from what was already said about it, then locked.

## 2. Space-time topology

The universe is defined in time and space. Every place, actor and event has a position in both. Rules govern how players can move through this topology: which places connect, what a transition costs (time, resources, risk), and what can block or interrupt it.

> Relates to the earlier map design: places form a graph with conditional links (e.g. a locked door needs a key), with *move* (to an adjacent place), *travel* (a whole route, fast-forwarding time and interrupted by encounters) and *teleport* (needs a spell or item that allows it).

## 3. Non-linear scales

The universe can be described at several scales. The scales are roughly exponential: each level spans far more than the one below it. This keeps complexity manageable, since most of the universe only needs to exist at a coarse scale, and finer scales are added only where play zooms in.

### 3.1 Time

From coarse to fine, for example: the lifetime of the universe, a dynasty, a season, a session, a scene.

### 3.2 Space

From coarse to fine, for example: the entire universe, a star system, a planet, a nation, a city, a building, a room.

### 3.3 Actors

An actor is anything that makes decisions and acts in the world.

- **Individual.** A single being. Described by a full trace of where and when it has been, a summary of its major life events, and a short description of its basic motivations.
- **Collective.** A society or organisation, at any scale, that acts coherently enough to be described as one unit. A collective may need several projections, such as culture, politics and economy. Labels usually emphasise one projection (a "guild" sounds economic, a "kingdom" political), but real collectives mix them.

## 4. Agentic simulation

Each actor has its own view of history (what it knows and believes happened), its own capabilities and its own motivations. Together these determine what it does. Each actor can be simulated by an independent agent that sees only that actor's personal context.

## 5. Meta-moves

Besides moves made within the established universe, privileged players can make *meta-moves*: moves that define or constrain the universe itself.

Ordinary play also triggers generation. A player who enters a room and opens a door causes what lies behind it to be generated. That generation is constrained and inspired by everything already established. A meta-move lets a privileged player steer it directly, for example by declaring that the room is part of a hotel or a spaceship, or that certain actors are nearby.

## 6. Ossification ("yes, and")

Whatever is established becomes binding. Whenever something new is generated, and whenever the possibility or cost of a player's action is judged, the result must be consistent with what came before. Consistency is enforced at three levels of strictness:

1. **Soft guardrails.** Constraints written in prose that shape generation. Cheap and flexible, but not guaranteed.
2. **Agentic filtering.** Judge agents that validate generated content or proposed moves, and reject or send back what conflicts with the established world.
3. **Hard guardrails.** State managed by software that encodes the legal moves and rejects illegal ones outright.

> Relates to the earlier three tiers of world facts: prose (fleeting), recorded facts (binding, but not calculated) and modelled systems (code with behaviour). Facts can climb tiers as they prove important. It also relates to the referee/narrator split, where the referee acts as the agentic filter, and to the rulings log as case law for consistency.
>
> §7 describes the data model that makes this concrete: ossification is a dimension climbing from briefs, to a declared shape, to constraints that can be compiled into code.

## 7. Core model

Everything above is expressed with four primitives. Two are the essence (dimensions and identities); associations connect them, and constraints are what make rules hard.

### 7.1 Primitives

**Dimension.** A named axis along which the world can differ: space, time, wealth, faction membership, alertness of the guards. A dimension is divided into **partitions**, which may nest (room ⊂ building ⊂ city; scene ⊂ session ⊂ season). The non-linear scales of §3 are the depth of this nesting. Every dimension has a **strength** (§7.2): how much structure its values have, from prose only to exact measurement. Common combinations have names:

| Shape | Strength | Examples |
|---|---|---|
| set | nominal: same or different | culture, condition tags, faction |
| ordered | total order: before or after, no distances | ranks, door states, seasons |
| graph | adjacency: what touches what (a topology on top of containment, see §7.2) | places and their connections |
| numeric | exact distance with an origin: amounts | coins, arrows, hit points |

**Identity.** Something that persists and can be referred to: a person, a door, a key, a guild, a rumour. An identity has no properties of its own; everything about it is stated through associations. Any identity can also *induce a dimension*: the guild "Harbour Watch" is an identity, and it opens a membership dimension that other identities can be associated with. This is how collectives (§3.3) and possession work.

**Association.** A statement that an identity sits in a particular partition of one or more dimensions, with a short **brief** in prose. Example: *Jan* × space:*guardroom* × time:*night 1* — "dozing over a card game". An individual's trace through time and space (§3.3) is the set of its associations. Associations are identities too, so they can themselves be associated: with a believer (*known by Ash*), a source, or a ruling. This is how each actor keeps its own view of history (§4).

**Constraint.** A rule over dimensions and associations that every legal state must satisfy, or that every legal change must respect. Examples: "a physical identity is in exactly one room at a time", "location changes only along adjacency", "possession is exclusive", "an attempt costs time".

### 7.2 Modelling principles

**Depth is per partition; scale is a tag.** Each partition is refined on its own terms, and only when play needs it (§1). Sibling partitions need not share a layering: one nation has provinces, another states, a city-state nothing in between; a cottage goes straight to rooms while a starship has decks and sections. To keep scales comparable, every partition carries a **scale** on a fixed logarithmic ladder (roughly 10ⁿ metres for space, 10ⁿ seconds for time), separate from its depth in the tree. Names like "province" or "state" are labels, not levels. Where a setting does need uniform layering ("every nation has provinces"), that is added as a constraint, not built into the structure.

**Containment is a tree; topology sits on top.** A dimension has two separate structures. *Containment* (which partition lies inside which) is a strict tree; that is what scale and refinement work on. When something is divided in several overlapping ways (administrative provinces, geographic regions, language areas), each division is its own dimension. *Adjacency* (which partitions connect to which) is a graph over the partitions, at any level and across levels: a corridor connects to a room, a city to a city, a harbour to a sea lane. Adjacency is data, not constraints: edges are stored (and can be identities themselves, such as a door or a road, carrying conditions like "locked"), and routes are derived by pathfinding. Only the general rule ("movement follows edges") is a constraint. Coarse adjacency can exist before the finer partitions do: two cities can be connected by a road long before any street is defined, which is what the *travel* tool relies on.

**Identities are the things; dimensions are the lenses.** A nation, guild or empire is an identity, not a partition. It holds its aspects together through associations with a partition in each relevant dimension: sovereignty, economy, culture, territory in space. The two readings use the same data: "what is France?" gathers one identity's associations across dimensions; "who uses the euro?" walks one dimension. Neither is primary.

**Aspect partitions grow from the bottom up.** Partitions in dimensions like economy or culture are mostly induced by identities (the Hanseatic League induces a trade zone) and only gain parents when play needs them, just as space can be coarsened ("this room is part of a hotel"). No one authors "the world economy" top-down.

**Mismatches are story hooks.** In a tidy nation-state the partitions line up across dimensions. Where they don't (a cultural minority across a border, an empire ruling many cultures, a city whose economy belongs to a rival) there is tension worth playing. GM agents should look for these mismatches deliberately.

**Dimensions have a strength, and it grows.** How strongly a dimension's values are expressed is a position on a few independent axes, each climbing from weak to strong:

| Axis | Weak → strong | What it allows |
|---|---|---|
| Identity | brief (prose only) → nominal | telling values apart |
| Order | none → partial → total | before/after, where known → always |
| Distance | none → bounded → exact | "between 5 and 7 hours" → "6 hours" |
| Origin | none → anchored | absolute values: "02:00", "100 coins" |
| Adjacency | none → graph → weighted graph → coordinates | what touches what → what it costs to get there → a map |

The strength of a dimension is the combination of its positions, so the possible strengths form a lattice rather than a ladder. Each step up allows more of the rules to rely on it (equality, then comparison, then arithmetic on gaps, then absolute values). Combining two statements adds their information; a combination that cannot hold (a cycle in an order, an empty range) is a contradiction, and resolving it is a retcon. Strength can differ within one dimension: time is exact inside a combat, bounded across a night's rest, and only partially ordered between two actors who never meet.

**Facts are no stronger than their words.** A fact recorded or inferred from language, generated or received, is only as strong as that language implies. "A few guards" is two to four, not three; "somewhere in the prison" is the prison, not a room; "later that evening" is after, within hours, not at 21:00. Values are therefore sets of possibilities, of which an exact value is the special case. A fact inferred from others is, on every axis, no stronger than its weakest premise. A value only becomes stronger through a new source: something said in play, a ruling, or a rule of a subsystem that governs it. When a rule needs more precision than the words give, that precision is said out loud (narrated or ruled) before it binds, so players have heard every fact that binds them. The same holds for beliefs: what an actor was told caps what it believes.

**Time is a partial order; clocks are optional.** For one actor, events are fully ordered. Across actors they need not be: two actors can play in parallel without any shared time, and their events stay unordered until something aligns them (they meet, a bell is heard by both, a turn order is imposed). How much time passes is often left open: free conversation does not track it, a governed subsystem (combat rounds, exploration turns) counts it exactly, and a fast-forward ("we sleep until morning") moves it on by a rough amount. "Now" is a position in each actor's own sequence of events, not a point on a shared clock. When something depends on the clock and the established facts cannot decide it, the referee fixes it (see the principle above).

### 7.3 Meta-moves in the model

Every meta-move (§5) is one of a small number of operations:

- add a dimension (the sea has a *weather* dimension);
- add, refine or coarsen partitions ("this room is part of a hotel" adds a coarser partition above the room);
- add an identity, or let one induce a dimension;
- add an association, with its brief;
- add a constraint, or strengthen a dimension (declare a shape, an order, distances or an origin).

Ordinary generation (opening a door) uses the same operations; a meta-move only gives a privileged player direct control over them.

### 7.4 The ossification ladder

Each dimension, and each part of the world, sits on a rung. Climbing is lazy: it happens when play keeps relying on something.

| Rung | What exists | Enforced by (§6) |
|---|---|---|
| 0. Brief | prose in associations only | soft guardrails |
| 1. Shaped | partitions, and a strength on the axes of §7.2 (climbs step by step) | agentic filtering: judges check proposals against the structure |
| 2. Constrained | constraints over the dimension | hard guardrails: code generated from the constraints |

Common constraints are drawn from a small library of templates (cardinality, exclusive possession, movement along adjacency, ordered transitions, costs) that compile directly into validators and tools. A novel constraint can be written as code by an agent, checked by the referee and by tests, and then locked. Constraints that recur are promoted into the template library.

### 7.5 Worked example: the prison dungeon

**Dimensions**

- *Space* (graph): cell, corridor, guardroom, armoury, yard, gate. Edges: cell–corridor (via the cell door), corridor–guardroom, corridor–yard, guardroom–armoury, yard–gate.
- *Time* (partially ordered, clock time fuzzy): night 1 → turns within it, exact during the escape.
- *Door state* (ordered): open → closed → locked.
- *Alert* (ordered clock, 0–4): how roused the guards are.
- *Held by* (induced by each actor): who carries what.

**Identities**: Ash (player), Jan (guard), cell door, iron key, Harbour Watch (collective, induces a membership dimension).

**Associations** (with briefs)

- Ash × space:cell × time:t0 — "wakes on wet straw, wrists raw".
- Jan × space:guardroom × time:t0 — "dozing over cards".
- Jan × membership:Harbour Watch — "sergeant, ten years in".
- iron key × held-by:Jan — "on a ring at his belt".
- cell door × space:{cell, corridor} × door-state:locked — "rusted, but the lock is new".

**Constraints**

1. Ash, Jan and the key are each in exactly one space partition per time. *(template: cardinality)*
2. Movement follows edges; an edge through a door is passable only if the door is not locked. *(template: movement along adjacency)*
3. Locked → closed requires the mover to hold the matching key, or a successful attempt. *(template: ordered transition with condition)*
4. Every attempt advances time by one turn; a noisy attempt also advances *alert*. *(template: cost)*
5. The key is held by at most one actor. *(template: exclusive possession)*

**Ossifying in play.** At the start, the armoury exists only as a brief ("a heavy door at the far end of the guardroom"). When Ash first tries its door, it climbs: a door-state association is added (rung 1), and constraints 2 and 3 now cover it (rung 2). If a privileged player then declares "the prison is the brig of a ship", that coarsens space (ship ⊃ brig ⊃ cell), adds a *sea state* dimension, and every existing constraint still holds.

### 7.6 Open questions

- When an association's brief contradicts a constraint added later, which wins, and is that a retcon?
- How do the primitives express costs and outcomes of attempts (the rulings model) — as constraints, or as a separate action primitive?

## 8. Refereeing

The referee rules on what actors attempt. It improvises the judgment (what is attempted, how hard it is, what the result means), while software enforces the consequences. §8.1–8.5 are agreed. §8.6 is accepted for now, but untested. §8.7 lists what is still a proposal.

### 8.1 Rulings

- **A ruling says what it costs, not just yes or no.** An attempt can end in success, success with a cost, failure, or failure with a twist.
- **The bare action counts, not the pitch.** The referee judges what is done, to what, how and with what. Eloquence does not make an action easier.
- **Attempts are free, effects are bounded.** A player can try anything, but one attempt normally causes only a few small, predefined kinds of change. Every attempt costs something, such as time, noise or a resource, and repeating it normally gets harder.
- **Rulings are case law.** Similar actions in similar circumstances get similar rulings. Correcting the past is an explicit, logged retcon, made out of character.

### 8.2 Dice

Dice decide uncertain results, and the referee interprets what the result means for the challenge at hand. It cannot overturn the dice.

Dice are visible by default. A roll is hidden when seeing it would tell the player something their character cannot know. If a low roll is visible, "you find nothing" no longer sounds like "there is nothing". Always hidden are:

- searching for or noticing something;
- whether another character noticed the player's character, or believed them.

For any other case, the referee decides before the roll whether it is hidden.

### 8.3 Risk

Risk is normally not stated. The narrator describes the scene clearly enough that danger is implied when there is one. The exception is severe danger that nothing in the story has signalled yet: the player then gets a clearer cue in the story before the roll.

### 8.4 What players may introduce

Players can introduce things into the scene ("there is a loose stone in the wall"). What they introduce becomes an established fact (§6). It must stay within these bounds:

- It is small, plausible and part of the current scene.
- It never solves the whole challenge.
- It never contradicts an established fact.
- It does not decide what another character thinks or has done.

Each table can switch this off. No token is needed by default.

> Unlike a meta-move (§5), this needs no privileged player, which is why the bounds are tight.

### 8.5 What players are told

Players see the state of the world and what their character can perceive, never what goes on inside another actor. The referee decides whether an NPC believes a lie, and the player is not told. A successful attempt to read someone is narrated with an outward sign clear enough to trust, such as a relieved face.

What a failed read shows is left to the narrator, because it depends on the situation. It may be an ambiguous sign, no readable sign at all, or something else that fits the scene.

### 8.6 Difficulty (accepted for now, untested)

The referee picks one of four levels. The total of two twelve-sided dice must reach the target. Established facts that help or hinder shift the level in steps.

| Level | Target | Chance to succeed |
|---|---|---|
| Easy | 8 | 88% |
| Fair | 11 | 72% |
| Hard | 14 | 50% |
| Extreme | 18 | 25% |

The chances include doubles, which always succeed (§8.7).

### 8.7 Proposed, not yet agreed or tested

- **Before the roll.** An action the character would know is impossible is refused, with an offer of something that could work, and costs nothing. One that fails for a reason the character cannot know is played out at its normal cost, without revealing the reason. One that needs several steps is normally reduced to its first step, but the referee may allow more when the situation or a great roll supports it. One with nothing at stake simply happens.
- **Backing out.** After the clearer cue of §8.3, the player can back out for free.
- **Limits on difficulty.** Facts normally shift the level by at most two steps, but the referee may go further for a really well-prepared plan. Repeating a failed attempt is normally one step harder each time until the situation changes, unless trying again makes sense in the situation.
- **Cost and twist.** One die is light and one is dark. If the dark die is higher, a success comes with a cost and a failure with a twist. Doubles are a clean success. The referee judges danger (low, medium or high) separately from difficulty, and danger limits how bad a cost or twist can be.
- **Attempts as a primitive.** An answer to the last question of §7.6: an attempt is its own primitive, an event with a price and an uncertain result. Constraints say which states are legal, and check that the price was paid.

## 9. The turn loop

The turn loop decides who acts next, when play becomes more strictly governed, and what each actor knows afterwards. Software runs the loop; agents answer the questions it asks. §9.1–9.3 are agreed. §9.4 lists what is still a proposal.

### 9.1 Modes of play

Play switches between modes, and each treats time differently:

- **Free.** Conversation and roleplay. Nobody tracks how much time passes.
- **Governed.** A set of game rules controls turns and time, as in combat or a tense escape.
- **Skip.** Play jumps ahead, for example to the next morning.

A change of mode is made explicit to the player, for example "Conflict: your turn", so that they understand which kind of play they are in.

### 9.2 Turn order

Who acts next in a conflict is decided by a swappable rule, so that each table can choose its own. The default is a fixed rotation: everyone taking part acts in turn. An alternative is a spotlight, where a failure or a cost hands the turn to the opponents.

Outside a conflict, scenes with several characters use a **turn picker**: after each turn, a small, quick decision says which actor goes next. It sees all backgrounds, secrets and the state of the world, but its only output is who is next, so it cannot give anything away. The chosen actor decides what to say or do from its own view (§9.3). Details are in [code-and-agents.md](code-and-agents.md), §7.

### 9.3 What each actor knows

Every actor has its own state: what it knows and what it believes, which may be false (§4). An agent playing an actor sees only that state, never the full truth.

The player's side follows §8.2 and §8.5: the player gets only what their character can perceive, and is not told about hidden rolls or about what goes on inside other actors.

### 9.4 Proposed, not yet agreed or tested

These are defaults for the first playable version.

**Switching**

- **Entering a conflict.** A conflict starts when an actor has noticed an action, wants to stop it, and still can. Sneaking past a sleeping guard is therefore not a conflict. The referee answers those questions and software changes the mode. The action that started the conflict counts as the first turn.
- **Entering governed exploration.** Turns are also counted when an action uses up something limited, such as the time before a guard change.
- **Leaving a conflict.** It ends at once when nobody can stop anyone any more. If they could but choose not to, for example after yielding, it ends after one calm round. If nothing changes for two rounds, the referee changes the situation or ends the conflict.
- **Interrupting a skip.** A skip stops at the first event that comes due.
- **Announcing the change.** The player is told about a new mode only once their character could notice it. Otherwise the message would give away a guard creeping up unseen.
- **Outside a conflict.** The player leads. The turn picker (§9.2) chooses only among actors who noticed what just happened, or gives the turn back to the player. A first version can do without the picker and allow at most one reaction before the player acts again.
- **Several actions at once.** "I grab the key and run" is handled one action at a time. The rest is dropped when an action fails, reveals something new or changes the mode, and the player is asked again.

**Knowledge**

- **Noticing.** After each action it is settled who noticed what, based on where everyone is and what could be seen or heard. An actor who noticed only part of it gets a vaguer belief, such as "a screech somewhere near the cells".
- **Beliefs last until corrected.** An actor believes the last thing it learned until it learns otherwise. If Ash slips out of the cell unseen, Jan still believes Ash is there.
- **Drawing conclusions.** An actor may draw its own conclusions, which can be wrong. They change only its own beliefs, never the truth.
- **The player's conclusions are their own.** The system tracks what the player's character perceived, never what the character concludes.

**Narration**

- **Result first, story second.** The result of an action is settled before it is narrated, and the narration may not contradict it. New details in the narration become binding only when play relies on them (§1).
