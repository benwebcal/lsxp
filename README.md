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

