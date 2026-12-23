# Terra Incognita: the world explorer

Point at a spot in an imaginary world, across dimensions such as space, time and culture, and draft a note about what is there from the notes around it. "Terra Incognita" is a working title.

The [lean spec](https://claude.ai/artifact/Q3yGssNFum8uiCq9hS7YWf) says what it does. This is its first prototype, for one person and Claude. It follows the principles agreed for the game: a lean spec, code that is equally simple to read, and tools to inspect what happens.

## Reading the code

Start with `src/drafting.js`. It is the pipeline: gather the notes around the spot, ask Claude, add a version.

| File in `src/` | What it holds |
|---|---|
| `drafting.js` | Propose, inquisitive, instruct, suggest titles, edit and keep, and what a kept note introduces |
| `relations.js` | How a note relates to the spot of a draft, and which notes are gathered |
| `prompts.js` | What Claude is told |
| `world.js` | Dimensions, partitions, links, types and notes, and what may change |
| `files.js` | A note as a markdown file, and back |
| `store.js`, `claude.js` | Saving worlds, and asking Claude |
| `example.js` | A small world to try things out in |

`index.html` and `app.js` are the page.

## Running it

- **To use:** the page is published as a private artifact on claude.ai. It asks Claude on the account of whoever opens it, so it needs no key or server.
- **To change:** there is no build step. Publish `index.html`, `app.js` and the files in `src/` as they are, with the capabilities `sample`, `db` and `user`.
- **To test:** `npm test` (Node 22). The tests use prepared answers in place of Claude.

"See exactly what Claude was asked and answered last" on the page shows the whole question, including every gathered note with its relations, and the raw answer, also when it could not be used.

Claude answers by filling in a form, offered as a tool (`src/claude.js`), so the answer arrives as data and not as text that has to be parsed.

## Choices the spec leaves open

- A note that opens a partition, such as a location, takes its place inside what you selected, next to it, or describes the selected partition itself.
- The note on the outermost partition of space ("The world" at first) says what the world as a whole is like. It always comes along, unless you leave it out.
- Names are compared without capitals and leading articles, so "the Lantern Ring" is the Lantern Ring that is there.
- Answers you give while Claude is working go together in the next round.
- At most 30 notes are gathered, those that are near in most dimensions first.
- Partition names are unique within a dimension, and note titles within a world, so that files can refer to them by name.
- Going back to an earlier version also brings back its questions, answers and instructions.
- Keeping a note first asks Claude what it introduces, at most three things. If that fails, the note can be kept without it.
- That same question looks for notes that may be the same. Merging puts both texts in one note, and only works for notes that take the same kind of place.
- Deleting a sketch also deletes the partition it brought along, unless something else uses it by now.
- The draft is remembered in the browser. Only kept notes are saved with the world.
