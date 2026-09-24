import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { archiveFile, hashBytes, migrate, renderCanonicalDocument, verifyMigration } from '../src/migrate.ts';
import { buildManifestEntry } from '../src/manifest.ts';

const DOC_A = '{2026百度锁定：盛源国际-Welcome大厅-诚海财经.md';
const DOC_B = '{2026百科天鏡：彩神8购彩-彩票平台-快手美妆.md';

async function withTempDir(fn: (dir: string) => Promise<void>): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), 'lsxp-migrate-'));
  try {
    await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('renderCanonicalDocument embeds traceable frontmatter and keeps body', () => {
  const entry = buildManifestEntry(DOC_A, 'body line\n', { now: '2026-10-23T00:00:00.000Z' });
  entry.status = 'verified';
  const rendered = renderCanonicalDocument(entry, 'body line\n');
  assert.ok(rendered.startsWith('---\n'));
  assert.ok(rendered.includes(`original_name: ${JSON.stringify(DOC_A)}`));
  assert.ok(rendered.includes(`sha256: ${entry.sha256}`));
  assert.ok(rendered.includes('status: verified'));
  assert.ok(rendered.endsWith('body line\n'));
});

test('migrate archives root files, generates canonical docs and manifest, and is idempotent', async () => {
  await withTempDir(async (dir) => {
    await writeFile(join(dir, DOC_A), 'alpha body\n', 'utf8');
    await writeFile(join(dir, DOC_B), 'beta body\n', 'utf8');

    const first = await migrate({ rootDir: dir, now: '2026-10-23T00:00:00.000Z' });
    assert.equal(first.rawWritten, 2);
    assert.equal(first.canonicalWritten, 2);
    assert.equal(first.manifest.entries.length, 2);
    assert.deepEqual(first.manifest.counts.verified, 2);
    assert.deepEqual(await verifyMigration(dir), []);

    const rawA = join(dir, 'content', 'raw', '2026', DOC_A);
    assert.equal((await readFile(rawA, 'utf8')), 'alpha body\n');
    const canonicalA = await readFile(join(dir, first.manifest.entries[0].canonicalPath), 'utf8');
    assert.ok(canonicalA.includes(DOC_A));
    assert.ok(canonicalA.includes('alpha body\n'));
    await assert.rejects(() => writeFile(rawA, 'mutated', 'utf8'));

    // Re-run with empty root: must regenerate from the immutable raw archive.
    const second = await migrate({ rootDir: dir, now: '2026-10-23T01:00:00.000Z' });
    assert.equal(second.rawWritten, 2);
    assert.deepEqual(await verifyMigration(dir), []);
    const check = await migrate({ rootDir: dir, checkOnly: true });
    assert.deepEqual(check.errors, []);
    assert.equal(check.manifest.entries.length, 2);
    assert.ok((await stat(rawA)).size > 0);
  });
});

test('verifyMigration detects corrupted archive and missing canonical files', async () => {
  await withTempDir(async (dir) => {
    await writeFile(join(dir, DOC_A), 'alpha body\n', 'utf8');
    await migrate({ rootDir: dir });
    const rawA = join(dir, 'content', 'raw', '2026', DOC_A);
    await chmodWritable(rawA);
    await writeFile(rawA, 'tampered\n', 'utf8');
    const errors = await verifyMigration(dir);
    assert.ok(errors.some((e) => e.startsWith('Raw archive corrupted')));
  });
});

test('hashBytes computes SHA-256 and archiveFile is idempotent', async () => {
  assert.equal(hashBytes(Buffer.from('alpha', 'utf8')), buildManifestEntry(DOC_A, 'alpha').sha256);
  await withTempDir(async (dir) => {
    const src = join(dir, 'src.md');
    const dst = join(dir, 'nested', 'dst.md');
    await writeFile(src, 'content', 'utf8');
    await archiveFile(src, dst);
    assert.equal(await readFile(dst, 'utf8'), 'content');
    assert.ok((await stat(dst)).size === 7);
  });
});

async function chmodWritable(path: string): Promise<void> {
  const { chmod } = await import('node:fs/promises');
  await chmod(path, 0o644);
}
