# Narrata

**Narrata is a Rust engine and toolkit for stateful interactive stories and online narrative games.**

Authors define choices, conditions, variables, and consequences. The runtime advances each player's state
and records a journey that can be saved, resumed, and revisited. Content providers supply text,
translations, and media.

The Web SDK supports Gamebooks and visual novels. The first Web integration targets REZICS, which supplies
books, chapters, and nested tables of contents. Narrata's choice graph service serves author graphs and saved
reader maps from its own storage.
[REZICS integration](docs/integrations/rezics.md#地图与关系接入)

Native bindings also support embedding the runtime in game engines and desktop applications.

## Documentation

Product goals, numbered decisions, architecture, target contracts, the REZICS integration and research
are indexed in [docs/README.md](./docs/README.md). Work runs as Goals listed in [GOAL.md](./GOAL.md);
completed Stage 1–5 plans live in [archive/](./archive/).

Commands run through [Task](https://taskfile.dev/) (`task --list`); tools and checks are listed in
[the toolchain page](./docs/development/toolchain.md).

## Composable Web Gamebook (R0/R1)

The new node profile runs content, decisions and parameterized subgraphs without a dialogue VM or
mandatory SceneState. Three independently authored content packages form the included story.

```powershell
rustup target add wasm32-unknown-unknown
npm --prefix examples/gamebook-web ci
npm --prefix examples/gamebook-web run prepare:runtime
npm --prefix examples/gamebook-web run dev
```

Open `http://127.0.0.1:4173/` to read, inspect the graph, explore branches and save/restore a journey.
See [the Web reader](examples/gamebook-web/README.md), [the three content packages](products/gamebook-demo/README.md),
and [ADR 0011](docs/adr/0011-r1-node-composition.md) for format boundaries and current limits.
Run `task check:r1` for the new Rust/Wasm/browser gate. Existing Stage 1–5 formats remain supported.

## Stage 5 quick start

The deterministic Flow/Statechart runtime, migration system, local time-travel store, and portable
protocol bindings are implemented as a Rust 1.98 workspace. Run the complete local gate with:

```powershell
task check:g5
```

Validate the checked-in canonical Program vector or replay both conformance stories:

```powershell
cargo run -p narrata-cli -- program validate fixtures/codec/program-v0.cbor.hex
cargo run -p narrata-cli -- conformance fixtures/conformance
```

Inspect or apply an explicit Program migration with:

```powershell
cargo run -p narrata-cli -- migrate inspect old-program.hex new-program.hex --descriptor migration.json
cargo run -p narrata-cli -- migrate dry-run saves.db --source old-program.hex --target new-program.hex --descriptor migration.json --commit commit:...
```

`narrata-store` now also provides capability negotiation, commit-before-dispatch, a monotonic Effect
ledger, recorded query recovery, rewind barriers, compensation links, declarative Scene reconcile,
and atomically published Compound Saves. `narrata-store-sqlite` persists the same checked model.
See [Stage 5](./archive/plan/stage-5-migrations-and-bindings.md) for frozen-save compatibility,
migration, C/C#/Wasm/TypeScript and debugger contracts; see
[Stage 4](./archive/plan/stage-4-statecharts.md) for the implemented Statechart subset and
[Stage 3](./archive/plan/stage-3-effects-and-host-coordination.md) before connecting commands or host
snapshots. Narrata does not promise generic exactly-once delivery: a host must supply a stable
idempotency key, transactional API, or explicit unknown-outcome resolution.

## License

Except where otherwise noted, REZICS is licensed under the
[GNU Affero General Public License v3.0 only](./LICENSE) (`AGPL-3.0-only`).
Copyright © 2026 Rezics Inc.

Third-party components remain under their respective terms; see
[Third-party notices](./THIRD_PARTY_NOTICES.md). The AGPL grants copyright
permissions only and does not grant trademark rights in the REZICS name,
logos, or other brand identifiers.
