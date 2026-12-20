const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

// Isolate the config dir before archiveProvider (via settings) reads it.
process.env.HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'ps4dl-arch-'));
delete process.env.XDG_CONFIG_HOME;

const { ArchiveProvider } = require('../server/archiveProvider');

function providerWith(data) {
  const p = new ArchiveProvider({ catalogs: [] });
  p.games = ArchiveProvider.parseCatalogJson(JSON.stringify({ DATA: data }), { label: 'test' });
  p.loaded = true;
  p.fetchedAt = Date.now();
  return p;
}

const entry = (title, titleId, extra = {}) => ({
  name: title,
  title_id: titleId,
  region: 'USA',
  version: '01.00',
  size: 1000,
  ...extra,
});

test('same CUSA from two sources collapses to one card but keeps every variant', async () => {
  const p = providerWith({
    'https://host-a/game.pkg': entry('A Game', 'CUSA00001', { region: 'EUR', version: '01.02' }),
    'https://host-b/game.pkg': entry('A Game', 'CUSA00001', { region: 'USA', version: '01.10' }),
  });
  const res = await p.list();
  assert.equal(res.total, 1);
  assert.equal(res.items[0].pkgUrl, 'https://host-b/game.pkg', 'higher version represents the game');
  assert.equal((await p.getVariants('CUSA00001')).length, 2, 'detail view still sees both variants');
});

test('representative preference: version, then cover, then region', async () => {
  const p = providerWith({
    'https://x/eur.pkg': entry('Regions', 'CUSA00002', { region: 'EUR' }),
    'https://x/usa.pkg': entry('Regions', 'CUSA00002', { region: 'USA' }),
    'https://x/plain.pkg': entry('Cover', 'CUSA00003', { version: '02.00' }),
    'https://x/art.pkg': entry('Cover', 'CUSA00003', { version: '02.00', cover_url: 'https://x/c.png' }),
    'https://x/unknown-v.pkg': entry('Version', 'CUSA00004', { version: 'Unknown' }),
    'https://x/real-v.pkg': entry('Version', 'CUSA00004', { version: '01.00' }),
  });
  const byId = new Map((await p.list()).items.map((g) => [g.titleId, g]));
  assert.equal(byId.get('CUSA00002').pkgUrl, 'https://x/usa.pkg', 'version tie prefers USA');
  assert.equal(byId.get('CUSA00003').pkgUrl, 'https://x/art.pkg', 'version tie prefers a real cover');
  assert.equal(byId.get('CUSA00004').pkgUrl, 'https://x/real-v.pkg', 'Unknown version sorts lowest');
});

test('distinct CUSA and UNKNOWN ids are never collapsed', async () => {
  const p = providerWith({
    'https://x/1.pkg': entry('One', 'CUSA00011'),
    'https://x/2.pkg': entry('Two', 'CUSA00012'),
    'https://x/3.pkg': entry('No Id A', ''),
    'https://x/4.pkg': entry('No Id B', ''),
  });
  const res = await p.list();
  assert.equal(res.total, 4);
});

test('pagination counts unique games, not raw variants', async () => {
  const data = {};
  for (let i = 0; i < 3; i++) {
    const id = `CUSA0002${i}`;
    data[`https://x/${id}-a.pkg`] = entry(`Game ${i}`, id);
    data[`https://x/${id}-b.pkg`] = entry(`Game ${i}`, id, { region: 'EUR' });
  }
  const p = providerWith(data);
  const first = await p.list({ limit: 2 });
  assert.equal(first.total, 3);
  assert.equal(first.pages, 2);
  assert.equal(first.items.length, 2);
  const second = await p.list({ page: 2, limit: 2 });
  assert.equal(second.items.length, 1);
});

test('groupVariants: false returns every raw variant', async () => {
  const p = providerWith({
    'https://x/a.pkg': entry('Same', 'CUSA00031'),
    'https://x/b.pkg': entry('Same', 'CUSA00031', { region: 'EUR' }),
  });
  assert.equal((await p.list()).total, 1);
  assert.equal((await p.list({ groupVariants: false })).total, 2);
});

test('a failed refresh keeps the source games and the old freshness stamp', async () => {
  const p = new ArchiveProvider({ catalogs: [] });
  p.sources = [{ id: 's1', type: 'url', location: 'https://x/one.json', label: 'one', enabled: true }];
  p._sourceGames.set('s1', [{ pkgUrl: 'https://x/kept.pkg', title: 'Kept', titleId: 'CUSA00041' }]);
  p.fetchedAt = 1234;
  p.loaded = true;
  p.fetchSourceGames = async () => {
    throw new Error('offline');
  };

  await p.refresh(true);

  assert.equal(p.games.length, 1, 'previous games survive a transient failure');
  assert.equal(p.fetchedAt, 1234, 'failed refresh must not look fresh for the whole TTL');
});

test('one failing source does not drop a succeeding source', async () => {
  const p = new ArchiveProvider({ catalogs: [] });
  p.sources = [
    { id: 'bad', type: 'url', location: 'https://x/bad.json', label: 'bad', enabled: true },
    { id: 'good', type: 'url', location: 'https://x/good.json', label: 'good', enabled: true },
  ];
  p._sourceGames.set('bad', [{ pkgUrl: 'https://x/old.pkg', title: 'Old', titleId: 'CUSA00042' }]);
  p.fetchedAt = 1234;
  p.loaded = true;
  p.fetchSourceGames = async (s) => {
    if (s.id === 'bad') throw new Error('offline');
    return [{ pkgUrl: 'https://x/new.pkg', title: 'New', titleId: 'CUSA00043' }];
  };

  await p.refresh(true);

  assert.deepEqual(
    p.games.map((g) => g.pkgUrl).sort(),
    ['https://x/new.pkg', 'https://x/old.pkg']
  );
  assert.notEqual(p.fetchedAt, 1234, 'a successful source advances freshness');
});
