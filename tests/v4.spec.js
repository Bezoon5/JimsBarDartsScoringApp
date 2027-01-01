// 4.0: the computer opponent, player profiles and walk-ons, badges and the monthly table. The same file is used in both apps.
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
const players = async (p, names, setup = {}, game = 'x01') => {
  await open(p);
  await p.evaluate(({ names, setup }) => { Object.assign(S.setup, { mode: 'x01', start: 501, doubleOut: true, legs: 1, sets: 1, bulloff: false, hcap: false, hstart: {}, hsingle: {}, hkid: {}, players: names }, setup); saveSetup(); }, { names, setup });
  await p.locator(`#modeSeg button[data-v="${game}"]`).click();
  await p.locator('#wizNext, #stepNext').click();
  await expect(p.locator('#plist')).toBeVisible();
};
const throwDarts = (p, list) => p.evaluate((list) => { for (const [n, m] of list) input(mkDart(n, m), 'key'); }, list);
const spy = (p) => p.evaluate(() => { window.evs = []; window.said = []; tvEvent = (o) => evs.push(o); say = (t) => said.push(t); });
const quick = (p) => p.evaluate(() => { BOT.first = BOT.next = 0; });
const never = (p) => p.evaluate(() => { BOT.first = BOT.next = 1e9; });
// a finished X01 match, saved the way the app saves one. `w` wins with `visit` (three darts) each time and `finish`
const match = (p, o) => p.evaluate((o) => {
  const m = { id: 'h' + Math.random().toString(36).slice(2), start: o.start || 501, doubleOut: true, legsToWin: 1, players: o.names.map((name) => ({ name, legs: 0, legsTotal: 0 })), legs: [], leg: { starter: 0, turns: [] } };
  const D = (l) => l.map(([n, x]) => mkDart(n, x)), low = o.low || [[1, 1], [1, 1], [1, 1]];
  for (let k = 0; k < (o.visits || 0); k++) o.names.forEach((_, i) => m.leg.turns.push({ p: i, darts: D(i === o.w ? o.visit : low) }));
  m.leg.turns.push({ p: o.w, darts: D(o.finish) }); m.players[o.w].legsTotal = 1;
  const at = new Date(o.date || Date.now()).getTime(), now = Date.now; Date.now = () => at;
  o.names.forEach((_, i) => DATA.legs.push(legRecord(m, m.leg, i, o.w))); recordMatch(m, o.w); Date.now = now;
}, o);
const EASY = { start: 40, finish: [[20, 2]] };

