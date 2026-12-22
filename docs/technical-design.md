# Technical design

Status: proposal. This describes *how* to build what [target-spec.md](target-spec.md) asks for. Sections 1–9 cover storage: keeping the world model of §7 durable, and answering the questions the game asks of it. Section 10 covers the context builder, which turns that store into what each agent sees. A working schema is in [`db/schema.sql`](../db/schema.sql), and [`db/examples/prison.sql`](../db/examples/prison.sql) seeds the prison dungeon of §7.5 and runs every query below against it (tested on PostgreSQL 16 with pgvector).

## 1. Recommendation in short

- **One PostgreSQL database**, one schema per campaign. Extensions: `btree_gist` (time-range constraints), `ltree` (containment trees), `pgvector` (similarity search over prose and rulings).
- **Two kinds of record.** An append-only **event log** says *why* things changed (attempts, rulings, meta-moves, retcons, narration). **Bitemporal fact tables** (identities, dimensions, partitions, edges, associations) say *what* is true. Both are written in the same transaction, and every fact points at the event that created it.
- **Time has two axes.** *Story order* (beats) is total along each actor's timeline and partial across timelines; *clock time* (in-world seconds) is optional and may be fuzzy, exact only where play tracks it. Facts hold during a range of beats and are the record during a range of event numbers. Ordinary play closes the first range; only a retcon closes the second.
- **Values are what is possible, with their words.** A value is a partition (possibly a coarse one) or a range, and every fact quotes the words it rests on; it only gets sharper through a new source (spec §7.2).
- **Hard guardrails live in two places.** Universal ones (one place at a time, exclusive possession) are database constraints. Everything else becomes validator code that runs inside the turn's transaction before commit.
- **Agents never write SQL.** They call tools (move, travel, attempt, meta-moves); a thin repository layer resolves names to ids, runs validators and writes.

Why Postgres and not a graph or bitemporal specialist database: the world graphs are small (hundreds of places in play, not millions), while the hard parts are time ranges, constraints, transactions, text and vector search. Postgres does all of these in one store, so a turn is one atomic transaction. See §9 for the alternatives.

## 2. What the store must answer

These come from the roadmap (core loop, context builder, rulings, agentic simulation, multiplayer).

| # | Question | Who asks | How (example in `prison.sql`) |
|---|---|---|---|
| Q1 | What is here, now? | Narrator context, player look | Associations in a space partition whose valid range contains now; carried things follow their holder |
| Q2 | Where can I get to, and what does it cost? | `move`, `travel` | Edges valid now whose door is not locked; pathfinding over that subgraph |
| Q3 | Apply a turn atomically | Every tool | One transaction: events, ruling, closed ranges, new facts, validators |
| Q4 | Reject an illegal state | Hard guardrails | Exclusion constraint: same identity, same single-valued dimension, overlapping time |
| Q5 | Where has this actor been? | Actor trace (§3.3), recaps | One identity's associations in space, ordered by valid range |
| Q6 | What does this actor believe? | Agentic simulation (§4) | The last thing it learned, from own belief rows or known facts, even if no longer true |
| Q7 | What was true then, and what did we think was true before the retcon? | Referee, consistency checks | `valid @> beat` and `tx @> seq` |
| Q8 | Zoom out and in | Context builder | `ltree` ancestors (`@>`) and descendants (`<@`) |
| Q9 | Have we ruled on something like this before? | Referee (case law) | Full text plus vector similarity over the bare action, and tags |
| Q10 | Walk a dimension, or gather an identity | §7.2 "two readings" | Filter by dimension, or by identity |
| Q11 | What time is it, and has X happened yet? | Clocks, schedules, rest | Bounds per beat from durations and pins; "undecided" asks the referee to pin |
| Q12 | Did this happen before that, across actors? | NPC agents, parallel play, meetings | `order_of()`: before, after, same or unordered, via timeline steps and links |
| Q13 | Is this a refinement or a retcon? | Crystallisation, narration | `refines()`: the new value lies inside the old one |
| Q14 | Who is wrong about what? | NPC agents, narrator | Compare an actor's `belief` with `fact`; changes nobody noticed leave beliefs stale (§6) |
| Q15 | Whose turn is it, and which rolls stay hidden? | Turn loop | Turn state on `stretch` (§4), `ruling.hidden` (§7) |

