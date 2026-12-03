# Changelog

All notable changes to `lsxp-content-archive` are grouped by engineering milestone. The project uses Node.js `>= 22.6.0` with zero runtime dependencies and native runnable TypeScript. Dates below match the milestone completion date `2026-12-10`.

Format: `Added` / `Changed` / `Fixed` / `Removed` / **Breaking** with explicit migration steps where compatibility is affected.

---

## Milestone 7 — README、CHANGELOG 与迁移指南 (2026-12-10)

**Documentation and onboarding release; no runtime behavior changes.**

### Added
- `README.md`: prerequisites, CLI command/option reference, concrete command examples, directory conventions, exit-code summary, common repair workflows and programmatic usage.
- `CHANGELOG.md`: milestone-level history with breaking changes and migration steps.
- `CONTRIBUTING.md`: setup, coding/style conventions, configuration validation rules, test and PR checklist.
- `docs/migration-guide.md`: milestone-by-milestone upgrade procedures, rollback guidance and verification commands.
- `docs/error-codes.md`: complete catalog of the 20 structured error codes, category exit codes, `ErrorContext` fields and content issue codes.
- `config/example.json`: annotated configuration baseline documenting every `config/*.json` schema version, mode and boundary limit.

### Changed
- Documentation now references the repository-relative layout (`src/core/pipeline/`, `content/raw/<year>/`, `content/canonical/<year>/`, `reports/`) established in earlier milestones.

### Breaking
- None.

### Migration steps
- None required. Copy `config/example.json` as a starting point only if you intend to maintain local config overrides; the existing `config/*.json` files remain authoritative.

---

## Milestone 6 — 边界校验、错误处理与回归测试 (2026-12-10)

### Added
- Structured error policy (`config/error-policy.json`) with 20 stable error codes, categories (`validation`, `conflict`, `integrity`, `io`, `config`, `unexpected`), severity, hints and exit-code mapping.
- `PipelineError`, `formatError`, `toPipelineError`, `isErrorCode` and `exitCodeForErrors` in `src/core/errors.ts`.
- Boundary validation for filenames, years, columns, sources, relative paths and filter options (`validateFilters`, `checkScanPath`, `validateDocumentName`, `validateRelativePath`).
- Deterministic test fixtures under `tests/fixtures/{minimal,duplicate,corrupt}` and `config/test-profile.json`.

### Changed
- CLI error paths now emit `[E_CODE] message (context)` and derive process exit status from the worst recorded error code.

### Breaking
- **Exit codes changed**: any script that assumed `0`/`1` only must now handle `2` (validation), `3` (conflict), `4` (integrity), `5` (io) and `6` (config). See `docs/error-codes.md`.
- **Error output format changed**: machine-readable `E_*` codes replaced free-form error strings on stderr.

### Migration steps
1. Update wrapper scripts to inspect the category exit code rather than only non-zero status.
2. Parse `[E_...]` prefixes or consume `StructuredError` from `runPipeline().errors` instead of matching prose.
3. Replace hardcoded filename limits with `loadErrorPolicy().limits`.

---

## Milestone 5 — 批处理管线与索引报告 (2026-12-10)

### Added
- `src/core/pipeline/runner.ts` (`runPipeline`) implementing scan → clean → validate → normalize → commit → index.
- `src/core/pipeline/scanner.ts`, `filters.ts`, `cleaner.ts`, `fs.ts`, `indexer.ts`, `types.ts` and barrel `index.ts`.
- Generated artifacts: `content/index.json`, `reports/batch-report.json`, `reports/issues.json`, `reports/manual-review.md`.
- Execution modes `dry-run`, `fail-fast`, `continue-on-error` and incremental writes keyed on canonical raw SHA-256.

### Changed
- Batch CLI (`node src/cli.ts batch [rootDir]`) gained `--file`, `--dir`, `--exclude`, `--ext`, `--max-depth`, `--full`, `--report-only` and mode flags.

### Breaking
- **Default batch mode is `fail-fast`**: any preflight/commit error aborts the batch without writing index or reports. Use `--continue-on-error` to commit valid items, or `--dry-run` to audit without writes.
- **Default scanning is incremental**: unchanged raw/canonical pairs are skipped unless `--full` is passed.

### Migration steps
1. Replace ad-hoc one-off scripts with `node src/cli.ts batch . --dry-run` before any write operation.
2. If downstream tooling expects a fresh index report on every run, add `--full`.
3. Consume `content/index.json` instead of scanning raw Markdown directories directly.

