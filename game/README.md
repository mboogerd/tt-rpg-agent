# Seed to story: the first playable version

A text game for one player. You give a small seed, the game master grows a world around it, and you explore by typing what your character does.

It follows [the game master's process and the split between code and agents](https://github.com/mboogerd/tt-rpg-agent/pull/8), with the starter rules as its rule system. The aim is to find out by playing whether the process is acceptably consistent and fun. It is not the final architecture.

The next step follows [these principles](PRINCIPLES.md).

## Running it

- **To play:** the page is published as a private artifact on claude.ai. It asks Claude on the player's own account, so it needs no key or server.
- **To change it:** `index.html` and `app.js` are the page, `src/` is the engine. There is no build step. Publish `index.html`, `app.js` and the files in `src/` as they are, with the capabilities `sample`, `db` and `user`.
- **To test:** `npm test` (Node 22). The tests use prepared answers in place of Claude.

| File in `src/` | What it holds |
|---|---|
| `exchange.js` | One exchange, step by step. Start reading here |
| `game.js` | What the page can ask for: grow a world, open, play, choose a fate |
| `prompts.js` | What each agent is told, and what it gets to see |
| `forms.js` | Asking an agent for a form, and checking a ruling |
| `world.js` | The state, and the changes that are possible |
| `rules.js`, `death.js` | The starter rules: dice, danger, and zero health |
| `store.js` | Saved games |

The engine only needs two functions from outside, `agents.json(role, prompt)` and `agents.text(role, prompt, onText)`. A terminal or server version can therefore reuse it.

## One exchange

[EXCHANGE.md](EXCHANGE.md) describes the steps, who does them and what they get to see. What follows are details of this version.

At most one character acts per exchange: someone who noticed something, or who has been quiet for too long. They can also be just out of sight, such as behind a door.

Only a character's own agent chooses their words: a ruling in which the referee speaks for someone goes back once. A group that acts together, such as the guests of an inn, is one character.

Every secret stays in view of the referee and the inventor. Of the open facts they see those about what is near and the latest ones.

The narrator repeats what it reads. So it gets a description only when something is new or the player looks at it, the referee's rulings are short notes instead of prose, and code lists the images that keep coming back in the latest passages as worn out.

Most exchanges take two or three calls before the player sees text.

`src/world.js` holds the state and the list of effects. An illegal effect, such as walking through a locked door, goes back to the agent once with the reason, and is otherwise dropped.

"Look behind the screen" shows what each step decided, including the hidden rolls, which plans moved, why a character was picked and what was recorded, and how long each question to Claude took.

## Where it differs from the specifications

| Specification | Here | Why |
|---|---|---|
| The referee picks a cost or twist after the roll | It fills in all four results before the roll | Saves a call, and the dice cannot be explained away |
| One agent proposes ideas, another judges them | One inventor weighs three ideas | Saves a call |
| Postgres with an event log | One JSON world per game, plus a log of exchanges | Enough for one player, and nothing to install |
| Plans move at the end of a scene or during a skip | They move as time adds up | Simple to do in code |
| Every opponent acts in turn in a conflict | One reacts per exchange, taking turns | Keeps the pace up |
| Bending a rule needs the whole group | With one player: a confirmation, or taking back the last exchange | [Default play §4.3](https://github.com/mboogerd/tt-rpg-agent/pull/8) |

Not built: more players, other rule systems, shared world-building, growing a character, and the pacing signals about the player.
