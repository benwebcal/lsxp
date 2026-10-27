/**
 * UTF-8/BOM decoding and deterministic newline normalization.
 *
 * Legacy archives are stored verbatim (read-only), so all normalization here is
 * non-destructive and reported rather than silently rewriting source bytes.
 */

import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:url';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { validateValidationRules, type ValidationRulesConfig } from './validation-rules.ts';

const DEFAULT_CONFIG_PATH = resolve(dirname(fileURLToPath(import.meta.url)), '../../config/validation-rules.json');

let cachedRules: ValidationRulesConfig | null = null;

/** Load and validate the shared validation rules from config/validation-rules.json. */
export function loadValidationRules(configPath = DEFAULT_CONFIG_PATH): ValidationRulesConfig {
  if (configPath === DEFAULT_CONFIG_PATH && cachedRules) return cachedRules;
  const rules = validateValidationRules(JSON.parse(readFileSync(configPath, 'utf8')) as unknown);
  if (configPath === DEFAULT_CONFIG_PATH) cachedRules = rules;
  return rules;
}

/** Override the cached validation rules (useful for tests). */
export function setValidationRules(rules: ValidationRulesConfig | null): void {
  cachedRules = rules ? validateValidationRules(rules) : null;
}

export interface EncodingInspection {
  /** UTF-8 decoded text with BOM and mixed newlines preserved. */
  text: string;
  /** Normalized text (BOM stripped, CRLF/CR converted to LF). */
  normalized: string;
  /** True when the raw bytes begin with a UTF-8 BOM. */
  hasBom: boolean;
  /** True when bytes contain CRLF sequences. */
  hasCrlf: boolean;
  /** True when bytes contain lone CR (classic Mac) line endings. */
  hasCr: boolean;
  /** True when input is valid UTF-8 (no replacement characters introduced). */
  validUtf8: boolean;
  /** True when CRLF or lone CR line endings are present. */
  mixedNewlines: boolean;
  /** True when the decoded text contains U+FFFD replacement characters. */
  hasReplacementChar: boolean;
}

/** Inspect raw bytes for UTF-8 validity, BOM, and newline conventions. */
export function inspectEncoding(bytes: Buffer, rules: ValidationRulesConfig = loadValidationRules()): EncodingInspection {
  if (!Buffer.isBuffer(bytes)) throw new TypeError('Expected a Buffer for encoding inspection');
  const hasBom = bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
  const hasCrlf = bytes.includes(Buffer.from('\r\n'));
  const hasCrOnly = /[^\r]\r(?!\n)|^\r(?!\n)/.test(bytes.toString('latin1'));

  // TextDecoder('utf-8', { fatal: true }) detects malformed byte sequences.
  let validUtf8 = true;
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    validUtf8 = false;
    text = bytes.toString('utf8');
  }
  const hasReplacementChar = text.includes(rules.encoding.replacementCharacter);
  if (hasReplacementChar) validUtf8 = false;
  const body = hasBom ? text.slice(1) : text;
  const normalized = normalizeNewlines(body, rules);
  return {
    text,
    normalized,
    hasBom,
    hasCrlf,
    hasCr: hasCrOnly,
    validUtf8,
    mixedNewlines: hasCrlf || hasCrOnly,
    hasReplacementChar,
  };
}

/** Strip a leading UTF-8 BOM and normalize CRLF/CR to LF. */
export function normalizeText(input: string, rules: ValidationRulesConfig = loadValidationRules()): string {
  if (typeof input !== 'string') throw new TypeError('Expected a string for text normalization');
  const withoutBom = rules.encoding.stripBom && input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  return normalizeNewlines(withoutBom, rules);
}

/** Convert all newline conventions to the configured target newline. */
export function normalizeNewlines(input: string, rules: ValidationRulesConfig = loadValidationRules()): string {
  const target = rules.encoding.newline === 'crlf' ? '\r\n' : '\n';
  return input.replace(/\r\n|\r/g, target);
}

/** Read a Markdown file and return its encoding inspection without modifying it. */
export async function readDocumentBytes(path: string, rules: ValidationRulesConfig = loadValidationRules()): Promise<EncodingInspection> {
  return inspectEncoding(await readFile(path), rules);
}
