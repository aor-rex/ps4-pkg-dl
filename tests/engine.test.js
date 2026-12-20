const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('events');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { DownloadEngine } = require('../main/downloader/engine');

function engineWithStubDownloader(filePath) {
  const engine = new DownloadEngine({ url: 'https://x/file.pkg', destination: path.dirname(filePath) });
  const stub = new EventEmitter();
  stub.getDownloadPath = () => filePath;
  stub.stop = async () => true;
  engine.downloader = stub;
  engine.bindDownloaderEvents();
  return engine;
}

test('complete event reports the real file path (never dest-joined twice)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ps4dl-eng-'));
  const filePath = path.join(dir, 'Game.pkg');
  const engine = engineWithStubDownloader(filePath);

  let done = null;
  engine.on('complete', (d) => {
    done = d;
  });
  engine.downloader.emit('end', { totalSize: 42, filePath, fileName: 'Game.pkg' });

  assert.equal(done.path, filePath);
  assert.equal(done.filename, 'Game.pkg');
});

test('cancel deletes the partial file at the downloader path', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ps4dl-eng-'));
  const filePath = path.join(dir, 'partial.pkg');
  fs.writeFileSync(filePath, 'partial');

  const engine = engineWithStubDownloader(filePath);
  assert.equal(await engine.cancel(true), true);
  assert.equal(fs.existsSync(filePath), false);
});

test('status filename is a basename, not the full path', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ps4dl-eng-'));
  const engine = engineWithStubDownloader(path.join(dir, 'Game.pkg'));
  assert.equal(engine.getStatus().filename, 'Game.pkg');
});
