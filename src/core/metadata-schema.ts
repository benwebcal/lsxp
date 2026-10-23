/**
 * Typed metadata schema for legacy document filenames and stable document IDs.
 * All rules live in `config/naming-rules.json`; this module validates and exposes them.
 */

export interface NamingRulesConfig {
  schemaVersion: number;
  description?: string;
  extension: string;
  year: {
    default: string;
    pattern: string;
    prefixPattern: string;
  };
  cleanup: {
    stripLeadingBraces: boolean;
    stripStrayBrackets: boolean;
    bracketCharacters: string;
    controlCharacters: string;
    trailingPunctuation: string;
    collapseWhitespace: boolean;
  };
  separators: {
    column: string[];
    source: string;
    alternateSource: string[];
  };
  column: {
    minLength: number;
    maxLength: number;
    inferFromPrefix: boolean;
    knownPrefixes: string[];
  };
  source: {
    maxLength: number;
    minLength: number;
  };
  topic: {
    maxLength: number;
  };
  canonical: {
    idAlgorithm: 'sha256';
    idLength: number;
    slugMaxLength: number;
    slugFallback: string;
    filenamePattern: string;
    collisionSuffixStart: number;
  };
}

export interface DocumentMetadata {
  /** Stable, collision-resistant document ID derived from originalName. */
  id: string;
  /** Original filename including `.md` extension. */
  originalName: string;
  /** Cleaned filename with leading stray brace and stray brackets removed. */
  cleanName: string;
  /** Four-digit year, or 'unknown' when the legacy name has no year prefix. */
  year: string;
  /** Editorial column label, inferred from the colon prefix or a known prefix. */
  column: string | null;
  /** How the column was determined. */
  columnSource: 'explicit' | 'inferred' | 'none';
  /** Descriptive topic segment (title without the source suffix). */
  topic: string;
  /** Trailing publication/source segment after the final separator. */
  source: string | null;
  /** Full human-readable title reconstructed from topic and source. */
  title: string;
  /** Lowercase ASCII slug used in canonical filenames. */
  slug: string;
  /** True when the cleaned filename matches the canonical naming convention. */
  hasExplicitColumn: boolean;
  /** Non-fatal normalization warnings (e.g. trimmed stray bracket, unknown year). */
  warnings: string[];
}

export interface CanonicalNameResult {
  /** Stable canonical filename for this originalName. */
  name: string;
  /** Stable document ID embedded in the filename. */
  id: string;
  /** True when a collision suffix was appended. */
  collided: boolean;
}

