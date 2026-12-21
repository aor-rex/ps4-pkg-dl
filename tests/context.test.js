const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

// Isolate every config/db path before the context modules load.
process.env.HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'ps4dl-ctx-'));
delete process.env.XDG_CONFIG_HOME;

// better-sqlite3 is built for Electron's ABI in dev installs, so this file
// skips on a plain-Node local run and executes in CI (Node 20, npm ci).
let ctx = null;
let dbManager = null;
let skip = false;
try {
  const { bootstrapContext } = require('../server/context');
  ({ dbManager } = require('../main/database/db'));
  ctx = bootstrapContext();
} catch (error) {
  skip = `native sqlite unavailable: ${String(error.message).split('\n')[0]}`;
}

test('clearCache really clears metadata rows (ctx is not undefined)', { skip }, () => {
  const db = dbManager.getDb();
  db.prepare("INSERT OR REPLACE INTO metadata (title_id, name) VALUES ('CUSA00001', 'Test')").run();
  db.prepare("INSERT OR REPLACE INTO metadata (title_id, name) VALUES ('CUSA00002', 'Test 2')").run();
  assert.equal(ctx.cacheStats().metadata.enriched, 2);

  const res = ctx.clearCache();

  assert.equal(res.metadataRows, 2);
  assert.equal(db.prepare('SELECT COUNT(*) AS c FROM metadata').get().c, 0);
});

test('queuePkgDownload refuses catalog keys that are not direct URLs', { skip }, async () => {
  await assert.rejects(
    ctx.queuePkgDownload({ pkgUrl: 'd5ac3913-802b-4d68-9803-8f5c07c7640e' }),
    /no direct download URL/
  );
});