test.describe('computer opponent', () => {
  test('each level really plays at about its average', async ({ page: p }) => {
    await open(p);
    const got = await p.evaluate(() => {
      say = () => {}; tvEvent = () => {}; renderPlay = () => {}; persistGame = () => {}; const out = [];
      for (const [avg] of BOT_LEVELS) {
        let sc = 0, nd = 0; const mm = botMM(avg);
        for (let i = 0; i < 250; i++) {
          let rem = 501;
          for (let v = 0; v < 400 && rem; v++) { let s = rem, bust = false;
            for (let k = 3; k > 0; k--) { const r = s <= 170 ? checkout(s, k, true) : null, h = r || s > 170 ? null : setupHint(s, k, true), d = botDart(r ? r.route[0] : h ? h.t : { n: 20, m: 3 }, mm);
              nd++; s -= d.v; if (s < 0 || s === 1 || (s === 0 && d.m !== 2)) { bust = true; break; } if (!s) break; }
            if (!bust) { sc += rem - s; rem = s; } }
        }
        out.push([avg, sc / nd * 3]);
      }
      return out;
    });
    for (const [want, is] of got) { expect(is).toBeGreaterThan(want * 0.9); expect(is).toBeLessThan(want * 1.1); }
  });

  test('add it, pick a level, and it throws its three darts by itself', async ({ page: p }) => {
    await players(p, ['Mark', 'Player 2']);
    await p.locator('#botBtn').click();
    await expect(p.locator('#botBtn')).toBeHidden();
    await p.locator('.botl').selectOption('Computer 60');
    expect(await p.evaluate(() => S.setup.players)).toEqual(['Mark', 'Computer 60']);
    await p.locator('#startGame').click(); await quick(p);
    await p.waitForTimeout(500);
    expect(await p.evaluate(() => S.match.leg.turns.length)).toBe(0); // it waits for its turn
    await throwDarts(p, [[20, 1], [20, 1], [20, 1]]);
    await expect.poll(() => p.evaluate(() => S.match.leg.turns.map((t) => t.darts.length).join())).toBe('3,3');
    const d = await p.evaluate(() => S.match.leg.turns[1].darts.map((d) => [d.a, d.n === scoreAt(d.x, d.y)[0]]));
    expect(d).toEqual([[false, true], [false, true], [false, true]]); // real places on the board, for the TV
    expect(await p.evaluate(() => deriveLeg(S.match).cur)).toBe(0);
  });

  test('keys do nothing while it throws, Next hurries it up, and it waits for a change to be finished', async ({ page: p }) => {
    await players(p, ['Mark', 'Computer 45']);
    await p.locator('#startGame').click(); await never(p);
    await throwDarts(p, [[20, 1], [20, 1], [20, 1]]);
    await throwDarts(p, [[20, 3]]);
    expect(await p.evaluate(() => S.match.leg.turns.length)).toBe(1);
    expect(await p.evaluate(() => { openFix({ t: S.match.leg.turns[0], i: 0 }); return botBusy(); })).toBe(true);
    await throwDarts(p, [[5, 1]]);
    expect(await p.evaluate(() => S.match.leg.turns[0].darts[0].label)).toBe('5');
    await p.evaluate(() => closeFix());
    await p.locator('#nextBtn').click();
    expect(await p.evaluate(() => S.match.leg.turns.map((t) => t.darts.length))).toEqual([3, 3]);
  });

  test('Undo takes back your own last dart, with the computer\'s visit', async ({ page: p }) => {
    await players(p, ['Mark', 'Computer 45']);
    await p.locator('#startGame').click(); await never(p);
    await throwDarts(p, [[20, 1], [19, 1], [18, 1]]);
    await p.locator('#nextBtn').click();
    await p.locator('#undoBtn').click();
    expect(await p.evaluate(() => S.match.leg.turns.map((t) => t.darts.map((d) => d.label).join()))).toEqual(['20,19']);
  });

  test('it finishes games of every kind', async ({ page: p }) => {
    test.setTimeout(120000);
    await open(p);
    const r = await p.evaluate(() => {
      say = () => {}; tvEvent = () => {}; const out = {}; BOT.first = BOT.next = 1e9;
      const run = (g) => { let n = 0; while (!g.over && !g.pending && n++ < 4000) { if (botTurn() >= 0) botThrow(); else addDart(botDart({ n: 1, m: 1 }, 60)); } return n < 4000 && !!(g.over || g.pending); };
      S.setup.players = ['Mark', 'Computer 95'];
      S.setup.bulloff = true; newMatch(); out.x01 = run(S.match); S.setup.bulloff = false;
      for (const t of ['atc', 'shanghai', 'cricket', 'bobs', 'halveit', 'countup']) { newParty(t); out[t] = run(S.party); }
      S.setup.cr = { score: 'cut' }; newParty('cricket'); out.cut = run(S.party);
      for (const assign of ['throw', 'random']) { S.setup.k.assign = assign; newKiller(); out[assign] = run(S.killer); }
      return out;
    });
    expect(Object.values(r).every(Boolean), JSON.stringify(r)).toBe(true);
  });

  test('"My average" plays at yours; without one it says so', async ({ page: p }) => {
    await players(p, ['Mark', 'My average']);
    await expect(p.locator('.botl option:checked')).toHaveText(/needs 3 finished legs/);
    for (let i = 0; i < 3; i++) await match(p, { names: ['Mark', 'Alex'], w: 0, visits: 8, visit: [[20, 1], [20, 1], [20, 1]], finish: [[1, 1], [20, 1]] });
    const avg = await p.evaluate(() => { renderHome(); return botMine(['Mark']); });
    await expect(p.locator('.botl option:checked')).toHaveText('My own average · ' + avg.toFixed(1));
    await p.locator('#startGame').click();
    expect(await p.evaluate(() => botSkill(S.match))).toBe(avg);
  });

  test('it never shows up as a person in the stats, and needs somebody to play', async ({ page: p }) => {
    await players(p, ['Mark', 'Computer 45']);
    await match(p, Object.assign({ names: ['Mark', 'Computer 45'], w: 0 }, EASY));
    expect(await p.evaluate(() => [stPlayers(), pastPlayers().map((x) => x.name), seasonMonths()])).toEqual([['Mark'], ['Mark'], []]);
    await p.evaluate(() => { S.setup.players = ['Computer 45']; renderHome(); });
    await p.locator('#startGame').click();
    await expect(p.locator('#play')).toBeHidden();
  });

  test('the camera is not told to wait for darts the computer threw, and does not score while it throws', async ({ page: p }) => {
    await players(p, ['Mark', 'Computer 45']);
    await p.locator('#startGame').click(); await never(p);
    const r = await p.evaluate(() => {
      const out = []; cam.on = true; cam.auto = true; const go = (l) => { for (const [n, m] of l) addDart(mkDart(n, m)); };
      go([[20, 1], [20, 1], [20, 1]]); out.push(cam.awaitRemoval, botBusy()); cam.awaitRemoval = false; cam.showLast = true; out.push(botBusy());
      botRush(); out.push(cam.awaitRemoval, stripVisit().past, tvvMarks().length, botTurn()); cam.on = false; return out;
    });
    expect(r).toEqual([true, true, false, false, true, 3, -1]);
  });
});

