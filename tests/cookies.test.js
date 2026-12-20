const { test } = require('node:test');
const assert = require('node:assert/strict');

const { normalizeCookieHeader } = require('../server/cookies');

test('normalizeCookieHeader repairs DevTools-style colons and quotes', () => {
  assert.equal(
    normalizeCookieHeader('logged-in-user:"me%40example.com"; logged-in-sig:"abc%3D%3D"'),
    'logged-in-user=me%40example.com; logged-in-sig=abc%3D%3D'
  );
});

test('normalizeCookieHeader leaves well-formed headers untouched', () => {
  const good = 'logged-in-user=me%40example.com; logged-in-sig=abc=def';
  assert.equal(normalizeCookieHeader(good), good);
});

test('normalizeCookieHeader tolerates empty and junk input', () => {
  assert.equal(normalizeCookieHeader(''), '');
  assert.equal(normalizeCookieHeader(null), '');
  assert.equal(normalizeCookieHeader('not-a-pair'), '');
  assert.equal(normalizeCookieHeader(' a=1 ; ; b: "2" '), 'a=1; b=2');
});
