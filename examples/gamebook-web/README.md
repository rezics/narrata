# Gamebook web reference

## Hosted Book

Run `task hosted-book:dev` at the repository root and open [Harbor Lights](http://127.0.0.1:4173/?hosted-book). The first local session can edit the sample book.

1. Open either chapter from the ordinary table of contents.
2. Insert the chapter-end choice in the editor and publish the interactive edition.
3. Enter the cargo hold in interactive reading. Reload while it is waiting for your choice.
4. Switch languages, help with the cargo, and return to the end of the quay chapter.
5. Open your revealed route. The editor can open the author graph.

The host uses in-process accounts and drafts, PGlite for gameplay saves, and an independent filesystem graph store. Each run starts a local reference instance under `.temp/hosted-book-*`. Use `task check:hosted-book` for validation. [REZICS transfer points](../../docs/integrations/rezics.md#hosted-book-reference)

## Local pack example

Open the root page on the same dev server to read the Mountain Letter fixture. It loads a checked local program and localized content. It also exercises IndexedDB, local history, and import and export. Use `task check:r1` for its build and browser tests. [Sample sources](../../products/gamebook-demo/README.md)
