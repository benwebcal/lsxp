import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { archiveFile, hashBytes, migrate, renderCanonicalDocument, verifyMigration } from '../src/migrate.ts';
import { buildManifestEntry } from '../src/manifest.ts';

