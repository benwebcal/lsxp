# lsxp-content-archive

Read-only archival and canonical normalization tooling for the 2026 Chinese Markdown document archive in this repository.

The tool takes legacy root-level documents named `{2026<column>：<topic>-<source>.md`, preserves their exact bytes in an immutable raw archive, and generates traceable canonical Markdown documents plus a deterministic content index and repair reports. Source documents are never rewritten in place: the raw copy is the SHA-256-verified source of truth.

## 1. Prerequisites

| Requirement | Value |
| --- | --- |
| Node.js | `>= 22.6.0` (native TypeScript execution, no build step) |
| Package manager | None required; zero runtime dependencies |
| Filesystem | UTF-8; POSIX path semantics for archived output |
| Shell | Any shell able to run `node` (PowerShell, Git Bash, sh) |

Verify before running:

```bash
node --version    # must be >= 22.6.0
npm test          # 15 baseline tests must pass
```

No `npm install` is needed. All source files are `.ts` with erasable type syntax and are executed directly by Node.js v22.

## 2. Quick start

```bash
# 1) Preview every step without writing or deleting a single file
node src/cli.ts batch . --dry-run

# 2) Execute the batch in fail-fast mode (default): preflight all items, then commit
node src/cli.ts batch . --fail-fast

# 3) Verify the generated manifest, raw archives and canonical documents
node src/cli.ts check .
```

`npm run check` is an alias for `node src/cli.ts check` and `npm run migrate` for `node src/cli.ts migrate`.

### Command reference

```
node src/cli.ts <command> [rootDir] [options]
```

Commands:

| Command | Description |
| --- | --- |
| `batch` (default) | Scan → clean → validate → normalize → commit → index over `rootDir`. |
| `migrate` | Move root Markdown files into `content/raw/<year>/`, generate canonical documents and `config/content-manifest.json`. Safe to re-run: regenerates canonicals from the immutable raw archive when the root is empty. |
| `check` | Verify `config/content-manifest.json`, raw archive SHA-256 digests and canonical traceability metadata. Read-only. |

Options:

| Option | Applies to | Description |
| --- | --- | --- |
| `--dry-run` | `batch` | Full validation and plan without writes; `status` stays `planned`. |
| `--fail-fast` | `batch` | Default mode. Preflight/commit only when all steps are valid; stops at the first error. |
| `--continue-on-error` | `batch` | Skip invalid items, record structured errors, commit valid items. |
| `--file <glob>` | `batch` | Include only paths matching the pattern (repeatable). |
| `--dir <path>` | `batch` | Include only files below a directory (repeatable). |
| `--exclude <glob>` | `batch` | Exclude matching paths (repeatable). |
| `--ext <list>` | `batch` | Comma-separated extension allow-list, e.g. `--ext .md`. |
| `--max-depth <n>` | `batch` | Maximum recursion depth from `rootDir`. |
| `--full` | `batch` | Disable incremental skipping; recompute and rewrite changed artifacts. |
| `--report-only` | `batch` | Run the pipeline but suppress document artifact writes (reports are still written). |

### Command examples

```bash
# Preview a single document, no writes
node src/cli.ts batch . --file '{2026百度锁定：*.md' --dry-run

# Restrict to one directory, exclude a prefix, cap recursion
node src/cli.ts batch . --dir content/raw/2026 --exclude '*Welcome*' --max-depth 2 --fail-fast

# Commit valid documents while collecting structured errors for the rest
node src/cli.ts batch . --continue-on-error

# Force regeneration of index and canonical artifacts
node src/cli.ts batch . --full --fail-fast

# Generate reports only (useful for auditing an existing tree)
node src/cli.ts batch . --report-only --continue-on-error

# Migrate and then verify the archive
node src/cli.ts migrate .
node src/cli.ts check .
```

Pass a different repository root as the positional argument, e.g. `node src/cli.ts batch ./fixture-copy --dry-run`. Config files are always loaded from the package `config/` directory, so they are shared across target roots.

## 3. Directory conventions

