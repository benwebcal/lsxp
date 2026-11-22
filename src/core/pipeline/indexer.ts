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
export function buildIssuesReport(items: BatchItem[], generatedAt: string): IssuesReport {
  const issues: ReportIssue[] = [];
  for (const item of items) {
    for (const issue of item.issues) {
      issues.push({
        ...issue,
        code: issue.code,
        severity: issue.severity,
        path: issue.path ?? item.relativePath,
        documentId: item.metadata?.id ?? '',
        originalName: item.originalName,
        relativePath: item.relativePath,
      });
    }
  }
  issues.sort(
    (a, b) =>
      a.relativePath.localeCompare(b.relativePath, 'zh-Hans-CN') ||
      (a.line ?? 0) - (b.line ?? 0) ||
      a.code.localeCompare(b.code),
  );
  return {
    schemaVersion: INDEX_VERSION,
    generatedAt,
    counts: {
      error: issues.filter((issue) => issue.severity === 'error').length,
      warning: issues.filter((issue) => issue.severity === 'warning').length,
      total: issues.length,
      documents: new Set(issues.map((issue) => issue.relativePath)).size,
    },
    issues,
  };
}

/** Build the high-level batch execution report. */
export function buildBatchReport(result: BatchResult): BatchReport {
  return {
    schemaVersion: INDEX_VERSION,
    generatedAt: result.generatedAt,
    mode: result.mode,
    incremental: result.incremental,
    filters: result.filters,
    scanned: result.scanned,
    matched: result.matched,
    counts: result.counts,
    artifacts: result.artifacts,
    errors: result.errors,
    needsManualReview: result.needsManualReview,
  };
}

/** Render a human-readable checklist of documents requiring manual repair. */
export function renderManualReview(index: ContentIndex, issuesReport: IssuesReport): string {
  const byPath = new Map<string, ReportIssue[]>();
  for (const issue of issuesReport.issues) {
    const list = byPath.get(issue.relativePath) ?? [];
    list.push(issue);
    byPath.set(issue.relativePath, list);
  }
  const lines = [
    '# Manual Review Checklist',
    '',
    `Generated: ${index.generatedAt}`,
    `Documents requiring review: ${index.counts.needsManualReview} / ${index.counts.documents}`,
    `Total issues: ${issuesReport.counts.total} (${issuesReport.counts.error} error, ${issuesReport.counts.warning} warning)`,
    '',
  ];

  const flagged = index.documents.filter((doc) => doc.needsManualReview);
  if (flagged.length === 0) {
    lines.push('No documents require manual repair.', '');
    return lines.join('\n');
  }

  for (const doc of flagged) {
    lines.push(`## ${doc.title}`);
    lines.push('');
    lines.push(`- Path: \`${doc.relativePath}\``);
    lines.push(`- ID: \`${doc.id}\``);
    lines.push(`- Issues: ${doc.issues.error} error(s), ${doc.issues.warning} warning(s)`);
    for (const issue of byPath.get(doc.relativePath) ?? []) {
      const line = issue.line ? ` (line ${issue.line})` : '';
      lines.push(`  - [${issue.severity}] ${issue.code}${line}: ${issue.message}`);
      if (issue.hint) lines.push(`    - Hint: ${issue.hint}`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

/** Write content/index.json and reports/ artifacts, returning relative paths written. */
export async function writeIndexAndReports(
  rootDir: string,
  index: ContentIndex,
  issuesReport: IssuesReport,
  batchReport: BatchReport,
): Promise<string[]> {
  const written: string[] = [];
  const targets: Array<[string, string]> = [
    [INDEX_PATH, `${JSON.stringify(index, null, 2)}\n`],
    [SUMMARY_REPORT_PATH, `${JSON.stringify(batchReport, null, 2)}\n`],
    [ISSUES_REPORT_PATH, `${JSON.stringify(issuesReport, null, 2)}\n`],
    [MANUAL_REVIEW_PATH, renderManualReview(index, issuesReport)],
  ];
  for (const [relativePath, content] of targets) {
    if (await writeIfChanged(join(rootDir, relativePath), content)) written.push(relativePath);
  }
  return written;
}

/** Validate the shape of an on-disk content index. */
export function validateContentIndex(value: unknown): ContentIndex {
  if (!value || typeof value !== 'object') throw new Error('Content index must be an object');
  const obj = value as Partial<ContentIndex>;
  if (obj.schemaVersion !== INDEX_VERSION) throw new Error(`Unsupported content index schemaVersion: ${String(obj.schemaVersion)}`);
  if (typeof obj.generatedAt !== 'string') throw new Error('Content index generatedAt must be a string');
  if (!Array.isArray(obj.documents)) throw new Error('Content index documents must be an array');
  const ids = new Set<string>();
  for (const [index, doc] of obj.documents.entries()) {
    if (!doc || typeof doc.id !== 'string' || !doc.id) throw new Error(`Document ${index} has an invalid id`);
    if (typeof doc.relativePath !== 'string' || !doc.relativePath) throw new Error(`Document ${index} has an invalid relativePath`);
    if (ids.has(doc.id)) throw new Error(`Duplicate document id in index: ${doc.id}`);
    ids.add(doc.id);
  }
  return obj as ContentIndex;
}
