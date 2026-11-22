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
