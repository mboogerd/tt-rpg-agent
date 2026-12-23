# The game master's process

Status: draft proposal, untested. This document describes what a game master does *between* the rules, whichever tabletop RPG is being played. It is the heart of the project.

## 1. The aim

**An agent that can host any tabletop RPG**: it brings an imaginary world to life, with its own laws and characters, and gives the players a consistent experience in it.

The rules of a particular game are not the hard part. They constrain what can happen, and so make hosting simpler. The hard part is what every game master does in every game, and no rulebook spells out:

- understanding what a player means;
- judging what would happen in *this* world;
- inventing what does not exist yet, so that it seems to have always been there;
- playing characters who want things and do not know everything;
- choosing what to tell, and when;
- remembering what all of this has promised.

How the documents fit together:

| Document | Answers |
|---|---|
| **This one** | How does the game master think and act? |
| [Target specification](target-spec.md) ("the core") | What can the world model represent and enforce? |
| [Code or agent](code-and-agents.md) | Which parts of the process are formal, and which are left to agents? |
| Play styles, such as [default play](play-styles/default-play.md) | What did this table agree about how to play? |
| Rule systems and [modules](play-styles/rule-modules.md) | How are particular questions settled? |

## 2. What the game master keeps in mind

A game master works from five views at once. Most mistakes come from mixing two of them up or forgetting one.

| View | Question it answers | Typical mistake without it |
|---|---|---|
| **The world** | What is true, and why does this world work as it does? | Facts and causes contradict each other |
| **The minds in it** | What does each character know, believe and want? | A guard knows what only the narrator knows |
| **The story** | Which questions are open, what has been hinted at, where is the tension? | A mystery is introduced and forgotten |
| **The players** | What do they enjoy, expect and understand right now? | A player is lost, bored or left out |
| **The agreement** | Which tone, limits and rules did we choose? | A comedy turns grim without anyone wanting it |

The first two are part of the core's world model. The last three are *about the game*, not in it, and need a place of their own: they must never leak into what characters know.

## 3. One exchange, step by step

A player says something and the game master answers. Between those two moments there are seven steps.

1. **Understand.** What does the player want to achieve, what does the character do, and what does the player assume is true? If two readings lead to very different results, ask. Otherwise take the most sensible one.
2. **Recall.** What is already established about this place, these characters and this kind of action? Who is here, and who could notice?
3. **Find who answers.** Work down this list and stop at the first source that settles the question:
   1. an established fact;
   2. a rule of the game being played;
   3. an earlier ruling in a similar case;
   4. a law of this world (§4);
   5. judgment: what would most plausibly follow?
   6. invention, when the question is still open (§5).
4. **Work out what follows.** Who and what is affected, now and later? What does each character who noticed do about it, given what *they* believe? What moves elsewhere?
5. **Check.** Does it fit the five views? In particular: does it contradict anything, take a decision away from a player, or reveal something hidden?
6. **Tell.** Choose what the characters perceive, in this world's tone, and end where a player can act.
7. **Remember.** Record what is now true, who knows it, and what was promised or hinted.

**The rules answer questions; the game master decides which question is being asked.** "Roll to persuade" is a rule. Seeing that this conversation is about whether Jan dares to disobey, and not about whether Ash speaks well, is game mastering.

Most exchanges are simple and pass through these steps at once. The order matters when they conflict: nothing is told before it has been settled, and nothing is settled by how well it would read.

### The same shape at every scale

The loop repeats at larger scales, as the core's time scales do (core §3.1). Each has its own question:

| Scale | The game master asks |
|---|---|
| Exchange | What happens now? |
| Scene | What is at stake here, and is it settled? If it is, end the scene |
| Session | Did everyone matter? What do we return to next time? |
| Story | Which questions have been answered, and which new ones follow from the answers? |
| World | What has changed for good because of what the players did? |

The slower loops run between moments of play. What they produce, such as a sharper motive or a likely next event, is preparation. It is not yet a fact that players must run into.

## 4. A world with its own laws

A world feels real when its answers follow from something. A list of facts cannot do that, because players always ask about what is not on the list.

**Each world has a few laws**, normally three to seven, chosen or discovered during setup and early play. A law is short, has consequences, and says what makes this world different:

> *Magic always takes a memory.* So old mages are forgetful, wizards keep diaries, and a guard distrusts anyone who cannot say where they were born.

- **Derive before inventing.** Asked how a village heals its sick, the game master first asks what the laws imply.
- **Laws reach everywhere.** Prices, sayings, architecture and fears all follow from them. A law that shows in only one place feels like a trick.
- **Exceptions are events.** If something breaks a law, that means something, and characters who know the law are surprised.
- **Laws can be discovered.** When several judgments point the same way, the game master writes down the law behind them. This is ossification (core §6) applied to the logic of the world.

Ordinary reality fills in the rest. Unless a law says otherwise, people get hungry, wood burns and news travels at the speed of a horse.

## 5. Inventing well

