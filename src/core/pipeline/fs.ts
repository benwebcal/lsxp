/** Small filesystem helpers shared by the pipeline and index writer. */

import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';

/** SHA-256 hex digest of a string. */
export function sha256Text(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

/** Read a UTF-8 file, returning null when it does not exist. */
export async function readIfExists(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

/** Read a file as bytes, returning null when it does not exist. */
export async function readBytesIfExists(path: string): Promise<Buffer | null> {
  try {
    return await readFile(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

/** Write text only when the target differs; returns true when a write occurred. */
export async function writeIfChanged(path: string, content: string): Promise<boolean> {
  const current = await readIfExists(path);
  if (current === content) return false;
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content, 'utf8');
  return true;
}

/** Write bytes only when the target differs; returns true when a write occurred. */
export async function writeBytesIfChanged(path: string, content: Buffer): Promise<boolean> {
  const current = await readBytesIfExists(path);
  if (current !== null && current.equals(content)) return false;
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content);
  return true;
}

/**
 * Derive a deterministic ISO timestamp from the newest input mtime so repeated
 * runs over an unchanged tree produce byte-identical artifacts.
 */
export async function deterministicTimestamp(
  rootDir: string,
  mtimes: string[],
  explicitNow?: string,
): Promise<string> {
  if (explicitNow) return explicitNow;
  const candidates = [...mtimes].filter((value) => !Number.isNaN(Date.parse(value)));
  if (candidates.length === 0) {
    try {
      const info = await stat(rootDir);
      return info.mtime.toISOString();
    } catch {
      return '2026-01-01T00:00:00.000Z';
    }
  }
  candidates.sort();
  return candidates[candidates.length - 1];
}

/** Convert a filesystem path to a repository-relative POSIX path. */
export function toRelativePosix(rootDir: string, absolutePath: string): string {
  return absolutePath.slice(rootDir.length).replace(/\\/g, '/').replace(/^\/+/, '');
}

/** Resolve a repository-relative POSIX path against root, guarding traversal. */
export function resolveInsideRoot(rootDir: string, relativePath: string): string {
  const resolvedRoot = rootDir.replace(/\\/g, '/').replace(/\/+$/, '');
  const target = join(rootDir, relativePath);
  const normalized = target.replace(/\\/g, '/');
  if (!normalized.startsWith(`${resolvedRoot}/`)) {
    throw new Error(`Path escapes repository root: ${relativePath}`);
  }
  return target;
}
