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

