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

