import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeFtsQuery } from '../server/lib/search.js';

test('normalizeFtsQuery keeps safe tokens and AND joins', () => {
  assert.equal(normalizeFtsQuery('hello world'), 'hello AND world');
  assert.equal(normalizeFtsQuery('  Hello, world!!! "quoted"  '), 'hello AND world AND quoted');
  assert.equal(normalizeFtsQuery('agent/main:builder'), 'agent AND main AND builder');
});

test('normalizeFtsQuery returns empty for punctuation-only input', () => {
  assert.equal(normalizeFtsQuery('... !!! ---'), '');
  assert.equal(normalizeFtsQuery(''), '');
});