```
.
├── src/
│   ├── cli.ts                     # CLI entry point (batch | migrate | check)
│   ├── index.ts                   # Top-level re-exports
│   ├── migrate.ts                 # Legacy migration + verification
│   ├── manifest.ts                # Content manifest builder/validator
│   ├── normalize.ts               # Legacy filename normalization helpers
│   ├── types.ts                   # Manifest and migration types
│   └── core/
│       ├── errors.ts              # Error catalog, PipelineError, exit-code mapping
│       ├── filename-normalizer.ts # Naming rules loader, slug/document-id derivation
│       ├── metadata-schema.ts     # Naming config & metadata schema validation
│       ├── encoding.ts            # UTF-8/BOM/newline inspection and normalization
│       ├── validators.ts          # Filename, path and output-path validation
│       ├── validation-rules.ts    # Validation rules config types/defaults
│       └── pipeline/              # scanner, filters, cleaner, runner, fs, indexer
├── config/
│   ├── error-policy.json          # Error codes, categories, limits, execution modes
│   ├── naming-rules.json          # Column prefixes, separators, canonical naming
│   ├── validation-rules.json      # Encoding, frontmatter and content rules
│   ├── test-profile.json          # Deterministic fixture/test profile
│   ├── example.json               # Annotated starting point for local overrides
│   └── content-manifest.json      # Generated by `migrate`; SHA-256 per document
├── content/
│   ├── raw/<year>/                # Immutable original-byte archive (read-only)
│   ├── canonical/<year>/          # Generated Markdown with traceable frontmatter
│   └── index.json                 # Generated searchable content index
├── reports/
│   ├── batch-report.json          # Mode, filters, counts, artifacts, errors
│   ├── issues.json                # Per-document content issues
│   └── manual-review.md           # Checklist for documents needing human repair
├── tests/
│   ├── *.test.ts                  # node --test unit/integration suites
│   └── fixtures/                  # minimal / duplicate / corrupt fixtures
├── docs/
│   ├── migration-guide.md         # Milestone-by-milestone breaking changes
│   └── error-codes.md             # Full error-code and exit-code reference
├── CONTRIBUTING.md
├── CHANGELOG.md
└── README.md
```

Generated paths follow these rules:

- Raw archive: `content/raw/<year>/<originalName>` — exact source bytes, never edited.
- Canonical document: `content/canonical/<year>/<year>-<slug>-<documentId>.md` — collision suffixes `-2`, `-3`, … are appended when slugs collide.
- Every canonical document carries YAML frontmatter with `schema_version`, `original_name`, `canonical_name`, `title`, `year`, `column`, `source`, `slug`, `sha256`, `normalized_sha256`, `status`, `updated_at`.
- Directories `.git`, `.lsxp-stage`, `config`, `content`, `node_modules`, `reports`, `src`, `tests` are skipped by default during scanning; set `--dir` explicitly when you want to inspect archived content.

## 4. Error codes and exit status

Exit codes are grouped by category (see `config/error-policy.json` and [docs/error-codes.md](docs/error-codes.md)):

| Exit code | Category | Meaning |
| --- | --- | --- |
| `0` | success | No structured errors; documents may still need manual review. |
| `1` | unexpected | Unhandled pipeline failure (`E_UNEXPECTED`). |
| `2` | validation | Invalid filename, year, column, source, or unknown CLI command/option. |
| `3` | conflict | Duplicate ID/name, output path collision, forbidden or overlong path. |
| `4` | integrity | Manifest load failure, missing/corrupted raw archive, canonical mismatch. |
| `5` | io | Filesystem write/commit or source cleanup failure. |
| `6` | config | Invalid or unparseable configuration/policy file (`E_INVALID_CONFIG`). |

CLI errors are printed as `[E_CODE] message (key=value, ...)`; a bad option or unknown command exits with `2`. For a batch, the process exit code is the highest exit code among recorded structured errors. Full catalog: 20 codes from `E_INVALID_FILENAME` to `E_UNEXPECTED`, plus content-level issue codes such as `E_ENCODING_BOM`, `E_OBSCURED_URL` and `E_BOILERPLATE` reported in `reports/issues.json`.

## 5. Common repair workflows

### 5.1 Invalid CLI option or unknown command

Symptom: `Unknown option: --foo` or `[E_UNKNOWN_COMMAND] Unknown command: ...` with exit `2`.
Fix: run `node src/cli.ts` with a valid command (`batch`, `migrate`, `check`) and options from the table above. Unknown commands also print the usage line.

