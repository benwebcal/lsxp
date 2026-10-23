/**
 * Single source of truth for legacy filename cleaning, metadata parsing,
 * stable document IDs and canonical filename construction.
 *
 * Legacy naming occurs in threeObserved shapes:
 *   1. `{2026<column>：<topic>-<source>.md`  (explicit column + source)
 *   2. `{2026<column><topic>-<source>.md`    (colon omitted, column glued to topic)
 *   3. `{2026<topic>-<source>.md`            (no recognizable column)
 * All three start with a stray `{`, and some carry a stray `[` before the source hyphen.
 */

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import {
  DEFAULT_NAMING_RULES,
  validateNamingRules,
  type CanonicalNameResult,
  type DocumentMetadata,
  type NamingRulesConfig,
} from './metadata-schema.ts';

const DEFAULT_CONFIG_PATH = resolve(dirname(fileURLToPath(import.meta.url)), '../../config/naming-rules.json');

let cachedRules: NamingRulesConfig | null = null;

/** Load and validate the shared naming rules from config/naming-rules.json. */
export function loadNamingRules(configPath = DEFAULT_CONFIG_PATH): NamingRulesConfig {
  if (configPath === DEFAULT_CONFIG_PATH && cachedRules) return cachedRules;
  const parsed = validateNamingRules(JSON.parse(readFileSync(configPath, 'utf8')) as unknown);
  if (configPath === DEFAULT_CONFIG_PATH) cachedRules = parsed;
  return parsed;
}

/** Override the cached rules (useful for tests or alternative rule files). */
export function setNamingRules(rules: NamingRulesConfig | null): void {
  cachedRules = rules ? validateNamingRules(rules) : null;
}

/** Ensure input is a string filesystem-safe error rather than a TypeError. */
function assertName(input: unknown): string {
  if (typeof input !== 'string') {
    throw new TypeError('Document filename must be a string');
  }
  return input;
}

/** Remove unsafe characters, stray brackets and redundant whitespace from a label. */
export function sanitizeLabel(value: string, rules: NamingRulesConfig = loadNamingRules()): string {
  const brackets = new Set(rules.cleanup.bracketCharacters.split(''));
  let cleaned = '';
  let previousWasSpace = false;
  for (const char of value.replace(new RegExp(rules.cleanup.controlCharacters, 'g'), ' ')) {
    if (brackets.has(char)) {
      cleaned += ' ';
      previousWasSpace = true;
      continue;
    }
    const isSpace = /\s/.test(char);
    if (isSpace && previousWasSpace) continue;
    cleaned += char;
    previousWasSpace = isSpace;
  }
  return cleaned.replace(new RegExp(rules.cleanup.trailingPunctuation), '').trim();
}

/** Compute a deterministic hex fingerprint of a string. */
export function fingerprint(input: string, length = 8): string {
  if (!Number.isInteger(length) || length < 1 || length > 64) {
    throw new RangeError('Fingerprint length must be an integer between 1 and 64');
  }
  return createHash('sha256').update(input, 'utf8').digest('hex').slice(0, length);
}

/** Compute the stable document ID for a legacy filename. */
export function documentId(originalName: string, rules: NamingRulesConfig = loadNamingRules()): string {
  return fingerprint(assertName(originalName), rules.canonical.idLength);
}

