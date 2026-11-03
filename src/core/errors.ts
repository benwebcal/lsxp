/**
 * Structured error catalog, error codes, exit code mapping and error formatting.
 *
 * Every pipeline failure carries a stable machine-readable code, a category,
 * a suggested exit code and a structured context object so callers can handle
 * errors without parsing prose.
 */

import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_POLICY_PATH = resolve(dirname(fileURLToPath(import.meta.url)), '../../config/error-policy.json');

export type ErrorCategory = 'validation' | 'conflict' | 'integrity' | 'io' | 'config' | 'unexpected';
export type ExecutionMode = 'dry-run' | 'fail-fast' | 'continue-on-error';

export type ErrorCode =
  | 'E_INVALID_FILENAME'
  | 'E_INVALID_YEAR'
  | 'E_INVALID_COLUMN'
  | 'E_MISSING_SOURCE'
  | 'E_INVALID_SOURCE'
  | 'E_DUPLICATE_ID'
  | 'E_PATH_CONFLICT'
  | 'E_FILENAME_TOO_LONG'
  | 'E_INVALID_PATH'
  | 'E_MANIFEST_LOAD_FAILED'
  | 'E_MANIFEST_DISK_MISMATCH'
  | 'E_RAW_MISSING'
  | 'E_CHECKSUM_MISMATCH'
  | 'E_CANONICAL_MISSING'
  | 'E_CANONICAL_TRACEABILITY'
  | 'E_WRITE_FAILED'
  | 'E_SOURCE_CLEANUP_FAILED'
  | 'E_INVALID_CONFIG'
  | 'E_UNKNOWN_COMMAND'
  | 'E_UNEXPECTED';

export interface ErrorCodeSpec {
  category: ErrorCategory;
  severity: 'error' | 'warning';
  exitCode: number;
  message: string;
  hint: string;
}