test.describe('profiles and walk-ons', () => {
  const photo = async (p) => { const b = await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 900; c.height = 1200; const g = c.getContext('2d'); g.fillStyle = '#28a'; g.fillRect(0, 0, 900, 1200); g.fillStyle = '#fc9'; g.beginPath(); g.arc(450, 480, 260, 0, 7); g.fill(); return c.toDataURL('image/png').split(',')[1]; }); return { name: 'me.png', mimeType: 'image/png', buffer: Buffer.from(b, 'base64') }; };

  test('add a photo and a walk-on name from the player list; both stay with the player', async ({ page: p }) => {
    await players(p, ['Mark', 'Alex']);
    await p.locator('[data-pf="0"]').click();
    await p.locator('#pfNick').fill('The Flying Scotsman');
    await p.locator('#pfFile').setInputFiles(await photo(p));
    await expect(p.locator('.pfbox .face img')).toBeVisible();
    await expect(p.locator('#pfNick')).toHaveValue('The Flying Scotsman');
    await p.locator('#pfDone').click();
    await expect(p.locator('#plist .face img')).toHaveCount(1);
    expect(await p.evaluate(() => [profOf('mark').nick, picOK(profOf('mark').pic), profOf('mark').pic.length < 60000])).toEqual(['The Flying Scotsman', true, true]);
    expect(await p.evaluate(() => { linkName('mark', 'Dad'); return [profOf('Dad').nick, profOf('Mark').nick, Object.keys(PROF)]; })).toEqual(['The Flying Scotsman', 'The Flying Scotsman', ['dad']]);
  });

  test('nobody with a profile: no walk-ons. With one: each player, then the game', async ({ page: p }) => {
    await players(p, ['Mark', 'Alex']);
    await spy(p); await p.locator('#startGame').click();
    await expect(p.locator('#walk')).toBeHidden();
    expect(await p.evaluate(() => [said, evs.length])).toEqual([['Mark to throw first. Game on!'], 0]);
    await p.evaluate(() => { said.length = 0; goHome('play'); profPut('Mark', { nick: 'The Rocket' }); WALK.ms = 1200; newMatch(); });
    await expect(p.locator('#walk')).toContainText('The Rocket');
    await expect(p.locator('#walk .wkb')).toHaveText('Alex');
    await expect(p.locator('#walk')).toBeHidden();
    expect(await p.evaluate(() => [said, evs.map((e) => e.type)])).toEqual([['Please welcome, The Rocket, Mark!', 'And now, Alex!', 'Mark to throw first. Game on!'], ['walk', 'walk', 'walkend']]);
  });

  test('Skip, or the first dart, goes straight to the game; a rematch and Walk-ons off have none', async ({ page: p }) => {
    await players(p, ['Mark', 'Alex']);
    await p.evaluate(() => profPut('Alex', { nick: 'Ace' })); await spy(p);
    await p.locator('#startGame').click();
    await p.locator('#walkSkip').click();
    await expect(p.locator('#walk')).toBeHidden();
    expect(await p.evaluate(() => said.pop())).toBe('Mark to throw first. Game on!');
    expect(await p.evaluate(() => { newMatch(S.match); return WALK.on; })).toBe(false);
    expect(await p.evaluate(() => { newMatch(); const on = WALK.on; input(mkDart(20, 1), 'key'); return [on, WALK.on, S.match.leg.turns[0].darts.length]; })).toEqual([true, false, 1]);
    expect(await p.evaluate(() => { newMatch(); goHome('play'); const n = said.length; return [WALK.on, n === said.length]; })).toEqual([false, true]);
    await p.evaluate(() => setHome('settings')); await p.locator('#setList [data-p="players"]').click(); await p.locator('#setWalk').click();
    expect(await p.evaluate(() => { newMatch(); return WALK.on; })).toBe(false);
  });

  test('a linked TV shows the walk-on with the photo, which never crosses the relay readable', async ({ page: p, context, browser }) => {
    const net = newNet(), seen = [];
    await relay(context, net);
    const tvc = await browser.newContext({ viewport: { width: 1280, height: 720 } }); await relay(tvc, net);
    const tv = await tvc.newPage(); await tv.goto(url('tv.html'));
    const code = (await tv.locator('#tvCodeBig').textContent()).replace(/\s/g, '');
    await expect.poll(() => [...net.kept].some(([k, b]) => k.endsWith('/s') && /"pk":"[^"]{40}/.test(b.toString()))).toBe(true);
    const spyNet = { ws: { send: (b) => seen.push(b.toString('latin1')) }, topics: { has: () => true } }; net.clients.add(spyNet);
    await players(p, ['Mark', 'Alex']);
    await p.evaluate((c) => tvLink(c), code);
    await expect.poll(() => p.evaluate(() => !!(TVNET.tvStat && TVNET.tvStat.pk))).toBe(true);
    const file = await photo(p);
    await p.locator('[data-pf="0"]').click(); await p.locator('#pfFile').setInputFiles(file); await expect(p.locator('.pfbox .face img')).toBeVisible(); await p.locator('#pfDone').click();
    await p.locator('#startGame').click();
    await expect(tv.locator('.fwalk .wkb')).toHaveText('Mark');
    await expect(tv.locator('.fwalk .wkp img')).toBeVisible();
    const pic = await p.evaluate(() => profOf('Mark').pic);
    expect(await tv.locator('.fwalk .wkp img').getAttribute('src')).toBe(pic);
    expect(seen.length).toBeGreaterThan(0); expect(seen.some((x) => x.includes('data:image') || x.includes(pic.slice(60, 160)))).toBe(false);
    await p.locator('#walkSkip').click();
    await expect(tv.locator('.fwalk')).toHaveCount(0);
    await tvc.close();
  });

  test('a backup carries profiles; a made-up picture in one is refused', async ({ page: p }) => {
    await open(p);
    const r = await p.evaluate(() => { v4Restore({ prof: { mark: { nick: 'Ace', pic: 'https://x.test/a.png' }, al: { pic: 'data:image/svg+xml;base64,AAAA' } }, bdg: { mark: { ton: 5, nope: 1 } } }); return [PROF, DATA.bdg]; });
    expect(r).toEqual([{ mark: { nick: 'Ace' } }, { mark: { ton: 5 } }]);
  });
});

