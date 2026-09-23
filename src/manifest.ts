import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, join, posix } from 'node:path';
import { mkdir } from 'node:fs/promises';
import type { ContentManifest, ManifestEntry, MigrationStatus } from './types.ts';
import { canonicalFilename, parseDocumentName } from './normalize.ts';

export const MANIFEST_VERSION = 1 as const;
export const MANIFEST_PATH = 'config/content-manifest.json';
export const DEFAULT_YEAR = '2026';

export interface BuildEntryOptions {
  /** ISO timestamp injected for deterministic builds; defaults to now. */
  now?: string;
  /** Normalization year override for entries without a year in the filename. */
  year?: string;
  /** Optional override of raw bytes (useful for tests). */
  content?: string | Buffer;
}

/** Count entries by migration status. */
export function countByStatus(entries: ManifestEntry[]): Record<MigrationStatus, number> {
  const counts: Record<MigrationStatus, number> = {
    pending: 0,
    archived: 0,
    canonicalized: 0,
    verified: 0,
    failed: 0,
  };
  for (const entry of entries) counts[entry.status] += 1;
  return counts;
}

/** Build one manifest entry from the legacy filename and raw file bytes. */
export function buildManifestEntry(
  originalName: string,
  rawContent: string | Buffer,
  options: BuildEntryOptions = {},
): ManifestEntry {
  const parsed = parseDocumentName(originalName);
  const year = /^\d{4}$/.test(parsed.year) ? parsed.year : (options.year ?? DEFAULT_YEAR);
  const buffer = Buffer.isBuffer(rawContent) ? rawContent : Buffer.from(rawContent, 'utf8');
  const sha256 = createHash('sha256').update(buffer).digest('hex');
  const canonicalName = canonicalFilename(originalName);

  return {
    originalName,
    rawPath: posix.join('content', 'raw', year, originalName),
    canonicalPath: posix.join('content', 'canonical', year, canonicalName),
    year,
    canonicalName,
    title: parsed.title,
    column: parsed.column,
    source: parsed.source,
    slug: parsed.slug,
    sha256,
    bytes: buffer.byteLength,
    status: 'pending',
    updatedAt: options.now ?? new Date().toISOString(),
  };
}

/** Build a complete manifest from a sorted list of legacy filenames and their bytes. */
export function buildManifest(
  documents: Array<{ originalName: string; content: string | Buffer }>,
  options: BuildEntryOptions = {},
): ContentManifest {
  const now = options.now ?? new Date().toISOString();
  const reserved = new Set<string>();
  const entries = [...documents]
    .sort((a, b) => a.originalName.localeCompare(b.originalName, 'zh-Hans-CN'))
    .map((doc) => {
      const parsed = parseDocumentName(doc.originalName);
      const year = /^\d{4}$/.test(parsed.year) ? parsed.year : (options.year ?? DEFAULT_YEAR);
      const buffer = Buffer.isBuffer(doc.content) ? doc.content : Buffer.from(doc.content, 'utf8');
      const entry = buildManifestEntry(doc.originalName, buffer, { ...options, now, year });
      const uniqueName = canonicalFilename(doc.originalName, reserved);
      return { ...entry, canonicalName: uniqueName, canonicalPath: posix.join('content', 'canonical', year, uniqueName) };
    });

  return {
    schemaVersion: MANIFEST_VERSION,
    generatedAt: now,
    year: options.year ?? DEFAULT_YEAR,
    counts: countByStatus(entries),
    entries,
  };
}

/** Load and parse a manifest from disk, with schema validation. */
export async function loadManifest(rootDir: string, manifestPath = MANIFEST_PATH): Promise<ContentManifest> {
  const raw = await readFile(join(rootDir, manifestPath), 'utf8');
  return validateManifest(JSON.parse(raw) as unknown);
}

/** Validate the shape and uniqueness constraints of a manifest object. */
