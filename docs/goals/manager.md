# Goal manager

Verify the product outcome, decide the scope, and keep the Goal directory current. Use the [workflow](README.md) to register work, assign nonoverlapping paths, and track checks and handoffs. Give workers the smallest complete task and choose an effort appropriate to that task.

Review the patch and run the relevant [checks](../development/toolchain.md) on the integration result. When the code changes how the product is used, update its current documentation. Use schemas and tests as the primary contract. Maintain English project documentation and diagnostics.

The maintainer can edit documentation during work. Inspect those changes before integrating, preserve them, and explain any intentional refinement in a separate commit. Coordinate changes that belong to another active Goal with its manager.

## Start a manager

Run `task goal:manager -- <goal>` in a terminal you can leave open to launch the interactive Claude Code manager with Remote Control. It defaults to Opus 5.5 and `xhigh` effort. Pass `--model <model>` or `--effort <effort>` after the Goal slug to override those settings, or pass `--dry-run` to inspect the invocation. Run `task goal -- status` to inspect work without starting a new session.
