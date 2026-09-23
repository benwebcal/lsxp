import { chmod, copyFile, mkdir, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import {
  buildManifest,
  countByStatus,
  loadManifest,
  MANIFEST_PATH,
  writeManifest,
} from './manifest.ts';
import type { ContentManifest, ManifestEntry, MigrationStatus } from './types.ts';

export interface MigrateOptions {
  /** Repository root directory. Defaults to process.cwd(). */
  rootDir?: string;
  /** Year bucket for the archive and canonical trees. Defaults to '2026'. */
  year?: string;
  /** When true, verify existing files without writing anything. */
  checkOnly?: boolean;
  /** Timestamp used for generatedAt / updatedAt. */
  now?: string;
}

export interface MigrateResult {
  manifest: ContentManifest;
  /** Number of raw archive files created or verified. */
  rawWritten: number;
  /** Number of canonical files created or regenerated. */
  canonicalWritten: number;
  /** Validation errors encountered (non-empty in checkOnly mode). */
  errors: string[];
}

/** List legacy Markdown documents directly in the repository root. */
export async function listLegacyDocuments(rootDir: string): Promise<string[]> {
  const entries = await readdir(rootDir, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.md'))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'));
}
