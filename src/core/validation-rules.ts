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

/** Validate an untrusted rules object, filling optional/default fields. */
export function validateValidationRules(value: unknown): ValidationRulesConfig {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError('Validation rules must be an object');
  }
  const raw = value as Partial<ValidationRulesConfig>;
  if (raw.schemaVersion !== 1) {
    throw new Error(`Unsupported validation rules schemaVersion: ${String(raw.schemaVersion)}`);
  }
  if (!raw.encoding || raw.encoding.expectedEncoding !== 'utf-8') {
    throw new Error('Validation rules require utf-8 encoding');
  }
  if (raw.encoding.newline !== 'lf' && raw.encoding.newline !== 'crlf') {
    throw new Error('Validation rules newline must be lf or crlf');
  }
  if (!raw.frontMatter || !Array.isArray(raw.frontMatter.requiredKeys) || !Array.isArray(raw.frontMatter.allowedKeys)) {
    throw new Error('Validation rules frontMatter key lists are required');
  }
  if (typeof raw.frontMatter.sha256Pattern !== 'string') {
    throw new Error('Validation rules frontMatter sha256Pattern is required');
  }
  new RegExp(raw.frontMatter.sha256Pattern);
  if (!raw.content || !Number.isInteger(raw.content.duplicateMinLength) || raw.content.duplicateMinLength < 1) {
    throw new Error('Validation rules content.duplicateMinLength must be a positive integer');
  }
  if (!Number.isInteger(raw.content.maxIssuesPerDocument) || raw.content.maxIssuesPerDocument < 1) {
    throw new Error('Validation rules content.maxIssuesPerDocument must be a positive integer');
  }
  return {
    description: raw.description,
    encoding: { ...DEFAULT_VALIDATION_RULES.encoding, ...raw.encoding },
    frontMatter: { ...DEFAULT_VALIDATION_RULES.frontMatter, ...raw.frontMatter },
    content: { ...DEFAULT_VALIDATION_RULES.content, ...raw.content },
  };
}
