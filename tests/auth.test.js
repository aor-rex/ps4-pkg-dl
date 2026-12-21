const { test } = require('node:test');
const assert = require('node:assert/strict');

const { signInToArchive, cookieFromAuthValues } = require('../server/auth');

test('cookieFromAuthValues builds a normalized cookie; missing pieces give empty', () => {
  assert.equal(
    cookieFromAuthValues({ cookies: { 'logged-in-user': 'me%40example.com', 'logged-in-sig': 'abc' } }),
    'logged-in-user=me%40example.com; logged-in-sig=abc'
  );
  assert.equal(cookieFromAuthValues({ cookies: { 'logged-in-user': 'x' } }), '');
  assert.equal(cookieFromAuthValues(null), '');
});

test('signInToArchive posts the trimmed email and returns cookie + screenname', async () => {
  let seen = null;
  const res = await signInToArchive({
    email: '  me@example.com ',
    password: 'pw',
    post: async (params) => {
      seen = params;
      return {
        success: true,
        values: {
          cookies: { 'logged-in-user': 'me%40example.com', 'logged-in-sig': 'sig' },
          general: { screenname: 'my-name' },
        },
      };
    },
  });
  assert.deepEqual(seen, { email: 'me@example.com', password: 'pw' });
  assert.equal(res.cookie, 'logged-in-user=me%40example.com; logged-in-sig=sig');
  assert.equal(res.screenname, 'my-name');
});

test('rejected credentials surface the server reason', async () => {
  await assert.rejects(
    signInToArchive({
      email: 'me@example.com',
      password: 'wrong',
      post: async () => ({ success: false, values: { reason: 'Email or password incorrect' } }),
    }),
    /Email or password incorrect/
  );
});

test('http errors keep the reason, not the request body', async () => {
  const err = new Error('Request failed with status code 400');
  err.response = { status: 400, data: { success: false, values: { reason: 'Password is required' } } };
  await assert.rejects(
    signInToArchive({ email: 'me@example.com', password: 'x', post: async () => { throw err; } }),
    (e) => e.message === 'Password is required'
  );
});

test('missing fields never hit the network', async () => {
  let called = false;
  await assert.rejects(
    signInToArchive({ email: '', password: 'x', post: async () => { called = true; } }),
    /required/
  );
  assert.equal(called, false);
});
