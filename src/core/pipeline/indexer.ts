/** Content index, fine-grained issue reports and searchable metadata generation. */

import { join, posix } from 'node:path';
import { extractSnippet } from './cleaner.ts';
import { writeIfChanged } from './fs.ts';
import type { BatchItem, BatchResult, ContentIssue, ContentIssueSeverity } from './types.ts';

export const INDEX_VERSION = 1 as const;
export const INDEX_PATH = posix.join('content', 'index.json');
export const REPORT_DIR = 'reports';
export const SUMMARY_REPORT_PATH = posix.join(REPORT_DIR, 'batch-report.json');
export const ISSUES_REPORT_PATH = posix.join(REPORT_DIR, 'issues.json');
export const MANUAL_REVIEW_PATH = posix.join(REPORT_DIR, 'manual-review.md');

export interface IndexedDocument {
  /** Stable document ID derived from the original filename. */
  id: string;
  title: string;
  column: string | null;
  source: string | null;
  year: string;
  slug: string;
  originalName: string;
  relativePath: string;
  canonicalPath: string | null;
  rawPath: string | null;
  sha256: string;
  bytes: number;
  lines: number;
  snippet: string;
  issues: {
    error: number;
    warning: number;
    total: number;
    codes: string[];
  };
  needsManualReview: boolean;
  warnings: string[];
  updatedAt?: string;
}

export interface ContentIndex {
  schemaVersion: 1;
  generatedAt: string;
  root: string;
  /** ISO timestamp derived from the newest input mtime for deterministic runs. */
  contentTimestamp: string;
  counts: {
    documents: number;
    needsManualReview: number;
    errors: number;
    warnings: number;
    byColumn: Record<string, number>;
    bySource: Record<string, number>;
    byYear: Record<string, number>;
  };
  documents: IndexedDocument[];
}

export interface ReportIssue extends ContentIssue {
  documentId: string;
  originalName: string;
  relativePath: string;
  code: string;
  severity: ContentIssueSeverity;
  message: string;
}

export interface BatchReport {
  schemaVersion: 1;
  generatedAt: string;
  mode: BatchResult['mode'];
  incremental: boolean;
  filters: BatchResult['filters'];
  scanned: number;
  matched: number;
  counts: BatchResult['counts'];
  artifacts: string[];
  errors: BatchResult['errors'];
  needsManualReview: string[];
}

export interface IssuesReport {
  schemaVersion: 1;
  generatedAt: string;
  counts: { error: number; warning: number; total: number; documents: number };
  issues: ReportIssue[];
}

/** Build the deterministic content index from batch items. */
export function buildContentIndex(
  items: BatchItem[],
  options: { generatedAt: string; contentTimestamp: string; bodyFor?: (item: BatchItem) => string },
): ContentIndex {
  const byColumn: Record<string, number> = {};
  const bySource: Record<string, number> = {};
  const byYear: Record<string, number> = {};
  let errors = 0;
  let warnings = 0;
  let needsManualReview = 0;

  const documents: IndexedDocument[] = items
    .filter((item) => item.metadata !== null)
    .map((item) => {
      const meta = item.metadata!;
      const issueErrors = item.issues.filter((issue) => issue.severity === 'error').length;
      const issueWarnings = item.issues.filter((issue) => issue.severity === 'warning').length;
      errors += issueErrors;
      warnings += issueWarnings;
      if (item.needsManualReview) needsManualReview += 1;
      if (meta.column) byColumn[meta.column] = (byColumn[meta.column] ?? 0) + 1;
      if (meta.source) bySource[meta.source] = (bySource[meta.source] ?? 0) + 1;
      byYear[meta.year] = (byYear[meta.year] ?? 0) + 1;

      const body = options.bodyFor?.(item) ?? '';
      return {
        id: meta.id,
        title: meta.title,
        column: meta.column,
        source: meta.source,
        year: meta.year,
        slug: meta.slug,
        originalName: item.originalName,
        relativePath: item.relativePath,
        canonicalPath: item.canonicalPath,
        rawPath: item.rawPath,
        sha256: item.sha256 ?? '',
        bytes: item.bytes,
        lines: body ? body.split('\n').length : 0,
        snippet: extractSnippet(body),
        issues: {
          error: issueErrors,
          warning: issueWarnings,
          total: item.issues.length,
          codes: [...new Set(item.issues.map((issue) => issue.code))].sort(),
        },
        needsManualReview: item.needsManualReview,
        warnings: meta.warnings,
      };
    })
    .sort((a, b) => a.id.localeCompare(b.id));

  return {
    schemaVersion: INDEX_VERSION,
    generatedAt: options.generatedAt,
    root: '.',
    contentTimestamp: options.contentTimestamp,
    counts: { documents: documents.length, needsManualReview, errors, warnings, byColumn, bySource, byYear },
    documents,
  };
}

/** Aggregate all content issues from completed batch items. */
