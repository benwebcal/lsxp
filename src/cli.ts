#!/usr/bin/env node
import { loadErrorPolicy, formatError, exitCodeForErrors, PipelineError, type ExecutionMode, type StructuredError } from './core/errors.ts';
import { runPipeline } from './core/pipeline/runner.ts';
import { directoryFilter } from './core/pipeline/scanner.ts';
import { MANIFEST_PATH } from './manifest.ts';

async function main(argv: string[]): Promise<number> {
  const command = argv[0] ?? 'migrate';
  const rootDir = argv[1] ?? process.cwd();

  if (command === 'check') {
    const errors = await verifyMigration(rootDir);
    if (errors.length === 0) {
      console.log(`OK: ${MANIFEST_PATH} and all archived/canonical documents verified.`);
      return 0;
    }
    console.error(`Verification failed with ${errors.length} error(s):`);
    for (const error of errors.slice(0, 20)) console.error(`  - ${error}`);
    if (errors.length > 20) console.error(`  ... and ${errors.length - 20} more`);
    return 1;
  }

  if (command !== 'migrate') {
    console.error(`Unknown command: ${command}. Usage: cli.ts [migrate|check] [rootDir]`);
    return 2;
  }

  const result = await migrate({ rootDir });
  console.log(
    `Migrated ${result.manifest.entries.length} document(s): ` +
      `${result.rawWritten} raw archive file(s), ${result.canonicalWritten} canonical file(s). ` +
      `Manifest: ${MANIFEST_PATH}`,
  );
  return 0;
}

main(process.argv.slice(2)).then(
  (code) => process.exitCode = code,
  (error) => {
    console.error((error as Error).message);
    process.exitCode = 1;
  },
);