Further questions that need no new structure: what happened here recently (events by `place_id`), which dimensions and archetypes are used most (event log, for promotion up the ladder), where partitions in two dimensions disagree (join one identity's associations across dimensions; mismatches are story hooks).

## 3. Mapping the core model to tables

At a glance: the log says *why*, the world model says *what*, and beats say *when*.

```mermaid
flowchart LR
    subgraph WHY["Why: the log"]
        EV["Event<br/><i>attempt, ruling, move,<br/>narration, retcon</i>"]
        RU["Ruling<br/><i>case law</i>"]
    end
    subgraph WHAT["What: the world model (spec §7)"]
        ID["Identity<br/><i>Ash, door, key, guild</i>"]
        DI["Dimension<br/><i>space, door state, alert</i><br/>strength on lattice axes"]
        PA["Partition<br/><i>room, rank, night 1</i><br/>containment tree"]
        ED["Edge<br/><i>adjacency, via a door</i>"]
        AS["Association = fact<br/>identity × partition or range<br/>brief + quote<br/>valid in beats, tx in events"]
        RL["Rule<br/><i>constraint → validator</i>"]
        KN["Knowledge / belief<br/><i>what each actor knows</i>"]
    end
    subgraph WHEN["When: time"]
        TL["Timeline<br/><i>per actor or group</i>"]
        BE["Beat<br/>ordered on its timeline<br/>min/max duration, pin"]
        BL["Beat link<br/><i>order across timelines</i>"]
        ST["Stretch<br/>free · governed · skip"]
    end
    EV -->|source of| AS
    EV --> RU
    ID -->|described by| AS
    AS -->|along| DI
    AS -->|in| PA
    DI -->|divided into| PA
    PA -->|connected by| ED
    ID -.->|induces| DI
    ID -.->|via| ED
    RL -->|governs| DI
    KN -->|links actor to| AS
    AS -->|valid over| BE
    TL --> BE
    ST --> BE
    BL --> BE
    RL -.->|runs| ST
```

The tables, with their key columns (helper tables `archetype` and `gap` left out):

```mermaid
erDiagram
    EVENT {
        bigint seq PK "append-only log: why"
        bigint beat "in-world moment"
        bigint actor_id "who acted"
        text role "player, npc, referee, narrator, meta"
        text kind "attempt, ruling, move, retcon, narration"
        text body "prose, searchable"
        bigint caused_by FK "attempt -> ruling -> change"
    }
    TIMELINE {
        bigint id PK "one actor or group"
        text name
    }
    STRETCH {
        bigint id PK
        bigint timeline_id FK
        text mode "free, governed, skip"
        bigint unit_ticks "round or turn length"
        text regime "exploration, conflict"
        text order_rule "swappable, rotation by default"
        bigint next_actor_id "whose turn"
        int round
        text ends_when
    }
    BEAT {
        bigint n PK "story order"
        bigint timeline_id FK
        bigint prev FK "previous beat on timeline"
        bigint stretch_id FK
        bigint dur_min "seconds since prev"
        bigint dur_max "null = unknown"
        bigint pin "exact time, once fixed"
    }
    BEAT_LINK {
        bigint before FK
        bigint after FK
        bigint gap_min
        bigint gap_max
        text quote "words that ordered them"
    }
    CLOCK {
        bigint timeline_id PK "now, per timeline"
        bigint beat FK
    }
    IDENTITY {
        bigint id PK "person, door, key, guild"
        text name
        text kind
        text archetype "crystallised from"
        smallint rung "ossification"
        text brief
    }
    DIMENSION {
        bigint id PK "space, door state, alert"
        text name
        text shape "set, ordered, graph, numeric"
        jsonb strength "position on the lattice axes"
        text cardinality "one or many"
        bigint induced_by FK "identity opening it"
    }
    PARTITION {
        bigint id PK "room, rank, night 1"
        bigint dimension_id FK
        bigint parent_id FK "containment tree"
        ltree path "zoom in and out"
        smallint scale "log ladder"
        int8range span "time partitions: beats"
        bigint identity_id FK "reified, can carry facts"
    }
    EDGE {
        bigint id PK "adjacency on top"
        bigint a FK
        bigint b FK
        bigint via_id FK "door, road, bridge"
        bigint cost_ticks
        int8range valid "beats"
        int8range tx "record"
    }
    ASSOCIATION {
        bigint id PK "a fact"
        bigint identity_id FK
        bigint dimension_id FK
        bigint partition_id FK "where, possibly coarse"
        numrange value "possible values"
        text brief
        text quote "words it rests on"
        bigint believer_id FK "null = truth"
        int8range valid "beats it holds"
        int8range tx "events it is the record"
        bigint source_seq FK
    }
    KNOWLEDGE {
        bigint actor_id FK
        bigint association_id FK
        text how "witnessed, told, inferred"
        bigint learned_beat
        bigint ended_beat "saw it end"
    }
    RULE {
        bigint id PK "constraint"
        text template "cardinality, adjacency, cost"
        jsonb params
        text code_ref "generated validator"
        text status "proposed, locked, retired"
    }
    RULING {
        bigint seq PK "case law"
        bigint attempt_seq FK
        text action "bare action"
        smallint difficulty
        text outcome "success with cost, twist"
        jsonb cost
        jsonb changes "each with how it can be noticed"
        bool hidden "player not told"
    }

    TIMELINE ||--o{ STRETCH : "runs in"
    TIMELINE ||--o{ BEAT : "orders"
    STRETCH ||--o{ BEAT : "groups"
    BEAT |o--o{ BEAT : "prev"
    BEAT ||--o{ BEAT_LINK : "before / after"
    TIMELINE ||--|| CLOCK : "now"
    DIMENSION ||--o{ PARTITION : "divided into"
    PARTITION |o--o{ PARTITION : "contains"
    PARTITION ||--o{ EDGE : "connects"
    IDENTITY |o--o{ EDGE : "via"
    IDENTITY |o--o{ DIMENSION : "induces"
    IDENTITY |o--o| PARTITION : "reifies"
    IDENTITY ||--o{ ASSOCIATION : "is described by"
    DIMENSION ||--o{ ASSOCIATION : "along"
    PARTITION |o--o{ ASSOCIATION : "in"
    IDENTITY |o--o{ ASSOCIATION : "believes"
    IDENTITY ||--o{ KNOWLEDGE : "knows"
    ASSOCIATION ||--o{ KNOWLEDGE : "known by"
    EVENT ||--o{ ASSOCIATION : "source of"
    EVENT ||--o| RULING : "is"
    DIMENSION }o--o{ RULE : "governed by"
    STRETCH }o--o| RULE : "governed by"
```


| Spec concept | Table | Notes |
|---|---|---|
| Identity | `identity` | Name, kind, archetype it crystallised from, rung, brief |
| Dimension | `dimension` | Shape (`null` while still at rung 0), `strength` on the axes of spec §7.2, cardinality `one`/`many`, `induced_by` an identity |
| Partition | `partition` | `parent_id` plus a materialised `ltree` path; `scale` on the log ladder; `ord` for ordered shapes; `span` for time partitions |
| Time | `timeline`, `beat`, `beat_link`, `stretch`, `clock`, view `beat_time` | Partial story order, modes of play, "now" per timeline, and fuzzy clock time (§4) |
| Adjacency | `edge` | Between any two partitions, any level; `via_id` is the door, road or bridge; traversal cost in ticks |
| Association | `association` | One identity in one partition (or with a range of numeric values) of one dimension, with a brief and the quote it rests on |
| Perspective | `association.believer_id`, `knowledge` | See §6 |
| Constraint | `rule` | Template name and parameters, or a reference to agent-written code; proposed, locked or retired |
| Rulings log | `ruling` | Bare action, difficulty, outcome (success, success with cost, failure with twist, failure), cost, structured changes, hidden flag, tags, embedding |
| Archetypes, gaps | `archetype`, `gap` | Crystallisation templates; things the vocabulary could not yet express |

Three modelling choices go slightly beyond the spec and are worth agreeing on:

1. **An association names one dimension.** The spec allows one association across several dimensions (*cell door* × space:{cell, corridor} × door-state:locked). In storage that becomes an edge between cell and corridor running *via* the door, plus one door-state association. A statement that really spans dimensions is several rows sharing a brief. This keeps indexes and constraints simple.
2. **Time is not stored as a partition on each association.** It is the valid range of every row, measured in beats. Named time partitions ("night 1", "the third dynasty") still exist, with a `span` of beats, and can be named after the fact, so "what happened during night 1" is a range overlap.
3. **Carried things have no place of their own.** The iron key is *held by* Jan; where it is in space follows from where Jan is. Dropping it ends the *held by* row and starts a space row. This stops the two from drifting apart.

**Strength and the words principle (spec §7.2).** Values are stored as what is possible: "somewhere in the prison" is an association with the *prison* partition, not a room, and "a few guards" is the range 2–4 (`numrange`). Every fact keeps the `quote` it rests on and the event it came from. Making a value sharper is a **refinement**: the vague row's `tx` is closed and a sharper row is recorded, citing the later event that said so (the narrator's "you count four", a ruling, a governed rule). `refines()` checks that the new value lies inside the old one (a partition inside the old partition, a range inside the old range); anything else is a retcon. Three further checks live outside the database: the extractor that turns words into facts writes the weakest reading the words entail, a judge agent tests that adversarially ("is there a reasonable reading that fits a weaker value?"), and inferred facts take, per axis, the strength of their weakest premise.

