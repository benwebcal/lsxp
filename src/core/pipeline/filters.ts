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
export function validateFilters(
  filters: { include?: string[]; exclude?: string[]; extensions?: string[]; maxDepth?: number },
  policy: ErrorPolicy = loadErrorPolicy(),
): PipelineError[] {
  const errors: PipelineError[] = [];
  for (const key of ['include', 'exclude'] as const) {
    const patterns = filters[key];
    if (patterns === undefined) continue;
    if (!Array.isArray(patterns)) {
      errors.push(new PipelineError('E_INVALID_CONFIG', `Filter ${key} must be an array`, { configPath: key }, policy));
      continue;
    }
    for (const [index, pattern] of patterns.entries()) {
      if (typeof pattern !== 'string' || normalizePattern(pattern).length === 0) {
        errors.push(new PipelineError(
          'E_INVALID_PATH',
          `Filter ${key}[${index}] must be a non-empty pattern`,
          { configPath: `${key}[${index}]` },
          policy,
        ));
        continue;
      }
      const normalized = normalizePattern(pattern);
      if (normalized.startsWith('/') || /^[A-Za-z]:/.test(normalized) || normalized.split('/').includes('..')) {
        errors.push(new PipelineError(
          'E_INVALID_PATH',
          `Filter pattern escapes the repository root: ${pattern}`,
          { configPath: `${key}[${index}]`, path: normalized },
          policy,
        ));
      }
    }
  }
  if (filters.extensions !== undefined) {
    if (!Array.isArray(filters.extensions) || filters.extensions.length === 0 ||
        filters.extensions.some((ext) => typeof ext !== 'string' || !ext.startsWith('.') || ext.length < 2)) {
      errors.push(new PipelineError('E_INVALID_CONFIG', 'Filter extensions must be non-empty dot-prefixed strings', { configPath: 'extensions' }, policy));
    }
  }
  if (filters.maxDepth !== undefined && (!Number.isInteger(filters.maxDepth) || filters.maxDepth < 0)) {
    errors.push(new PipelineError('E_INVALID_CONFIG', 'Filter maxDepth must be a non-negative integer', { configPath: 'maxDepth' }, policy));
  }
  return errors;
}
