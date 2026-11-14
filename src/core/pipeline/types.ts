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

