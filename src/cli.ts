#!/usr/bin/env node
import { loadErrorPolicy, formatError, exitCodeForErrors, PipelineError, type ExecutionMode, type StructuredError } from './core/errors.ts';
import { runPipeline } from './core/pipeline/runner.ts';
import { directoryFilter } from './core/pipeline/scanner.ts';
import { MANIFEST_PATH } from './manifest.ts';
import { migrate, verifyMigration } from './migrate.ts';

interface BatchCliArgs {
  rootDir: string;
  mode: ExecutionMode;
  include: string[];
  exclude: string[];
  extensions?: string[];
  maxDepth?: number;
  full: boolean;
  reportOnly: boolean;
}

function parseArgs(argv: string[]): { command: string; args: BatchCliArgs } | { error: string } {
  const command = argv[0] ?? 'batch';
  const positional: string[] = [];
  const include: string[] = [];
  const exclude: string[] = [];
  let extensions: string[] | undefined;
  let maxDepth: number | undefined;
  let mode: ExecutionMode | undefined;
  let full = false;
  let reportOnly = false;

  for (let i = 1; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = (): string | undefined => {
      const value = argv[++i];
      if (value === undefined || value.startsWith('--')) return undefined;
      return value;
    };
    if (arg === '--dry-run' || arg === '--fail-fast' || arg === '--continue-on-error') {
      mode = arg.slice(2) as ExecutionMode;
    } else if (arg === '--file') {
      const value = next();
      if (!value) return { error: 'Missing value for --file' };
      include.push(value.replace(/\\/g, '/'));
    } else if (arg === '--dir') {
      const value = next();
      if (!value) return { error: 'Missing value for --dir' };
      include.push(directoryFilter(value));
    } else if (arg === '--exclude') {
      const value = next();
      if (!value) return { error: 'Missing value for --exclude' };
      exclude.push(value.replace(/\\/g, '/'));
    } else if (arg === '--ext') {
      const value = next();
      if (!value) return { error: 'Missing value for --ext' };
      extensions = value.split(',').map((item) => item.trim().toLowerCase()).filter(Boolean);
    } else if (arg === '--max-depth') {
      const value = next();
      if (value === undefined || !/^\d+$/.test(value)) return { error: 'Missing or invalid value for --max-depth' };
      maxDepth = Number(value);
    } else if (arg === '--full') {
      full = true;
    } else if (arg === '--report-only') {
      reportOnly = true;
    } else if (arg.startsWith('-')) {
      return { error: `Unknown option: ${arg}` };
    } else {
      positional.push(arg);
    }
  }

  const rootDir = positional[0] ?? process.cwd();
  if (positional.length > 1) return { error: `Unexpected positional arguments: ${positional.slice(1).join(' ')}` };
  const policy = loadErrorPolicy();
  return {
    command,
    args: { rootDir, mode: mode ?? policy.defaultMode, include, exclude, extensions, maxDepth, full, reportOnly },
  };
}

function printBatchSummary(result: Awaited<ReturnType<typeof runPipeline>>): void {
  console.log(
    `Batch ${result.mode}${result.dryRun ? ' (dry-run)' : ''}: scanned ${result.scanned}, matched ${result.matched}, ` +
      `written ${result.counts.written}, unchanged ${result.counts.unchanged}, failed ${result.counts.failed}, ` +
      `manual review ${result.needsManualReview.length}, artifacts ${result.artifacts.length}.`,
  );
  const displayErrors: StructuredError[] = result.errors;
  for (const error of displayErrors.slice(0, 20)) console.error(`  - ${formatError(error)}`);
  if (displayErrors.length > 20) console.error(`  ... and ${displayErrors.length - 20} more`);
  if (result.needsManualReview.length > 0) {
    console.log(`Manual repair checklist: ${result.needsManualReview.length} document(s) -> reports/manual-review.md`);
  }
}

async function main(argv: string[]): Promise<number> {
  const parsed = parseArgs(argv);
  if ('error' in parsed) {
    console.error(parsed.error);
    return 2;
  }
  const { command, args } = parsed;

  if (command === 'check') {
    const errors = await verifyMigration(args.rootDir);
    if (errors.length === 0) {
      console.log(`OK: ${MANIFEST_PATH} and all archived/canonical documents verified.`);
      return 0;
    }
    console.error(`Verification failed with ${errors.length} error(s):`);
    for (const error of errors.slice(0, 20)) console.error(`  - ${error}`);
    if (errors.length > 20) console.error(`  ... and ${errors.length - 20} more`);
    return 1;
  }

  if (command === 'migrate') {
    const result = await migrate({ rootDir: args.rootDir });
    console.log(
      `Migrated ${result.manifest.entries.length} document(s): ` +
        `${result.rawWritten} raw archive file(s), ${result.canonicalWritten} canonical file(s). ` +
        `Manifest: ${MANIFEST_PATH}`,
    );
    return 0;
  }

  if (command !== 'batch') {
    console.error(formatError(new PipelineError('E_UNKNOWN_COMMAND', `Unknown command: ${command}`, { command })));
    console.error('Usage: cli.ts [batch|migrate|check] [rootDir] [--dry-run|--fail-fast|--continue-on-error] [--file <glob>] [--dir <path>] [--exclude <glob>] [--ext <list>] [--max-depth <n>] [--full] [--report-only]');
    return 2;
  }

  const result = await runPipeline({
    rootDir: args.rootDir,
    mode: args.mode,
    incremental: !args.full,
    writeArtifacts: !args.reportOnly,
    writeReports: true,
    filters: {
      include: args.include.length > 0 ? args.include : undefined,
      exclude: args.exclude,
      extensions: args.extensions,
      maxDepth: args.maxDepth,
    },
  });
  printBatchSummary(result);
  return exitCodeForErrors(result.errors);
}

main(process.argv.slice(2)).then(
  (code) => process.exitCode = code,
  (error) => {
    console.error(formatError(PipelineError.prototype instanceof Error
      ? new PipelineError('E_UNEXPECTED', (error as Error).message)
      : error as StructuredError));
    process.exitCode = 1;
  },
);