Partitions can be reified as identities (`partition.identity_id`) when they need to carry associations of their own, for example a room that is *flooded*. Associations can likewise get an identity row, with the same id, when something needs to be said about them (a source, a ruling).

## 4. Time

Play does not always say how much time passes. A conversation can run for "a while"; then a subsystem such as combat counts every six seconds; then the party sleeps until morning. Time is discovered bottom-up like any other dimension, so storage separates two things.

**Story order is a partial order.** Every in-world moment is a **beat** on a **timeline**: the sequence of one actor, or of a group playing together. Along a timeline beats are totally ordered. Across timelines they are unordered until a **link** says otherwise ("Jan was already snoring when the lock screeched"), which also may carry a gap. A meeting, a sound both hear, or an imposed turn order are all links. `order_of(a, b)` answers before, after, same or unordered.

Beats also get a global number in creation order. That number is one linear extension of the partial order, used for storage and for the `valid` ranges of facts: Ash was in the cell during beats `[1, 4)` and in the corridor from beat 4. Because an identity is on one timeline at a time, its own ranges compare correctly, which is all "one place at a time" needs. Comparisons *across* timelines always go through `order_of`, never through the numbers. **"Now" is a cursor per timeline** (`clock`).

**Clock time is optional and can be fuzzy.** Each beat records how many in-world seconds passed since the previous beat as a minimum and maximum (the maximum may be unknown), and may be **pinned** to an exact tick. Beats are grouped into **stretches**, each with a mode:

