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

export interface PolicyLimits {
  maxFilenameLength: number;
  maxRelativePathLength: number;
  minColumnLength: number;
  maxColumnLength: number;
  minSourceLength: number;
  maxSourceLength: number;
  maxTopicLength: number;
  allowedExtensions: string[];
  minYear: number;
  maxYear: number;
  forbiddenPathSegments: string[];
}

export interface ModeSpec {
  writes: boolean;
  stopOnFirstError: boolean;
  description: string;
}

export interface ErrorPolicy {
  schemaVersion: number;
  description?: string;
  defaultMode: ExecutionMode;
  exitCodes: Record<string, number>;
  modes: Record<ExecutionMode, ModeSpec>;
  limits: PolicyLimits;
  codes: Record<ErrorCode, ErrorCodeSpec>;
}

export interface ErrorContext {
  /** Zero-based index of the failing item in a batch, when applicable. */
  index?: number;
  /** Original legacy filename, when applicable. */
  originalName?: string;
  /** Repository-relative or absolute path involved in the failure. */
  path?: string;
  /** Config file path, when a policy/config file failed to load. */
  configPath?: string;
  /** Expected value (e.g. SHA-256 digest, expected path). */
  expected?: string;
  /** Actual value observed on disk or in metadata. */
  actual?: string;
  /** Execution mode active when the error occurred. */
  mode?: ExecutionMode;
  /** Step name within the pipeline (preflight, commit, verify, ...). */
  step?: string;
  /** Arbitrary additional structured details. */
  [key: string]: unknown;
}

export interface StructuredError {
  code: ErrorCode;
  category: ErrorCategory;
  severity: 'error' | 'warning';
  exitCode: number;
  message: string;
  hint: string;
  context: ErrorContext;
}

let cachedPolicy: ErrorPolicy | null = null;

/** Validate an untrusted policy object and return a normalized copy. */
export function validateErrorPolicy(value: unknown): ErrorPolicy {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Error policy must be an object');
  }
  const raw = value as Partial<ErrorPolicy>;
  if (raw.schemaVersion !== 1) {
    throw new Error(`Unsupported error policy schemaVersion: ${String(raw.schemaVersion)}`);
  }
  if (!raw.codes || typeof raw.codes !== 'object') {
    throw new Error('Error policy codes catalog is required');
  }
  if (!raw.modes || !raw.defaultMode || !raw.modes[raw.defaultMode]) {
    throw new Error('Error policy execution modes are required');
  }
  for (const mode of ['dry-run', 'fail-fast', 'continue-on-error'] as const) {
    const spec = raw.modes[mode];
    if (!spec || typeof spec.writes !== 'boolean' || typeof spec.stopOnFirstError !== 'boolean') {
      throw new Error(`Error policy mode ${mode} is incomplete`);
    }
  }
  if (!raw.limits || typeof raw.limits.maxFilenameLength !== 'number' || typeof raw.limits.maxRelativePathLength !== 'number') {
    throw new Error('Error policy limits are required');
  }
  if (!Array.isArray(raw.limits.allowedExtensions) || raw.limits.allowedExtensions.length === 0) {
    throw new Error('Error policy allowedExtensions is required');
  }
  if (!Array.isArray(raw.limits.forbiddenPathSegments)) {
    throw new Error('Error policy forbiddenPathSegments is required');
  }
  const codes = { ...raw.codes };
  for (const [code, spec] of Object.entries(codes)) {
    if (!spec || typeof spec.exitCode !== 'number' || typeof spec.message !== 'string' || typeof spec.hint !== 'string') {
      throw new Error(`Invalid error code specification: ${code}`);
    }
  }
  return raw as ErrorPolicy;
}
