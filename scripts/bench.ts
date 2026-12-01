import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

const root = resolve(import.meta.dir, '..');
const sizes = [10_000, 100_000];

type Measurement = { allocated_bytes: number; peak_live_bytes: number; live_bytes: number };
type NodeResult = {
  artifact: { artifact_id: string };
  final_commit: string;
  final_state: string;
  open: Measurement;
  first_screen: Measurement;
  play: Measurement;
  scan: Measurement;
  open_chunk_reads: number;
  first_screen_chunk_reads: number;
  scan_max_loaded_chunks: number;
  play_max_loaded_chunks: number;
};

export function parseBenchmarkResult<T>(json: string): T {
  return JSON.parse(json, (_key, value, context) => {
    // Preserve the Rust benchmark's 64-bit seed through JSON serialization.
    if (typeof value === 'number' && Number.isInteger(value) && !Number.isSafeInteger(value)) {
      return JSON.rawJSON(context.source);
    }
    return value;
  });
}

function buildBenchmark(mode: 'nodes' | 'graph'): string {
  const target = resolve(root, process.env.CARGO_TARGET_DIR ?? 'target');
  const binary = mode === 'nodes' ? 'narrata-node-bench' : 'graph_layout';
  const args = mode === 'nodes' ? ['-p', binary, '--bin', binary] : ['-p', 'narrata-graph', '--example', binary];
  const build = Bun.spawnSync(['cargo', 'build', '--release', '--target-dir', target, ...args],
    { cwd: root, stdio: ['ignore', 'inherit', 'inherit'] });
  if (!build.success) throw new Error(`Cargo failed to build ${binary} (${build.signalCode ?? build.exitCode}).`);
  return join(target, 'release', mode === 'graph' ? 'examples' : '',
    binary + (process.platform === 'win32' ? '.exe' : ''));
}

function measure(binary: string, args: string[], stdoutPath: string, stderrPath: string): number | null {
  const result = Bun.spawnSync([binary, ...args], { cwd: root, stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' });
  writeFileSync(stdoutPath, result.stdout);
  writeFileSync(stderrPath, result.stderr);
  if (!result.success) {
    throw new Error(`Benchmark failed (${result.signalCode ?? result.exitCode}). See ${stderrPath}.`);
  }
  return result.resourceUsage?.maxRSS || null;
}

function nodeBenchmark(binary: string, directory: string, repetitions: number): object[] {
  const results = [];
  for (const choices of sizes) {
    const artifact = join(directory, `work-${choices}`);
    measure(binary, ['--generate', artifact, '--choices', String(choices)], `${artifact}.stdout`, `${artifact}.stderr`);
    let previousDigests: string | undefined;
    for (const capacity of [1, 16, 64]) {
      let previousAllocations: string | undefined;
      for (let run = 1; run <= repetitions; run++) {
        const output = join(directory, `${choices}-${capacity}-${run}.json`);
        const peak = measure(binary, ['--read', artifact, '--capacity', String(capacity), '--steps', '10000', '--output', output],
          `${output}.stdout`, `${output}.stderr`);
        const result = parseBenchmarkResult<NodeResult>(readFileSync(output, 'utf8'));
        if (result.open_chunk_reads !== 0 || result.first_screen_chunk_reads !== 1) {
          throw new Error('Opening or the first screen read unexpected chunks.');
        }
        if (result.scan_max_loaded_chunks > capacity) throw new Error('Unpinned full scan exceeded the chunk budget.');
        const digests = JSON.stringify([result.artifact.artifact_id, result.final_commit, result.final_state]);
        const allocations = JSON.stringify([
          ...[result.open, result.first_screen, result.play, result.scan].map(interval =>
            [interval.allocated_bytes, interval.peak_live_bytes]),
          result.scan.live_bytes, result.scan_max_loaded_chunks, result.play_max_loaded_chunks,
        ]);
        if (previousDigests !== undefined && digests !== previousDigests) {
          throw new Error(`Execution digests changed between runs for ${choices} choices.`);
        }
        if (previousAllocations !== undefined && allocations !== previousAllocations) {
          throw new Error(`Allocation results changed between runs for ${choices} choices at capacity ${capacity}.`);
        }
        previousDigests = digests;
        previousAllocations = allocations;
        const report = { ...result, peak_working_set_bytes: peak, run };
        results.push(report);
        console.log(JSON.stringify(report));
      }
    }
  }
  return results;
}

function graphBenchmark(binary: string, directory: string, repetitions: number): object[] {
  const results = [];
  for (const nodes of sizes) {
    for (let run = 1; run <= repetitions; run++) {
      const output = join(directory, `${nodes}-${run}`);
      mkdirSync(output);
      const peak = measure(binary, ['--nodes', String(nodes), '--output', output],
        join(output, 'stdout.json'), join(output, 'stderr.txt'));
      const result = parseBenchmarkResult<{ index_filename: string }>(readFileSync(join(output, 'result.json'), 'utf8'));
      let gzip_tile_bytes = 0;
      let gzip_index_bytes = 0;
      for (const file of readdirSync(output).filter(name => name.endsWith('.cbor'))) {
        const size = gzipSync(readFileSync(join(output, file)), { level: 9 }).length;
        if (file === result.index_filename) gzip_index_bytes = size;
        else gzip_tile_bytes += size;
      }
      const gzip_summary_bytes = gzipSync(readFileSync(join(output, 'summary.json')), { level: 9 }).length;
      const report = { ...result, peak_working_set_bytes: peak, gzip_tile_bytes, gzip_index_bytes, gzip_summary_bytes,
        gzip_bytes: gzip_tile_bytes + gzip_index_bytes + gzip_summary_bytes, run };
      results.push(report);
      console.log(JSON.stringify(report));
    }
  }
  return results;
}

function main(args: string[]): void {
  const [mode, count = '3', ...extra] = args;
  if (mode !== 'nodes' && mode !== 'graph') throw new Error('Expected a nodes or graph benchmark.');
  const repetitions = Number(count);
  if (!/^\d+$/.test(count) || !Number.isSafeInteger(repetitions) || repetitions < 1 || extra.length) {
    throw new Error(`Usage: task bench:${mode} -- [positive repetition count]`);
  }
  const output = join(root, '.temp', mode === 'nodes' ? 'nodes-scale' : 'graph-layout');
  mkdirSync(output, { recursive: true });
  const directory = mkdtempSync(join(output, 'run-'));
  const binary = buildBenchmark(mode);
  const results = mode === 'nodes' ? nodeBenchmark(binary, directory, repetitions) : graphBenchmark(binary, directory, repetitions);
  const report = join(directory, 'results.json');
  writeFileSync(report, JSON.stringify(results, null, 2) + '\n');
  console.log(`Results: ${report}`);
}

if (import.meta.main) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  }
}