| Mode | Example | Duration of a beat |
|---|---|---|
| free | conversation, roleplay | at least 0, maximum unknown |
| governed | combat in rounds, a dungeon crawl in 10-minute turns | exact, set by the subsystem and the costs of rulings |
| skip | "we sleep until morning", travel montage | one beat with a coarse range (5–7 hours); its costs are applied at once |

**A governed stretch also holds the turn state.** Its `regime` is exploration or conflict. In a conflict, `order_rule` names a swappable rule that answers "who is next?" from who takes part, who has acted and how the last attempt turned out. The default is `rotation`; a spotlight rule that hands the turn over on a failure or a cost can be added without touching the rest of the loop. `next_actor_id`, `round` and `ends_when` say whose turn it is and what ends the stretch. Code opens, advances and closes stretches; the referee only answers the factual questions they depend on (who wants to stop this, and can they?).

The view `beat_time` derives, for every beat, the earliest and latest tick it can be, by propagating pins forwards and backwards through durations and links. This is a *simple temporal network*; the propagation is Bellman-Ford style, cheap at our sizes. A link gives unpinned timelines bounds too: once Jan's nodding off is linked before the lock screeching, it can be no later than 00:20.

**Clock time ossifies on demand.** When something depends on the clock ("has the 02:00 guard change happened?") the answer is *yes* if the earliest possible time is past it, *no* if the latest is before it, and otherwise *undecided*: the referee pins a beat ("Ash shouted until the bell struck the quarter"), and the answer follows. A pin must keep every beat's range non-empty; one that does not (dawn at 01:00 after at least five hours of hiding) is rejected, or handled as a retcon. Q11 and Q12 in the example walk through all of this.

