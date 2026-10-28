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
