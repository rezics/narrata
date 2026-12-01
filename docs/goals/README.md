# Goal workflow

A Goal records an outcome and its verification. The root [GOAL.md](../../GOAL.md) lists active Goals. Each active Goal has a directory under `docs/goals/`. A [manager](manager.md) coordinates its work. A [worker](worker.md) implements a scoped brief.

- `task goal -- goal start <goal> --manager <session>` registers the manager for an existing Goal directory.
- `task goal -- status` reports workers and available slots. `task goal -- auth` checks the configured CLIs.
- `task goal -- dispatch <brief>` starts a worker with the paths and cases from the brief. Use `task goal -- wait <id>` to collect the handoff.
- `task goal -- slot -- <command>` runs a check within the shared concurrency limit. Add `--heavy` for a long or browser check.
- `task goal -- close <id> verified` closes a verified worker. `task goal -- goal close <goal> --dry-run` checks whether the Goal can be archived.

See the [workflow implementation](../../scripts/goal/goalctl.ts) for supported options, brief fields, and ownership validation. Changes to this workflow use `task test:scripts`.

## Archive

Closed ledger records are kept by the workflow. Older prose handoffs can be retrieved from Git history.