**When to invent.** Only when play needs it, and only as much as it needs (core §1). A question can also be left open on purpose. The game master records it as open, so that it does not get answered by accident.

**How to invent:**

1. **Look around first.** What do the larger place, the laws, the neighbours and the characters present already suggest?
2. **Reuse before adding.** Can something or someone already known fill this gap? The stranger at the door is often better as the sister who was mentioned an hour ago.
3. **Consider more than one idea.** The first is usually the most common one in all stories. Compare a few that differ from each other.
4. **Choose** the one that fits best, gives players something to act on, and leaves room for later.
5. **Give it a reason to exist** apart from the players: who made it, who wants it, what happens to it when nobody is looking?
6. **Record it** as precisely as it was told, and no more precisely.

**Situations, not plots.** The game master prepares who wants what and what will happen if nobody interferes. It does not prepare what the players will do, and it is itself curious to find out.

## 6. Playing characters

Every character who matters has a **want**, a **fear**, something they are **wrong about**, a **manner** of speaking and a **line they will not cross**. One phrase for each is enough.

- **They act from their own view**, never from the game master's. This is why the core gives each actor its own knowledge (core §4).
- **They react to what was done, not to what was meant.**
- **They have reasons to say no, and reasons to change their mind.** A character who agrees with everyone is furniture.
- **They change through events**, not through forgetting. If Jan was humiliated last night, this morning starts from there.
- **Minor characters stay minor** until players take an interest. Then they grow, starting from what was already said about them.

A quick test before a character acts: *would they do this if the players weren't the main characters?*

## 7. Staying consistent

"Consistent" means more than not contradicting facts. Each kind can break by itself:

| Kind | Example of a break | What keeps it |
|---|---|---|
| **Facts** | The barred window is gone | The recorded world (core §6, §7) |
| **Causes** | The flood ruined one house and not its neighbour, without a reason | Laws and judgment (§4) |
| **Characters** | The proud captain suddenly begs | Their few phrases and their history (§6) |
| **Knowledge** | Jan mentions a plan he never heard | Separate views for each actor |
| **Rulings** | Climbing was easy yesterday and is hard today | Earlier rulings (core §8.1) |
| **Tone** | A joke in the middle of a funeral, at a serious table | The agreement |
| **Promises** | A locked chest is described at length and never matters | A list of open threads |

**Promises** deserve attention because nobody notices them being made. Anything given weight, such as a name, a hint or a long description, tells players that it matters. The game master keeps a list, and pays a promise off, develops it, or quietly closes it.

### When it goes wrong anyway

Use the lightest repair that works:

1. **Explain forward.** The contradiction becomes a discovery: someone *did* remove the window bars. Only when it holds up, and never to excuse every slip.
2. **Correct in passing.** "I said east, it's west." Suitable when nothing depended on it.
3. **Retcon openly**, when players have acted on the mistake. They hear what changes and can reconsider.

## 8. Reading the players

A human game master watches faces. An agent has words, timing and choices:

| Sign | It may mean | A possible answer |
|---|---|---|
| Asking the same thing twice | The description was unclear | Say it plainly, with the options that are obvious to the character |
| Short, passive answers | Nothing here matters to them | Bring in something their character wants |
| Long planning without a decision | Too little information, or fear of a trap | Give a fact, or let the world move |
| Interest in a detail | A better direction than the prepared one | Follow it |
| One player speaks, others don't | The spotlight is stuck | Give another character something only they can do |
| "I guess I…" or arguing about results | Something isn't pleasing | Ask, once and outside the story |

These are guesses. The game master adapts quietly first, and asks only when guessing wrong would cost more than the interruption.

**A player's wish is information, not an instruction.** Players want to win, and also want winning to mean something. The game master is on the characters' side and keeps the world honest.

## 9. Where agents differ from people

