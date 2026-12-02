# Gamebook web reference

## Hosted Book

Run `task hosted-book:dev` at the repository root and open [Harbor Lights](http://127.0.0.1:4173/?hosted-book).

1. Open any of the seven chapters from the nested table of contents.
2. Start interactive reading. At the first choice inside the quay chapter, visit the cargo hold, then follow the bell to the signal room. Reload there to restore both suspended chapters.
3. Switch the text language and relay the signal. The last lines of the signal room lead into the rest of the cargo hold, which returns to the quay after the original choice.

REZICS hosts the production chapter editor and interactive maps. The standalone reference uses in-process accounts and drafts, PGlite saves, and an independent filesystem graph store. Each run starts a local reference instance under `.temp/hosted-book-*`. Use `task check:hosted-book` to exercise publication, graph access and map isolation through the host APIs and bilingual reading through Chromium. [REZICS transfer points](../../docs/integrations/rezics.md#hosted-book-reference)

### Generated survey

Run `task hosted-book:dev -- 1000` to generate 1,000 chapters in the same book. The total includes the original seven chapters, the survey log, and 992 checkpoints across 31 districts. Open **Harbor survey** in the contents, or choose **Open the harbor survey** while reading the quay. Each district lets you inspect the next checkpoint, take a shortcut, or finish the survey and resume the quay chapter after its choice.

The command accepts totals from 7 to 1,000. The generator builds both translations, their anchors, and the playable graph at startup. Use `task check:hosted-book:scale` to visit the last checkpoint through the ordinary reader and play through the last district in Chromium.

## Local pack example

Open the root page on the same dev server to read the Mountain Letter fixture. It loads a checked local program and localized content. It also exercises IndexedDB, local history, and import and export. Use `task check:r1` for its build and browser tests. [Sample sources](../../products/gamebook-demo/README.md)
