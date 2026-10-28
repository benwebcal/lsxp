/** Typed configuration schema for the Markdown validation pipeline. */

export interface ValidationRulesConfig {
  schemaVersion: number;
  description?: string;
  encoding: {
    expectedEncoding: 'utf-8';
    stripBom: boolean;
    newline: 'lf' | 'crlf';
    replacementCharacter: string;
  };
  frontMatter: {
    required: boolean;
    delimiter: string;
    requiredKeys: string[];
    allowedKeys: string[];
    sha256Pattern: string;
    statusValues: string[];
  };
  content: {
    minBodyCharacters: number;
    duplicateMinLength: number;
    duplicateMaxReportsPerDocument: number;
    maxIssuesPerDocument: number;
    allowedLinkProtocols: string[];
    maxLinkLength: number;
  };
}

export const DEFAULT_VALIDATION_RULES: ValidationRulesConfig = {
  schemaVersion: 1,
  encoding: { expectedEncoding: 'utf-8', stripBom: true, newline: 'lf', replacementCharacter: '�' },
  frontMatter: {
    required: true,
    delimiter: '---',
    requiredKeys: ['original_name', 'sha256', 'status'],
    allowedKeys: [
      'schema_version',
      'original_name',
      'canonical_name',
      'title',
      'year',
      'column',
      'source',
      'slug',
      'sha256',
      'status',
      'updated_at',
    ],
    sha256Pattern: '^[a-f0-9]{64}$',
    statusValues: ['pending', 'archived', 'canonicalized', 'verified', 'failed'],
  },
  content: {
    minBodyCharacters: 1,
    duplicateMinLength: 40,
    duplicateMaxReportsPerDocument: 5,
    maxIssuesPerDocument: 200,
    allowedLinkProtocols: ['http:', 'https:', 'mailto:'],
    maxLinkLength: 2048,
  },
};
