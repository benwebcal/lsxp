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
