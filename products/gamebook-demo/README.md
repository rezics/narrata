# Mountain Letter sample

The sample combines the main narrative, the mountain road, and a camp subgraph. Structure lives in `packages/*.json`. The Chinese translation in `content/zh-Hans.json` exercises the content provider without putting prose into compiled programs.

The sample demonstrates local replies, multiselect, reference-valued parameters, shared state, and subgraph-local state. The project lock pins its package sources and artifact. Use `task check:r1` to check that locked compilation reproduces the committed program and graph files.

See [node tooling](../../packages/narrata/tooling/README.md) for commands and [generated schemas](../../packages/narrata/nodes/schemas/) for author source shapes.
