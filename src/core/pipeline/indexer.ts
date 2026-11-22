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
