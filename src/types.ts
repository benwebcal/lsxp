/** Shared domain types for the content inventory and migration pipeline. */

export type MigrationStatus = 'pending' | 'archived' | 'canonicalized' | 'verified' | 'failed';

export interface ParsedDocumentName {
  /** Original filename including the `.md` extension. */
  originalName: string;
  /** Four-digit year extracted from the `{2026...}` wrapper, if present. */
  year: string;
  /** Editorial column before the full-width colon, e.g. `百度锁定`. */
  column: string | null;
  /** Topic segment extracted from the descriptive portion of the filename. */
  topic: string;
  /** Trailing publication/source segment after the last hyphen, if present. */
  source: string | null;
  /** Human-readable title reconstructed from the filename. */
  title: string;
  /** Lowercase ASCII slug used to build portable canonical filenames. */
  slug: string;
}

export interface ManifestEntry {
  /** Original root-relative filename (the historical identifier). */
  originalName: string;
  /** Path of the immutable raw archive copy, relative to repository root. */
  rawPath: string;
  /** Path of the generated canonical document, relative to repository root. */
  canonicalPath: string;
  /** Year bucket used for both archive and canonical directories. */
  year: string;
  /** Stable, collision-free canonical filename. */
  canonicalName: string;
  /** Human-readable title reconstructed from the original filename. */
  title: string;
  /** Editorial column label, when present in the original filename. */
  column: string | null;
  /** Source/publication suffix, when present in the original filename. */
  source: string | null;
  /** Lowercase ASCII slug of the original filename. */
  slug: string;
  /** SHA-256 of the raw document bytes; used for integrity checks. */
  sha256: string;
  /** Size of the raw document in bytes. */
  bytes: number;
  /** Current migration state. */
  status: MigrationStatus;
  /** ISO-8601 timestamp of the last status transition. */
  updatedAt: string;
}

export interface ContentManifest {
  schemaVersion: 1;
  generatedAt: string;
  year: string;
  counts: Record<MigrationStatus, number>;
  entries: ManifestEntry[];
}
