const test = require('node:test');
const assert = require('node:assert/strict');
const { createToken, hashToken } = require('../src/services/authEmail');

test('account links use random, non-reversible token hashes', () => {
  const first = createToken();
  const second = createToken();
  assert.match(first, /^[a-f0-9]{64}$/);
  assert.notEqual(first, second);
  assert.notEqual(hashToken(first), first);
  assert.equal(hashToken(first), hashToken(first));
  assert.notEqual(hashToken(first), hashToken(second));
});
