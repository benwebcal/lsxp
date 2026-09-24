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
async function ensureReadOnlyArchive(archivePath: string, expectedSha256: string): Promise<void> {
  try {
    const bytes = await readFile(archivePath);
    if (hashBytes(bytes) !== expectedSha256) {
      throw new Error(`Raw archive hash mismatch: ${archivePath}`);
    }
    await makeReadOnly(archivePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    throw new Error(`Missing raw archive file: ${archivePath}`);
  }
}

/** Verify raw archive, canonical documents, and manifest consistency. */
export async function verifyMigration(rootDir: string): Promise<string[]> {
  const errors: string[] = [];
  let manifest: ContentManifest;
  try {
    manifest = await loadManifest(rootDir);
  } catch (error) {
    return [`Cannot load ${MANIFEST_PATH}: ${(error as Error).message}`];
  }

  for (const entry of manifest.entries) {
    try {
      const raw = await readFile(join(rootDir, entry.rawPath));
      if (hashBytes(raw) !== entry.sha256) errors.push(`Raw archive corrupted: ${entry.rawPath}`);
    } catch {
      errors.push(`Missing raw archive: ${entry.rawPath}`);
    }
    try {
      const canonical = await readFile(join(rootDir, entry.canonicalPath), 'utf8');
      if (!canonical.includes(`original_name: ${JSON.stringify(entry.originalName)}`)) {
        errors.push(`Canonical traceability missing: ${entry.canonicalPath}`);
      }
      if (!canonical.includes(`sha256: ${entry.sha256}`)) {
        errors.push(`Canonical digest mismatch: ${entry.canonicalPath}`);
      }
    } catch {
      errors.push(`Missing canonical document: ${entry.canonicalPath}`);
    }
  }
  return errors;
}
