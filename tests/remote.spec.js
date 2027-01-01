// 4.2: remote play, one match on two scoring devices, through a pretend relay. The same file is used in both apps.
const { test, expect } = require('@playwright/test');
const path = require('path');
const { pathToFileURL } = require('url');
const { newNet, relay } = require('./relay');

// these tests tap the keypad, so where no screen has been picked they get Rows; the Board, the standard screen, has its own.
// (Read, not stored: storing anything this early makes Chromium forget what a page saved just before a reload.)
test.beforeEach(({ context }) => context.addInitScript(() => {
  const get = Storage.prototype.getItem, std = { 'oche.screen': '"rows"', 'oche.input': '"keypad"', 'oche.bdStd': '1' };
  Storage.prototype.getItem = function (k) { return get.call(this, k) ?? std[k] ?? null; };
}));

// REMOTE_OTHER=/path/to/the/other/app runs the friend's side in that app, to check that the two apps play each other
const url = (f, dir) => { const [file, query] = f.split('?'); return pathToFileURL(path.resolve(dir || path.join(__dirname, '..'), file)).href + (query ? '?' + query : ''); };
const OTHER = process.env.REMOTE_OTHER;
let errors, extra;
test.beforeEach(() => { errors = []; extra = []; });
test.afterEach(async () => { for (const c of extra) await c.close().catch(() => {}); expect(errors, 'uncaught page errors').toEqual([]); });

const device = async (browser, net, name, dir, query = '') => {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 } }); extra.push(c); c.on('weberror', (e) => errors.push(name + ': ' + e.error().message));
  await relay(c, net); const p = await c.newPage(); await p.goto(url('index.html' + query, dir));
  await p.evaluate((n) => { Object.assign(S.setup, { mode: 'x01', start: 501, doubleOut: true, legs: 1, sets: 1, bulloff: false, hcap: false, hstart: {}, hsingle: {}, hkid: {}, players: [n, 'Player 2'] }); saveSetup(); renderHome(); window.said = []; say = (t) => said.push(t); }, name);
  await p.locator('#enterBtn').click(); await expect(p.locator('#home')).toBeVisible(); return p;
};
const lobby = async (p) => { await p.locator('#modeSeg button[data-v="x01"]').click(); await p.locator('#wizNext, #stepNext').click(); await expect(p.locator('#plist')).toBeVisible(); await p.locator('#rpBtn').click(); await expect(p.locator('#rpShown')).toBeVisible(); };
// two devices in one match: Mark is the host, Jim the friend
const pair = async (browser, setup = {}) => {
  const net = newNet(), a = await device(browser, net, 'Mark'), b = await device(browser, net, 'Jim', OTHER);
  await a.evaluate((s) => { Object.assign(S.setup, s); saveSetup(); }, setup);
  await lobby(a); await lobby(b);
  await b.locator('#rpCode').fill(await a.locator('#rpShown').textContent()); await b.locator('#rpJoin').click();
  await expect(a.locator('#rpStat')).toHaveText('Jim is here'); await expect(b.locator('#rpStat')).toHaveText('Waiting for Mark to start');
  await a.locator('#rpGo').click();
  for (const p of [a, b]) await expect(p.locator('#play')).toBeVisible();
  return { net, a, b };
};
const darts = (p, l) => p.evaluate((l) => { for (const [n, m] of l) input(mkDart(n, m), 'key'); }, l);
const legs = (p) => p.evaluate(() => S.match.leg.turns.map((t) => t.p + ':' + t.darts.map((d) => d.label).join()).join(' '));
const both = async (a, b, want) => { for (const p of [a, b]) await expect.poll(() => legs(p)).toBe(want); };
const same = (a, b) => expect.poll(async () => { const [x, y] = [await a.evaluate(() => rpSig(S.match)), await b.evaluate(() => rpSig(S.match))]; return x === y; }).toBe(true);
const T = [[20, 3], [20, 3], [20, 3]], ONE = [[20, 1], [20, 1], [20, 1]];

