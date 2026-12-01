# Narrata nodes

This crate evaluates typed passages, choices, and subgraph calls. The host resolves references for titles, prose, labels, and media.

Publish a checked program as a manifest, immutable chunks, tombstones, and optional name metadata. The manifest identifies the artifact. The runtime loads only the chunks required by the current transition. A file pack can carry all of these objects for local distribution.

A passage can present a local reply and rejoin its current body, or branch to another node. A subgraph can return to an explicit continuation. The runtime records checked inputs and saves state and history through the kernel's storage contract.

[Generated schemas](schemas/) · [Architecture](../../../docs/architecture.md) · [Development checks](../../../docs/development/toolchain.md)
