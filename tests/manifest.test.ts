import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  buildManifest,
  countByStatus,
  loadManifest,
  MANIFEST_PATH,
  validateManifest,
  writeManifest,
} from '../src/manifest.ts';
