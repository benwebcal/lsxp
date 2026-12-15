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

/** True when a POSIX relative path is excluded by a directory or exact-file prefix. */
export function isExcluded(posixPath: string, exclude: string[]): boolean {
  return exclude.some((pattern) => {
    const normalized = pattern.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '');
    return posixPath === normalized || posixPath.startsWith(`${normalized}/`);
  });
}

/** Collect candidate files from configured directories in deterministic order. */
export async function collectFormatFiles(rootDir: string, config: FormatConfig): Promise<string[]> {
  const extensions = new Set(config.extensions.map((ext) => ext.toLowerCase()));
  const files: string[] = [];

  async function walk(relativeDir: string): Promise<void> {
    let children;
    try {
      children = await readdir(join(rootDir, relativeDir), { withFileTypes: true });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
      throw error;
    }
    children.sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN'));
    for (const child of children) {
      const relativePath = posix.join(relativeDir, child.name);
      if (isExcluded(relativePath, config.exclude)) continue;
      if (child.isDirectory()) {
        if (child.name.startsWith('.')) continue;
        await walk(relativePath);
      } else if (child.isFile() && extensions.has(posix.extname(child.name).toLowerCase())) {
        files.push(relativePath);
      }
    }
  }

  for (const dir of [...config.directories].sort()) {
    await walk(dir.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, ''));
  }
  return [...new Set(files)].sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'));
}
