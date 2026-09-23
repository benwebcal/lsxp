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

/** Compute the SHA-256 hex digest of a buffer. */
export function hashBytes(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/** Render canonical Markdown with YAML frontmatter retaining full traceability. */
export function renderCanonicalDocument(entry: ManifestEntry, body: string): string {
  const frontmatter = [
    '---',
    'schema_version: 1',
    `original_name: ${JSON.stringify(entry.originalName)}`,
    `canonical_name: ${JSON.stringify(entry.canonicalName)}`,
    `title: ${JSON.stringify(entry.title)}`,
    `year: ${entry.year}`,
    `column: ${JSON.stringify(entry.column)}`,
    `source: ${JSON.stringify(entry.source)}`,
    `slug: ${JSON.stringify(entry.slug)}`,
    `sha256: ${entry.sha256}`,
    `status: ${entry.status}`,
    `updated_at: ${JSON.stringify(entry.updatedAt)}`,
    '---',
    '',
  ];
  return `${frontmatter.join('\n')}${body.replace(/^\r?\n/, '')}`;
}

/** Set a file read-only where supported; ignore platform-specific ACL errors. */
async function makeReadOnly(path: string): Promise<void> {
  try {
    await chmod(path, 0o444);
  } catch {
    // Some Windows filesystems do not enforce POSIX read-only bits.
  }
}

/** Ensure the raw archive copy exists and matches the expected digest. */
