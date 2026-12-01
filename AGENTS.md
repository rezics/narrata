# Agent instructions

Put task-created temporary files in `.temp/`.

Run commands through Task (`task --list`, with arguments after `--`). Cargo builds Rust, npm installs web dependencies, and Bun runs repository scripts. Update [Development](docs/development/toolchain.md) in the same change that adds or replaces a tool or check.

Narrata owns executable narrative structure. The host resolves references for text, labels, translations, and media. Use one supported format per public boundary before launch. Express format changes in checked schemas, readers, and tests. Frozen corpora under `fixtures/compat/` are read-only.

Use English for project documentation, comments, and UI chrome. Preserve localized story content and language test cases. Keep design rationale and operational procedures in documentation. Use code for constraints it can express.

Write tests with the implementation and run the affected checks. Use `task check:r1` for the node stack and web reader, `task check:g5` for earlier kernel crates, `task test:scripts` for repository scripts, and `task docs:check` for documentation changes.

Commit completed, verified changes locally without waiting for another confirmation. Make each commit one logical change and include its relevant tests and documentation. Keep each commit independently buildable and verifiable. Push when the maintainer asks for a push.

Never modify REZICS repositories. Record host capability requests in [REZICS integration](docs/integrations/rezics.md).

The maintainer may update any documentation at any time. Detect those changes and preserve them. Explain any intentional refinement in a separate commit.

[GOAL.md](GOAL.md) lists active Goals. Each has a directory under `docs/goals/` and one manager. Managers and workers follow the [Goal workflow](docs/goals/README.md).
