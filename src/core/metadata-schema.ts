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

export const DEFAULT_NAMING_RULES: NamingRulesConfig = {
  schemaVersion: 1,
  extension: '.md',
  year: { default: '2026', pattern: '^\\d{4}$', prefixPattern: '^\\{(\\d{4})' },
  cleanup: {
    stripLeadingBraces: true,
    stripStrayBrackets: true,
    bracketCharacters: '{}[]',
    controlCharacters: '[\\u0000-\\u001f\\u007f<>:"\\\\|?*]',
    trailingPunctuation: '[-_\\s\\[\\]{}()（）]+$',
    collapseWhitespace: true,
  },
  separators: { column: ['：', ':'], source: '-', alternateSource: ['—', '–', '_'] },
  column: { minLength: 2, maxLength: 12, inferFromPrefix: true, knownPrefixes: [] },
  source: { maxLength: 32, minLength: 2 },
  topic: { maxLength: 120 },
  canonical: {
    idAlgorithm: 'sha256',
    idLength: 12,
    slugMaxLength: 48,
    slugFallback: 'doc',
    filenamePattern: '{year}-{slug}-{id}.md',
    collisionSuffixStart: 2,
  },
};

/** Validate an untrusted rules object and fill any missing optional fields. */
export function validateNamingRules(value: unknown): NamingRulesConfig {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError('Naming rules must be an object');
  }
  const raw = value as Partial<NamingRulesConfig>;
  if (raw.schemaVersion !== 1) {
    throw new Error(`Unsupported naming rules schemaVersion: ${String(raw.schemaVersion)}`);
  }
  if (typeof raw.extension !== 'string' || !raw.extension.startsWith('.')) {
    throw new Error('Naming rules extension must start with a dot');
  }
  if (!raw.year || typeof raw.year.prefixPattern !== 'string' || typeof raw.year.pattern !== 'string') {
    throw new Error('Naming rules year patterns are required');
  }
  if (!raw.cleanup || typeof raw.cleanup.controlCharacters !== 'string') {
    throw new Error('Naming rules cleanup rules are required');
  }
  if (!raw.separators || !Array.isArray(raw.separators.column) || raw.separators.column.length === 0) {
    throw new Error('Naming rules column separators are required');
  }
  if (!raw.canonical || raw.canonical.idAlgorithm !== 'sha256' || !Number.isInteger(raw.canonical.idLength)) {
    throw new Error('Naming rules canonical id configuration is invalid');
  }
  if (!raw.column || !Array.isArray(raw.column.knownPrefixes)) {
    throw new Error('Naming rules known column prefixes are required');
  }
  // Compile regexes eagerly so a malformed config fails fast.
  for (const pattern of [raw.year.prefixPattern, raw.year.pattern, raw.cleanup.controlCharacters, raw.cleanup.trailingPunctuation]) {
    if (pattern) new RegExp(pattern);
  }

  return {
    description: raw.description,
    ...raw,
    extension: raw.extension,
    cleanup: { ...DEFAULT_NAMING_RULES.cleanup, ...raw.cleanup },
    separators: { ...DEFAULT_NAMING_RULES.separators, ...raw.separators },
    column: { ...DEFAULT_NAMING_RULES.column, ...raw.column },
    source: { ...DEFAULT_NAMING_RULES.source, ...raw.source },
    topic: { ...DEFAULT_NAMING_RULES.topic, ...raw.topic },
    canonical: { ...DEFAULT_NAMING_RULES.canonical, ...raw.canonical },
    year: { ...DEFAULT_NAMING_RULES.year, ...raw.year },
  } as NamingRulesConfig;
}

/** Metadata catalog describing the on-disk manifest and document ID contract. */
export const METADATA_SCHEMA_VERSION = 1 as const;
export const DOCUMENT_ID_LENGTH = 12;
