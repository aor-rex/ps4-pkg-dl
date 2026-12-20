const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { Extractor } = require('../main/extractor/extractor');

test('deleteArchiveAndParts removes only the given .rar archive and its volumes', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ps4dl-ext-'));
  const files = ['game.rar', 'game.r00', 'game.r01', 'other.rar', 'other.r00', 'other.r01', 'notes.txt'];
  for (const f of files) fs.writeFileSync(path.join(dir, f), 'x');

  new Extractor().deleteArchiveAndParts(path.join(dir, 'game.rar'));

  assert.deepEqual(fs.readdirSync(dir).sort(), ['notes.txt', 'other.r00', 'other.r01', 'other.rar']);
});

test('deleteArchiveAndParts removes only the given .001 archive and its parts', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ps4dl-ext-'));
  const files = ['game.001', 'game.002', 'game.003', 'other.001', 'other.002'];
  for (const f of files) fs.writeFileSync(path.join(dir, f), 'x');

  new Extractor().deleteArchiveAndParts(path.join(dir, 'game.001'));

  assert.deepEqual(fs.readdirSync(dir).sort(), ['other.001', 'other.002']);
});
