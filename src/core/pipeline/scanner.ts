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
export async function scanDocuments(options: ScanOptions): Promise<ScanResult> {
  const policy = options.policy ?? loadErrorPolicy();
  const filters = options.filters ?? {};
  const skipDirs = options.skipDirs ?? DEFAULT_SKIP_DIRS;
  const recursive = options.recursive ?? true;
  const extensions = filters.extensions ?? policy.limits.allowedExtensions;
  const errors: PipelineError[] = validateFilters(filters, policy);
  const entries: ScanEntry[] = [];
  let scanned = 0;

  if (errors.length > 0) return { entries, errors, scanned, matched: 0 };

  async function walk(dir: string, depth: number): Promise<void> {
    let children;
    try {
      children = await readdir(dir, { withFileTypes: true });
    } catch (error) {
      errors.push(new PipelineError(
        'E_WRITE_FAILED',
        `Cannot read directory ${toRelativePosix(options.rootDir, dir)}`,
        { path: toRelativePosix(options.rootDir, dir), step: 'scan', cause: (error as Error).message },
        policy,
      ));
      return;
    }

    children.sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN'));
    for (const child of children) {
      if (child.isDirectory()) {
        if (!recursive || skipDirs.has(child.name) || child.name.startsWith('.')) continue;
        if (filters.maxDepth !== undefined && depth >= filters.maxDepth) continue;
        await walk(join(dir, child.name), depth + 1);
        continue;
      }
      if (!child.isFile() || !hasAllowedExtension(child.name, extensions)) continue;
      const absolutePath = join(dir, child.name);
      const relativePath = toRelativePosix(options.rootDir, absolutePath);
      scanned += 1;
      if (!matchesFilters(relativePath, filters)) continue;
      try {
        const info = await stat(absolutePath);
        entries.push({
          relativePath,
          absolutePath,
          size: info.size,
          mtime: info.mtime.toISOString(),
        });
      } catch (error) {
        errors.push(new PipelineError(
          'E_WRITE_FAILED',
          `Cannot stat document ${relativePath}`,
          { path: relativePath, step: 'scan', cause: (error as Error).message },
          policy,
        ));
      }
    }
  }

  await walk(options.rootDir, 0);
  entries.sort((a, b) => a.relativePath.localeCompare(b.relativePath, 'zh-Hans-CN'));
  return { entries, errors, scanned, matched: entries.length };
}

/** Build the include pattern for a named directory (e.g. `--dir content/raw/2026`). */
export function directoryFilter(directory: string): string {
  const normalized = directory.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '');
  return normalized ? `${normalized}/**` : '**';
}
