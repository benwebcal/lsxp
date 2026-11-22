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