test('a friend joins with the code, and each device scores only its own player', async ({ browser }) => {
  const { a, b } = await pair(browser);
  expect(await b.evaluate(() => S.match.players.map((p) => p.name))).toEqual(['Mark', 'Jim']);
  await darts(b, [[5, 1]]); expect(await legs(b)).toBe('');
  await darts(a, T); await both(a, b, '0:T20,T20,T20');
  expect(await b.evaluate(() => said.some((t) => /and eighty/i.test(t)))).toBe(true); // the caller works at both ends
  await darts(a, [[1, 1]]); await a.locator('#nextBtn').click(); expect(await legs(a)).toBe('0:T20,T20,T20');
  await darts(b, [[19, 1]]); await b.locator('#nextBtn').click();
  await both(a, b, '0:T20,T20,T20 1:19,Miss,Miss');
  await expect(a.locator('#play')).toContainText('482'); await expect(b.locator('#play')).toContainText('321');
});

test('Undo takes back your own dart at both ends, never the other player\'s; the same for changing a dart', async ({ browser }) => {
  const { a, b } = await pair(browser);
  await darts(a, ONE); await both(a, b, '0:20,20,20');
  await b.locator('#undoBtn').click(); await both(a, b, '0:20,20,20');
  expect(await b.evaluate(() => { openFix({ t: S.match.leg.turns[0], i: 0 }); return !!S.edit; })).toBe(false);
  await a.locator('#undoBtn').click(); await both(a, b, '0:20,20');
  await darts(a, [[5, 1]]); await both(a, b, '0:20,20,5'); await darts(b, ONE); await both(a, b, '0:20,20,5 1:20,20,20');
  await a.evaluate(() => { openFix({ t: S.match.leg.turns[0], i: 2 }); input(mkDart(20, 3), 'key'); });
  await both(a, b, '0:20,20,T20 1:20,20,20'); await same(a, b);
});

test('a whole match: legs, both sets of stats, and a rematch from either end', async ({ browser }) => {
  const { a, b } = await pair(browser, { start: 'x01', custom: 170, legs: 2 });
  await darts(a, [[20, 3], [20, 3], [25, 2]]);
  for (const p of [a, b]) await expect(p.locator('#mNext')).toBeVisible();
  await b.locator('#mNext').click(); // either player can move on
  await expect.poll(() => a.evaluate(() => S.match.legs.length + ':' + S.match.leg.starter)).toBe('1:1');
  await darts(b, [[0, 0], [0, 0], [0, 0]]); await both(a, b, '1:Miss,Miss,Miss');
  await darts(a, [[20, 3], [20, 3], [25, 2]]); await expect(b.locator('#mNext')).toBeVisible(); await a.locator('#mNext').click();
  for (const p of [a, b]) {
    await expect(p.locator('#mRe')).toBeVisible();
    expect(await p.evaluate(() => [DATA.legs.length, DATA.matches.length, DATA.matches[0].winner, DATA.legs.filter((l) => l.player === 'Mark' && l.won).length])).toEqual([4, 1, 'Mark', 2]);
  }
  await b.locator('#mRe').click();
  for (const p of [a, b]) await expect.poll(() => p.evaluate(() => [S.match.rp.n, S.match.over, S.match.first].join())).toBe('2,false,1');
  await darts(b, ONE); await both(a, b, '1:20,20,20');
});

test('the bull-off, sets and handicaps are shared too', async ({ browser }) => {
  const { a, b } = await pair(browser, { bulloff: true, legs: 2, sets: 2, hcap: true, hstart: { mark: 301 }, hsingle: { mark: true } });
  await darts(a, [[25, 1]]); await expect.poll(() => b.evaluate(() => bullCur(S.match))).toBe(1);
  await darts(b, [[25, 2]]); for (const p of [a, b]) await expect.poll(() => p.evaluate(() => !S.match.bull && S.match.first)).toBe(1);
  await darts(b, ONE); await both(a, b, '1:20,20,20'); await same(a, b);
  expect(await b.evaluate(() => [PST(S.match, 0), PST(S.match, 1), PDO(S.match, 0), PDO(S.match, 1), S.match.setsToWin])).toEqual([301, 501, false, true, 2]);
});

