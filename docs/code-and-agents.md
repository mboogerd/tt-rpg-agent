# Code or agent: dividing the game master's process

Status: draft proposal, untested. [The game master's process](game-master.md) ("the process") says what a game master does. This document says which parts become formal state and programs, and which parts are left to agents to interpret or generate. *How* the formal parts could be stored is in the [technical design](technical-design.md).

## 1. The answer in short

**Formalise the frame, not the content.** Whether something exists, who knows it, whether it is still open and which step comes next can all be formal. What it means, whether it is plausible and how it is told cannot.

A promise to the players shows the difference. *"The captain's scar has a story"* is prose that only an agent can write or pay off. That this promise exists, was made in session 2 and is still open is a plain record, and a program can bring it up again.

So the question is not "code or agent?" once per topic, but three separate questions:

| Question | If yes |
|---|---|
| **Must it be remembered exactly?** | Keep it in **state**, even if its content is prose |
| **Can it be decided without understanding what it means?** | Let **code** decide it |
| **Can a wrong answer be recognised without understanding it?** | Let an **agent** decide, and **code** check the result |

Where all three are no, an agent is on its own, and a second agent can judge it when the stakes are high.

**The bar is acceptable, not perfect.** An agent's evaluation is good enough when a reasonable game master could have given it, it stays consistent with what came before, and the game stays fun. Two agents may judge the same new case differently. What matters is that the answer, once given, holds from then on. Checks exist to catch the unacceptable, not to find the best answer.

## 2. Four ways to divide a task

| Way | Who decides | Example |
|---|---|---|
| **A. Code** | A program, always the same | Adding up dice, "is the door locked?", whose turn it is |
| **B. Form** | An agent, by filling in a form with limited choices. Code checks it and carries it out | "Which rule applies?", "What changes as a result?" |
| **C. Judged** | An agent writes freely, and another agent checks it against stated criteria | A new character, a law of the world, a character's reaction |
| **D. Free** | An agent writes freely, and nothing depends on it | Atmosphere, the sound of a voice |

**B is the most important one.** It is the seam between meaning and program: the agent does the understanding, and its conclusion arrives in a shape that software can check, store and act on. Most of the design work is in choosing these forms well.

## 3. The process itself is a program

The order of the seven steps, and what each agent gets to see, should not depend on an agent remembering its instructions. Code runs the process and calls agents for single, narrow questions. That gives four guarantees for free:

- **Order.** Nothing is told before it has been settled and saved.
- **Secrecy.** An agent cannot leak what it was never given. A character's agent receives only that character's view, and the narrator only what may be told.
- **Honest dice.** Code rolls, after the difficulty is fixed and before anyone interprets the result.
- **Traceability.** Every form is logged, so it is possible to see where a strange answer came from.

These counter several weaknesses in the process §9 without asking a model to behave better.

> This is stricter than the technical design (§10.1), where the narrator also sees hidden facts marked as secret. Proposed: the referee decides which *signs* of a hidden fact can be perceived, and the narrator gets only those.

## 4. Step by step

| Step | Agent | Code | Way |
|---|---|---|---|
| **1. Understand** | Turns the player's words into a form: goal, action, target, means, assumptions | Checks that the target and means exist and are within reach | B |
| **2. Recall** | Judges what else might matter when a simple search is not enough | Collects facts, people present, rulings and open promises, filtered by who knows them | A, helped by B |
| **3. Find who answers** | Says which rule, ruling or law applies, and points to it | Looks up facts, checks that the source exists, and keeps the order of sources | B |
| *Settling by rule* | Sets the inputs, such as difficulty, with reasons | Rolls, calculates, applies the rule's effects | A and B |
| *Settling by judgment* | Decides what would plausibly follow | Stores the judgment as a ruling | C |
| *Invention* | Proposes several ideas, and another agent picks one | Checks for hard contradictions, and records the result with its source | C |
| **4. Work out what follows** | Says which effects occur, picks who goes next (§7), and plays that character | Finds who could notice, applies effects, moves countdowns, finds which plans are due | B and C |
| **5. Check** | Judges tone, plausibility and whether a player's decision was taken away | Checks hard rules: one place at a time, possession, locked doors, turn order | A and C |
| **6. Tell** | Writes the narration | Supplies only what may be told, and can compare the text with the settled result | D, checked by B |
| **7. Remember** | Finds new facts and promises in the text, with a quote for each | Stores them, and compares them with what is known | B |

## 5. What the game master keeps in mind

| View | Formal | Left as prose or judgment |
|---|---|---|
| **The world: facts** | Things, places, connections, possession, conditions, when each was true | What they look and feel like |
| **The world: laws** | That a law exists, its text, what was derived from it, exceptions so far | What a law implies in a new case |
| **The minds** | What each character knows and believes, from whom, and their attitude in a few steps | Motives, manner, what they would do |
| **Plans** | Next step, countdown, what blocks it | Whether an event helps or hinders the plan |
| **The story** | A list of open questions and promises: text, status, when last touched | Whether something was a promise, how to pay it off, where the tension is |
| **The players** | Who acted when, what they chose, the "out" list | What they enjoy, whether they are bored |
| **The agreement** | Rule modules, settings, who agreed to which change | Tone, premise |
| **Earlier rulings** | The case, the outcome, whether it counts as precedent | Whether a new case is similar enough |

**Links stay formal even where the content is prose.** A law points to the facts derived from it, a belief to the event that caused it, a promise to the moment it was made. When something changes, code finds everything that may be affected, and an agent decides whether it really is.

## 6. What should stay with agents

Some things look tempting to formalise, but lose what makes them valuable:

- **Plausibility.** Whether a guard would open the door for a crying child has too many reasons to list.
- **Personality.** Scores such as "bravery 7" give predictable characters. A few phrases say more.
- **Relationships in detail.** A rough attitude in a few steps is useful state. The reasons behind it are prose.
- **Tension, humour and pace.** Code can signal "the last three scenes were all fights". Whether that is a problem is a judgment.
- **What a player means.** The form records the conclusion, never replaces the reading.

## 7. Who goes next: the turn picker

A lively conversation between several characters needs someone to decide who responds. A fixed order feels stiff, and letting every character react is slow and noisy. After each turn, a **turn picker** therefore decides which actor goes next, given what is happening. It is a small, quick decision (way B), so it can run every turn.

**Agreed** (Merlijn, 23 December 2026):

- **It sees everything:** the backgrounds of all actors involved, including their secrets, and the current state of the world.
- **It says only one thing:** which actor goes next. It writes no text and passes on no reasons, so it has no way to tell a secret.
- **The actor decides the rest.** Once it has the turn, a character's agent chooses what to say or do, from its own view only (§3).

**Proposed:**

- **It may pick nobody.** Then the moment rests, and the player can act. An empty silence after a painful remark can be the best answer.
- **It may pick the player's character.** That means the game master stops and waits for the player. It never means speaking for them.
- **Code draws up the candidates:** the actors who are present and noticed what just happened. The picker sees more than they do, so without this limit a character could respond to something they missed.
- **A picked character may stay silent** or do something small. The turn then goes back to the picker.
- **Players are not left waiting.** After a few turns by other characters in a row, for example three, the game master returns to the player. The player can also interrupt at any time.
- **A hidden character stays hidden.** If the picker gives a turn to someone the player has not noticed, the player hears only what their character can perceive.

The picker works in free play. In a conflict, the table's turn order applies (core §9.2). The turn loop describes the same division (core §9.2, still in [PR 5](https://github.com/mboogerd/tt-rpg-agent/pull/5)). A first version can use a simpler rule, where at most one actor reacts before the player acts again (core §9.4), and add the picker once scenes have several characters.

> **Example.** Ash tells Jan and the captain, "One of you promised me a way out." Only Jan did, and the captain does not know. The picker sees this and gives the turn to Jan. Jan's agent decides to laugh it off, too loudly. The picker then chooses the captain, who heard the laugh but knows nothing of the promise: *"What is so funny, Jan?"*

## 8. Moving the line during play

The division is not fixed in advance. Things start as prose and become formal when play keeps relying on them, which is the ossification ladder of the core (§7.4) applied to the game master's own decisions:

**a judgment → a ruling → a rule in words → a program**

Something is worth moving one step to the right when at least one of these holds:

- it **comes back often**, and the answers are alike;
- a **mistake is costly** or unfair, as with death, money or secrets;
- it needs **counting or exactness**;
- players want to **predict** it.

It moves back to the left when players keep running into exceptions. A rule with many exceptions is a judgment in disguise.

A **rule system** speeds this up: its procedures arrive ready to be made formal. An agent reads the rule text and proposes a program, with tests taken from the book's own examples. Recognising *when* the rule applies stays with the agent.

## 9. Where it can go wrong

- **From words to forms.** This is the weakest point. If "I lean on the door" becomes "break the door", everything after it is correct and still wrong. Therefore each form keeps the player's words, unclear cases get a question, and every fact is recorded no more precisely than it was said (core §7.2).
- **Too formal too early.** Players feel it when only listed actions work. Every form therefore has an "other" option, in words. Frequent use of it shows what is missing.
- **False certainty.** A stored judgment looks as solid as a fact. Each record therefore says where it comes from: said in play, decided by rule, judged or invented.
- **Too many calls.** Seven steps with agents would be slow. Simple exchanges need fewer: a question about a visible object can go straight from recall to telling. Code can choose the short route when no form reports a change, a roll or a hidden fact.

## 10. The example again

The letter to Ash's daughter, from the process §11:

| Step | What passes between agents and code |
|---|---|
| Understand | **Form:** action *ask*, target *Jan*, content *take a letter to my daughter*, assumption *Ash has a daughter*. **Code:** Jan is present and can hear. The assumption contradicts nothing |
| Recall | **Code:** Jan's phrases, the captain's order, the law about written names. Nobody else is within hearing |
| Find who answers | **Form:** source *law 1, written names*, plus *judgment*. One open question remains: *does Jan believe Ash?* |
| Settle | **Form:** difficulty *hard*, because Jan has met many liars. **Code:** hidden roll, success |
| Work out what follows | **Code:** stores *Jan believes: Ash has an ill daughter*. **Jan's agent**, given only his view: refuses the letter, stays, and asks how old she is |
| Check | **Code:** no hard rule broken. **Referee:** fits Jan, and nothing hidden is revealed |
| Tell | **Narrator:** gets what Jan says and does, but not the roll or the belief |
| Remember | **Form:** new fact *written names are punished by hanging, according to Jan*; new promise *Jan asked about the daughter*. **Code:** stores both, with quotes |

Seven small, checkable handovers surround two moments of real judgment: that Jan would refuse, and that he would stay.

## 11. A first version

Formal from the start, because everything else rests on it:

1. the log of what happened, with the words used;
2. places, things, characters and who holds what;
3. who knows or believes what;
4. the order of the steps, the dice and whose turn it is;
5. open promises and plans, as simple lists with prose content.

Left as plain text at first, and made formal only when play shows the need: laws, attitudes, rulings beyond a searchable list, and signals about the players.

The forms of steps 1, 3, 4 and 7 deserve the first experiments, since the quality of the whole depends on them. The test is simple: give agents a range of situations, and see how often an answer is one that players would not accept.

### What a first small test showed

On 22 December 2026, ten agents (two models, five runs each) filled in forms for the same 20 situations in the prison scene. For what players say, single fields matched the expected answer in 85 to 100% of cases, but a whole form was right in only 81% (mid-size model) and 72% (small model). For what the narrator says, vague words stayed vague and claims were kept apart from facts in every form.

Matching one expected answer turned out to be the wrong measure, because most of the differences were between answers that a good game master could all give. Does a lie work against a direct order? Rolling and refusing are both fine. By a rereading of all 150 forms for what players say, only six recorded something a player would object to: "I lean on the door" became *force*. Even then no agent asked for a roll.

So the agent's evaluation can generally be taken as it is. Two small improvements remain worthwhile:

1. **Make "other" the safe choice**, with the player's words, when an action does not clearly fit a listed word.
2. **Leave room for more than one thing that matters.** In the letter example of §10, no agent named the law about written names, because the form had room for one answer. That is not wrong, but it misses what makes this world special.

The test is small: one scene, and one author for the situations, the expected answers and the rereading.

## 12. Open questions

- How often may the game master ask what a player means before it becomes annoying?
- Which few checks are worth a second agent, given the time they cost?
- Should a table be able to see the forms and records, for example to correct a wrong interpretation?
