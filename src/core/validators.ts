/**
 * Boundary validators for the content archive pipeline.
 *
 * All validators return structured PipelineError objects instead of throwing
 * plain strings, so callers can aggregate errors across a batch and map them
 * to stable exit codes.
 */

import { basename, posix } from 'node:path';
import { loadErrorPolicy, PipelineError, type ErrorContext, type ErrorPolicy } from './errors.ts';
import { parseDocumentName, type DocumentMetadata } from './filename-normalizer.ts';

export interface NameValidationResult {
  /** Null when validation failed. */
  metadata: DocumentMetadata | null;
  /** All boundary errors found for this filename (may be more than one). */
  errors: PipelineError[];
}

/** True when the filename contains path separators or NUL bytes. */
function hasPathSeparators(name: string): boolean {
  return /[\\/\u0000]/.test(name);
}

/** True when the label contains filesystem-unsafe or control characters. */
function hasUnsafeCharacters(value: string): boolean {
  return /[\u0000-\u001f\u007f<>:"\\|?*]/.test(value);
}

/**
 * Validate a single legacy document filename against the policy limits.
 * Checks extension, length, path traversal, year, column, source, and topic.
 */