/** Extract portable lowercase ASCII tokens for a canonical slug. */
export function slugifyFilename(originalName: string, rules: NamingRulesConfig = loadNamingRules()): string {
  const name = assertName(originalName).replace(/\.md$/i, '');
  const tokens = (name.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((token) => !/^\d{4}$/.test(token));
  const joined = tokens.join('-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  return joined.slice(0, rules.canonical.slugMaxLength).replace(/-$/g, '') || rules.canonical.slugFallback;
}

/** Ordered column prefixes, longest first, for unambiguous prefix inference. */
function sortedKnownColumns(rules: NamingRulesConfig): string[] {
  return [...rules.column.knownPrefixes].sort((a, b) => b.length - a.length || a.localeCompare(b));
}

/** Split a descriptive filename into topic and source segments. */
function splitTopicAndSource(
  descriptive: string,
  rules: NamingRulesConfig,
): { topic: string; source: string | null } {
  const separators = [rules.separators.source, ...rules.separators.alternateSource].filter(Boolean);
  let splitIndex = -1;
  let usedLength = 0;
  for (const separator of separators) {
    const index = descriptive.lastIndexOf(separator);
    if (index > 0 && (splitIndex === -1 || index > splitIndex || (index === splitIndex && separator.length > usedLength))) {
      splitIndex = index;
      usedLength = separator.length;
    }
  }
  if (splitIndex <= 0) {
    return { topic: sanitizeLabel(descriptive, rules), source: null };
  }
  const topic = sanitizeLabel(descriptive.slice(0, splitIndex), rules);
  const source = sanitizeLabel(descriptive.slice(splitIndex + usedLength), rules);
  if (!topic || !source || source.length < rules.source.minLength || source.length > rules.source.maxLength) {
    return { topic: sanitizeLabel(descriptive, rules), source: null };
  }
  return { topic, source };
}

/**
 * Normalize a legacy filename into structured metadata with a stable ID.
 * Never throws for bad strings; records non-fatal warnings instead.
 */
export function parseDocumentName(
  originalName: string,
  rules: NamingRulesConfig = loadNamingRules(),
): DocumentMetadata {
  const name = assertName(originalName);
  const warnings: string[] = [];
  const base = name.replace(/\.md$/i, '');

  // 1. Extract the year prefix before stripping the stray leading `{`,
  //    because the configured prefixPattern anchors on `{`.
  const initialYearMatch = new RegExp(rules.year.prefixPattern).exec(base);
  let remainder = rules.cleanup.stripLeadingBraces ? base.replace(/^\{+/, '') : base;
  if (remainder !== base) warnings.push('stripped-leading-brace');
  const yearMatch = initialYearMatch ?? new RegExp(rules.year.prefixPattern).exec(remainder);
  const year = yearMatch?.[1] ?? 'unknown';
  if (year === 'unknown') warnings.push('missing-year');
  if (yearMatch) remainder = remainder.slice(yearMatch[0].replace(/^\{+/, '').length);

  // 2. Detect the explicit column separator (Chinese or ASCII colon).
  const separators = rules.separators.column;
  let colonIndex = -1;
  let colonLength = 0;
  for (const separator of separators) {
    const index = remainder.indexOf(separator);
    if (index >= 0 && (colonIndex === -1 || index < colonIndex || (index === colonIndex && separator.length > colonLength))) {
      colonIndex = index;
      colonLength = separator.length;
    }
  }

  let column: string | null = null;
  let columnSource: DocumentMetadata['columnSource'] = 'none';
  let descriptive: string;

  if (colonIndex >= 0) {
    const candidate = sanitizeLabel(remainder.slice(0, colonIndex), rules);
    if (candidate.length >= rules.column.minLength && candidate.length <= rules.column.maxLength) {
      column = candidate;
      columnSource = 'explicit';
    } else {
      warnings.push('invalid-column');
    }
    descriptive = remainder.slice(colonIndex + colonLength);
  } else {
    descriptive = remainder;
  }

  // 3. Infer a glued column prefix when no colon was present.
  if (column === null && rules.column.inferFromPrefix) {
    const bracketPattern = new RegExp(`[${rules.cleanup.bracketCharacters.replace(/[\\\]^-]/g, '\\  // 3. Infer a glued column prefix when no colon was present.
  if (column === null && rules.column.inferFromPrefix) {
    const cleanedDescriptive = descriptive.replace(new RegExp(rules.cleanup.bracketCharacters.split('').map((c) => `\\${c}`).join('|'), 'g'), '');
    const match = sortedKnownColumns(rules).find((prefix) => cleanedDescriptive.startsWith(prefix));
    if (match) {
      const tail = cleanedDescriptive.slice(match.length);
      // Require a non-empty tail after the column prefix to avoid false positives.
      if (tail.length > 0 && tail.length >= rules.column.minLength) {
        column = match;
        columnSource = 'inferred';
        descriptive = remainder.slice(descriptive.indexOf(match) + match.length);
      }
    }
  }')}]`, 'g');
    const cleanedDescriptive = descriptive.replace(bracketPattern, '');
    const match = sortedKnownColumns(rules).find((prefix) => cleanedDescriptive.startsWith(prefix));
    if (match) {
      const tail = cleanedDescriptive.slice(match.length);
      // Require a non-empty tail after the column prefix to avoid false positives.
      if (tail.length >= rules.column.minLength) {
        column = match;
        columnSource = 'inferred';
        descriptive = cleanedDescriptive.slice(match.length);
      }
    }
  }

  // 4. Split topic/source, then compose the human-readable title.
  const { topic: rawTopic, source } = splitTopicAndSource(descriptive, rules);
  const topic = rawTopic.slice(0, rules.topic.maxLength).trim();
  if (rawTopic.length > rules.topic.maxLength) warnings.push('topic-truncated');
  const title = [topic, source].filter(Boolean).join('-') || sanitizeLabel(base, rules) || 'Untitled';

  const cleanName = sanitizeLabel(base, rules).replace(/\.md$/i, '') + rules.extension;
  if (base.startsWith('{')) warnings.push('legacy-wrapper');
  if (/[\[\]]/.test(base)) warnings.push('stray-bracket');
  if (title === 'Untitled') warnings.push('empty-title');

  return {
    id: documentId(name, rules),
    originalName: name,
    cleanName,
    year,
    column,
    columnSource,
    topic,
    source,
    title,
    slug: slugifyFilename(name, rules),
    hasExplicitColumn: columnSource === 'explicit',
    warnings: [...new Set(warnings)],
  };
}

/**
 * Build a stable, collision-free canonical filename.
 * The same originalName always yields the same `<year>-<slug>-<id>.md` unless a
 * collision occurs within the supplied `reserved` set.
 */
export function canonicalFilename(
  originalName: string,
  reserved: Set<string> = new Set(),
  rules: NamingRulesConfig = loadNamingRules(),
): CanonicalNameResult {
  const metadata = parseDocumentName(originalName, rules);
  const year = new RegExp(rules.year.pattern).test(metadata.year) ? metadata.year : 'undated';
  const id = metadata.id;
  let candidate = `${year}-${metadata.slug}-${id}${rules.extension}`;
  let collided = false;
  let suffix = rules.canonical.collisionSuffixStart;
  while (reserved.has(candidate)) {
    collided = true;
    candidate = `${year}-${metadata.slug}-${id}-${suffix}${rules.extension}`;
    suffix += 1;
  }
  reserved.add(candidate);
  return { name: candidate, id, collided };
}

/** Convenience wrapper returning only the canonical filename string. */
export function canonicalFilenameString(
  originalName: string,
  reserved: Set<string> = new Set(),
  rules: NamingRulesConfig = loadNamingRules(),
): string {
  return canonicalFilename(originalName, reserved, rules).name;
}

export { DEFAULT_NAMING_RULES, validateNamingRules };
export type { CanonicalNameResult, DocumentMetadata, NamingRulesConfig };