Ticks are 64-bit in-world seconds, enough for the scale ladder from a scene (10² s) to the lifetime of a universe (10¹⁷ s is under 2⁶³). The MVP runs everyone on one shared timeline, so what an actor learned last is always well defined. Later, a split party simply gets a timeline per group; flashbacks are beats linked before existing ones.

**Two ranges per fact.** `valid` is the beats during which it holds in the world. `tx` is between which events this row was the record.

- **Ordinary play** closes a `valid` range and opens a new row. An open-ended range means "until further notice", so closing it is not a revision of history.
- **A retcon** is the only thing that closes a `tx` range: the old row stays, marked as superseded at the retcon's event, and a corrected row is added. So the system can always say both "Jan was in the yard all night" and "until event 7 we had him in the guardroom". The retcon itself is an out-of-character event by the referee, as agreed.

## 5. Writing: one turn, one transaction

A tool call (move, travel, attempt, meta-move) does this, in one database transaction:

1. Load the slice of state the tool needs (Q1, Q2 shape queries).
2. Append the events: the player's attempt, the referee's ruling, the resulting state changes.
3. Close and open fact rows, and record who noticed each change (§6). Advance to a new beat, with the cost as its duration where time is tracked.
4. Run the validators for the rules that cover the touched dimensions. The universal ones are already enforced by the database (the exclusion constraint is deferred to commit, so intermediate steps may briefly overlap).
5. Commit, or roll back and return the violation to the referee, who turns it into a ruling and the narrator into story.

This maps directly onto the ossification ladder (§7.4):

| Rung | Enforced by | Where |
|---|---|---|
| 0. Brief | soft guardrails | briefs go into the narrator's context |
| 1. Shaped | judge agents | they see the dimension's declared shape and partitions and check proposals before step 3 |
| 2. Constrained | hard guardrails | database constraints for universal templates; generated validator code in step 4 for the rest |

Speculation (an NPC agent weighing options, the referee dry-running a ruling) uses the same path inside a transaction that is rolled back. Saves and forks of a whole campaign copy its Postgres schema.

For multiplayer, turns from several players are serialised per campaign (an advisory lock on the campaign, or `serializable` isolation with retry). Contention is tiny: a handful of players, a few writes per turn.

## 6. Perspectives and knowledge

Each actor's agent should see only what that actor knows (spec §4). Copying the world per actor would explode, so:

- **True things an actor knows** are links in `knowledge` (actor, association, when, how: witnessed, told, inferred). When an event happens in a place, the tool layer adds links for everyone present.
- **False or partial beliefs** are ordinary association rows with `believer_id` set. Ash believing the key is in the armoury is one row. It is checked by the same exclusion constraint, per believer, so an actor cannot believe the key is in two places at once.
- **An actor's view** (`belief` view) is the last thing it learned about an identity in a dimension, until it learns otherwise. This is what the agent for that actor gets as context.

**Beliefs go stale, not blank.** When Ash slips out of the cell unseen, nothing is written for Jan, and Jan still believes Ash is in the cell. If the view showed known facts only while they are true, the belief would vanish, which would tip Jan's agent off that something changed. Four cases follow (Q14):

- *Not noticed*: nothing is written; the old belief stands.
- *Saw the fact end* (Jan finds the cell empty): `knowledge.ended_beat` is set, and Jan has no belief on the matter until learning or concluding something new.
- *Noticed the new fact*: the actor's own belief row about it, if any, is closed, and a `knowledge` link to the new fact is added.
- *Noticed part of it* (a screech somewhere near the cells), or drew a conclusion: an own belief row, as vague as what was noticed.

A refinement does not reach actors who did not notice it: they keep the vaguer fact. A retcon removes the old fact from every view, so it must also link whoever knew it to the corrected row.

## 7. Prose, case law and search

