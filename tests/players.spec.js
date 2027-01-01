// Joining by QR code, rematches, handicaps with a single finish, and personal bests (3.10).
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

const url = (f) => { const [file, query] = f.split('?'); return pathToFileURL(path.resolve(__dirname, '..', file)).href + (query ? '?' + query : ''); };

let errors;
test.beforeEach(({ context }) => { errors = []; context.on('weberror', (e) => errors.push(e.error().message)); });
test.afterEach(() => expect(errors, 'uncaught page errors').toEqual([]));

const open = async (p) => { await p.goto(url('index.html')); await p.locator('#enterBtn').click(); await expect(p.locator('#home')).toBeVisible(); };
// the third step of the start screen, with these players and any other set-up
const players = async (p, names, setup = {}) => {
  await open(p);
  await p.evaluate(({ names, setup }) => { Object.assign(S.setup, { mode: 'x01', start: 501, doubleOut: true, legs: 1, sets: 1, bulloff: false, hcap: false, hstart: {}, hsingle: {}, hkid: {}, players: names }, setup); saveSetup(); }, { names, setup });
  await p.locator('#modeSeg button[data-v="x01"]').click();
  await p.locator('#wizNext, #stepNext').click();
  await expect(p.locator('#plist')).toBeVisible();
};
// what the scorer sends to a TV window on the same device (the two apps use different channel names)
const tvSend = (p, d) => p.evaluate((d) => ['dartsapp-tv', 'jimsbar-tv'].forEach((c) => new BroadcastChannel(c).postMessage(Object.assign({ id: 'x' + Math.random(), t: Date.now() }, d))), d);
const throwDarts = (p, list) => p.evaluate((list) => { for (const [n, m] of list) input(mkDart(n, m), 'key'); }, list);
const rem = (p) => p.evaluate(() => { const s = deriveLeg(S.match); return { rem: s.rem, cur: s.cur, winner: s.winner, bust: !!(s.last && s.last.bust) }; });
// finished legs in the stats: each visit is one total made of three darts, finishing on a double unless `single`
const history = (p, name, legs, visit, o = {}) => p.evaluate(({ name, legs, visit, o }) => {
  for (let g = 0; g < legs; g++) {
    const m = { id: 'h' + name + g + (o.tag || ''), start: o.start || 501, doubleOut: true, players: [{ name, start: o.start || 501, single: !!o.single }, { name: 'Other', start: 501 }], legs: [], leg: { starter: 0, turns: [] } };
    for (let k = 0; k < 6; k++) m.leg.turns.push({ p: 0, darts: visit.map(([n, x]) => mkDart(n, x)) });
    if (o.finish) m.leg.turns.push({ p: 0, darts: o.finish.map(([n, x]) => mkDart(n, x)) });
    deriveLeg(m); DATA.legs.push(legRecord(m, m.leg, 0, o.finish ? 0 : 1));
  }
  saveData();
}, { name, legs, visit, o });
const calls = (p) => p.evaluate(() => { window.evs = []; window.said = []; tvEvent = (o) => evs.push(o); say = (t) => said.push(t); });