test('lost messages, a closed app and a reconnect all put themselves right', async ({ browser }) => {
  test.setTimeout(60000);
  const { a, b } = await pair(browser, { start: 'x01', custom: 170, legs: 3 });
  // the friend's device hears nothing for a whole leg and part of the next one
  await b.evaluate(() => { window.realGot = rpTake; rpTake = () => {}; });
  await darts(a, [[20, 3], [20, 3], [25, 2]]); await a.locator('#mNext').click();
  await b.evaluate(() => { rpTake = realGot; });
  await expect.poll(() => b.evaluate(() => S.match.legs.length), { timeout: 15000 }).toBe(1); await same(a, b);
  expect(await b.evaluate(() => [DATA.legs.length, DATA.legs.find((l) => l.player === 'Mark').co])).toEqual([2, 170]);
  await darts(b, ONE); await both(a, b, '1:20,20,20');
  // the friend closes the app; the match waits, the host throws on, and Resume picks it all up
  await b.reload(); await darts(a, ONE); await a.evaluate(() => { RP.t = Date.now() - 20000; rpPill(); }); await expect(a.locator('#rpPill')).toHaveText('Waiting for Jim to reconnect');
  await b.locator('#enterBtn').click(); await b.locator('#resumeBtn').click();
  await both(a, b, '1:20,20,20 0:20,20,20'); await expect(a.locator('#rpPill')).toBeHidden(); await same(a, b);
  await b.locator('#playBack').click(); await expect(a.locator('#rpPill')).toHaveText('Jim has left. The match is saved.');
});

test('a third device cannot get in, and nonsense on the code is ignored', async ({ browser }) => {
  const { net, a, b } = await pair(browser), c = await device(browser, net, 'Sam', undefined, '?play=' + await a.evaluate(() => RP.code));
  await expect(c.locator('#rpStat')).toHaveText('Somebody else is already in that game.');
  await c.evaluate(() => { const bad = { id: 'm1234567', start: 501, lw: 1, sw: 1, sn: 1, li: 0, first: 0, ln: 0, pl: [['<img src=x onerror=boom()>', 0, 0, 0, 501, 0], ['x', 0, 0, 0, 501, 0]], leg: [0, [[0, [['<b>', 3]]]]] }; for (let i = 0; i < 3; i++) rpPost({ k: 'm', n: 9, rev: 9, m: bad }); });
  await darts(a, ONE); await both(a, b, '0:20,20,20');
  expect(await b.evaluate(() => [rpOpenPack({}), rpOpenPack({ id: 'm1234567', start: 501, lw: 1, sw: 1, sn: 1, li: 0, first: 0, ln: 0, pl: [['a', 0, 0, 0, 501, 0], ['b', 0, 0, 0, 501, 0]], leg: [0, [[0, [['<b>', 3]]]]] })])).toEqual([null, null]);
});

test('both devices show the match on their own TV, and an ordinary game stops listening', async ({ browser }) => {
  const { a, b } = await pair(browser); await darts(a, ONE); await both(a, b, '0:20,20,20');
  for (const p of [a, b]) { const s = await p.evaluate(() => JSON.stringify(tvSnap())); expect(s).toContain('441'); expect(s).toContain('501'); }
  expect(await a.evaluate(() => { goHome('play'); newMatch(); return [RP.on, !!S.match.rp]; })).toEqual([false, false]);
  await expect(a.locator('#rpPill')).toBeHidden();
});

test('Clear and the Undo after it reach the friend; nobody can clear the other player\'s visit', async ({ browser }) => {
  const { a, b } = await pair(browser); await darts(a, ONE); await both(a, b, '0:20,20,20');
  await b.evaluate(() => clearVisit()); await both(a, b, '0:20,20,20');
  await a.evaluate(() => clearVisit()); await both(a, b, '');
  await a.locator('#undoBtn').click(); await both(a, b, '0:20,20,20');
  await darts(b, [[19, 1]]); await both(a, b, '0:20,20,20 1:19'); await a.evaluate(() => clearVisit()); await both(a, b, '0:20,20,20 1:19'); await same(a, b);
});
