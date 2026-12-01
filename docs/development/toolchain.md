# Development

Run the commands from the repository root with [Task](https://taskfile.dev/). Use `task --list` to discover the current names. Put arguments after `--`. Build products and diagnostic files under `.temp/` or the ignored output directories for their packages.

## Tools

| Tool | Source of the version |
| --- | --- |
| Rust, rustfmt, and Clippy | [rust-toolchain.toml](../../rust-toolchain.toml) and [Cargo.lock](../../Cargo.lock) |
| wasm-bindgen CLI | The `wasm-bindgen` entry in Cargo.lock |
| Node.js 24 in CI, npm, Bun 1.4, Task 3.52, and PostgreSQL 18 | [CI configuration](../../.github/workflows/ci.yml) |
| PowerShell 7 | The scripts under [scripts](../../scripts/) |
| TypeScript, Vite, React, Vitest, Playwright, and graph rendering | [SDK npm lock](../../packages/narrata/web/package-lock.json) and the example npm locks |
| Storybook 11 with React and Vite | [Storybook npm lock](../../examples/storybook/package-lock.json) |
| PGlite and node-postgres | [Storage npm lock](../../packages/narrata/kernel/js/package-lock.json) and the [Hosted Book npm lock](../../examples/gamebook-web/package-lock.json) |
| Choice Graph Bun canary, Elysia 2 candidate, TypeScript 7.1 beta, TypeBox, node-postgres, JOSE, and Reylo | [Service package and pins](../../services/choice-graph/package.json) and [Bun lockfile](../../services/choice-graph/bun.lock) |

Web builds use `wasm32-unknown-unknown`. Earlier standalone bindings also use `wasm32-wasip1`. The SDK build installs the matching wasm-bindgen when needed. Chromium is installed by the affected test task.

## Checks

| Command | Coverage |
| --- | --- |
| `task check:r1` | Active Rust node stack, Wasm, Gamebook, Chromium, and generated-file consistency |
| `task check:web` | SDK types, unit tests, size budgets, and an independent tarball install |
| `task check:hosted-book` | Chapter markers, authoring, online saves, Choice Graph reference, and Chromium |
| `task check:hosted-book:scale` | Generated 1,000-chapter catalogue, playable survey, and choice graph in Chromium |
| `task check:vn` | The visual novel browser reference |
| `task check:storybook` | Static Storybook build and live Gamebook and Visual Novel previews in Chromium |
| `task check:web-storage` | IndexedDB and browser storage |
| `task check:server-storage` | PGlite and optional PostgreSQL tests for saves and relations |
| `task check:choice-graph` | Choice Graph types, grants, and a restart of the HTTP service against PostgreSQL. Set `NARRATA_CHOICE_GRAPH_TEST_DATABASE_URL` first |
| `task check:g5` | Earlier kernel, migrations, and bindings |
| `task docs:check` | Markdown links and anchors |
| `task test:scripts` | Repository workflow and documentation scripts |

`task web:pack` builds the SDK tarball under `.temp/web-pack` and prints checksums. `task hosted-book:dev` starts the Hosted Book example on port 4173. The [Choice Graph service](../../services/choice-graph/README.md) documents its build, SQL generation, migration, start, and container tasks. VN browser checks use port 4175.

Set `NARRATA_POSTGRES_URL` to a PostgreSQL test database whose role can create and drop test schemas. The [server-storage check](../../scripts/check-server-storage.ps1) exercises real transactions when this variable is present. CI runs those tests against a PostgreSQL service. A PGlite run verifies local behavior.

Use `task bench:nodes` and `task bench:g2` for program and save performance. Keep input versions and measurements with the test results. Use the [Goal workflow](../goals/README.md) for check slots when multiple workers share a checkout.