test.describe('rematch', () => {
  test('one tap at the game shot: same players and rules, the other player throws first, then back again', async ({ page: p }) => {
    await players(p, ['Dad', 'Alex'], { start: 'x01', custom: 40, legs: 1 });
    await p.locator('#startGame').click(); await calls(p);
    await throwDarts(p, [[20, 2]]);
    await p.locator('#mAgain').click();
    await expect(p.locator('#modal')).toBeHidden();
    expect(await p.evaluate(() => [S.match.leg.starter, S.match.start, S.match.players.map((x) => x.name), S.match.legs.length, DATA.matches.length])).toEqual([1, 40, ['Dad', 'Alex'], 0, 1]);
    expect(await p.evaluate(() => said.pop())).toBe('Alex to throw first. Game on!');
    await throwDarts(p, [[20, 2]]);
    await p.locator('#mNext').click(); await p.locator('#mRe').click();
    expect(await p.evaluate(() => [S.match.leg.starter, S.match.over])).toEqual([0, false]);
  });

  test('the throw still alternates by leg and by set after a rematch', async ({ page: p }) => {
    await players(p, ['Dad', 'Alex'], { start: 'x01', custom: 40, legs: 2, sets: 2 });
    await p.locator('#startGame').click();
    await p.evaluate(() => { S.match.over = true; newMatch(S.match); }); await calls(p);
    const starters = [];
    for (let i = 0; i < 3; i++) {
      starters.push(await p.evaluate(() => S.match.leg.starter));
      if (starters[i] === 1) await throwDarts(p, [[0, 0], [0, 0], [0, 0]]); // so that Dad wins every leg
      await throwDarts(p, [[20, 2]]); await p.locator('#mNext').click();
    }
    expect(starters).toEqual([1, 0, 0]);
    expect(await p.evaluate(() => said.find((t) => /^Set 2/.test(t)))).toBe('Set 2. Dad to throw first.');
  });

  test('a bull-off match has a bull-off again, with the other player first at the bull', async ({ page: p }) => {
    await players(p, ['Dad', 'Alex'], { bulloff: true });
    await p.locator('#startGame').click();
    await throwDarts(p, [[25, 2], [1, 1]]);
    await p.evaluate(() => { S.setup.bulloff = false; newMatch(S.match); });
    expect(await p.evaluate(() => S.match.bull.rounds[0].active)).toEqual([1, 0]);
  });

  test('killer and cricket: the next player goes first, and same numbers stay with their owners', async ({ page: p }) => {
    await open(p);
    const r = await p.evaluate(() => {
      S.setup.players = ['Ann', 'Bob', 'Cy']; newParty('cricket'); S.party.winner = [0]; partyModal(); $('#pmAgain').click(); const c = S.party.players;
      newKiller(); S.killer.fixed = [4, 5, 6]; S.killer.winner = 0; killerModal(); $('#kmSame').click(); return [c, S.killer.players, S.killer.fixed];
    });
    expect(r).toEqual([['Bob', 'Cy', 'Ann'], ['Bob', 'Cy', 'Ann'], [5, 6, 4]]);
  });

  test('the match over table counts every dart once', async ({ page: p }) => {
    await players(p, ['Dad', 'Alex'], { start: 'x01', custom: 60 });
    await p.locator('#startGame').click();
    await throwDarts(p, [[20, 1], [20, 2]]); await p.locator('#mNext').click();
    expect(await p.locator('.mt tr').nth(1).locator('td').allTextContents()).toEqual(['DAD', '1', '90.0', '60', '2']);
  });
});

