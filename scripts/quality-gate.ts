#!/usr/bin/env node
/**
 * CI quality gate: format check -> config validation -> manifest/integrity check
 * -> unit tests -> machine-readable + human-readable report generation.
 *
 * Zero runtime dependencies. All temporary files are created in an isolated
 * directory under os.tmpdir() with a fixed prefix and removed in a finally block.
 */

import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateErrorPolicy } from '../src/core/errors.ts';
import { loadNamingRules, validateNamingRules } from '../src/core/filename-normalizer.ts';
import { loadValidationRules, validateValidationRules } from '../src/core/encoding.ts';
import { validateManifest } from '../src/manifest.ts';
import {
  checkFormat,
  formatViolationsLog,
  validateFormatConfig,
  type FormatConfig,
} from '../src/core/quality-gate.ts';
import { verifyMigration } from '../src/migrate.ts';

export interface QualityGateConfig {
  schemaVersion: number;
  release: {
    version: string;
    baselineDate: string;
    status: string;
    manifestPath: string;
    manifestSchemaVersion: number;
    expectedDocumentCount: number;
  };
  format: FormatConfig;
  checks: Record<'format' | 'config' | 'manifest' | 'tests' | 'reports', boolean>;
  reports: {
    dir: string;
    qualityGatePath: string;
    summaryPath: string;
    maxLogLines: number;
    tempPrefix: string;
  };
}

export interface GateCheck {
  name: string;
  status: 'pass' | 'fail' | 'skipped';
  durationMs: number;
  details: string;
  log: string[];
}

export interface QualityGateReport {
  schemaVersion: 1;
  release: string;
  baselineDate: string;
  generatedAt: string;
  rootDir: string;
  status: 'pass' | 'fail';
  durationMs: number;
  checks: GateCheck[];
  summary: { passed: number; failed: number; skipped: number };
  written?: string[];
}
