import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { cliCommand, MODEL } from './goalctl.ts';

try {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      model: { type: 'string', default: MODEL },
      effort: { type: 'string', default: 'xhigh' },
      'dry-run': { type: 'boolean' },
    },
  });
  const [goal] = positionals;
  if (!goal || positionals.length !== 1 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(goal)) {
    throw new Error('Usage: task goal:manager -- <goal> [--model <model>] [--effort <effort>] [--dry-run]');
  }
  const root = resolve(import.meta.dir, '../..');
  if (!existsSync(resolve(root, 'docs/goals', goal, 'GOAL.md'))) {
    throw new Error(`docs/goals/${goal}/GOAL.md is missing; write the Goal first.`);
  }
  const session = `narrata-${goal}`;
  const prompt = [
    `You manage Narrata Goal ${goal}. Read docs/goals/${goal}/GOAL.md, its state.md, and docs/goals/manager.md.`,
    `Register with \`task goal -- goal start ${goal} --manager ${session}\` and carry out the Goal using the documented manager workflow.`,
  ].join('\n');
  const command = [...cliCommand('claude'), '--model', values.model, '--effort', values.effort,
    '--dangerously-skip-permissions', '-n', session, '--remote-control', session, prompt];
  if (values['dry-run']) {
    console.log(JSON.stringify({ cwd: root, goal, command }, null, 2));
  } else {
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
      !key.toUpperCase().startsWith('CLAUDE') || key.toUpperCase() === 'CLAUDE_CODE_GIT_BASH_PATH'));
    const child = Bun.spawn(command, { cwd: root, env: { ...env, GOAL_ID: goal }, stdio: ['inherit', 'inherit', 'inherit'] });
    process.exitCode = await child.exited;
  }
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}
