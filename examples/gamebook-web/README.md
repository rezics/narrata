# Gamebook web reference

## Hosted Book

Run `task hosted-book:dev` at the repository root and open [Harbor Lights](http://127.0.0.1:4173/?hosted-book). The first local session can edit the sample book.

1. Open any of the seven chapters from the nested table of contents.
2. Insert the chapter-end choice in the editor and publish the interactive edition.
3. Start interactive reading. At the first choice inside the quay chapter, visit the cargo hold, then follow the bell to the signal room. Reload there to restore both suspended chapters.
4. Switch the text language and relay the signal. The last lines of the signal room lead into the rest of the cargo hold, and the last lines of the cargo hold lead back to the quay after the original choice. Relaying the signal makes the keeper willing to vouch for you.
5. Open your revealed route, then switch the text language again to translate its chapter and choice labels. In the editor, open the full author graph and expand a named cluster.

Five detour chapters are generated from a compact set of bilingual scenes at startup. The host uses in-process accounts and drafts, PGlite for gameplay saves, and an independent filesystem graph store. Each run starts a local reference instance under `.temp/hosted-book-*`. Use `task check:hosted-book` for validation. [REZICS transfer points](../../docs/integrations/rezics.md#hosted-book-reference)

## Local pack example

Open the root page on the same dev server to read the Mountain Letter fixture. It loads a checked local program and localized content. It also exercises IndexedDB, local history, and import and export. Use `task check:r1` for its build and browser tests. [Sample sources](../../products/gamebook-demo/README.md)
