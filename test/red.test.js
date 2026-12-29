import { test } from 'node:test';
import assert from 'node:assert/strict';

test('fails on purpose, to try the rule for main', () => {
  assert.equal(1, 2);
});
