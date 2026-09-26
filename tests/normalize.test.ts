import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canonicalFilename,
  fingerprint,
  parseDocumentName,
  sanitizeLabel,
  slugifyFilename,
} from '../src/normalize.ts';

test('parseDocumentName extracts year, column, topic, source and title', () => {
  const parsed = parseDocumentName('{2026百度锁定：盛源国际-Welcome大厅-诚海财经.md');
  assert.equal(parsed.year, '2026');
  assert.equal(parsed.column, '百度锁定');
  assert.equal(parsed.topic, '盛源国际-Welcome大厅');
  assert.equal(parsed.source, '诚海财经');
  assert.equal(parsed.title, '盛源国际-Welcome大厅-诚海财经');
  assert.equal(parsed.slug, 'welcome');
});

test('parseDocumentName handles filenames without colon or source suffix', () => {
  const parsed = parseDocumentName('{2026新版手册飞艇大小单双有规律-启智财经.md');
  assert.equal(parsed.column, null);
  assert.equal(parsed.topic, '新版手册飞艇大小单双有规律');
  assert.equal(parsed.source, '启智财经');
  assert.equal(parsed.year, '2026');
});

test('parseDocumentName tolerates undated or malformed names', () => {
  const parsed = parseDocumentName('plain-note.md');
  assert.equal(parsed.year, 'unknown');
  assert.equal(parsed.column, null);
  assert.equal(parsed.title, 'plain-note');
  assert.equal(parsed.slug, 'plain-note');
});

test('sanitizeLabel removes control characters and filesystem-unsafe characters', () => {
  assert.equal(sanitizeLabel('  a<>:"|?*b\tc\n  '), 'a b c');
  assert.equal(sanitizeLabel(''), '');
});

test('slugifyFilename is lowercase ASCII and bounded in length', () => {
  const slug = slugifyFilename('{2026第一洞察：TT彩购彩平台登录入口-海外热点.md');
  assert.match(slug, /^[a-z0-9-]+$/);
  assert.ok(slug.length <= 48);
  assert.equal(slugifyFilename('{2026纯中文标题.md'), 'doc');
});

test('fingerprint is deterministic and 8 hex characters', () => {
  assert.equal(fingerprint('a.md'), fingerprint('a.md'));
  assert.notEqual(fingerprint('a.md'), fingerprint('b.md'));
  assert.match(fingerprint('a.md'), /^[0-9a-f]{8}$/);
});

test('canonicalFilename is deterministic, collision-free and portable', () => {
  const name = '{2026百度锁定：盛源国际-Welcome大厅-诚海财经.md';
  const reserved = new Set<string>();
  const first = canonicalFilename(name, reserved);
  assert.equal(first, canonicalFilename(name, new Set()));
  assert.match(first, /^2026-[a-z0-9-]+-[0-9a-f]{8}\.md$/);
  assert.notEqual(first, canonicalFilename(name, reserved));
  assert.equal(reserved.size, 2);
});
