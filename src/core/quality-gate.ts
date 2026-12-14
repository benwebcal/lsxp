/**
 * Formatting checker for the CI quality gate.
 *
 * Enforces deterministic whitespace rules (LF newlines, final newline, no
 * trailing whitespace, no tabs) across source, config and script files without
 * rewriting anything. Manifest data files are intentionally excluded because
 * they are generated artifacts.
 */

import { readdir, readFile } from 'node:fs/promises';
import { join, posix } from 'node:path';

export interface FormatConfig {
  extensions: string[];
  directories: string[];
  exclude: string[];
  requireFinalNewline: boolean;
  forbidTrailingWhitespace: boolean;
  tabWidth: number;
}

export interface FormatViolation {
  path: string;
  line: number;
  rule: 'crlf' | 'final-newline' | 'trailing-whitespace' | 'tab-indent';
  message: string;
}

export interface FormatCheckResult {
  checked: number;
  violations: FormatViolation[];
}

/** Validate an untrusted format configuration object. */
export function validateFormatConfig(value: unknown): FormatConfig {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Format config must be an object');
  }
  const raw = value as Partial<FormatConfig>;
  if (!Array.isArray(raw.extensions) || raw.extensions.length === 0 ||
      raw.extensions.some((ext) => typeof ext !== 'string' || !ext.startsWith('.'))) {
    throw new Error('Format config extensions must be dot-prefixed strings');
  }
  if (!Array.isArray(raw.directories) || raw.directories.length === 0 ||
      raw.directories.some((dir) => typeof dir !== 'string' || !dir)) {
    throw new Error('Format config directories must be non-empty strings');
  }
  if (!Array.isArray(raw.exclude) || raw.exclude.some((item) => typeof item !== 'string')) {
    throw new Error('Format config exclude must be a string array');
  }
  if (typeof raw.requireFinalNewline !== 'boolean' || typeof raw.forbidTrailingWhitespace !== 'boolean') {
    throw new Error('Format config boolean flags are required');
  }
  if (!Number.isInteger(raw.tabWidth) || (raw.tabWidth as number) < 1 || (raw.tabWidth as number) > 8) {
    throw new Error('Format config tabWidth must be an integer between 1 and 8');
  }
  return { ...raw } as FormatConfig;
}
