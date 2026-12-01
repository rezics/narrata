# REZICS integration

REZICS provides native book content, nested tables of contents, language selection, and access decisions. Narrata provides authoring and execution, plus the independent Choice Graph service. A book can expose ordinary chapters and an entrance to an interactive release. The ordinary table of contents follows the publication structure.

## Chapters and choices

The versioned `narrata-choice` definition uses a REZICS Blocks `extensionBlock` with a stable `attrs.id`, version `1`, a `payload.choicePointId`, and fallback text. The document editor preserves the block and its payload. Narrata validates its choice identity and anchor against the author records. Labels, conditions, outcomes, and state effects are authored through Narrata. Unknown extension definitions or versions can use the native document fallback.

| Surface | REZICS supplies | Narrata supplies |
| --- | --- | --- |
| Reader | Authorized published chapter snapshots, native rendering, language selection, and the account session | The current passage, available actions, and progress across choices |
| Editor | A document insertion position, native revisions, and standard block operations | Choice IDs, versioned marker validation, author configurations, and publishing diagnostics |
| Release | Artifact delivery and the book's current playable release pointer | Checked program objects and graph registration |
| Resume | Account and save library access, and a route back to the execution | An exact checked artifact, position, state, and history |

At a chapter-end choice, load the confirmed execution before enabling its actions. For a detour, the runtime can call a subgraph that references a second chapter. When the subgraph returns, the runtime resumes the first chapter at its continuation anchor. A save at an interaction in the detour keeps the call stack. Switching languages resolves the same presented content in a new host context. Published translations used in an interactive edition should retain its required anchors and choice identities.

## Hosted Book reference

[Harbor Lights](../../examples/gamebook-web/README.md) demonstrates nested chapter detours, a restored online save, publication of a chapter-end choice, and bilingual maps. Run it with `task hosted-book:dev`. The [document adapter](../../examples/gamebook-web/src/hosted-book/document.ts) and [authoring flow](../../examples/gamebook-web/scripts/hosted-book-source.ts) show the transfer points.

Map clients can resolve labels in batches for the map's published edition and the host's selected reading language. A reader map only needs titles for revealed chapters and labels for the option IDs and references it contains. REZICS can index localized option labels at publication when they are authored in chapter Blocks JSON. The demo indexes option IDs from checked author records and resolves the labels through its in-memory translations.

The book host can give readers access to the full graph for a published edition. Authorize that read against the work's graph visibility and the reader's book access. Editing and publishing require their own grants. A revealed route requires access to the specific saved execution. Harbor Lights enables the full graph for signed-in readers of its current release.

Use REZICS's native document validator and renderer in the real reader. Replace the example's local identity and in-process drafts with authorized account sessions and production revision storage. Use the existing save batch protocol for online writes. Check the source revisions and graph readiness before switching the current release. Old saves request their own immutable artifact rather than the current release pointer.

The first-party Gamebook and VN SDKs have independent installation and reference-host tests. The reference host uses PGlite for gameplay saves and a local graph store. The standalone service provides the [PostgreSQL graph API](../choice-graph.md#http-contract).

## Reuse the REZICS session

Mount the [Choice Graph gateway](../../services/choice-graph/src/gateway.ts) on the REZICS web origin. The browser requests the graph through the site's existing session. The host callback checks the authenticated account and its access to the exact work, publication, and reader execution. The gateway sends only a short-lived signed grant to the graph service.

Configure a dedicated signing key for the host and provide the matching public key, issuer and audience to Narrata. Use separately scoped publisher grants for graph registration and map confirmation. The integrated reader can open the graph as soon as the reader's REZICS session is valid. See [account flow](../choice-graph.md#account-flow) for the standalone OIDC option.

## Integration acceptance

Verify ordinary reading with nested chapters, then publish a book with a middle-of-chapter detour and a state-dependent final choice. Save inside the detour, reload, switch language, and return to the rest of the original chapter. Publish an update and verify that the saved session can still reopen its exact edition. Exercise publication failure, save contention and content withdrawal. Validate the author graph and a reader's revealed route with different permissions.
