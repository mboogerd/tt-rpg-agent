# Default play style

Status: draft. This is how a table plays unless it chooses otherwise: classic tabletop play in the spirit of D&D and Daggerheart, with an agent as the game master. It builds on the [target specification](../target-spec.md), called "the core" here. "Core §8" means section 8 of that document. Core §9, the turn loop, is still in [PR 5](https://github.com/mboogerd/tt-rpg-agent/pull/5).

Combining play with shaping the world during play is a separate, optional style, described in [shared world-building](shared-world-building.md). It is off here.

Sections or points marked **(proposed)** are not agreed yet. §12 lists what is agreed and the choices that are still open.

## 1. The style in short

1. **Set up first.** One person or a group sets up the game master before play: what the game is about, what is in and out, and which rules apply.
2. **Then play inside it.** Players act through their characters. The game master runs the world and applies the rules, also when the result is unwelcome.
3. **Step outside only when play isn't pleasing.** A rule bends only when the whole group agrees, for one case or from then on.

The limits are part of the fun. A locked door matters because nobody can wish it open.

## 2. Roles

| Role | Does | Does not |
|---|---|---|
| **Setup group** (one person or more) | Makes the table agreement (§3) before play | Keep any special power once play starts |
| **Player** | Decides what their own character says, tries, feels and remembers | Decide results, or facts about the world beyond what §5.2 allows |
| **Game master** (agent) | Runs everything else, as referee, narrator and the other characters | Decide what a player's character thinks or does, or change the agreement |

The game master is one voice to the players, but has three separate jobs. The **referee** guards the facts and rules on attempts. The **narrator** tells the story and cannot change facts. **Character agents** play the other characters, each knowing only what that character knows (core §4).

Core §5 speaks of "privileged players" who can make meta-moves. In this style there are none during play.

## 3. Setup

Setup produces the **table agreement**: a short, readable text that every player accepts before play. Players who join later accept it too.

### 3.1 The questions

Every question has a default, so a table can start after answering only the first.

| Question | Default (proposed) |
|---|---|
| What is this about? One or two sentences | The game master offers three ideas |
| What is in, even if unusual? What is out, and must not appear? | Both lists empty |
| How dangerous is it? *Gentle*, *standard* or *harsh* (§7.4) | Standard |
| How should the game master sound? For example grim, light or fast | Follows from the premise |
| Which optional rules are on? Turn order, shared world-building | Fixed rotation, off |
| How freely may players assume that something is there? (§5.2) | Whatever makes sense in the scene |
| Who are the characters? (§6) | Each player makes one, with help |

### 3.2 What the game master prepares (proposed)

The game master prepares a situation, not a plot: a starting place, a few characters who want something, and one to three threats with a plan (§8). It may prepare secrets. It does not prepare how the story ends or which solution is the right one.

If someone who helped with setup also plays, the game master does not show them what it prepares. Secrets that they wrote themselves are the exception, and the game master suggests leaving those to it.

### 3.3 Closing setup

The game master reads the agreement back in a few lines, and each player says yes. From then on it changes only as §4 describes.

## 4. When a rule may bend

The normal answer to an unwelcome result is to play on. Three things look like bending a rule, but are not the same:

| Situation | Who decides | What happens |
|---|---|---|
| **The rule was applied wrongly**, for example a forgotten fact | The referee, when any player asks | It checks once and corrects openly, or explains as far as it can without revealing a secret |
| **The rule was applied correctly, but isn't pleasing** | The whole group | The steps in §4.1 |
| **Something should not appear at all** | Any one player | It goes on the "out" list at once, without a reason, and the scene moves away from it |

### 4.1 Asking the group

Any player can say that something isn't working. Then:

1. Play pauses. No time passes in the story.
2. The game master puts the wish in one sentence and asks whether it is meant **for this case** or **from now on**.
3. It says what the change would affect. If a secret is involved, it says only that something hidden is affected.
4. Each player answers. Only a clear yes from everyone counts. Silence is not a yes.
5. With consent, the change applies and play resumes. Without it, the rule stands and play resumes. The same wish is not raised again in that scene.

The game master advises, but has no vote. It does not suggest bending a rule to soften a bad result, and does not persuade anyone.

### 4.2 What consent does

| | For this case | From now on |
|---|---|---|
| **Changes** | One result or situation | The table agreement |
| **Precedent** | None: later rulings ignore it | Later rulings follow it |
| **Earlier results** | Can undo one, as an open and logged retcon | Stay as they are |
| **Who must agree (proposed)** | Every player present | Every player in the group, also those absent |

Software still checks every rule. A bent rule is recorded as an agreed exception, so checking is never simply switched off. After it, the world must still make sense: a character can be moved, but not be in two places.

### 4.3 Limits on consent (proposed)

- Removing something from the "out" list needs everyone, including the player who added it, and happens between scenes.
- A change to a player's own character always needs that player's yes.
- With one player, that player is the whole group. The game master still asks the question of §4.1, so that bending stays a deliberate step.
- At the end of a session the game master asks once whether anything should be different. This is the normal moment for lasting changes.

## 5. Playing

### 5.1 The basic exchange

The game master describes what the characters perceive and ends where a player can act. The player says what their character does. The referee rules on it (core §8), the result is settled, and only then is it narrated.

- **Asking is free.** "What do I see?" is answered with what the character perceives or would know. Looking closer may be an attempt.
- **Exploring fills in the world.** What lies behind a door is defined when play gets there. It follows from the place, what is established, and the agreement. The player finds it and does not define it, apart from the small assumptions of §5.2.
- **No single right answer.** The referee judges any plan on its merits, also one that nobody prepared for.
- **A failure changes something.** The story does not get stuck on one failed roll: time passes, someone notices, or another way appears.
- **Everyone gets a turn.** Outside conflict, the game master invites players who have not acted for a while.
- **Characters against each other (proposed).** An attempt against another player's character needs that player's agreement first, including on what is at stake.

### 5.2 Assuming what makes sense

Players may assume that something is there and act on it, because it makes sense in the scene, even if the game master never mentioned it: "I grab a torch from the wall and hold it to the straw." They do not have to ask first or step out of the story. This is ordinary play, not a meta-move.

- **It has to make sense.** A guardroom has stools and mugs. It does not have a cannon.
- **It must not break the scene or the game.** An assumption cannot settle the challenge by itself or contradict an established fact. The other bounds of core §8.4 apply too.
- **The game master goes along with it.** What fits becomes an established fact without comment, and play continues with the action.

Suggested handling of the harder cases (proposed):

- **It almost fits.** The game master offers the nearest version within the story: "There is no torch, but a lantern hangs by the door."
- **It does not fit, or a hidden fact is in the way.** The player hears what the character finds: "You reach for a torch, but the bracket is empty." This does not reveal whether a secret was the reason. The player can then choose another action, at no cost.
- **It is uncertain and matters.** The game master can ask for a roll.
- **It comes after a roll.** An assumption cannot change a result that is already there.

How much freedom suits the game depends on the group, so it is a setup question (§3.1). A table can choose:

| Setting | What it means |
|---|---|
| **Assume what makes sense** (default) | As described above |
| **Ask first** | The player asks whether something is there, and the game master decides |
| **Only the game master** | Players use only what has been described |

Players do decide details of their own character's past, if these fit the agreement and the facts. A past that would help in the current challenge is treated like any other assumption.

## 6. Characters (proposed)

A player's character has:

- **a concept** in one sentence, and something they want;
- **three strengths and one weakness**, in words, such as "picks locks" or "can't stay quiet";
- **what they carry**;
- **six health**.

A strength that clearly applies makes an attempt one step easier, and a weakness one step harder. Only one strength counts per attempt. These are established facts like any other, so the normal limit of two steps (core §8.7) still holds. A strength must be specific: "good at everything" is not one.

An attempt that would become easier than Easy simply succeeds, unless danger is medium or high. One that would become harder than Extreme cannot work this way until the situation changes. This also stops endless retries, because every repeat is normally a step harder.

When a character has achieved something important, the player can add a strength or replace the weakness. The group and the game master settle this between sessions.

Other characters have strengths and weaknesses too. Their health is 1 (ordinary), 3 (tough) or 6 (formidable).

## 7. What an attempt can do (proposed)

### 7.1 The effects

Core §8.1 says that an attempt causes a few small, predefined kinds of change. These are the kinds:

| Effect | Example |
|---|---|
| **Move** someone or something | Ash reaches the corridor |
| **Change a thing**: open, break, take, use up | The lock springs open |
| **Inform**: someone learns or comes to believe something | Jan hears the screech |
| **Shift an attitude** by one step | Jan becomes suspicious |
| **Move a countdown** by one step (§8) | The search gets closer |
| **Add or remove a condition** | Ash is limping, Jan is tied up |
| **Harm or heal** | Ash loses two health |

An attempt normally has one main effect, plus one for a cost or twist. Being captured is a condition. Against someone who resists it takes two steps, first held and then bound.

### 7.2 Harm

| Harm | Health lost | Typical cause |
|---|---|---|
| Light | 1 | a fist, a short fall |
| Serious | 2 | a sword, a dog's bite |
| Severe | 3 | an ambush with a blade, a collapsing wall |

- Danger (core §8.7) caps the harm to a player's character: low allows light, medium serious and high severe.
- Armour lowers one hit per scene by one level. A light hit then does nothing.
- A few hours of quiet rest restore two health, and a safe night restores all. The world moves on meanwhile (§8).

### 7.3 When someone attacks a player's character

The player always rolls. The game master describes the attack, the player says how the character responds, and the referee sets the difficulty from the attacker and the response.

- **Success:** the attack does no harm. With a cost, the character loses something else, such as footing or an item.
- **Failure:** the attack lands. With a twist, something else also gets worse.

An attacker who was not noticed makes the response one step harder. A character never loses health without either a roll or an earlier choice to accept the danger.

Between two other characters, the referee makes one roll if the result is uncertain and matters.

A fight does not have to end with someone at zero. Every opponent has a goal and a point at which they flee or yield, set before the fight and kept in their own character.

### 7.4 At zero health

An ordinary opponent is out of the fight, and whoever struck the blow says whether they live. For a player's character, the danger level from setup decides:

- **Gentle:** the character falls. They wake up later with a lasting consequence, such as captured, robbed or scarred.
- **Standard:** the player chooses one of three:
  - *Fall*, as in gentle.
  - *Last stand*: one final action that succeeds cleanly, after which the character dies.
  - *Gamble*: roll both dice. If the light die is higher, or on doubles, the character is back with two health (54%). Otherwise they die.
- **Harsh:** the character dies, unless someone reaches them within one turn.

The three choices are modelled on the death moves of [Daggerheart](https://www.daggerheart.com/srd).

## 8. The world moves by itself (proposed)

Characters and groups who matter do not wait for the players. Each has a **plan**: what they want, their next step, and what could stop it. A plan with a deadline has a **countdown** of four, six or eight steps. Each step says what changes in the world, and the last says what then happens.

### 8.1 When plans move

| Moment | What the game master checks |
|---|---|
| A counted turn, as in a conflict | Only those present, or arriving that turn |
| The end of a scene | Plans in the same area |
| A skip, such as a night's sleep | Every plan it could affect, in stretches of a few hours |
| Between sessions or after a long journey | Distant plans, in one or two sentences each |

At each check a plan normally moves one step. It stands still if a fact blocks it, and moves two if something clearly helped. No roll is needed, unless two plans collide and the result is uncertain.

If a countdown ends during a skip, or a plan reaches the characters, the skip stops there and the players can act.

### 8.2 Keeping it fair and small

- **It leaves signs.** A step has a trace that characters in the right place can perceive, such as a bell, torches or a missing guard.
- **It follows from the plan.** Countdowns move because of time and events, never because the players are doing too well.
- **Players can change it.** Anything that removes the next step's conditions stops or delays the plan.
- **Few at a time.** About three plans are active near the characters. The rest stay a single sentence until play comes close.

## 9. Lies and belief (proposed)

One decision, in a fixed order, so that nobody decides twice:

1. **The referee** sets the difficulty from what the listener knows and wants, and how believable the claim is. If the listener knows for certain that it is false, there is no roll and they do not believe it.
2. **The dice** decide, in a hidden roll (core §8.2).
3. **The listener's agent** is told what the character now believes. It chooses what the character does, but it must act from that belief.

Believing is not obeying. Jan can believe that the captain sent Ash, and still insist on walking along. The player is told only what can be seen (core §8.5).

A belief lasts until the listener learns something that contradicts it. Then the referee rules again.

In the other direction, **the narrator never lies, but characters may**. What a character says is told as their words. A player who doubts them can try to read them.

## 10. Secrets (proposed)

The game master may keep secrets, and core §8.2 needs them. They are fair under these conditions:

- **Recorded first.** A hidden fact counts only if it was recorded before it mattered. The game master cannot invent one to block a plan.
- **Findable.** There is a way for a character to notice or work it out. Severe danger always gives a clearer cue first (core §8.3).
- **Told when perceivable.** Once a character can perceive it, the player hears it.
- **It stands.** An idea from a player does not push a prepared fact aside. The game master may still change one that has left no trace and influenced nothing, but never to counter what the players are doing.
- **No leaks by form.** The cost or twist of a hidden roll is told only as far as the character can perceive it. If they perceive nothing, the player hears nothing about it.

When a story has ended, players can ask to see its hidden facts and rolls. That makes it possible to check that the game was fair.

## 11. Example: the prison dungeon

**Setup.** Two friends, playing Ash and Bo, choose "an escape from a prison", put harm to animals on the "out" list, and keep standard danger. Ash "picks locks" and "can't stay quiet". The game master prepares Jan, the guard, and a countdown called *the search*, with four steps: the guards wake, the cells are checked, the yard is searched, the gate is barred.

| In play | What happens | See |
|---|---|---|
| Ash's player says, "I pull a splinter off the bench and work on the lock" | Nobody mentioned a bench, but a cell can have one. It is now there, and the attempt goes ahead | §5.2 |
| Bo's player says, "I take the spare key from under the straw" | That would settle the challenge. Bo feels around and finds only damp straw, and can try something else | §5.2 |
| The lock itself | Hard, but one step easier because Ash picks locks: Fair. It succeeds with a cost, a loud screech | §6 |
| Jan swings a sword at Ash | Ash's player says "I duck behind the door" and rolls. It fails, so Ash loses two health | §7.2, §7.3 |
| Ash says, "The captain sent me" | If Jan knows that the captain is dead, there is no roll. Jan's hand moves to the bell. If Jan does not know, a hidden roll decides | §9 |
| Ash and Bo hide in the yard and sleep | The search moves on during the night and reaches the yard. The skip stops: "Boots on gravel, and a lantern swings your way" | §8.1 |
| Ash falls to zero health, and the player gambles and loses | Ash dies. That is the rule, and play goes on | §7.4 |
| Both players find that this spoils the evening | They agree to undo it for this case: Ash wakes in chains instead. The next gamble still counts | §4 |
| Instead, suppose only Bo's player wants that, and Ash's player prefers the death | No full consent, so Ash stays dead and the player makes a new character | §4.1 |

## 12. Status and choices

**Agreed.** From Merlijn's message of 2026-12-22: the style resembles D&D and Daggerheart. The game master is an agent, set up before play by a person or a group. After setup there is meta-play only when play itself isn't pleasing. Play stays within the constraints, unless the whole group exceptionally consents to bend a rule, in one case or consistently. This style has its own specification.

From Merlijn's answer the same day: players may assume that something is there and act on it when it makes sense in the context, without an explicit meta turn, as long as it does not break the play or the scene. How much freedom there is depends on the group.

**Proposed.** Everything marked so, and the detailed steps that put the agreed points into practice. The numbers are untested.

**Choices that affect the feel of the game most:**

1. **When can a player's character die?** Recommended: standard, where death is the player's own choice or gamble (§7.4).
2. **Are characters described in words or numbers?** Recommended: words that shift the difficulty (§6). The alternative is numeric traits as in D&D and Daggerheart, which are more familiar and give finer steps, but need more bookkeeping.

**What the core needs if this is accepted:**

- §7.2: "players have heard every fact that binds them" becomes "players have heard every binding fact that their character can perceive, and hidden facts are recorded before they count" (§10).
- §8.1: refer to a list of effects (§7.1). It could move to the core, so that both styles share it.
- §8.2 and §8.5: the referee sets the odds of a lie, the dice decide, and the listener's agent acts on the result (§9).
- §9.4: events that come due come from plans and countdowns (§8).
