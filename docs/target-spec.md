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
