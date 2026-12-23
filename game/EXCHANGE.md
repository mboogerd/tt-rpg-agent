# One exchange

The player says something, the world responds, and the player hears what happened. This page is what the game follows. Everything else in the specifications is background. The code reads in the same order: see `play` in [src/exchange.js](src/exchange.js).

| Step | Who | What happens | What they get to see |
|---|---|---|---|
| **1. Rule** | Referee | Works out what the character does and what follows. If the result is uncertain and matters, sets the difficulty and writes down what each outcome would mean, before the dice fall. | The whole truth, and the player's words |
| **2. Roll** | Code | Rolls if the referee asked for it, and picks the outcome that goes with the dice. | The ruling |
| **3. Change** | Code | Changes the world as ruled. Refuses what is not possible, such as walking through a locked door. | The whole truth |
| **4. Invent** | Inventor | Only when the character enters a place for the first time: decides what and who is there. | The laws, facts and secrets, the people, and the plans of others |
| **5. Pass time** | Code | If time went by, moves the plans of others, and notes any sign of them that reaches the character. | The plans |
| **6. Pick** | Code, by a fixed rule | Picks at most one character to respond. | Who is near, who noticed, and who has been quiet for long |
| **7. Act** | That character | Decides what they say and do. Code changes the world accordingly. | Only what they know, believe and perceive |
| **8. Tell** | Narrator | Tells the player what happened, and adds nothing that matters. | Only what the player's character can perceive or knows |
| **9. Remember** | Record keeper | Records what the telling added, while the player reads. Every five exchanges the story keeper also updates the summary, promises and plans. | The text just told, and what is known. The story keeper sees the whole truth |

Steps 1 and 8 always ask Claude, and steps 4 and 7 only when needed. So the player usually waits for two to four answers. A form that cannot be carried out goes back once, which adds one.

## Experiment: the turn picker

A switch on the page, off by default. It replaces only step 6: a small, quick agent picks who is next, in place of the rule.

- It sees the whole truth, secrets included, and says only who is next. The character decides the rest.
- It chooses among those who noticed something or were quiet for too long, or gives the turn to the player.
- After a character acts, the others in the same place have noticed it, and the picker chooses again. After three turns at most, the player is next.
- In a conflict the rule still applies. So it does when the player said that someone should have acted by now.

It asks Claude once more for every pick, so the player waits longer.

## What always holds

- **Only code changes the world.** Agents propose changes on a form.
- **An agent cannot give away what it was not shown.** That is how secrets stay secret.
- **Only a character's own agent decides what that character says.**
- **What happens is settled before it is told.** The narrator cannot change it.
- **Every step that decides something is logged,** so "Look behind the screen" can show how the result came about.

## When it goes differently

- **The player asks about the game, or the referee needs to ask something:** the referee answers directly, and steps 2 to 9 are skipped. The referee can correct a mistake in the world this way.
- **The character knows it cannot be done:** the narrator says so. Nothing changes and nobody responds.
- **Someone attacks the player's character:** the telling stops just before the blow. The player's next words are the response, and always need a roll.
- **The player's character falls to zero health:** the death rule that the player chose applies, just before step 8.
