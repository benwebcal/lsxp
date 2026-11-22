/**
 * Idempotent batch pipeline: scan -> clean -> validate -> normalize -> commit -> index.
 *
 * Supports incremental runs (skip unchanged artifacts), include/exclude file and
 * directory filters, dry-run / fail-fast / continue-on-error modes, and produces
 * content/index.json plus fine-grained reports for manual repair.
 */

import { readFile } from 'node:fs/promises';
import { join, posix } from 'node:path';
import { loadErrorPolicy, toPipelineError, type ErrorPolicy, type ExecutionMode } from '../errors.ts';
import { loadNamingRules, canonicalFilename, parseDocumentName, type NamingRulesConfig } from '../filename-normalizer.ts';
import { loadValidationRules, type ValidationRulesConfig } from '../encoding.ts';
import { validateDocumentName, expectedDocumentPaths } from '../validators.ts';
import { cleanDocument } from './cleaner.ts';
import { checkScanPath, validateFilters } from './filters.ts';
import {
  deterministicTimestamp,
  sha256Text,
  writeBytesIfChanged,
  writeIfChanged,
} from './fs.ts';
import {
  buildBatchReport,
  buildContentIndex,
  buildIssuesReport,
  writeIndexAndReports,
} from './indexer.ts';
import { scanDocuments } from './scanner.ts';
import type { BatchItem, BatchOptions, BatchResult, CleanedDocument, PipelineFilters } from './types.ts';

export const BATCH_SCHEMA_VERSION = 1 as const;

function emptyCounts(): BatchResult['counts'] {
  return { planned: 0, unchanged: 0, written: 0, skipped: 0, failed: 0 };
}

/** Render canonical Markdown with deterministic traceable frontmatter. */
export function renderBatchCanonical(
  item: BatchItem,
  cleaned: CleanedDocument,
  metadata: NonNullable<BatchItem['metadata']>,
  updatedAt: string,
): string {
  const frontmatter = [
    '---',
    'schema_version: 1',
    `original_name: ${JSON.stringify(item.originalName)}`,
    `document_id: ${JSON.stringify(metadata.id)}`,
    `canonical_name: ${JSON.stringify(item.canonicalPath ? posix.basename(item.canonicalPath) : '')}`,
    `title: ${JSON.stringify(metadata.title)}`,
    `year: ${metadata.year}`,
    `column: ${JSON.stringify(metadata.column)}`,
    `source: ${JSON.stringify(metadata.source)}`,
    `slug: ${JSON.stringify(metadata.slug)}`,
    `sha256: ${cleaned.rawSha256}`,
    `normalized_sha256: ${cleaned.normalizedSha256}`,
    'status: verified',
    `updated_at: ${JSON.stringify(updatedAt)}`,
    '---',
    '',
  ];
  return `${frontmatter.join('\n')}${cleaned.normalizedText.replace(/^\r?\n/, '')}`;
}

