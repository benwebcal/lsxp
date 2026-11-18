/** Shared types for the batch processing pipeline and index generation. */

import type { DocumentMetadata, NamingRulesConfig } from '../metadata-schema.ts';
import type { EncodingInspection, ValidationRulesConfig } from '../encoding.ts';
import type { ErrorContext, ErrorPolicy, ExecutionMode, StructuredError } from '../errors.ts';

export type BatchStep = 'scan' | 'clean' | 'validate' | 'normalize' | 'commit' | 'index';
export type BatchItemStatus = 'planned' | 'unchanged' | 'written' | 'skipped' | 'failed';
export type ContentIssueSeverity = 'error' | 'warning';

/** Pattern-based selection of files and directories for a batch run. */
export interface PipelineFilters {
  /** Glob-like patterns; only matching relative POSIX paths are processed. */
  include?: string[];
  /** Glob-like patterns; matching relative POSIX paths are skipped. */
  exclude?: string[];
  /** Allowed file extensions (lowercase, starting with a dot). Defaults to ['.md']. */
  extensions?: string[];
  /** Maximum directory depth below root (0 = root only). Undefined = unlimited. */
  maxDepth?: number;
}

export interface ScanEntry {
  /** POSIX path relative to the repository root. */
  relativePath: string;
  /** Absolute filesystem path. */
  absolutePath: string;
  /** File size in bytes. */
  size: number;
  /** Last modification time as an ISO-8601 string. */
  mtime: string;
}

export interface ContentIssue {
  /** Stable code describing the content-level finding. */
  code: string;
  severity: ContentIssueSeverity;
  message: string;
  /** Optional 1-based line number in the original file. */
  line?: number;
  /** Suggested manual remediation. */
  hint?: string;
  /** Relative POSIX path of the document. */
  path?: string;
}

export interface CleanedDocument {
  relativePath: string;
  originalName: string;
  /** BOM-stripped, LF-normalized body text. */
  normalizedText: string;
  /** SHA-256 of the normalized text bytes. */
  normalizedSha256: string;
  /** SHA-256 of the original raw bytes. */
  rawSha256: string;
  bytes: number;
  lines: number;
  encoding: Pick<
    EncodingInspection,
    'hasBom' | 'hasCrlf' | 'hasCr' | 'validUtf8' | 'mixedNewlines' | 'hasReplacementChar'
  >;
  issues: ContentIssue[];
  warnings: string[];
}

export interface BatchItem {
  index: number;
  relativePath: string;
  originalName: string;
  status: BatchItemStatus;
  /** True when at least one artifact was written or would be written. */
  changed: boolean;
  metadata: DocumentMetadata | null;
  canonicalPath: string | null;
  rawPath: string | null;
  sha256: string | null;
  bytes: number;
  errors: StructuredError[];
  issues: ContentIssue[];
  needsManualReview: boolean;
  steps: BatchStep[];
  skippedReason?: string;
}

export interface BatchOptions {
  rootDir?: string;
  mode?: ExecutionMode;
  filters?: PipelineFilters;
  /** Skip artifacts whose content already matches the expected bytes. */
  incremental?: boolean;
  deterministicNow?: string;
  /** When false, raw/canonical/manifest outputs are not written (index-only mode). */
  writeArtifacts?: boolean;
  /** When false, reports/ files are not written. */
  writeReports?: boolean;
  policy?: ErrorPolicy;
  namingRules?: NamingRulesConfig;
  validationRules?: ValidationRulesConfig;
}

export interface BatchResult {
  schemaVersion: 1;
  generatedAt: string;
  rootDir: string;
  mode: ExecutionMode;
  incremental: boolean;
  filters: PipelineFilters;
  scanned: number;
  matched: number;
  counts: Record<BatchItemStatus, number>;
  items: BatchItem[];
  errors: StructuredError[];
  needsManualReview: string[];
  /** Relative POSIX paths of artifacts written during this run. */
  artifacts: string[];
  dryRun: boolean;
  durationMs: number;
}

export interface StructuredIssueContext extends ErrorContext {
  step?: BatchStep;
}
