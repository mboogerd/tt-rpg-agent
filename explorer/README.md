# Terra Incognita: the world explorer

Point at a spot in an imaginary world, such as a town during a famine, and draft a note about what is there from the notes around it. "Terra Incognita" is a working title.

The [lean spec](https://claude.ai/artifact/Q3yGssNFum8uiCq9hS7YWf) says what it does. This is its first prototype, for one person and Claude. It follows the principles agreed for the game: a lean spec, code that is equally simple to read, and tools to inspect what happens.

## Reading the code

Start with `src/drafting.js`. It is the pipeline: gather the notes around the spot, ask Claude, add a version.

| File in `src/` | What it holds |
|---|---|
| `drafting.js` | Propose, inquisitive, instruct, suggest titles, edit and keep, and what a kept note introduces |
| `world.js` | Notes, types and statements, and what may change |
| `start.js` | The types, relations and qualities a new world starts with |
| `relations.js` | How a note relates to the spot of a draft, and which notes are gathered |
| `prompts.js` | What Claude is told |
| `files.js` | A note as a markdown file, and back |
| `store.js`, `claude.js` | Saving worlds, and asking Claude |
| `example.js` | A small world to try things out in |
| `convert.js` | Turns a world from before this model into a new one. It can go once there are none left |

`index.html` and `app.js` are the page.

## The model

Everything in a world is a note, a type or a statement.

- **A type is a dimension.** Locations sit inside locations, so they form a tree, and so do periods. A type can be a kind of another: events and periods are both a kind of time, and share one timeline. An event is an instant, so nothing is inside it.
- **A statement is a subject, a relation and an object:** `Vessen, inside, The Free Coast`. Either end can be another statement, which is how a statement gets a period or a believer.
- **What is stated is true. What is only mentioned inside another statement is not claimed.** `facts` in `world.js` is the one place that decides this, for the period the draft is about. Beliefs are only passed on to Claude, as sentences.
- **A relation says what it connects**, its name the other way round, and whether it carries on, reaches wider, or holds one at a time.
- **A quality is a word on a note**, such as poor or grim. Things that share it have nothing else in common.

## Running it

- **To use:** the page is published as a private artifact on claude.ai. It asks Claude on the account of whoever opens it, so it needs no key or server.
- **To change:** there is no build step. Publish `index.html`, `app.js` and the files in `src/` as they are, with the capabilities `sample`, `db` and `user`.
- **To test:** `npm test` (Node 22). The tests use prepared answers in place of Claude.

"See exactly what Claude was asked and answered last" on the page shows the whole question, including every gathered note with its relations, and the raw answer, also when it could not be used.

Claude answers by filling in a form, offered as a tool (`src/claude.js`), so the answer arrives as data and not as text that has to be parsed.

## Choices the spec leaves open

- A new note takes the first relation that says where it belongs, such as "inside" or "during". You can pick another, or your own words.
- A place next to another is also inside what surrounds that one, unless you say where it is.
- In memory notes refer to each other by id. In files they do so by title, with the type added where two notes share a title.
- A name nobody has written about is an ordinary note without text. It is never passed on as a note, only as part of where something is.
- The outermost location ("The world" at first) says what the world as a whole is like. It always comes along, unless you leave it out.
- Names are compared without capitals and leading articles, so "the Lantern Ring" is the Lantern Ring that is there.
- Answers you give while Claude is working go together in the next round.
- At most 30 notes are gathered, those that are near in most ways first.
- Titles are unique within a dimension.
- Going back to an earlier version also brings back its questions, answers and instructions.
- Keeping a note first asks Claude what it introduces, at most three things. If that fails, the note can be kept without it.
- That same question looks for notes that may be the same. Merging puts both texts in one note, and only works for notes of the same dimension.
- Deleting a note also deletes what others state about it, after a warning.
- An older world is converted into a new one when you open it. The old one stays until you delete it. A conversion that was cut short is finished by opening the old one again.
- Saving waits and tries again when the database gets too many calls at once.
- The draft is remembered in the browser. Only kept notes are saved with the world.