/** Execute the full batch pipeline over a repository root. */
export async function runPipeline(options: BatchOptions = {}): Promise<BatchResult> {
  const started = Date.now();
  const rootDir = options.rootDir ? posix.normalize(options.rootDir.replace(/\\/g, '/')) : process.cwd().replace(/\\/g, '/');
  const mode: ExecutionMode = options.mode ?? 'fail-fast';
  const policy = options.policy ?? loadErrorPolicy();
  const namingRules: NamingRulesConfig = options.namingRules ?? loadNamingRules();
  const validationRules: ValidationRulesConfig = options.validationRules ?? loadValidationRules();
  const incremental = options.incremental ?? true;
  const writeArtifacts = options.writeArtifacts ?? true;
  const writeReports = options.writeReports ?? true;
  const dryRun = !policy.modes[mode].writes;
  const filters: PipelineFilters = options.filters ?? {};
  const generatedAt = options.deterministicNow ?? new Date().toISOString();

  const errors = validateFilters(filters, policy);
  if (errors.length > 0) {
    return {
      schemaVersion: BATCH_SCHEMA_VERSION,
      generatedAt,
      rootDir,
      mode,
      incremental,
      filters,
      scanned: 0,
      matched: 0,
      counts: emptyCounts(),
      items: [],
      errors,
      needsManualReview: [],
      artifacts: [],
      dryRun,
      durationMs: Date.now() - started,
    };
  }

  const scan = await scanDocuments({ rootDir, filters, policy });
  errors.push(...scan.errors);
  const reserved = new Set<string>();
  const items: BatchItem[] = [];
  const artifacts: string[] = [];
  const editorialBodies = new Map<string, string>();
  const timestamp = await deterministicTimestamp(rootDir, scan.entries.map((entry) => entry.mtime), options.deterministicNow);

  for (const [index, entry] of scan.entries.entries()) {
    const originalName = posix.basename(entry.relativePath);
    const item: BatchItem = {
      index,
      relativePath: entry.relativePath,
      originalName,
      status: 'planned',
      changed: false,
      metadata: null,
      canonicalPath: null,
      rawPath: null,
      sha256: null,
      bytes: entry.size,
      errors: [],
      issues: [],
      needsManualReview: false,
      steps: ['scan'],
    };

    const pathErrors = checkScanPath(entry.relativePath, policy);
    const nameResult = validateDocumentName(originalName, { index, policy });
    item.errors.push(...pathErrors, ...nameResult.errors);
    item.steps.push('clean');

    let bytes: Buffer | null = null;
    let cleaned: CleanedDocument | null = null;
    try {
      bytes = await readFile(entry.absolutePath);
      item.sha256 = sha256Text(bytes.toString('utf8'));
      item.bytes = bytes.byteLength;
      const result = cleanDocument(entry.relativePath, originalName, bytes, { rules: validationRules });
      cleaned = result.cleaned;
      editorialBodies.set(entry.relativePath, result.editorialBody);
      item.issues = cleaned.issues;
      item.steps.push('validate');
      item.needsManualReview = cleaned.issues.some((issue) => issue.severity === 'error') ||
        cleaned.issues.some((issue) => issue.code === 'E_OBSCURED_URL' || issue.code === 'E_BOILERPLATE');
    } catch (error) {
      item.errors.push(toPipelineError(error, { index, originalName, path: entry.relativePath, step: 'clean' }));
    }

    if (item.errors.length === 0 && nameResult.metadata && cleaned) {
      const metadata = parseDocumentName(originalName, namingRules);
      item.metadata = metadata;
      const paths = expectedDocumentPaths(originalName, metadata.year, canonicalFilename(originalName, reserved, namingRules).name);
      item.canonicalPath = paths.canonicalPath;
      item.rawPath = paths.rawPath;
      item.steps.push('normalize');

      if (incremental && !dryRun && writeArtifacts) {
        const existingCanonical = await readIfTextMatches(join(rootDir, paths.canonicalPath), cleaned.rawSha256);
        const existingRaw = await readIfTextMatches(join(rootDir, paths.rawPath), cleaned.rawSha256);
        if (existingCanonical && existingRaw) {
          item.status = 'unchanged';
          item.steps.push('commit');
          items.push(item);
          continue;
        }
      }

      item.status = 'planned';
      item.changed = true;
      if (!dryRun && writeArtifacts) {
        item.steps.push('commit');
        const rawWritten = await writeBytesIfChanged(join(rootDir, paths.rawPath), bytes!);
        if (rawWritten) artifacts.push(paths.rawPath);
        const canonical = renderBatchCanonical(item, cleaned, metadata, timestamp);
        const canonicalWritten = await writeIfChanged(join(rootDir, paths.canonicalPath), canonical);
        if (canonicalWritten) artifacts.push(paths.canonicalPath);
        item.status = rawWritten || canonicalWritten ? 'written' : 'unchanged';
        item.changed = rawWritten || canonicalWritten;
      }
    } else {
      item.status = 'failed';
      errors.push(...item.errors);
      item.steps.push('normalize');
    }

    items.push(item);
    if (policy.modes[mode].stopOnFirstError && item.errors.length > 0) break;
  }

  if (errors.length > 0 && policy.modes[mode].stopOnFirstError) {
    // Fail-fast: no index or reports are written when preflight/commit errors exist.
    return finalize(items, scan.scanned, scan.matched);
  }

  const index = buildContentIndex(items, {
    generatedAt,
    contentTimestamp: timestamp,
    bodyFor: (item) => editorialBodies.get(item.relativePath) ?? '',
  });
  const issuesReport = buildIssuesReport(items, generatedAt);
  const result = finalize(items, scan.scanned, scan.matched);
  const batchReport = buildBatchReport(result);

  if (!dryRun && writeReports) {
    artifacts.push(...await writeIndexAndReports(rootDir, index, issuesReport, batchReport));
  }

  result.artifacts = artifacts;
  return result;

  function finalize(collected: BatchItem[], scanned: number, matched: number): BatchResult {
    const counts = emptyCounts();
    const needsManualReview: string[] = [];
    for (const entry of collected) {
      counts[entry.status] += 1;
      if (entry.needsManualReview) needsManualReview.push(entry.relativePath);
    }
    return {
      schemaVersion: BATCH_SCHEMA_VERSION,
      generatedAt,
      rootDir,
      mode,
      incremental,
      filters,
      scanned,
      matched,
      counts,
      items: collected,
      errors,
      needsManualReview,
      artifacts,
      dryRun,
      durationMs: Date.now() - started,
    };
  }
}

/** True when a file already exists and contains the expected raw SHA-256 of its body. */
async function readIfTextMatches(path: string, expectedSha256: string): Promise<boolean> {
  try {
    const text = await readFile(path, 'utf8');
    const match = /^sha256: ([a-f0-9]{64})$/m.exec(text);
    return match?.[1] === expectedSha256;
  } catch {
    return false;
  }
}
