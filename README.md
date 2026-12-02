# Narrata

Narrata is a Rust engine and toolkit for stateful interactive stories and online narrative games. Choices can depend on prior actions, variables, and conditions. A saved journey can be resumed and revisited.

Authors publish immutable programs. The host supplies prose, translations, option labels, and media. The Web SDK provides readers and authoring tools for Gamebooks and visual novels.

## Browse the demos

Run `task storybook:dev` at the repository root and open [Storybook](http://127.0.0.1:6006). The catalogue contains the standalone Gamebook and Visual Novel examples. Add `-- 1000` to explore the generated thousand-chapter book. [Demo catalogue](examples/storybook/README.md)

From the repository root, run `task hosted-book:dev` and open [Harbor Lights](http://127.0.0.1:4173/?hosted-book). The example shows ordinary chapter navigation, bilingual play and online saves. Its integration tests exercise chapter-end publication and revealed routes. [Reference book instructions](examples/gamebook-web/README.md)

Run `task web:pack` to build the pre-release SDK. [SDK usage](packages/narrata/web/README.md)

## Integrate a host

REZICS provides the content, tables of contents, and account session. Narrata provides execution, authoring, and a standalone PostgreSQL Choice Graph service. The book host's gateway reuses its existing account session for graph reads. [REZICS integration](docs/integrations/rezics.md) · [Choice Graph service](docs/choice-graph.md)

The [documentation index](docs/README.md) links the architecture, development checks, and integration guide.

## License

Except where otherwise noted, Narrata is licensed under the [GNU Affero General Public License v3.0 only](LICENSE) (`AGPL-3.0-only`). Copyright © 2026 Rezics Inc.

Third-party components retain their respective terms. Trademark rights in the REZICS name, logos, and other brand identifiers are separate from the AGPL's copyright permissions. [Third-party notices](THIRD_PARTY_NOTICES.md)