- **Prose (tier 1)** is the `body` of narration and utterance events, with a full-text index and an optional embedding. It is binding for nothing, but searchable, so crystallisation can find "what did we say about the armoury door".
- **Hidden rulings** (`ruling.hidden`), such as failing to notice a trap, are logged like any other, but the player is not told there was a roll, and the narrator's context leaves out both the roll and what was missed.
- **Case law** is the `ruling` table. The referee looks up precedent by the *bare* action (not the player's pitch), combining vector similarity, full text and tags. Similar actions in similar circumstances should get similar difficulty and costs.
- Embeddings are produced asynchronously after commit, so they never slow down a turn.

## 8. Size and performance

A long campaign might hold 10⁵–10⁶ associations and as many events. Postgres handles that without tuning. Partial indexes on current rows (`where upper_inf(tx)`) keep the hot queries fast as history grows. Pathfinding loads the small passable subgraph into code (A*) rather than running in SQL; the recursive query in Q2 shows the data is sufficient. Coarse travel between cities uses coarse edges, so the graph walked is small at every scale.

Reparenting a subtree ("this prison is the brig of a ship") rewrites the `ltree` paths under it in one statement. Containment is not versioned: coarsening says it *always was* a ship, and the event log keeps when we learned that.

## 9. Alternatives considered

| Option | Strength | Why not (for now) |
|---|---|---|
| Graph database (e.g. Neo4j) | Native pathfinding and traversal | Second store next to text, vectors and time; weaker range constraints; our graphs are small |
| Bitemporal database (e.g. XTDB) | Valid and record time built in | Smaller ecosystem, no vector search; we only need bitemporality on a few tables |
| SQLite | Embedded, zero setup, good for a local prototype | No exclusion constraints, `ltree` or concurrent writers; harder for multiplayer |
| Pure event sourcing (log only, rebuild state) | Full replay | Every query needs a projection anyway; the fact tables *are* that projection, kept transactionally |
| Document store | Flexible | Constraints and cross-identity queries are exactly what we need and what it lacks |

The repository layer hides SQL behind tool-shaped functions, so swapping or adding a store later stays local.

## 10. Context builder

Every agent call (narrator, referee, NPC agent, crystalliser) starts from a context built for that call. The context builder turns the store into that context in stages: fast retrieval, scoring, an algorithmic layout, and optionally an agentic rewrite.

### 10.1 The request

A build starts from a request that fixes four things:

- **Task**: what the agent is about to do. Examples: narrate this beat, rule on this attempt, decide what Jan does, crystallise the armoury door.
- **Focus**: the anchors. The place, the beat, the identities involved, and the player's words.
- **Perspective**: whose knowledge applies. An NPC agent sees only its own `belief` view (§6). The narrator sees what the player characters can perceive, plus hidden facts the scene needs, marked as secret. The referee sees the truth.
- **Budget**: tokens and time. The narrator's turn must fit the ~2 s loop; session prep can take minutes.

The perspective is applied as a filter *in every stage*, not afterwards, so nothing an actor cannot know ever enters its context.

### 10.2 Stage 1: retrieve candidate fragments

A **fragment** is one retrievable unit: an association with its brief, an event (narration, ruling, retcon), a rule, or an identity's summary. Each fragment carries its id, text, source, strength (the lattice position of its values) and validity in beats. Three retrievers run in parallel.

| Retriever | Finds | How | Speed |
|---|---|---|---|
| Structural | What is *near* the focus | Walk the dimensions out from the anchors: containment ancestors per dimension (zoom out), descendants down to the needed scale (zoom in), adjacent partitions within k hops, identities present and what they carry, active clocks, rules covering the touched dimensions, recent events at the place. Score = structural distance (hops, scale difference, beats ago). | ms (SQL, §2 queries) |
| Semantic | What is *about the same thing* | Vector and full-text search over briefs, prose and rulings, with the task text and focus briefs as the query. Finds what structure misses: the rumour about the armoury told three sessions ago, precedent for forcing a lock. | ms (pgvector + FTS) |
| Agentic | What needs *judgement to find* | An explorer agent with the same read-only query tools follows leads ("who else wants this key?") until it runs out of budget or leads. | seconds to minutes |

The agentic explorer is too slow for the turn loop. It runs when the stakes justify it (a novel ruling, crystallisation, a meta-move), or ahead of time: between turns, while the players are talking, and during session prep. Its findings are cached as fragments scoped to the scene.

### 10.3 Stage 2: score and select

Candidates are merged and scored on:
- **relevance**: semantic similarity;
- **proximity**: structural distance;
- **recency**: beats ago;
- **salience**: open clocks, unresolved goals, active threats, things the player named;
- **coverage**: which identities and dimensions a fragment informs.

Selection is a budgeted, diminishing-returns choice. Fragments are picked greedily by score per token, and each pick lowers the value of fragments that cover the same identities and dimensions (maximal marginal relevance / submodular coverage). This is the practical form of the information-theoretic idea. Each fragment should reduce the agent's uncertainty about *its* decision, and a second fragment saying the same thing adds almost nothing.

### 10.4 Stage 3: linearise algorithmically

The selected fragments are laid out by a deterministic, task-specific template, not by a model.

- **Coarse to fine.** World, region, place, then what is here; long-standing facts before recent ones. This mirrors the zoom of the scale ladder.
- **Grouped by the questions the task must answer.** This is the decision-tree idea: the layout follows the branches the agent will reason along. For the referee: what is attempted; what resists it; what is at stake; what it can cost; precedent. For the narrator: where we are; who is here; what just happened; what is hidden but needs foreshadowing; the mood. For an NPC agent: what I know; what I want; what I can do.
- **Strength stays visible.** Vague values remain vague in the text ("somewhere in the prison", "two to four guards", "Ash believes ..."), so the principle that facts are no stronger than their words survives into the prompt.
- **Stable first, volatile last.** The campaign and scene layers change rarely and go first, so they can be reused as a cached prompt prefix. The beat-level fragments go last.

### 10.5 Stage 4: tailor (optional, agentic)

A rewriting agent can turn the laid-out fragments into a short, coherent briefing written for the task: "You are Jan. You have been on duty since dusk and ...". This helps agents that act in character, and it compresses the context.

It is also the stage most likely to break rules: inventing precision, or leaking secrets across perspectives. Two guards apply:
- every sentence of the briefing cites the fragment ids it rests on, and a check rejects claims with no fragment behind them, or stronger than the fragment;
- the referee always gets the untailored layout, because it rules on exact facts.

To fit the turn loop, the scene briefing is tailored once, when the scene changes. Each turn then only appends the new beat's fragments to it.

### 10.6 Per task

| Task | Retrievers | Tailoring | Budget |
|---|---|---|---|
| Narrate a beat | structural + semantic; cached scene exploration | scene briefing, cached | within the ~2 s loop |
| Rule on an attempt | structural + semantic (precedent); agentic if novel | none | ~seconds |
| NPC decides | structural + semantic, within its belief view | in-character briefing | can run ahead, between turns |
| Crystallise / meta-move | all three | none | seconds |
| Session prep, recap | all three, wide | recap story | minutes, offline |

### 10.7 Storage support and feedback

- A `fragment` view over associations, events, rules and identities gives the retrievers one shape to work with. Briefs get embeddings, written asynchronously like prose.
- Each build is logged as an event: the request, the fragment ids, and the final text's hash. This makes "what did the narrator see when it said that?" answerable. That matters for debugging, for retcons, and for checking the strength principle afterwards.
- Agents cite the fragments they used. Fragments that keep getting selected but never cited lower their scores. Facts an agent had to ask for, but did not get, go to the gap log and raise the scores of their kind. Both are signals for tuning, and for the ossification ladder.

## 11. Next steps

1. Pick the language of the agent loop; write the repository layer with the five tools of the prison test (look, move, travel, attempt, meta-move) on top of this schema.
2. Run `db/examples/prison.sql` in CI against a pgvector Postgres image.
3. Implement the rule templates (cardinality, movement along adjacency, ordered transition with condition, cost, exclusive possession) as validators, and one agent-written custom rule end to end.
4. Build the context builder's structural and semantic retrievers and the template layouts for narrator and referee first; add the explorer and tailoring once the prison test runs.
5. Build the extractor (words to weakest facts) and its adversarial judge, and test them on narration with vague quantities, places and times.
6. Decide the remaining open points: one dimension per association and carried things without a place (§3, points 1 and 3). If agreed, fold them into the spec. (Strength, the words principle and partial-order time are in spec §7.2.)
