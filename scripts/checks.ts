import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { delimiter, join, resolve } from 'node:path';

const root = resolve(import.meta.dir, '..');
const driftPaths = [
  'packages/narrata/nodes/schemas',
  'packages/narrata/tooling/crates/narrata-authoring-wasm/schemas',
  'packages/narrata/web/src/generated',
  'examples/gamebook-web/src/generated',
  'products/gamebook-demo',
];

function run(command: string[], env = process.env, capture = false): Buffer {
  const result = Bun.spawnSync(command, {
    cwd: root, env, stdin: 'inherit', stdout: capture ? 'pipe' : 'inherit', stderr: 'inherit',
  });
  if (!result.success) throw new Error(`${command.join(' ')} failed (${result.signalCode ?? result.exitCode})`);
  return result.stdout;
}

export async function requireGamebookPort(port = 4173): Promise<void> {
  try {
    const socket = await Bun.connect({ hostname: '127.0.0.1', port, socket: { data() {} } });
    socket.end();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ECONNREFUSED') return;
    throw error;
  }
  throw new Error(`Stop the local server on port ${port} before running task check:r1.`);
}

function checkUnity(): void {
  for (const [file, marker] of [
    ['Runtime/NarrataNativeClient.cs', '#if !UNITY_WEBGL || UNITY_EDITOR'],
    ['Runtime/NarrataWebClient.cs', '#if UNITY_WEBGL && !UNITY_EDITOR'],
    ['Plugins/WebGL/Narrata.jslib', 'globalThis.narrataWasmEngine'],
  ] as const) {
    if (!readFileSync(join(root, 'bindings/unity/Narrata.Unity', file), 'utf8').includes(marker)) {
      throw new Error(`${file} is missing ${marker}`);
    }
  }
  const editor = readFileSync(join(root, 'bindings/unity/Narrata.Unity/Editor/Narrata.Unity.Editor.asmdef'), 'utf8');
  if (!JSON.parse(editor).includePlatforms?.includes('Editor')) {
    throw new Error('The Unity Editor assembly must include the Editor platform.');
  }
}

function checkDotnet(): void {
  const target = resolve(root, process.env.CARGO_TARGET_DIR ?? 'target');
  run(['cargo', 'build', '-p', 'narrata-ffi', '--target-dir', target]);
  const debug = join(target, 'debug');
  const pathKey = Object.keys(process.env).find(key => key.toUpperCase() === 'PATH') ?? 'PATH';
  const variable = process.platform === 'win32' ? pathKey : process.platform === 'darwin' ? 'DYLD_LIBRARY_PATH' : 'LD_LIBRARY_PATH';
  const libraryPath = [debug, process.env[variable]].filter(Boolean).join(delimiter);
  run(['dotnet', 'run', '--project', 'bindings/dotnet/Narrata.Conformance/Narrata.Conformance.csproj',
    '--configuration', 'Release', '--', 'fixtures/compat/stage6-v0/program-v1.hex'],
  { ...process.env, [variable]: libraryPath });
}

function checkWasi(): void {
  const target = resolve(root, process.env.CARGO_TARGET_DIR ?? 'target');
  const packageArgs = ['--quiet', '-p', 'narrata-testkit', '--bin', 'narrata-conformance', '--target-dir', target];
  const native = run(['cargo', 'run', ...packageArgs], process.env, true);
  run(['cargo', 'build', ...packageArgs, '--target', 'wasm32-wasip1']);
  const wasi = run(['wasmtime', join(target, 'wasm32-wasip1/debug/narrata-conformance.wasm')], process.env, true);
  if (!native.equals(wasi)) {
    const temp = join(root, '.temp');
    mkdirSync(temp, { recursive: true });
    const output = mkdtempSync(join(temp, 'wasi-conformance-'));
    writeFileSync(join(output, 'native.manifest'), native);
    writeFileSync(join(output, 'wasm.manifest'), wasi);
    throw new Error(`Native and Wasmtime conformance manifests differ. See ${output}.`);
  }
  console.log('Native and Wasmtime conformance manifests match.');
}

async function main(check: string | undefined): Promise<void> {
  switch (check) {
    case 'gamebook-port':
      await requireGamebookPort();
      break;
    case 'r1-drift': {
      const status = run(['git', 'status', '--porcelain', '--untracked-files=all', '--', ...driftPaths], process.env, true);
      if (status.length) throw new Error(`Generated files differ from the committed ones. Regenerate and commit them.\n${status}`);
      break;
    }
    case 'unity':
      checkUnity();
      break;
    case 'dotnet':
      checkDotnet();
      break;
    case 'wasi':
      checkWasi();
      break;
    default:
      throw new Error('Expected gamebook-port, r1-drift, unity, dotnet, or wasi.');
  }
}

if (import.meta.main) {
  try {
    await main(process.argv[2]);
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  }
}
