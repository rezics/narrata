import { afterAll, expect, test } from 'bun:test';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parseBenchmarkResult } from './bench.ts';
import { requireGamebookPort } from './checks.ts';

const root = resolve(import.meta.dir, '..');
const scratch = join(root, '.temp');
mkdirSync(scratch, { recursive: true });
const workspace = mkdtempSync(join(scratch, 'tooling-test-'));
afterAll(() => rmSync(workspace, { recursive: true, force: true }));

function copyScript(path: string): void {
  const target = join(workspace, path);
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(join(root, path), target);
}

function run(command: string[], env = process.env) {
  return Bun.spawnSync(command, { cwd: workspace, env, stdout: 'pipe', stderr: 'pipe' });
}

test('the Gamebook preflight rejects an occupied port and allows it once released', async () => {
  const server = Bun.listen({ hostname: '127.0.0.1', port: 0, socket: { data() {} } });
  const { port } = server;
  try {
    await expect(requireGamebookPort(port)).rejects.toThrow(`Stop the local server on port ${port}`);
  } finally {
    server.stop(true);
  }
  await expect(requireGamebookPort(port)).resolves.toBeUndefined();
});

test('the R1 drift check reports new files in generated directories', () => {
  copyScript('scripts/checks.ts');
  expect(run(['git', 'init', '--quiet']).success).toBe(true);
  const script = [process.execPath, 'scripts/checks.ts', 'r1-drift'];
  expect(run(script).success).toBe(true);
  mkdirSync(join(workspace, 'examples/gamebook-web/src/generated'), { recursive: true });
  writeFileSync(join(workspace, 'examples/gamebook-web/src/generated/new.ts'), 'export {};\n');
  const drift = run(script);
  expect(drift.exitCode).toBe(1);
  expect(drift.stderr.toString()).toContain('?? examples/gamebook-web/src/generated/new.ts');
});

test('the manager validates the goal and runs its CLI with local settings', () => {
  copyScript('scripts/goal/start-manager.ts');
  copyScript('scripts/goal/goalctl.ts');
  const script = [process.execPath, 'scripts/goal/start-manager.ts'];
  expect(run([...script, '../alpha']).exitCode).toBe(1);
  expect(run([...script, 'alpha']).stderr.toString()).toContain('docs/goals/alpha/GOAL.md is missing');
  mkdirSync(join(workspace, 'docs/goals/alpha'), { recursive: true });
  writeFileSync(join(workspace, 'docs/goals/alpha/GOAL.md'), '# Alpha\n');
  writeFileSync(join(workspace, 'fake.ts'), `
console.log(JSON.stringify({ args: process.argv.slice(2), cwd: process.cwd(), goal: process.env.GOAL_ID,
  nested: process.env.CLAUDECODE, bash: process.env.CLAUDE_CODE_GIT_BASH_PATH }));
process.exitCode = 7;
`);
  const env = { ...process.env, GOAL_CLAUDE_COMMAND: JSON.stringify([process.execPath, 'fake.ts']),
    CLAUDECODE: 'nested', CLAUDE_CODE_GIT_BASH_PATH: 'test-bash' };
  const args = ['alpha', '--model', 'test model', '--effort', 'low'];
  const preview = run([...script, ...args, '--dry-run'], env);
  expect(preview.success).toBe(true);
  const plan = JSON.parse(preview.stdout.toString());
  expect(plan).toMatchObject({ goal: 'alpha', cwd: workspace });
  expect(plan.command.slice(2, 11)).toEqual(['--model', 'test model', '--effort', 'low',
    '--dangerously-skip-permissions', '-n', 'narrata-alpha', '--remote-control', 'narrata-alpha']);
  expect(plan.command.at(-1)).toContain('task goal -- goal start alpha --manager narrata-alpha');
  const launched = run([...script, ...args], env);
  expect(launched.exitCode).toBe(7);
  expect(JSON.parse(launched.stdout.toString())).toEqual({
    cwd: workspace, goal: 'alpha', args: plan.command.slice(2), bash: 'test-bash',
  });
});

test('benchmark tasks reject invalid repetition counts before invoking Cargo', () => {
  for (const mode of ['nodes', 'graph']) {
    const result = run([process.execPath, join(root, 'scripts/bench.ts'), mode, '0']);
    expect(result.exitCode).toBe(1);
    expect(result.stderr.toString()).toContain(`Usage: task bench:${mode}`);
  }
});

test('benchmark reports preserve the 64-bit seed and ordinary metrics', () => {
  const original = '{"artifact":{"seed":5638878721681408050},"choices":100000,"elapsed_us":1.25}';
  expect(JSON.stringify(parseBenchmarkResult(original))).toBe(original);
});
