/**
 * Boundary validators for the content archive pipeline.
 *
 * All validators return structured PipelineError objects instead of throwing
 * plain strings, so callers can aggregate errors across a batch and map them
 * to stable exit codes.
 */

import { basename, posix } from 'node:path';
import { loadErrorPolicy, PipelineError, type ErrorContext, type ErrorPolicy } from './errors.ts';
import { parseDocumentName, type DocumentMetadata } from './filename-normalizer.ts';

export interface NameValidationResult {
  /** Null when validation failed. */
  metadata: DocumentMetadata | null;
  /** All boundary errors found for this filename (may be more than one). */
  errors: PipelineError[];
}

/** True when the filename contains path separators or NUL bytes. */
function hasPathSeparators(name: string): boolean {
  return /[\\/\u0000]/.test(name);
}

/** True when the label contains filesystem-unsafe or control characters. */
function hasUnsafeCharacters(value: string): boolean {
  return /[\u0000-\u001f\u007f<>:"\\|?*]/.test(value);
}

/**
 * Validate a single legacy document filename against the policy limits.
 * Checks extension, length, path traversal, year, column, source, and topic.
 */
export function validateDocumentName(
  originalName: string,
  options: { index?: number; policy?: ErrorPolicy } = {},
): NameValidationResult {
  const policy = options.policy ?? loadErrorPolicy();
  const limits = policy.limits;
  const context: ErrorContext = { originalName, ...(options.index === undefined ? {} : { index: options.index }) };
  const errors: PipelineError[] = [];

  if (typeof originalName !== 'string' || originalName.length === 0) {
    return {
      metadata: null,
      errors: [new PipelineError('E_INVALID_FILENAME', 'Document filename must be a non-empty string', context, policy)],
    };
  }

  const lower = originalName.toLowerCase();
  if (!limits.allowedExtensions.some((ext) => lower.endsWith(ext.toLowerCase()))) {
    errors.push(new PipelineError(
      'E_INVALID_FILENAME',
      `Document must use an allowed extension (${limits.allowedExtensions.join(', ')})`,
      { ...context, expected: limits.allowedExtensions.join(', '), actual: originalName },
      policy,
    ));
  }

  if (hasPathSeparators(originalName) || originalName === '.' || originalName === '..') {
    errors.push(new PipelineError(
      'E_INVALID_PATH',
      'Document filename must not contain path separators or NUL bytes',
      context,
      policy,
    ));
  }

  if (originalName.length > limits.maxFilenameLength) {
    errors.push(new PipelineError(
      'E_FILENAME_TOO_LONG',
      `Filename length ${originalName.length} exceeds limit ${limits.maxFilenameLength}`,
      { ...context, expected: limits.maxFilenameLength, actual: originalName.length },
      policy,
    ));
  }

  const metadata = parseDocumentName(originalName);

  if (!/^\d{4}$/.test(metadata.year)) {
    errors.push(new PipelineError(
      'E_INVALID_YEAR',
      `Missing or malformed year prefix in "${originalName}"`,
      { ...context, expected: '{YYYY', actual: metadata.year },
      policy,
    ));
  } else {
    const numericYear = Number(metadata.year);
    if (numericYear < limits.minYear || numericYear > limits.maxYear) {
      errors.push(new PipelineError(
        'E_INVALID_YEAR',
        `Year ${metadata.year} is outside configured bounds [${limits.minYear}, ${limits.maxYear}]`,
        { ...context, expected: `${limits.minYear}-${limits.maxYear}`, actual: metadata.year },
        policy,
      ));
    }
  }

  if (metadata.column === null) {
    errors.push(new PipelineError(
      'E_INVALID_COLUMN',
      `No recognizable editorial column in "${originalName}"`,
      { ...context, expected: `${limits.minColumnLength}-${limits.maxColumnLength} characters` },
      policy,
    ));
  } else if (hasUnsafeCharacters(metadata.column)) {
    errors.push(new PipelineError(
      'E_INVALID_COLUMN',
      `Editorial column contains unsafe characters: "${metadata.column}"`,
      { ...context, actual: metadata.column },
      policy,
    ));
  } else if (metadata.column.length < limits.minColumnLength || metadata.column.length > limits.maxColumnLength) {
    errors.push(new PipelineError(
      'E_INVALID_COLUMN',
      `Editorial column length ${metadata.column.length} is outside [${limits.minColumnLength}, ${limits.maxColumnLength}]`,
      { ...context, expected: `${limits.minColumnLength}-${limits.maxColumnLength}`, actual: metadata.column.length },
      policy,
    ));
  }

  if (metadata.source === null) {
    errors.push(new PipelineError(
      'E_MISSING_SOURCE',
      `Missing source field in "${originalName}"`,
      { ...context, expected: '-<source>.md' },
      policy,
    ));
  } else if (hasUnsafeCharacters(metadata.source)) {
    errors.push(new PipelineError(
      'E_INVALID_SOURCE',
      `Source field contains unsafe characters: "${metadata.source}"`,
      { ...context, actual: metadata.source },
      policy,
    ));
  } else if (metadata.source.length < limits.minSourceLength || metadata.source.length > limits.maxSourceLength) {
    errors.push(new PipelineError(
      'E_INVALID_SOURCE',
      `Source field length ${metadata.source.length} is outside [${limits.minSourceLength}, ${limits.maxSourceLength}]`,
      { ...context, expected: `${limits.minSourceLength}-${limits.maxSourceLength}`, actual: metadata.source.length },
      policy,
    ));
  }

  if (metadata.topic.length > limits.maxTopicLength) {
    errors.push(new PipelineError(
      'E_FILENAME_TOO_LONG',
      `Topic length ${metadata.topic.length} exceeds ${limits.maxTopicLength}`,
      { ...context, expected: limits.maxTopicLength, actual: metadata.topic.length },
      policy,
    ));
  }

  return { metadata: errors.length === 0 ? metadata : null, errors };
}

/**
 * Validate a batch of filenames for uniqueness and canonical path collisions.
 * Duplicate original names and duplicate document IDs are reported as E_DUPLICATE_ID;
 * distinct names producing the same canonical path are reported as E_PATH_CONFLICT.
 */
export function validateBatchNames(
  originalNames: string[],
  options: { policy?: ErrorPolicy; canonicalPathFor?: (originalName: string) => string } = {},
): { valid: string[]; errors: PipelineError[] } {
  const policy = options.policy ?? loadErrorPolicy();
  const errors: PipelineError[] = [];
  const valid: string[] = [];

  const seenOriginals = new Map<string, number>();
  const seenIds = new Map<string, string>();
  const seenCanonical = new Map<string, string>();

  for (const [index, name] of originalNames.entries()) {
    const result = validateDocumentName(name, { index, policy });
    if (result.errors.length > 0) {
      errors.push(...result.errors);
      continue;
    }
    const metadata = result.metadata!;

    const previousOriginal = seenOriginals.get(name);
    if (previousOriginal !== undefined) {
      errors.push(new PipelineError(
        'E_DUPLICATE_ID',
        `Duplicate original filename "${name}" at indices ${previousOriginal} and ${index}`,
        { index, originalName: name, firstIndex: previousOriginal },
        policy,
      ));
      continue;
    }
    seenOriginals.set(name, index);

    const previousId = seenIds.get(metadata.id);
    if (previousId !== undefined) {
      errors.push(new PipelineError(
        'E_DUPLICATE_ID',
        `Duplicate document ID ${metadata.id} for "${name}" (already used by "${previousId}")`,
        { index, originalName: name, expected: metadata.id, actual: previousId },
        policy,
      ));
      continue;
    }
    seenIds.set(metadata.id, name);

    const canonical = options.canonicalPathFor?.(name) ?? `${metadata.year}-${metadata.slug}-${metadata.id}.md`;
    const previousCanonical = seenCanonical.get(canonical);
    if (previousCanonical !== undefined) {
      errors.push(new PipelineError(
        'E_PATH_CONFLICT',
        `Canonical path collision between "${previousCanonical}" and "${name}": ${canonical}`,
        { index, originalName: name, path: canonical, expected: previousCanonical, mode: 'fail-fast' },
        policy,
      ));
      continue;
    }
    seenCanonical.set(canonical, name);
    valid.push(name);
  }

  return { valid, errors };
}

/**
 * Validate a repository-relative POSIX path stays inside root and respects
 * length, segment and extension limits.
 */
export function validateRelativePath(
  relativePath: string,
  options: { policy?: ErrorPolicy; context?: ErrorContext; requireExtension?: boolean } = {},
): PipelineError[] {
  const policy = options.policy ?? loadErrorPolicy();
  const limits = policy.limits;
  const context: ErrorContext = { ...options.context, path: relativePath };
  const errors: PipelineError[] = [];

  if (typeof relativePath !== 'string' || relativePath.length === 0) {
    return [new PipelineError('E_INVALID_PATH', 'Relative path must be a non-empty string', context, policy)];
  }
  if (relativePath.includes('\\') || relativePath.startsWith('/') || /^[A-Za-z]:/.test(relativePath)) {
    return [new PipelineError('E_INVALID_PATH', 'Path must be a relative POSIX path', context, policy)];
  }

  const segments = relativePath.split('/');
  if (segments.some((segment) => segment === '' || segment === '.' || limits.forbiddenPathSegments.includes(segment))) {
    errors.push(new PipelineError(
      'E_INVALID_PATH',
      `Path contains an empty, dot or forbidden segment: ${relativePath}`,
      { ...context, expected: limits.forbiddenPathSegments.join(', ') },
      policy,
    ));
  }
  if (segments.some((segment) => segment.includes('..'))) {
    errors.push(new PipelineError('E_INVALID_PATH', 'Path traversal is not allowed', context, policy));
  }
  if (relativePath.length > limits.maxRelativePathLength || basename(relativePath).length > limits.maxFilenameLength) {
    errors.push(new PipelineError(
      'E_FILENAME_TOO_LONG',
      `Path length ${relativePath.length} exceeds configured limits`,
      {
        ...context,
        expected: { maxRelativePathLength: limits.maxRelativePathLength, maxFilenameLength: limits.maxFilenameLength },
        actual: relativePath.length,
      },
      policy,
    ));
  }
  if (options.requireExtension) {
    const lower = basename(relativePath).toLowerCase();
    if (!limits.allowedExtensions.some((ext) => lower.endsWith(ext.toLowerCase()))) {
      errors.push(new PipelineError(
        'E_INVALID_FILENAME',
        `Path does not end with an allowed extension: ${relativePath}`,
        { ...context, expected: limits.allowedExtensions.join(', ') },
        policy,
      ));
    }
  }
  return errors;
}

/** Format relative POSIX paths for raw and canonical outputs of a document. */
export function expectedDocumentPaths(
  originalName: string,
  year: string,
  canonicalName: string,
): { rawPath: string; canonicalPath: string } {
  return {
    rawPath: posix.join('content', 'raw', year, originalName),
    canonicalPath: posix.join('content', 'canonical', year, canonicalName),
  };
}
