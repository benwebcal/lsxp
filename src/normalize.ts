import { createHash } from 'node:crypto';
import type { ParsedDocumentName } from './types.ts';

const YEAR_PREFIX = /^\{(\d{4})/;
const FILENAME_EXT = /\.md$/i;
const SAFE_ASCII_TOKEN = /[a-z0-9]+/g;

/** Remove filesystem-unsafe characters and control characters from any label. */
export function sanitizeLabel(value: string): string {
  return value
    .replace(/[\u0000-\u001f\u007f<>:"\\|?*]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Compute a deterministic 8-character hex fingerprint of a filename. */
export function fingerprint(input: string, length = 8): string {
  return createHash('sha256').update(input, 'utf8').digest('hex').slice(0, length);
}

/** Extract portable ASCII tokens from a filename for canonical slug generation. */
export function slugifyFilename(originalName: string): string {
  const withoutExt = originalName.replace(FILENAME_EXT, '');
  const tokens = (withoutExt.toLowerCase().match(SAFE_ASCII_TOKEN) ?? []).filter(
    (token) => !/^\d{4}$/.test(token) || token !== '2026',
  );
  const joined = tokens.join('-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  return joined.slice(0, 48).replace(/-$/g, '') || 'doc';
}

/**
 * Parse a legacy `{2026<column>：<topic>-<source>.md` filename into structured
 * metadata. Tolerates files without the leading brace, colon, or source suffix.
 */
export function parseDocumentName(originalName: string): ParsedDocumentName {
  const base = originalName.replace(FILENAME_EXT, '');
  const yearMatch = YEAR_PREFIX.exec(base);
  const year = yearMatch ? yearMatch[1] : 'unknown';
  const body = yearMatch ? base.slice(yearMatch[0].length).replace(/^：/, '').replace(/^:/, '') : base;

  const colonIndex = body.search(/[：:]/);
  const column = colonIndex > 0 ? sanitizeLabel(body.slice(0, colonIndex)) : null;
  const descriptive = sanitizeLabel(colonIndex > 0 ? body.slice(colonIndex + 1) : body);

  const lastHyphen = descriptive.lastIndexOf('-');
  const source = lastHyphen > 0 ? sanitizeLabel(descriptive.slice(lastHyphen + 1)) : null;
  const topic = sanitizeLabel(lastHyphen > 0 ? descriptive.slice(0, lastHyphen) : descriptive);
  const title = descriptive || sanitizeLabel(base) || 'Untitled';

  return {
    originalName,
    year,
    column,
    topic,
    source,
    title,
    slug: slugifyFilename(originalName),
  };
}

/** Build a unique, portable canonical filename for a legacy document. */
export function canonicalFilename(originalName: string, reserved: Set<string> = new Set()): string {
  const parsed = parseDocumentName(originalName);
  const year = /^\d{4}$/.test(parsed.year) ? parsed.year : 'undated';
  const hash = fingerprint(originalName);
  let candidate = `${year}-${parsed.slug}-${hash}.md`;
  let suffix = 2;
  while (reserved.has(candidate)) {
    candidate = `${year}-${parsed.slug}-${hash}-${suffix}.md`;
    suffix += 1;
  }
  reserved.add(candidate);
  return candidate;
}