test.describe('handicap', () => {
  test('Kid gives a lower start and a finish on a single, and is remembered for that name', async ({ page: p }) => {
    await players(p, ['Dad', 'Alex']);
    await expect(p.locator('.hline')).toHaveCount(0);
    await p.locator('#hcapToggle').click();
    await p.locator('[data-kid="1"]').click();
    await expect(p.locator('[data-h="1"]')).toHaveValue('201');
    await expect(p.locator('[data-hf="1"]')).toHaveValue('1');
    await expect(p.locator('[data-h="0"]')).toHaveValue('501');
    await p.locator('#plist [data-x="1"]').click();
    await p.locator('#addPlayer').click(); await p.locator('#plist input').nth(1).fill('alex'); await p.locator('#plist input').nth(1).blur();
    await expect(p.locator('[data-h="1"]')).toHaveValue('201');
    await p.locator('[data-h="1"]').selectOption('151');
    await p.locator('#startGame').click();
    expect(await p.evaluate(() => S.match.players.map((x) => [x.start, x.single]))).toEqual([[501, false], [151, true]]);
    expect(await p.evaluate(() => { newMatch(S.match); return S.match.players.map((x) => [x.start, x.single]); })).toEqual([[501, false], [151, true]]);
  });

  test('the child goes out on a single while the adult still needs a double', async ({ page: p }) => {
    await players(p, ['Dad', 'Alex'], { start: 'x01', custom: 20, hcap: true, hsingle: { alex: true } });
    await p.locator('#startGame').click();
    await throwDarts(p, [[20, 1]]);
    expect(await rem(p)).toMatchObject({ bust: true, winner: null, cur: 1 });
    await throwDarts(p, [[19, 1]]);
    expect(await rem(p)).toMatchObject({ rem: [20, 1], bust: false });
    await expect(p.locator('#strip')).toContainText('Requires 1');
    await throwDarts(p, [[1, 1]]);
    expect((await rem(p)).winner).toBe(1);
    await p.locator('#mNext').click();
    const L = await p.evaluate(() => DATA.legs.map((l) => [l.player, l.dbl, l.dAtt, l.won]));
    expect(L).toEqual([['Dad', true, 1, false], ['Alex', false, 0, true]]);
  });

  test('fair starts: the stronger player stays, the others start where they need about as many visits', async ({ page: p }) => {
    await players(p, ['Dad', 'Alex', 'New'], { hcap: true, hsingle: { alex: true }, hkid: { alex: true } });
    await p.locator('#fairBtn').click();
    await expect(p.locator('#toast')).toContainText('need 3 finished X01 legs');
    await history(p, 'Dad', 4, [[20, 1], [20, 1], [20, 1]]);
    await history(p, 'Alex', 4, [[20, 1], [5, 1], [1, 1]]);
    await p.locator('#fairBtn').click();
    await expect(p.locator('#toast')).toContainText('New: no average yet');
    const v = await p.locator('[data-h]').evaluateAll((a) => a.map((x) => +x.value));
    expect(v[0]).toBe(501); expect(v[2]).toBe(501);
    expect(v[1]).toBeGreaterThanOrEqual(201); expect(v[1]).toBeLessThanOrEqual(351);
  });

  test('shown for X01 and an X01 knockout, not for other games, and the knockout uses it', async ({ page: p }) => {
    await players(p, ['Dad', 'Alex', 'Sam'], { hcap: true, hkid: { alex: true }, hsingle: { alex: true } });
    await expect(p.locator('#hcapWrap')).toBeVisible();
    await p.evaluate(() => { S.setup.mode = 'cricket'; renderHome(); });
    await expect(p.locator('#hcapWrap')).toBeHidden(); await expect(p.locator('.hline')).toHaveCount(0);
    const r = await p.evaluate(() => { S.setup.mode = 'ko'; S.setup.ko = { game: 'x01', draw: 'list', fmt: 'league' }; renderHome(); const n = $$('.hline').length; newKO();
      for (let i = 0; i < 3; i++) { koPlay(); const k = S.match.players.findIndex((x) => x.name === 'Alex'); if (k >= 0) return [n, S.match.players[k].start, S.match.players[k].single]; koResult(S.match.ko, S.match.players[0].name, [1, 0]); store.del(Object.keys(localStorage).find((x) => /match$/.test(x))); } });
    expect(r).toEqual([3, 201, true]);
  });

  test('the TV says who finishes on singles', async ({ page: p }) => {
    await players(p, ['Dad', 'Alex'], { hcap: true, hkid: { alex: true }, hsingle: { alex: true } });
    await p.locator('#startGame').click();
    const x = await p.evaluate(() => tvX01(S.match));
    await p.goto(url('tv.html'));
    await tvSend(p, { k: 'snap', live: true, title: '', x: Object.assign(x, { h2h: null }) });
    await expect(p.locator('.sb .meta').nth(1)).toHaveText('FROM 201 · SINGLES OUT');
    await expect(p.locator('.sb .meta').nth(0)).not.toContainText('SINGLES');
  });
});

