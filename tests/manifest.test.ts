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

const SAMPLE_A = '{2026百度锁定：盛源国际-Welcome大厅-诚海财经.md';
const SAMPLE_B = '{2026百科天鏡：彩神8购彩-彩票平台-快手美妆.md';

test('buildManifest produces stable derived paths and SHA-256 digests', () => {
  const manifest = buildManifest(
    [
      { originalName: SAMPLE_B, content: 'beta' },
      { originalName: SAMPLE_A, content: 'alpha' },
    ],
    { now: '2026-10-23T00:00:00.000Z' },
  );
  assert.equal(manifest.schemaVersion, 1);
  assert.equal(manifest.generatedAt, '2026-10-23T00:00:00.000Z');
  assert.equal(manifest.entries.length, 2);
  assert.equal(manifest.entries[0].originalName, SAMPLE_A);
  assert.equal(manifest.entries[0].rawPath, `content/raw/2026/${SAMPLE_A}`);
  assert.match(manifest.entries[0].canonicalPath, /^content\/canonical\/2026\/2026-[a-z0-9-]+-[0-9a-f]{8}\.md$/);
  assert.equal(manifest.entries[0].sha256.length, 64);
  assert.equal(manifest.entries[0].bytes, 5);
  assert.equal(manifest.entries[0].status, 'pending');
  assert.notEqual(manifest.entries[0].canonicalPath, manifest.entries[1].canonicalPath);
  assert.deepEqual(manifest.counts, { pending: 2, archived: 0, canonicalized: 0, verified: 0, failed: 0 });
});

test('countByStatus tallies all statuses', () => {
  assert.deepEqual(countByStatus([]), { pending: 0, archived: 0, canonicalized: 0, verified: 0, failed: 0 });
});

test('validateManifest rejects malformed or duplicate manifests', () => {
  const manifest = buildManifest([{ originalName: SAMPLE_A, content: 'alpha' }]);
  assert.equal(validateManifest(manifest).entries.length, 1);
  assert.throws(() => validateManifest(null), /must be an object/);
  assert.throws(() => validateManifest({ ...manifest, schemaVersion: 99 }), /Unsupported/);
  assert.throws(() => validateManifest({ ...manifest, entries: 'nope' }), /must be an array/);
  assert.throws(() => validateManifest({ ...manifest, entries: [{ ...manifest.entries[0], sha256: 'bad' }] }), /invalid sha256/);
  assert.throws(() => validateManifest({ ...manifest, entries: [manifest.entries[0], manifest.entries[0]] }), /Duplicate originalName/);
});

test('writeManifest and loadManifest round-trip through disk', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lsxp-manifest-'));
  try {
    const manifest = buildManifest([{ originalName: SAMPLE_A, content: 'alpha' }]);
    await writeManifest(dir, manifest);
    const disk = JSON.parse(await readFile(join(dir, MANIFEST_PATH), 'utf8'));
    assert.equal(disk.entries.length, 1);
    assert.equal((await loadManifest(dir)).entries[0].sha256, manifest.entries[0].sha256);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
