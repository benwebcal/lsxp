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

export interface QualityGateOptions {
  rootDir?: string;
  configPath?: string;
  config?: QualityGateConfig;
  /** Override config checks (used by tests for fast targeted runs). */
  checks?: Partial<QualityGateConfig['checks']>;
  /** Skip test execution while still checking formatting/config/manifest. */
  skipTests?: boolean;
  /** Write reports/quality-gate.json and reports/quality-gate.md. */
  writeReports?: boolean;
}

export function validateQualityGateConfig(value: unknown): QualityGateConfig {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Quality gate config must be an object');
  }
  const raw = value as Partial<QualityGateConfig>;
  if (raw.schemaVersion !== 1) throw new Error(`Unsupported quality gate schemaVersion: ${String(raw.schemaVersion)}`);
  if (!raw.release || typeof raw.release.version !== 'string' || typeof raw.release.baselineDate !== 'string' ||
      typeof raw.release.manifestPath !== 'string' || raw.release.manifestSchemaVersion !== 1 ||
      !Number.isInteger(raw.release.expectedDocumentCount) || (raw.release.expectedDocumentCount as number) < 0) {
    throw new Error('Quality gate release baseline is incomplete');
  }
  const format = validateFormatConfig(raw.format);
  if (!raw.checks || typeof raw.checks !== 'object') throw new Error('Quality gate checks are required');
  if (!raw.reports || typeof raw.reports.qualityGatePath !== 'string' ||
      typeof raw.reports.summaryPath !== 'string' || typeof raw.reports.dir !== 'string' ||
      typeof raw.reports.tempPrefix !== 'string' ||
      !Number.isInteger(raw.reports.maxLogLines) || (raw.reports.maxLogLines as number) < 1) {
    throw new Error('Quality gate reports configuration is incomplete');
  }
  return { ...raw, format, checks: { ...raw.checks }, reports: { ...raw.reports } } as QualityGateConfig;
}

export async function loadQualityGateConfig(rootDir: string, configPath = 'config/quality-gate.json'): Promise<QualityGateConfig> {
  const text = await readFile(join(rootDir, configPath), 'utf8');
  return validateQualityGateConfig(JSON.parse(text) as unknown);
}

/** Run a child process and capture bounded stdout/stderr without shell interpolation. */
export function runCommand(
  command: string,
  args: string[],
  cwd: string,
): Promise<{ code: number; output: string; durationMs: number }> {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    const output: string[] = [];
    let pending = 2;
    const collect = (chunk: Buffer): void => {
      output.push(chunk.toString('utf8'));
    };
    const done = (): void => {
      pending -= 1;
      if (pending === 0) {
        resolve({ code: child.exitCode ?? 1, output: output.join('').trim(), durationMs: Date.now() - started });
      }
    };
    child.stdout.on('data', collect);
    child.stderr.on('data', collect);
    child.stdout.on('end', done);
    child.stderr.on('end', done);
    child.on('error', reject);
  });
}

async function timedCheck(
  name: string,
  enabled: boolean,
  fn: () => Promise<{ ok: boolean; details: string; log: string[] }>,
): Promise<GateCheck> {
  if (!enabled) return { name, status: 'skipped', durationMs: 0, details: 'disabled', log: [] };
  const started = Date.now();
  const result = await fn();
  return {
    name,
    status: result.ok ? 'pass' : 'fail',
    durationMs: Date.now() - started,
    details: result.details,
    log: result.log,
  };
}

/** Render the human-readable quality gate summary with bounded log lines. */
export function renderQualityGateSummary(report: QualityGateReport, maxLogLines = 20): string {
  const lines = [
    `# Quality Gate — ${report.release} (${report.baselineDate})`,
    '',
    `Status: **${report.status.toUpperCase()}**`,
    `Generated: ${report.generatedAt}`,
    `Duration: ${report.durationMs} ms`,
    `Checks: ${report.summary.passed} passed, ${report.summary.failed} failed, ${report.summary.skipped} skipped`,
    '',
    '| Check | Status | Duration (ms) | Details |',
    '| --- | --- | ---: | --- |',
  ];
  for (const check of report.checks) {
    lines.push(`| ${check.name} | ${check.status} | ${check.durationMs} | ${check.details.replace(/\|/g, '\\|')} |`);
  }
  const failed = report.checks.filter((check) => check.status === 'fail');
  if (failed.length > 0) {
    lines.push('', '## Failure details');
    for (const check of failed) {
      lines.push('', `### ${check.name}`, '');
      for (const entry of check.log.slice(0, maxLogLines)) lines.push(`- ${entry}`);
      if (check.log.length > maxLogLines) lines.push(`- ... and ${check.log.length - maxLogLines} more`);
    }
  }
  lines.push('');
  return lines.join('\n');
}

/** Execute the full CI quality gate. */