### 5.2 Filename validation failures (`E_INVALID_FILENAME`, `E_INVALID_YEAR`, `E_INVALID_COLUMN`, `E_MISSING_SOURCE`, `E_INVALID_SOURCE`)

Symptom: exit `2`, error context contains `originalName` and `index`.
Fix:
1. Confirm the legacy name starts with `{YYYY` and ends with `-<source>.md`.
2. Keep the column between 2 and 12 characters and the source between 2 and 32 characters (see `config/error-policy.json` → `limits`).
3. Run `node src/cli.ts batch . --file '<problem-name>' --dry-run` to verify a single document before re-running the full batch.

### 5.3 Path conflicts and duplicates (`E_DUPLICATE_ID`, `E_PATH_CONFLICT`, `E_FILENAME_TOO_LONG`, `E_INVALID_PATH`)

Symptom: exit `3`.
Fix: check `reports/batch-report.json` for the two conflicting `originalName` values; do not delete raw archives. Rename or disambiguate the source filenames (or adjust the collision suffix in `config/naming-rules.json`), then re-run `--dry-run` followed by `--fail-fast`.

### 5.4 Integrity failures (`E_MANIFEST_LOAD_FAILED`, `E_MANIFEST_DISK_MISMATCH`, `E_RAW_MISSING`, `E_CHECKSUM_MISMATCH`, `E_CANONICAL_MISSING`, `E_CANONICAL_TRACEABILITY`)

Symptom: `node src/cli.ts check .` exits with `4` and lists offending paths.
Fix:
1. Raw archives are immutable. Restore the original file from backup if missing (`E_RAW_MISSING`) or if its digest differs (`E_CHECKSUM_MISMATCH`); investigate tampering before overwriting a mismatched digest.
2. If raw archives are intact but canonical documents are missing or lack `original_name` / `sha256` frontmatter, re-run `node src/cli.ts migrate .` to regenerate them from the raw archive.
3. If `config/content-manifest.json` is unparseable, restore it or regenerate with `migrate`; validate JSON syntax and `schemaVersion: 1`.

### 5.5 Content issues requiring manual review

Symptom: batch exits `0` but prints `Manual repair checklist: N document(s) -> reports/manual-review.md`.
Fix: open `reports/manual-review.md` and `reports/issues.json`, address flagged lines (BOM, mixed newlines, invalid UTF-8, empty body, duplicate lines, malformed/disallowed/obscured links, boilerplate), then re-run `node src/cli.ts batch . --full --fail-fast`. Never hand-edit `content/raw/` to fix content issues; fix the upstream source and re-archive deliberately.

### 5.6 Config errors (`E_INVALID_CONFIG`)

Symptom: exit `6` or a `validate*Rules` throw on startup.
Fix: compare your JSON against `config/example.json` and the existing `config/*.json` files; check `schemaVersion: 1`, required keys and numeric bounds. See [docs/migration-guide.md](docs/migration-guide.md) for config schema changes across milestones.

## 6. Programmatic usage

```ts
import { runPipeline } from './src/core/pipeline/runner.ts';
import { loadErrorPolicy, formatError } from './src/core/errors.ts';

const result = await runPipeline({
  rootDir: process.cwd(),
  mode: 'dry-run',
  incremental: true,
  policy: loadErrorPolicy(),
});

console.log(result.counts, result.needsManualReview);
for (const error of result.errors) console.error(formatError(error));
```

`src/core/index.ts` re-exports naming and metadata schema APIs; `src/core/pipeline/index.ts` re-exports the batch pipeline modules.

## 7. Testing and further reading

```bash
npm test                 # node --test tests/*.test.ts
node --test tests/normalize.test.ts
```

- [CONTRIBUTING.md](CONTRIBUTING.md) — development workflow, test conventions and review checklist.
- [CHANGELOG.md](CHANGELOG.md) — milestone-by-milestone changes, breaking changes and migration steps.
- [docs/migration-guide.md](docs/migration-guide.md) — detailed upgrade procedures between milestones.
- [docs/error-codes.md](docs/error-codes.md) — complete structured error and content issue reference.
- [config/example.json](config/example.json) — annotated configuration starting point.
