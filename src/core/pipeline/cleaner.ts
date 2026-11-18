/** Non-destructive content cleaning, encoding inspection and issue detection. */

import { inspectEncoding, normalizeText, type ValidationRulesConfig } from '../encoding.ts';
import { loadValidationRules } from '../encoding.ts';
import { sha256Text } from './fs.ts';
import type { CleanedDocument, ContentIssue } from './types.ts';

const NOTE_SECTION_MARKERS = [
  'AI Builders Digest',
  '热点新闻导读',
  '原标题：',
  '导师计划',
  '胜率98%',
  '首存返利',
  '代理返佣',
  '微聊好友',
];

const OBSCURED_URL_PATTERN = /(?:https?:\/\/)?[a-z0-9][a-z0-9.\-]*[a-z]\s*(?:\.|\u0333|\u0332|\u0335|\u0334)/i;
const FULLWIDTH_DOMAIN_PATTERN = /[ａ-ｚＡ-Ｚ０-９].*[。．][ｃＣ][ｃＣ]/i;

export interface CleanResult {
  cleaned: CleanedDocument;
  /** Body with non-content boilerplate stripped (used for indexing/snippets only). */
  editorialBody: string;
}

/** Split normalized text into lines, dropping a trailing empty line. */
export function splitLines(text: string): string[] {
  const lines = text.split('\n');
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

/** Extract a short, single-line plain-text snippet from Markdown body text. */
export function extractSnippet(body: string, maxLength = 160): string {
  const cleaned = body
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#>*_`~|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.length > maxLength ? `${cleaned.slice(0, maxLength).trimEnd()}…` : cleaned;
}

/**
 * Inspect and normalize a raw Markdown document without modifying source bytes.
 * Issues are advisory findings for maintainers; they never block the pipeline.
 */
export function cleanDocument(
  relativePath: string,
  originalName: string,
  bytes: Buffer,
  options: { rules?: ValidationRulesConfig } = {},
): CleanResult {
  const rules = options.rules ?? loadValidationRules();
  const inspection = inspectEncoding(bytes, rules);
  const normalizedText = normalizeText(inspection.normalized, rules);
  const lines = splitLines(normalizedText);
  const issues: ContentIssue[] = [];
  const warnings: string[] = [];

  const push = (code: string, severity: ContentIssue['severity'], message: string, hint?: string, line?: number): void => {
    if (issues.length >= rules.content.maxIssuesPerDocument) return;
    issues.push({ code, severity, message, path: relativePath, ...(line ? { line } : {}), ...(hint ? { hint } : {}) });
  };

  if (inspection.hasBom) {
    warnings.push('bom-stripped');
    push('E_ENCODING_BOM', 'warning', 'UTF-8 BOM present in raw document', 'Strip BOM when preparing canonical output.');
  }
  if (inspection.mixedNewlines) {
    warnings.push('newlines-normalized');
    push('E_NEWLINE_MIXED', 'warning', 'Non-LF newline sequences present in raw document', 'Normalize line endings to LF.');
  }
  if (!inspection.validUtf8) {
    push('E_ENCODING_INVALID', 'error', 'Document contains invalid UTF-8 bytes or U+FFFD replacement characters', 'Repair the source encoding manually.');
  }

  const nonEmptyLines = lines.filter((line) => line.trim().length > 0);
  if (nonEmptyLines.length < rules.content.minBodyCharacters) {
    push('E_BODY_EMPTY', 'error', 'Document body has no usable text', 'Restore or remove the document.');
  }

  const seen = new Map<string, number>();
  const duplicateThreshold = rules.content.duplicateMinLength;
  let duplicateReports = 0;
  let noteStartLine: number | null = null;
  let markerHits = 0;

  for (const [index, line] of lines.entries()) {
    const lineNumber = index + 1;
    const trimmed = line.trim();
    if (trimmed.length >= duplicateThreshold) {
      const key = trimmed.toLowerCase();
      const firstLine = seen.get(key);
      if (firstLine === undefined) {
        seen.set(key, lineNumber);
      } else if (duplicateReports < rules.content.duplicateMaxReportsPerDocument) {
        duplicateReports += 1;
        push(
          'E_DUPLICATE_LINE',
          'warning',
          `Duplicate line repeated from line ${firstLine} (${trimmed.length} chars)`,
          'Review repeated promotional or boilerplate paragraphs.',
          lineNumber,
        );
      }
    }

    if (NOTE_SECTION_MARKERS.some((marker) => trimmed.includes(marker))) {
      markerHits += 1;
      if (noteStartLine === null && trimmed.includes('AI Builders Digest')) noteStartLine = lineNumber;
    }

    if (trimmed.length > rules.content.maxLinkLength) {
      push(
        'E_LINK_TOO_LONG',
        'warning',
        `Line ${lineNumber} exceeds max link length (${trimmed.length} > ${rules.content.maxLinkLength})`,
        'Check for obfuscated or embedded URLs.',
        lineNumber,
      );
    }

    const linkMatches = trimmed.match(/https?:\/\/[^\s)>\]"']+/g) ?? [];
    for (const link of linkMatches.slice(0, 5)) {
      try {
        const protocol = new URL(link).protocol;
        if (!rules.content.allowedLinkProtocols.includes(protocol)) {
          push('E_LINK_PROTOCOL', 'warning', `Disallowed link protocol: ${protocol}`, undefined, lineNumber);
        }
      } catch {
        push('E_LINK_MALFORMED', 'warning', 'Malformed HTTP URL in document', undefined, lineNumber);
      }
    }

    if ((OBSCURED_URL_PATTERN.test(trimmed) || FULLWIDTH_DOMAIN_PATTERN.test(trimmed)) && trimmed.length > 24) {
      push(
        'E_OBSCURED_URL',
        'warning',
        'Line contains obfuscated or fullwidth domain characters',
        'Normalize or remove suspicious promotional URLs manually.',
        lineNumber,
      );
    }
  }

  if (markerHits >= 3) {
    push(
      'E_BOILERPLATE',
      'warning',
      `Document contains ${markerHits} boilerplate/promotional markers`,
      'Review promotional injection sections before publishing.',
      noteStartLine ?? undefined,
    );
  }

  const editorialBody = noteStartLine !== null
    ? lines.slice(0, noteStartLine - 1).join('\n').trim()
    : nonEmptyLines.join('\n');

  return {
    editorialBody,
    cleaned: {
      relativePath,
      originalName,
      normalizedText,
      normalizedSha256: sha256Text(normalizedText),
      rawSha256: sha256Text(bytes.toString('utf8')),
      bytes: bytes.byteLength,
      lines: lines.length,
      encoding: {
        hasBom: inspection.hasBom,
        hasCrlf: inspection.hasCrlf,
        hasCr: inspection.hasCr,
        validUtf8: inspection.validUtf8,
        mixedNewlines: inspection.mixedNewlines,
        hasReplacementChar: inspection.hasReplacementChar,
      },
      issues,
      warnings,
    },
  };
}
