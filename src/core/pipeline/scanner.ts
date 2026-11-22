/** Recursive document scanner with depth, directory and filter support. */

import { readdir, stat } from 'node:fs/promises';
import { join, posix } from 'node:path';
import { loadErrorPolicy, PipelineError, type ErrorPolicy } from '../errors.ts';
import { DEFAULT_SKIP_DIRS, matchesFilters, validateFilters } from './filters.ts';
import { toRelativePosix } from './fs.ts';
import type { PipelineFilters, ScanEntry } from './types.ts';

export interface ScanResult {
  entries: ScanEntry[];
  errors: PipelineError[];
  /** Total number of candidate files inspected before filtering. */
  scanned: number;
  /** Number of files passing filters. */
  matched: number;
}

export interface ScanOptions {
  rootDir: string;
  filters?: PipelineFilters;
  policy?: ErrorPolicy;
  skipDirs?: ReadonlySet<string>;
  /** Recurse into subdirectories (default true). */
  recursive?: boolean;
}

/** True when a filename has an allowed extension. */
export function hasAllowedExtension(name: string, extensions?: string[]): boolean {
  const allowed = extensions ?? loadErrorPolicy().limits.allowedExtensions;
  const lower = name.toLowerCase();
  return allowed.some((ext) => lower.endsWith(ext.toLowerCase()));
}

/**
 * Scan the repository root for Markdown documents. Skips generated, VCS and
 * dependency directories by default; apply include/exclude filters to results.
 */