test.describe('badges and the monthly table', () => {
  test('a win brings its badges once, on the last card and the TV', async ({ page: p }) => {
    await players(p, ['Mark', 'Alex'], { start: 'x01', custom: 170 });
    await p.locator('#startGame').click(); await spy(p);
    await throwDarts(p, [[20, 3], [20, 3], [25, 2]]);
    await p.locator('#mNext').click();
    const got = await p.evaluate(() => S.match.newB.map((b) => b.name + ':' + b.id).sort());
    expect(got).toEqual(['Mark:a40', 'Mark:a60', 'Mark:bullf', 'Mark:fish', 'Mark:t140', 'Mark:ton', 'Mark:tonf', 'Mark:win1'].filter((x) => !/a[46]0/.test(x)));
    await expect(p.locator('#mbox .bdl').first()).toContainText('Mark new badge');
    expect(await p.evaluate(() => evs.filter((e) => e.type === 'badge').length)).toBe(4);
    await p.evaluate(() => { evs.length = 0; newMatch(S.match); });
    await throwDarts(p, [[0, 0], [0, 0], [0, 0], [20, 3], [20, 3], [25, 2]]);
    await p.locator('#mNext').click();
    expect(await p.evaluate(() => [evs.filter((e) => e.type === 'badge').length, S.match.newB])).toEqual([0, undefined]);
  });

  test('streaks, lower average, computer and all-rounder', async ({ page: p }) => {
    await open(p);
    for (let i = 0; i < 3; i++) await match(p, Object.assign({ names: ['Mark', 'Alex'], w: 0, date: `2026-10-0${i + 1}` }, EASY));
    let b = await p.evaluate(() => Object.keys(badgesOf('Mark')).sort());
    expect(b).toEqual(expect.arrayContaining(['win1', 'str3', 'one'])); expect(b).not.toContain('str5'); expect(b).not.toContain('cpu');
    expect(await p.evaluate(() => Object.keys(badgesOf('Alex')))).toEqual([]);
    await match(p, { names: ['Mark', 'My average'], w: 0, start: 40, finish: [[20, 2]] });
    await match(p, { names: ['Alex', 'Mark'], w: 0, visits: 5, visit: [[20, 1], [20, 1], [20, 1]], low: [[20, 1], [20, 1], [20, 1]], start: 340, finish: [[0, 0], [0, 0], [20, 2]], date: '2026-10-05' });
    expect(await p.evaluate(() => [badgesOf('Mark').cpu > 1, badgesOf('Mark').me > 1, badgesOf('Alex').steal > 1])).toEqual([true, true, true]);
    await p.evaluate(() => { for (const type of ['cricket', 'killer']) DATA.games.push({ id: type + '-0', game: type, type, player: 'Mark', date: Date.now(), multi: true, won: true, darts: [] }, { id: type + '-1', game: type, type, player: 'Alex', date: Date.now(), multi: true, won: false, darts: [] }); });
    expect(await p.evaluate(() => badgesOf('Mark').all > 1)).toBe(true);
  });

  test('badges outlive the old legs, and follow a renamed player', async ({ page: p }) => {
    await open(p);
    await match(p, { names: ['Mark', 'Alex'], w: 0, start: 170, finish: [[20, 3], [20, 3], [25, 2]], date: '2026-01-05' });
    const r = await p.evaluate(() => { const d = badgesOf('Mark').fish; for (let i = 0; i < 1500; i++) DATA.legs.push({ id: 'x' + i, player: 'Alex', darts: [], nd: 0 }); saveData(); renamePlayer('Mark', 'Dad'); return [DATA.legs.some((l) => l.co === 170), badgesOf('Dad').fish === d, d > 1]; });
    expect(r).toEqual([false, true, true]);
  });

  test('the table counts games between people, month by month, and names the winner of a finished month', async ({ page: p }) => {
    await open(p);
    await match(p, Object.assign({ names: ['Mark', 'Alex'], w: 0, date: '2026-10-05' }, EASY));
    await match(p, Object.assign({ names: ['Mark', 'Alex'], w: 1, date: '2026-10-06' }, EASY));
    await match(p, Object.assign({ names: ['Alex', 'Sam', 'Player 3'], w: 0, date: '2026-10-07' }, EASY));
    await match(p, Object.assign({ names: ['Sam', 'Computer 25'], w: 0, date: '2026-10-07' }, EASY));
    await match(p, Object.assign({ names: ['Mark', 'Sam'], w: 1, date: '2026-11-07' }, EASY));
    const k = 2026 * 12 + 9;
    expect(await p.evaluate((k) => monthTable(k).map((r) => [r.name, r.p, r.w, r.pts]), k)).toEqual([['Alex', 3, 2, 7], ['Mark', 2, 1, 4], ['Sam', 1, 0, 1]]);
    expect(await p.evaluate(() => [seasonMonths().length, badgesOf('Alex').month > 1, !!badgesOf('Mark').month])).toEqual([2, true, false]);
    await p.evaluate((k) => { S.st.tab = 'table'; setHome('stats'); SEA.k = k; renderSeason(); }, k);
    await expect(p.locator('#seaName')).toHaveText('October 2026');
    await expect(p.locator('#seaBody')).toContainText('Alex won the month');
    await p.locator('#seaNext').click(); await expect(p.locator('#seaName')).toHaveText('November 2026');
    await expect(p.locator('#badgeCard .bdg')).toHaveCount(25);
  });

  test('the table goes on the TV from the Stats tab, and comes off when you leave it', async ({ page: p }) => {
    await open(p); await match(p, Object.assign({ names: ['Mark', 'Alex'], w: 0 }, EASY));
    const r = await p.evaluate(() => { TVNET.code = '123456'; S.st.tab = 'table'; setHome('stats'); $('#seaTV').click(); const a = tvSnap(); setHome('play'); return [a.live, a.ko.html.includes('Mark'), tvSnap().live]; });
    expect(r).toEqual([true, true, false]);
  });
});
