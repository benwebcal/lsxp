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
