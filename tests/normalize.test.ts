import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canonicalFilename,
  fingerprint,
  parseDocumentName,
  sanitizeLabel,
  slugifyFilename,
} from '../src/normalize.ts';
