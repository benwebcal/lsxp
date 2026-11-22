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

