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
