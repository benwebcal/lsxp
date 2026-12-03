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

