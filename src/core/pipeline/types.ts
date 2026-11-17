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

