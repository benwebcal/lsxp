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