test.describe('personal bests', () => {
  const game = async (p, o = {}) => { await players(p, ['Dad', 'Alex'], o); await p.locator('#startGame').click(); await calls(p); };

  test('a best visit is called once per new best, needs a few legs first, and never for a bust', async ({ page: p }) => {
    await open(p); await history(p, 'Dad', 3, [[20, 1], [20, 1], [5, 1]]); // best 45; Alex has no history
    await game(p, { start: 501 });
    const pbs = () => p.evaluate(() => evs.filter((e) => e.type === 'pb' || e.pb).map((e) => [e.type, e.name, e.value]));
    await throwDarts(p, [[20, 1], [20, 1], [5, 1], [20, 1], [20, 1], [20, 1]]);
    expect(await pbs()).toEqual([]);
    await throwDarts(p, [[20, 1], [20, 1], [20, 1], [1, 1], [1, 1], [1, 1], [20, 1], [20, 1], [19, 1], [1, 1], [1, 1], [1, 1], [20, 3], [20, 1], [20, 1]]);
    expect(await pbs()).toEqual([['pb', 'Dad', 60], ['ton', 'Dad', 100]]);
    expect(await p.evaluate(() => said.includes('A personal best, Dad!'))).toBe(true);
  });

  test('a misread put right after the third dart still gets its call', async ({ page: p }) => {
    await open(p); await history(p, 'Dad', 3, [[20, 1], [20, 1], [5, 1]]);
    await game(p);
    await throwDarts(p, [[20, 1], [5, 1], [20, 1]]);
    await p.evaluate(() => { openFix(refOf(stripVisit(), 1)); replaceDart(1, mkDart(20, 1), 'key'); });
    expect(await p.evaluate(() => evs.filter((e) => e.type === 'pb').map((e) => [e.value, e.was]))).toEqual([[60, 45]]);
  });

  test('best finish and best average at the end of the match, on the TV event and the match over card', async ({ page: p }) => {
    await open(p); await history(p, 'Dad', 3, [[20, 1], [5, 1], [5, 1]], { start: 200, finish: [[20, 1]] });
    await p.evaluate(() => { DATA.legs.forEach((l) => { l.co = 20; l.dbl = true; l.won = true; }); saveData(); });
    await game(p, { start: 'x01', custom: 200 });
    await throwDarts(p, [[20, 3], [1, 1], [1, 1], [1, 1], [1, 1], [1, 1], [20, 3], [1, 1], [1, 1], [1, 1], [1, 1], [1, 1], [18, 1], [10, 1], [16, 1], [1, 1], [1, 1], [1, 1], [0, 0], [0, 0], [0, 0], [1, 1], [1, 1], [1, 1], [0, 0], [16, 2]]);
    const gs = await p.evaluate(() => evs.find((e) => e.type === 'gameshot'));
    expect(gs.pb).toBe('finish'); expect(gs.pba).toEqual([{ name: 'Dad', what: 'average', v: 42.9, was: 28.4 }]);
    await expect(p.locator('#mbox .tdf')).toContainText('Personal best finish');
    await p.locator('#mNext').click();
    await expect(p.locator('.pbl')).toHaveText(['Dad personal best score: 62 (was 30)', 'Dad personal best finish: 32 (was 20)', 'Dad personal best average: 42.9 (was 28.4)']);
  });

  test('the TV shows a best score, and a best average after the game shot', async ({ page: p }) => {
    await p.goto(url('tv.html'));
    await tvSend(p, { k: 'ev', type: 'pb', name: 'Alex', what: 'score', value: 85, was: 60 });
    await expect(p.locator('.fpb')).toContainText('PERSONAL BEST'); await expect(p.locator('.fpb')).toContainText('WAS 60');
    await tvSend(p, { k: 'ev', type: 'gameshot', level: 'match', name: 'Alex', value: 40, pb: 'finish', pba: [{ name: 'Alex', what: 'average', v: 45.3, was: 41 }], darts: ['D20'], stats: [] });
    await expect(p.locator('.fgs')).toContainText('PERSONAL BEST FINISH');
    await expect(p.locator('.fpb').last()).toContainText('45.3', { timeout: 8000 });
  });
});