---

## Milestone 4 — 命令行入口与迁移校验 (2026-12-10)

### Added
- `src/cli.ts` with `batch`, `migrate` and `check` commands and positional `rootDir` support.
- `npm run migrate` and `npm run check` scripts in `package.json`.
- `verifyMigration` and `checkOnly` mode in `src/migrate.ts`.

### Changed
- `migrate` prints a summary of manifest entries plus raw/canonical write counts.

### Breaking
- **CLI invocation changed** to `node src/cli.ts <command> [rootDir] [options]`. Calling `src/migrate.ts` directly with positional arguments is no longer the supported entry point.

### Migration steps
1. Change `node src/migrate.ts` to `node src/cli.ts migrate .`.
2. Add `node src/cli.ts check .` to CI or release verification before publishing the archive.

---

## Milestone 3 — 清单与不可变原始归档 (2026-12-10)

### Added
- `src/manifest.ts` with `buildManifestEntry`, `buildManifest`, `validateManifest`, `loadManifest`, `writeManifest` and `countByStatus`.
- `config/content-manifest.json` (`schemaVersion: 1`) storing `originalName`, `rawPath`, `canonicalPath`, `sha256`, `bytes`, metadata and status per document.
- Read-only raw archive at `content/raw/<year>/<originalName>` and canonical traceability frontmatter.

### Changed
- `migrate` copies root files into `content/raw/<year>/`, removes the root originals and renders canonical documents from the raw bytes.

### Breaking
- **Root Markdown documents are moved**, not copied, by `migrate`. Re-running with an empty root regenerates canonical documents from `content/raw/` instead of re-archiving.
- **Raw archive files are immutable** (`chmod 0o444` where supported) and SHA-256 checked; editing them causes `E_CHECKSUM_MISMATCH` on `check`.

### Migration steps
1. Run `npm run check` before any maintenance on archived files.
2. To fix document content, update the upstream source and re-archive deliberately; do not edit `content/raw/`.
3. Restore missing/corrupted raw files from backup, then re-run `npm run migrate` to regenerate canonical documents.

---

## Milestone 2 — 规范化、编码与命名规则 (2026-12-10)

### Added
- `config/naming-rules.json` and `config/validation-rules.json` with `schemaVersion: 1`.
- `src/core/filename-normalizer.ts`, `metadata-schema.ts`, `encoding.ts`, `validation-rules.ts`, `validators.ts` and `src/normalize.ts`.
- Stable 12-character document IDs, bounded lowercase ASCII slugs, collision suffixes and UTF-8/BOM/LF normalization.

### Changed
- Canonical filenames follow `{year}-{slug}-{id}.md` with a `-2`, `-3`, … suffix on collisions.

### Breaking
- **Legacy filenames are no longer used as canonical names**: downstream references must switch from `{2026...}.md` to `content/canonical/<year>/<year>-<slug>-<id>.md` and resolve through `original_name` in frontmatter or `content/index.json`.

### Migration steps
1. Replace direct links to legacy filenames with canonical paths from `config/content-manifest.json`.
2. Validate custom config overrides against `config/example.json` (`schemaVersion` must be `1`).

---

## Milestone 1 — 基线骨架与测试框架 (2026-12-10)

### Added
- `package.json` (`"type": "module"`, Node `>= 22.6.0`, `npm test` using `node --test tests/*.test.ts`).
- Initial core module skeletons, `src/types.ts` and baseline unit tests.

### Breaking
- None (initial baseline).

### Migration steps
- None.

---

## Upgrade quick reference

| From → To | Required action |
| --- | --- |
| M1 → M2 | Switch consumers to canonical filenames; validate config schemas (`schemaVersion: 1`). |
| M2 → M3 | Treat `content/raw/` as immutable; use `config/content-manifest.json` for SHA-256 and path lookup. |
| M3 → M4 | Invoke `node src/cli.ts migrate/check`; add `check` to CI. |
| M4 → M5 | Use `batch` with explicit mode; consume `content/index.json` and `reports/*`; add `--full` if fresh reports are required. |
| M5 → M6 | Handle category exit codes `2`–`6` and `[E_...]` structured errors; use `loadErrorPolicy().limits`. |
| M6 → M7 | No code changes; read `README.md`, `docs/migration-guide.md`, `docs/error-codes.md` and `CONTRIBUTING.md`. |
