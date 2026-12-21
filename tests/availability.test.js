const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');

const { probePkgUrl, classifyStatus, isDirectUrl } = require('../server/availability');

const seenRanges = [];
const server = http.createServer((req, res) => {
  seenRanges.push(req.headers.range || null);
  switch (req.url) {
    case '/ok':
      res.writeHead(206, { 'Content-Range': 'bytes 0-0/10' });
      res.end('x');
      break;
    case '/redirect':
      res.writeHead(302, { Location: '/ok' });
      res.end();
      break;
    case '/gone':
      res.writeHead(404);
      res.end();
      break;
    case '/auth':
      res.writeHead(401);
      res.end();
      break;
    case '/boom':
      res.writeHead(500);
      res.end();
      break;
    default:
      res.writeHead(200);
      res.end('x');
  }
});

let base = '';
before(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => new Promise((resolve) => server.close(resolve)));

test('isDirectUrl only accepts http(s)', () => {
  assert.equal(isDirectUrl('https://archive.org/download/x/y.pkg'), true);
  assert.equal(isDirectUrl('http://x/y.pkg'), true);
  assert.equal(isDirectUrl('d5ac3913-802b-4d68-9803-8f5c07c7640e'), false);
  assert.equal(isDirectUrl(''), false);
});

test('classifyStatus: only 401/403/404/410 block', () => {
  assert.equal(classifyStatus(206).blocked, false);
  assert.equal(classifyStatus(200).blocked, false);
  assert.match(classifyStatus(401).reason, /login/i);
  for (const s of [403, 404, 410]) assert.match(classifyStatus(s).reason, /no longer available/);
  assert.equal(classifyStatus(429).blocked, false);
  assert.equal(classifyStatus(500).blocked, false);
});

test('probe follows redirects and asks for a single byte', async () => {
  seenRanges.length = 0;
  const r = await probePkgUrl(`${base}/redirect`);
  assert.equal(r.blocked, false);
  assert.equal(r.status, 206);
  assert.equal(seenRanges[0], 'bytes=0-0');
});

test('probe blocks 401 with a login reason', async () => {
  const r = await probePkgUrl(`${base}/auth`);
  assert.equal(r.blocked, true);
  assert.match(r.reason, /login/i);
});

test('probe blocks 404 as no longer available', async () => {
  const r = await probePkgUrl(`${base}/gone`);
  assert.equal(r.blocked, true);
  assert.match(r.reason, /no longer available/);
});

test('probe lets 500 through to the retrying downloader', async () => {
  const r = await probePkgUrl(`${base}/boom`);
  assert.equal(r.blocked, false);
  assert.equal(r.status, 500);
});

test('probe blocks catalog keys that are not direct URLs', async () => {
  const r = await probePkgUrl('d5ac3913-802b-4d68-9803-8f5c07c7640e');
  assert.equal(r.blocked, true);
  assert.match(r.reason, /no direct download URL/);
});

test('probe never blocks on an unreachable host', async () => {
  const r = await probePkgUrl('http://127.0.0.1:1/nothing.pkg', { timeoutMs: 2000 });
  assert.equal(r.blocked, false);
});