test.describe('join by QR code', () => {
  const guest = async (browser, net, link) => { const c = await browser.newContext({ viewport: { width: 390, height: 844 } }); c.on('weberror', (e) => errors.push(e.error().message)); await relay(c, net); const g = await c.newPage(); await g.goto(link); return g; };
  const join = async (g, name) => { await g.locator('#joinName').fill(name); await g.locator('#joinGo').click(); };

  test('friends scan, type a name and appear in the list; the game starting reaches their phones', async ({ page: p, context, browser }) => {
    const net = newNet(); await relay(context, net);
    await players(p, ['Dad', 'Player 2']);
    await p.locator('#joinBtn').click();
    await expect(p.locator('#joinStat')).toHaveText('Ready to scan');
    const link = await p.evaluate(() => joinURL());
    const a = await guest(browser, net, link), b = await guest(browser, net, link);
    await expect(a.locator('#joinWhat')).toHaveText('X01 with Dad and Player 2');
    await join(a, 'Sam');
    await expect(a.locator('#join h2')).toHaveText('You’re in, Sam');
    await expect(p.locator('#joinList')).toHaveText('DadSam');
    await join(b, 'sam');
    await expect(b.locator('#joinMsg')).toContainText('Someone else has joined with that name');
    await join(b, 'Jo<b>');
    await expect(b.locator('#join h2')).toHaveText('You’re in, Jo<b>');
    await p.locator('#joinDone').click();
    expect(await p.evaluate(() => S.setup.players)).toEqual(['Dad', 'Sam', 'Jo<b>']);
    // a change of name replaces the old one; leaving takes it out
    await b.locator('[data-j="edit"]').click(); await join(b, 'Jo');
    await expect(b.locator('#join h2')).toHaveText('You’re in, Jo');
    expect(await p.evaluate(() => S.setup.players)).toEqual(['Dad', 'Sam', 'Jo']);
    await b.locator('[data-j="leave"]').click();
    await expect.poll(() => p.evaluate(() => S.setup.players)).toEqual(['Dad', 'Sam']);
    await expect(b.locator('#joinName')).toBeVisible();
    // reloading the phone's page keeps its place
    await a.reload(); await expect(a.locator('#join h2')).toHaveText('You’re in, Sam');
    await p.locator('#startGame').click();
    await expect(a.locator('#join h2')).toHaveText('Game on, Sam!');
    await expect(b.locator('#join h2')).toHaveText('The game has started');
    expect(await p.evaluate(() => S.match.players.map((x) => x.name))).toEqual(['Dad', 'Sam']);
    await expect.poll(() => p.evaluate(() => JOIN.relays.every((r) => r.dead))).toBe(true);
    await a.context().close(); await b.context().close();
  });

  test('a phone with a regular\'s name takes that place, a full game says so, and typing here is not disturbed', async ({ page: p, context, browser }) => {
    const net = newNet(); await relay(context, net);
    await players(p, ['Dad', 'Sam', 'A', 'B', 'C', 'D', 'E']);
    await p.locator('#joinBtn').click(); await expect(p.locator('#joinStat')).toHaveText('Ready to scan');
    const link = await p.evaluate(() => joinURL()); await p.locator('#joinDone').click();
    await p.locator('#plist input').nth(6).fill('Eve');
    const a = await guest(browser, net, link), b = await guest(browser, net, link), c = await guest(browser, net, link);
    await join(a, 'SAM'); await expect(a.locator('#join h2')).toContainText('You’re in');
    await join(b, 'Zoe'); await expect(b.locator('#join h2')).toHaveText('You’re in, Zoe');
    expect(await p.evaluate(() => [S.setup.players, document.activeElement.value])).toEqual([['Dad', 'Sam', 'A', 'B', 'C', 'D', 'Eve', 'Zoe'], 'Eve']);
    await join(c, 'Ann'); await expect(c.locator('#joinMsg')).toHaveText('The game is full.');
    for (const g of [a, b, c]) await g.context().close();
  });
});
