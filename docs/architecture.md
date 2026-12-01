# Architecture

Narrata runs stateful stories such as branching books and visual novels. An author defines choices, conditions, state changes, and return points. The runtime advances the story to another interaction or ending. The content host supplies prose, option labels, translations, and media through references.

## Runtime and publication

The active Rust implementation lives under `packages/narrata`. The kernel owns identities, immutable history, and storage primitives. Nodes implement interactive behavior. Tooling checks author records and turns them into immutable objects. The Web SDK exposes these capabilities through Wasm and TypeScript.

A release binds a checked publication to content the host can resolve. The reader loads its manifest and the chunks it needs. A resumed execution uses the exact artifact recorded in its save, including when a newer edition exists. Content providers resolve the presentation in the chosen language and apply their own access controls. A change to prose can reuse the same narrative program.

Chapter tables of contents describe the order and nesting of published material. Story choices describe how an execution can advance. A chapter may contain several choice anchors. Each marker links one stable document block to one choice point. The runtime can call a subgraph and return to a later anchor in the original chapter.

## Saves

An execution advances through immutable commits at checked interaction points. The active cursor changes only after the storage backend confirms the write. A retry uses the same input or pending batch. A stale cursor is rejected. Checkouts preserve history and can start another branch.

Browser saves use IndexedDB. Online hosts use the existing object-and-key protocol and the PostgreSQL store adapter. Accounts and libraries remain scoped to the host. A saved game belongs to its engine and publication. An engine may supply a checked migration when it supports one. Independently stored graph data remains available according to graph authorization and retention.

## Release policy

The project is pre-release. Use one release train and one supported format per public boundary at launch. A format tag identifies its encoding. An artifact or publication digest identifies a particular work revision. These identifiers serve different consumers.

The current tree still contains experimental readers and test corpora from earlier development. Keep the frozen samples as read-only regression evidence. The launch compatibility promise covers the selected public formats. Remove superseded readers with their last consumers and tests as part of selecting that surface. Keep the schema, codec, and relevant test cases together when changing an active boundary.

## Repository organization

| Area | Current location | Ownership |
| --- | --- | --- |
| Runtime and compiler | `packages/narrata/kernel`, `packages/narrata/nodes`, `packages/narrata/tooling` | Rust engine, authoring, and checked formats |
| Web SDK | `packages/narrata/web` | Wasm loading, TypeScript types, UI components, and host storage adapters |
| Choice Graph service | `services/choice-graph` | HTTP, PostgreSQL, graph access, and deployment |
| Host examples | `examples/` and `products/` | Hosted Book and VN journeys and multilingual sample data |
| Earlier engine and clients | `crates/` and `bindings/` | Earlier entry points still built by existing checks |

The Choice Graph process, database schema, and deployment material live together under `services/choice-graph`. The service reuses the checked projection adapter and stores its graph data in PostgreSQL. Game saves stay with their engine and follow that engine's release and retention policy.

Keep the Rust format schemas with their owning codecs. Generate TypeScript bindings from those schemas. Keep the current engine paths until the active web clients, CLI, native bindings, and fixture checks have been traced to the launch surface. Consolidate duplicate Rust implementations after that trace. See [Choice Graph service](choice-graph.md).
