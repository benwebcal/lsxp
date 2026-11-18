/** Inclusion/exclusion matching for file and directory batch filters. */

import { basename, posix } from 'node:path';
import { loadErrorPolicy, PipelineError, type ErrorPolicy } from '../errors.ts';
import { validateRelativePath } from '../validators.ts';

/** Directories that never contain legacy source documents. */
export const DEFAULT_SKIP_DIRS: ReadonlySet<string> = new Set([
  '.git',
  '.lsxp-stage',
  'config',
  'content',
  'node_modules',
  'reports',
  'src',
  'tests',
]);

/** Convert a simple `*` / `?` glob pattern into an anchored regular expression. */
function globToRegExp(pattern: string): RegExp {
  const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
  return new RegExp(`^${escaped}$`);
}

/** Normalize a filter pattern into a POSIX path without trailing slash. */
export function normalizePattern(pattern: string): string {
  return pattern.trim().replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '');
}

/** Validate filter patterns; returns structured errors for malformed input. */
