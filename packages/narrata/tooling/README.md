# Narrata tooling

The authoring and node tools validate drafts, mint stable IDs, compose programs, and publish graph objects. They use Rust for format and semantic validation. The Web SDK exposes the authoring operations through Wasm.

The `narrata-book` executable supports `ids`, `compose`, `inspect`, `outline`, and `run`. Run it through `task goal -- slot -- cargo run -p narrata-node-tools -- --help` to discover the current options. Composition checks identities and package bindings. Locked composition verifies the existing lock and reports changes that require author review.

The local content provider resolves text and named parameters for the CLI and sample book. Its outline contains block anchors and choice markers. The graph tool produces checked layout objects and relation projections at publication.

[Development checks](../../../docs/development/toolchain.md) · [Sample sources](../../../products/gamebook-demo/README.md)