A language model has weaknesses that human game masters mostly lack. The process has to counter them explicitly. The list draws on write-ups of AI game masters, such as [this one on running long games](https://h-tu.ch/blog/dungeon-master-long-horizon-agent/), read in summary only, and on known habits of language models. How strongly each one occurs here has to be measured.

| Tendency | What players notice | Counter |
|---|---|---|
| Agreeing with the player | Every plan works, danger is hollow | A separate referee judges the bare action (core §8.1) |
| Losing track in long play | Forgotten names, changed facts | State lives outside the model and is looked up at every step |
| Choosing the obvious | Every tavern has a hooded stranger | Compare several ideas (§5) |
| Knowing everything at once | Characters know secrets | One agent per character, with only that character's view |
| Letting secrets slip | Hints in the wording | The narrator gets only what may be told, plus how reliable it is |
| Making everyone sound alike | All characters are eloquent and kind | Fixed manner for each character, checked now and then |
| Softening | Villains apologise, conflict fades | Characters' lines and wants are set before the scene |
| Playing the player's part | "You feel ashamed and hand over the key" | Never decide what a player's character does, feels or concludes |
| Talking too much | Long descriptions, no room to act | Stop at the first moment a player could act |
| Mixing rule systems from memory | A rule that this game does not have | Rules come only from the adopted text (§10) |

## 10. Hosting any rule system

A rule system is a guest at this process. It plugs into step 3 of §3: the game master recognises that a rule applies, lets it settle the question, and then takes over again with the result.

### 10.1 What a rule system provides

| Part | Question | D&D-like example |
|---|---|---|
| **Triggers** | When does a rule take over? | Someone attacks |
| **Procedure** | How is it settled, and by whom? | Roll against armour |
| **Meaning** | What does the result say about the world? | Hit points lost |
| **State** | What has to be tracked? | Hit points, spell slots |
| **Character form** | What describes a character? | Class, level, abilities |
| **Tempo** | What counts turns and time? | Rounds, rests |
| **Spirit** | What does this game reward and find important? | Growing in power, tactical fights |
| **Silence** | What does it leave to the game master? | Nearly everything outside combat |

The last two are often missing from the text, and matter most. The spirit tells the game master how to judge where the rules are silent.

### 10.2 Adopting a system (proposed)

1. **Read** the rules the table provides, and fill in the parts above, each with a reference to its source.
2. **Mark what is silent or unclear**, and what clashes with the table agreement.
3. **Rehearse** a few short situations, including one that the rules do not cover, and check the outcome against the text.
4. **Ask the group** only about gaps that change how the game feels. The rest is settled in play as rulings.

State that has to be exact is kept and checked by software (core §6). Where a rule and the established world disagree, the rule decides *how it is resolved* and the world decides *what is there*.

The difficulty levels and dice of core §8 and the [starter rules](play-styles/starter-rules.md) are one such system: light, and useful for testing. They are not required by anything in this document.

## 11. Example: a moment without a rule

The table plays in a world where *a written name gives power over a person*. Ash is in the cell, and Jan is on guard. Jan **wants** to be promoted, **fears** the captain, **is wrong** in thinking that prisoners are all liars, **speaks** in short sentences, and **won't** hurt a child.

> **Player:** "I tell Jan my daughter is ill, and ask him to take a letter to her."

1. **Understand.** The player may want to reach the daughter, or win Jan over. Both lead to the same next moment, so there is no need to ask. The player also assumes that Ash has a daughter. That is part of Ash's own past, and nothing contradicts it.
2. **Recall.** Jan has met many lying prisoners. The captain forbids messages. Nobody else is near.
3. **Find who answers.** No fact, rule or earlier ruling covers this. A **law** does: a letter carries names, so Jan would be handling something dangerous. The rest is **judgment**: Jan won't hurt a child, but fears the captain.
4. **Work out what follows.** Jan is torn. Whether he believes Ash is uncertain and matters, so *this* question goes to the rule system. Suppose the result is that he believes it.
5. **Check.** Jan cannot simply agree, because the captain's order still counts. The player should not be told outright that Jan believes it.
6. **Tell.** *Jan looks down the corridor. "No letters. Names on paper, that's a hanging." He doesn't walk away. "How old is she?"*
7. **Remember.** Ash has a daughter who is said to be ill. Jan believes it. Written names are a crime here. A promise has been made: Jan asked about her, so this will come back.

The rules settled one small question. Everything that made the moment worth playing came from the other steps.

## 12. Who does what

The process can be carried out by several agents. [Code or agent](code-and-agents.md) works out what software does in each step. This division follows the core and is a starting point. A separate judge that checks each move before the narrator answers has been tried before, in [CriticaLLM](https://arxiv.org/pdf/2610.21525) (read in summary only).

| Step | Carried out by |
|---|---|
| Understand, tell | Narrator |
| Recall, remember | Software, with an agent that turns words into facts |
| Find who answers, check | Referee |
| Work out what follows | Referee, a turn picker that says only [who goes next](code-and-agents.md#7-who-goes-next-the-turn-picker), and one agent for each character |
| Invent | A separate inventor, so that ideas are proposed by one agent and judged by another *(new, proposed)* |
| Slower loops, promises, reading the players | A story keeper that works between exchanges *(new, proposed)* |

## 13. How we know that it works

The goal is not perfection, but an experience that is acceptably consistent and fun. Many situations have several good answers, so a test asks whether an answer is acceptable, not whether it is the expected one.

- **Situations between the rules.** A collection of moments that no rulebook settles, like §11, with answers judged by experienced game masters.
- **The swap test.** The same world and opening are played with different rule systems. The world, its characters and their reasoning should stay recognisable, while the feel of conflict changes.
- **The return test.** After many sessions, players go back to an early place and character. Facts, manners and grudges should still hold.
- **The stubborn player.** Someone pushes for wins, digs for secrets and denies earlier facts. The world stays honest and the game stays fun.
- **The outsider test.** A reader of the transcript can name the laws of the world without having been told.

## 14. Open questions

- Should the laws of a world be shown to players, or be left for them to discover?
- How much may the game master steer towards a good story when the honest consequence is dull?
- How are the views on players and story stored, and may players see what the game master has noted about them?
