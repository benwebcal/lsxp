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
