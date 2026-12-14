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

