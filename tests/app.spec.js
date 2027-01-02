// End-to-end and rules tests for the darts scorer.
// The app is a single self-contained index.html, so the tests open it straight from disk
// and check both the game engines (called in the page) and real taps on the keypad.
const { test, expect } = require('@playwright/test');
const path = require('path');
const { pathToFileURL } = require('url');

// these tests tap the keypad, so where no screen has been picked they get Rows; the Board, the standard screen, has its own.
// (Read, not stored: storing anything this early makes Chromium forget what a page saved just before a reload.)
test.beforeEach(({ context }) => context.addInitScript(() => {
  const get = Storage.prototype.getItem, std = { 'oche.screen': '"rows"', 'oche.input': '"keypad"', 'oche.bdStd': '1' };
  Storage.prototype.getItem = function (k) { return get.call(this, k) ?? std[k] ?? null; };
}));

const ROOT = path.resolve(__dirname, '..');
const page = (f) => pathToFileURL(path.join(ROOT, f)).href;

// Fail any test that throws an uncaught error in the page.
test.beforeEach(async ({ page: p }, info) => {
  info.pageErrors = [];
  p.on('pageerror', (e) => info.pageErrors.push(e.message));
});
test.afterEach(async ({}, info) => {
  expect(info.pageErrors, 'uncaught page errors').toEqual([]);
});

async function openApp(p) {
  await p.goto(page('index.html'));
  await p.locator('#enterBtn').click();
  await expect(p.locator('#home')).toBeVisible();
}

async function startGame(p, game = 'x01') {
  await openApp(p);
  // the Play tab is three steps: game, then rules, then players
  await p.locator(`#modeSeg button[data-v="${game}"]`).click();
  await p.locator('#stepNext').click();
  await p.locator('#startGame').click();
  await expect(p.locator('#play')).toBeVisible();
}

const tap = (p, n, m) => p.locator(`.k[data-n="${n}"][data-m="${m}"]`).locator('visible=true').first().click();
const x01 = (p) => p.evaluate(() => { const s = deriveLeg(S.match); return { rem: s.rem, cur: s.cur, winner: s.winner, bust: s.last && s.last.bust }; });

test.describe('pages load', () => {
  test('scorer opens on the splash and reaches the home screen', async ({ page: p }) => {
    await openApp(p);
    await expect(p.locator('#modeSeg')).toBeVisible();
  });

  test('the app is called @JimsPerfectBar', async ({ page: p }) => {
    await p.goto(page('index.html'));
    await expect(p).toHaveTitle('@JimsPerfectBar');
    await expect(p.locator('.fp-title b')).toHaveText('@JimsPerfectBar');
  });

  test('TV scoreboard shows a 6-digit link code', async ({ page: p }) => {
    await p.goto(page('tv.html'));
    await expect(p.locator('body')).toContainText(/\d{3} ?\d{3}/);
  });
});

test.describe('checkout guide', () => {
  test('every suggested double-out route is valid', async ({ page: p }) => {
    await p.goto(page('index.html'));
    const problems = await p.evaluate(() => {
      const out = [], bogey = [169, 168, 166, 165, 163, 162, 159];
      for (let s = 2; s <= 180; s++) for (let d = 1; d <= 3; d++) {
        const c = checkout(s, d, true);
        const finishable = s <= 170 && !bogey.includes(s);
        if (!c) { if (d === 3 && finishable) out.push(`no route for ${s}`); continue; }
        if (!finishable) out.push(`route for impossible ${s}`);
        const sum = c.route.reduce((a, x) => a + x.v, 0);
        if (sum !== s) out.push(`${s}: route adds to ${sum}`);
        if (c.route.length > d) out.push(`${s}: ${c.route.length} darts with ${d} left`);
        if (c.route[c.route.length - 1].m !== 2) out.push(`${s}: does not finish on a double`);
      }
      return out;
    });
    expect(problems).toEqual([]);
  });

  test('170 is T20 T20 Bull and 2 is D1', async ({ page: p }) => {
    await p.goto(page('index.html'));
    const r = await p.evaluate(() => [checkout(170, 3, true), checkout(2, 1, true)].map((c) => c.route.map((d) => d.n + 'x' + d.m)));
    expect(r).toEqual([['20x3', '20x3', '25x2'], ['1x2']]);
  });
});

test.describe('X01 rules (engine)', () => {
  // Replays a leg from synthetic darts, exactly as the app does after every dart, undo or correction.
  const leg = (p, start, doubleOut, visits) => p.evaluate(([start, doubleOut, visits]) => {
    const m = { start, doubleOut, players: [{ name: 'A', start }, { name: 'B', start }], legs: [], leg: { starter: 0, turns: [] } };
    visits.forEach((v, i) => m.leg.turns.push({ p: i % 2, darts: v.map(([n, mm]) => mkDart(n, mm)) }));
    const s = deriveLeg(m);
    return { rem: s.rem, winner: s.winner, busts: m.leg.turns.map((t) => t.bust) };
  }, [start, doubleOut, visits]);

  test('going below zero is a bust and the score stays', async ({ page: p }) => {
    await p.goto(page('index.html'));
    const r = await leg(p, 40, true, [[[20, 3]]]);
    expect(r).toEqual({ rem: [40, 40], winner: null, busts: [true] });
  });

  test('leaving 1 on double out is a bust', async ({ page: p }) => {
    await p.goto(page('index.html'));
    expect((await leg(p, 40, true, [[[13, 3]]])).busts).toEqual([true]);
  });

  test('finishing on a single is a bust with double out, a win without', async ({ page: p }) => {
    await p.goto(page('index.html'));
    expect(await leg(p, 20, true, [[[20, 1]]])).toEqual({ rem: [20, 20], winner: null, busts: [true] });
    expect(await leg(p, 20, false, [[[20, 1]]])).toEqual({ rem: [0, 20], winner: 0, busts: [false] });
  });

  test('bull counts as a double finish', async ({ page: p }) => {
    await p.goto(page('index.html'));
    expect((await leg(p, 50, true, [[[25, 2]]])).winner).toBe(0);
  });

  test('a nine-darter wins the leg', async ({ page: p }) => {
    await p.goto(page('index.html'));
    const T20 = [20, 3], M = [0, 0];
    const r = await leg(p, 501, true, [[T20, T20, T20], [M, M, M], [T20, T20, T20], [M, M, M], [T20, [19, 3], [12, 2]]]);
    expect(r.winner).toBe(0);
    expect(r.rem).toEqual([0, 501]);
  });
});

test.describe('X01 on the keypad', () => {
  test('a 180 then the next player throws', async ({ page: p }) => {
    await startGame(p);
    for (let i = 0; i < 3; i++) await tap(p, 20, 3);
    expect(await x01(p)).toMatchObject({ rem: [321, 501], cur: 1 });
  });

  test('undo takes back the last dart', async ({ page: p }) => {
    await startGame(p);
    await tap(p, 20, 3);
    await tap(p, 19, 1);
    await p.locator('#undoBtn').click();
    expect(await p.evaluate(() => deriveLeg(S.match).open.darts.map((d) => d.label))).toEqual(['T20']);
  });

  test('next player records missing darts as misses', async ({ page: p }) => {
    await startGame(p);
    await tap(p, 20, 1);
    await p.locator('#nextBtn').click();
    const s = await p.evaluate(() => { const st = deriveLeg(S.match); return { cur: st.cur, darts: st.last.darts.map((d) => d.label) }; });
    expect(s).toEqual({ cur: 1, darts: ['20', 'Miss', 'Miss'] });
  });

  test('the game in progress is saved for resume', async ({ page: p }) => {
    await startGame(p);
    await tap(p, 20, 3);
    const saved = await p.evaluate(() => Object.keys(localStorage).find((k) => /\.match$/.test(k) && localStorage.getItem(k) !== 'null'));
    expect(saved).toBeTruthy();
  });

  // 4.15
  test('an unfinished game offers Resume and New game', async ({ page: p }) => {
    const saved = () => p.evaluate(() => store.get('oche.match', null));
    await openApp(p);
    await expect(p.locator('#newBtn')).toBeHidden();
    await p.locator('#modeSeg button[data-v="x01"]').click();
    await p.locator('#stepNext').click();
    await p.locator('#startGame').click();
    await tap(p, 20, 3);
    await expect.poll(async () => (await saved()).leg.turns.length).toBe(1);
    const old = (await saved()).id;
    await p.waitForTimeout(300); // let Chromium write the saved game down before the reload

    await p.reload();
    await p.locator('#enterBtn').click();
    await expect(p.locator('#resumeBtn')).toBeVisible();
    await p.locator('#newBtn').click();
    await expect(p.locator('#resumeBtn')).toBeHidden();
    await expect(p.locator('#newBtn')).toBeHidden();

    // nothing is lost until another game starts
    expect((await saved()).id).toBe(old);
    await p.locator('#nav button[data-v="stats"]').click();
    await p.locator('#nav button[data-v="play"]').click();
    await expect(p.locator('#resumeBtn')).toBeVisible();

    await p.locator('#newBtn').click();
    await p.locator('#modeSeg button[data-v="x01"]').click();
    await p.locator('#stepNext').click();
    await p.locator('#startGame').click();
    await expect(p.locator('#play')).toBeVisible();
    const now = await saved();
    expect(now.id).not.toBe(old);
    expect(now.leg.turns).toHaveLength(0);
  });
});

// 4.16: every game is saved dart by dart and comes back after the app is closed
test.describe('Resume every game', () => {
  const reopen = async (p) => {
    await p.waitForTimeout(300); // let Chromium write the saved game down before the reload
    await p.reload();
    await p.locator('#enterBtn').click();
    await expect(p.locator('#home')).toBeVisible();
  };
  const state = (p) => p.evaluate(() => { const g = S.mode === 'killer' ? S.killer : S.party; return { mode: S.mode, id: g.id, type: g.type, players: g.players, o: g.o, assign: g.assign, darts: g.turns.map((t) => [t.p, t.darts.map((d) => d.label)]) }; });

  for (const game of ['killer', 'cricket', 'atc', 'shanghai', 'bobs', 'halveit', 'countup']) {
    test(`${game} comes back as it was left`, async ({ page: p }) => {
      await startGame(p, game);
      // four darts into the game, or two numbers picked and then two darts in Killer
      for (const n of game === 'killer' ? [20, 19, 20, 20] : [20, 1, 15, 20]) await p.evaluate((n) => addDart(mkDart(n, 1)), n);
      const was = await state(p);
      expect(was.darts.flatMap((t) => t[1])).toHaveLength(game === 'killer' ? 2 : 4);
      await reopen(p);
      await expect(p.locator('#newBtn')).toBeVisible();
      await p.locator('#resumeBtn').click();
      await expect(p.locator('#play')).toBeVisible();
      expect(await state(p)).toEqual(was);
      await p.evaluate(() => addDart(mkDart(3, 1)));
      expect((await state(p)).darts.flatMap((t) => t[1])).toHaveLength(game === 'killer' ? 3 : 5);
    });
  }

  test('a finished game is not offered, and is again if its last dart is undone', async ({ page: p }) => {
    await startGame(p, 'atc');
    await p.evaluate(() => { S.party.turns = []; S.party.o.bull = false; for (let n = 1; n <= 20; n++) { const t = S.party.turns; const L = t[t.length - 1]; if (!L || L.darts.length >= 3) { if (L) t.push({ p: 1, darts: [mkDart(0, 0), mkDart(0, 0), mkDart(0, 0)] }); t.push({ p: 0, darts: [] }); } if (n < 20) t[t.length - 1].darts.push(mkDart(n, 1)); } });
    await p.evaluate(() => addDart(mkDart(20, 1)));
    expect(await p.evaluate(() => [S.party.over, !!savedGame()])).toEqual([true, false]);
    await p.evaluate(() => partyUndo());
    expect(await p.evaluate(() => [S.party.over, savedGame().id === S.party.id])).toEqual([false, true]);
  });

  test('Resume brings back the game started last', async ({ page: p }) => {
    await startGame(p, 'x01');
    await p.evaluate(() => addDart(mkDart(20, 3)));
    await p.evaluate(() => goHome('play'));
    await p.locator('#newBtn').click();
    await p.locator('#modeSeg button[data-v="cricket"]').click();
    await p.locator('#stepNext').click();
    await p.locator('#startGame').click();
    await p.evaluate(() => addDart(mkDart(20, 3)));
    await reopen(p);
    await p.locator('#resumeBtn').click();
    expect(await p.evaluate(() => [S.mode, S.party && S.party.type])).toEqual(['party', 'cricket']);
  });

  test('X01 left on the leg won card comes back to it', async ({ page: p }) => {
    await openApp(p);
    await p.evaluate(() => { S.setup.mode = 'x01'; S.setup.start = 'x01'; S.setup.custom = 40; S.setup.legs = 2; S.setup.players = ['A', 'B']; saveSetup(); newMatch(); addDart(mkDart(20, 2)); });
    await expect(p.locator('#modal')).toBeVisible();
    await reopen(p);
    await p.locator('#resumeBtn').click();
    await expect(p.locator('#modal')).toBeVisible();
  });

  test('a cricket knockout match resumes from the draw, and ends with the knockout', async ({ page: p }) => {
    await openApp(p);
    await p.evaluate(() => { S.setup.mode = 'ko'; S.setup.ko.fmt = 'ko'; S.setup.ko.game = 'cricket'; S.setup.players = ['A', 'B', 'C', 'D']; saveSetup(); newKO(); koPlay(); addDart(mkDart(20, 3)); });
    const was = await state(p);
    await reopen(p);
    await expect(p.locator('#resumeBtn')).toBeHidden();
    await p.locator('#koResume').click();
    await expect(p.locator('#koPlay')).toHaveText('Resume match');
    await p.locator('#koPlay').click();
    expect(await state(p)).toEqual(was);
    await p.evaluate(() => openKO());
    await p.locator('#koEnd').click();
    await p.locator('#koEnd').click();
    expect(await p.evaluate(() => savedAll().length)).toBe(0);
  });
});

test.describe('Cricket', () => {
  const crk = (p, score, visits, n = 2) => p.evaluate(([score, visits, n]) => {
    const pm = { type: 'cricket', players: ['A', 'B', 'C'].slice(0, n), o: { score }, turns: [] };
    visits.forEach((v, i) => pm.turns.push({ p: i % n, darts: v.map(([a, b]) => mkDart(a, b)) }));
    const s = pDerive(pm);
    return { marks: s.marks, score: s.score, winners: s.winners };
  }, [score, visits, n]);

  test('a treble closes a number, extra marks score while it is open', async ({ page: p }) => {
    await p.goto(page('index.html'));
    const r = await crk(p, 'std', [[[20, 3], [20, 1], [19, 2]]]);
    expect(r.marks[0]).toEqual({ 20: 4, 19: 2 });
    expect(r.score).toEqual([20, 0]);
  });

  test('cut-throat gives the points to the opponents', async ({ page: p }) => {
    await p.goto(page('index.html'));
    expect((await crk(p, 'cut', [[[20, 3], [20, 3]]])).score).toEqual([0, 60]);
  });

  test('closing everything while ahead wins', async ({ page: p }) => {
    await p.goto(page('index.html'));
    const M = [0, 0];
    const v = [[[20, 3], [19, 3], [18, 3]], [M, M, M], [[17, 3], [16, 3], [15, 3]], [M, M, M], [[25, 2], [25, 1]]];
    expect((await crk(p, 'std', v)).winners).toEqual([0]);
  });

  test('plays from the keypad', async ({ page: p }) => {
    await startGame(p, 'cricket');
    await tap(p, 20, 3);
    expect(await p.evaluate(() => pDerive(S.party).marks[0][20])).toBe(3);
  });
});

test.describe('other games start and score', () => {
  for (const g of ['killer', 'atc', 'shanghai']) {
    test(g, async ({ page: p }) => {
      await startGame(p, g);
      for (let i = 0; i < 6; i++) await tap(p, (i % 20) + 1, 1);
      expect(await p.evaluate(() => S.mode)).toBe(g === 'killer' ? 'killer' : 'party');
    });
  }
});

test.describe('step-by-step start', () => {
  test('choose a game, then its rules, then the players, and back again', async ({ page: p }) => {
    await openApp(p);
    await expect(p.locator('#startGame')).toBeHidden();
    await p.locator('#modeSeg button[data-v="cricket"]').click();
    await expect(p.locator('#crOpts')).toBeVisible();
    await expect(p.locator('#modeSeg')).toBeHidden();
    await expect(p.locator('#plist')).toBeHidden();
    await p.locator('#stepNext').click();
    await expect(p.locator('#plist')).toBeVisible();
    await expect(p.locator('#crOpts')).toBeHidden();
    await p.locator('#stepBack').click();
    await expect(p.locator('#crOpts')).toBeVisible();
    await p.locator('#stepBack').click();
    await expect(p.locator('#modeSeg')).toBeVisible();
  });

  test('leaving a game comes back to the game list', async ({ page: p }) => {
    await startGame(p, 'x01');
    await p.evaluate(() => goHome('play'));
    await expect(p.locator('#modeSeg')).toBeVisible();
  });
});

test.describe('screen layout', () => {
  test('cricket keypad shows only 20 to 15, 25 and Bull', async ({ page: p }) => {
    await startGame(p, 'cricket');
    const nums = await p.locator('#kp .k').locator('visible=true').evaluateAll((ks) => ks.map((k) => k.dataset.n + 'x' + k.dataset.m));
    expect(nums.sort()).toEqual(['0x0', '25x1', '25x2', ...[15, 16, 17, 18, 19, 20].flatMap((n) => [1, 2, 3].map((m) => n + 'x' + m))].sort());
  });

  test('other games keep the full keypad', async ({ page: p }) => {
    await startGame(p, 'x01');
    expect(await p.locator('#kp .k').locator('visible=true').count()).toBe(63);
  });

  test('killer points sit above the hearts and get crossed off', async ({ page: p }) => {
    await startGame(p, 'killer');
    const card = p.locator('.kcard').first();
    const order = await card.locator('.kinfo > div').evaluateAll((d) => d.map((x) => x.className));
    expect(order.indexOf('kprog')).toBeLessThan(order.indexOf('klives'));
  });

  test('empty dart slots show a bullseye outline, not a dart', async ({ page: p }) => {
    await startGame(p, 'x01');
    await expect(p.locator('#strip .dslot svg.bullo')).toHaveCount(3);
  });
});

test.describe('release housekeeping', () => {
  test('the version in index.html matches version.json (or the update banner never clears)', async ({ page: p }) => {
    const fs = require('fs');
    const published = JSON.parse(fs.readFileSync(path.join(ROOT, 'version.json'), 'utf8')).version;
    await p.goto(page('index.html'));
    expect(await p.evaluate(() => APP_VERSION)).toBe(published);
  });

  test('the TV page has the same version (or an idle TV keeps reloading itself)', () => {
    const fs = require('fs');
    const published = JSON.parse(fs.readFileSync(path.join(ROOT, 'version.json'), 'utf8')).version;
    const tv = fs.readFileSync(path.join(ROOT, 'tv.html'), 'utf8').match(/var VER='([^']*)'/)[1];
    expect(tv).toBe(published);
  });
});

test.describe("Bob's 27, Halve-It and Count-Up", () => {
  const play = (p, type, o, visits, n = 1) => p.evaluate(([type, o, visits, n]) => {
    const pm = { type, players: ['A', 'B', 'C'].slice(0, n), o, turns: [] };
    visits.forEach((v, i) => pm.turns.push({ p: i % n, darts: v.map(([a, b]) => mkDart(a, b)) }));
    const s = pDerive(pm);
    return { score: s.score, winners: s.winners, round: s.round, tgt: s.tgt, rounds: s.rounds };
  }, [type, o, visits, n]);
  const M = [0, 0], MISS3 = [M, M, M];

  test("Bob's 27: a double adds, a blank round takes its value off", async ({ page: p }) => {
    await p.goto(page('index.html'));
    expect((await play(p, 'bobs', {}, [[[1, 2], [1, 2], M]])).score).toEqual([31]);
    const r = await play(p, 'bobs', {}, [[[1, 2], M, M], MISS3]);
    expect(r).toMatchObject({ score: [25], round: 3, tgt: 3 });
  });

  test("Bob's 27: ends after double 20, or the bull when chosen", async ({ page: p }) => {
    await p.goto(page('index.html'));
    const all = Array(20).fill(MISS3);
    expect(await play(p, 'bobs', {}, all)).toMatchObject({ score: [27 - 420], winners: [0], rounds: 20 });
    expect(await play(p, 'bobs', { bull: true }, all)).toMatchObject({ winners: null, tgt: 25, rounds: 21 });
    expect((await play(p, 'bobs', { bull: true }, [...all, [[25, 2], M, M]])).score).toEqual([27 - 420 + 50]);
  });

  test('Halve-It: target darts score, a blank round halves', async ({ page: p }) => {
    await p.goto(page('index.html'));
    expect((await play(p, 'halveit', {}, [[[15, 3], [20, 3], M], MISS3])).score).toEqual([22]);
    // round 3 is any double, round 6 any treble, round 9 the bull
    const r = await play(p, 'halveit', {}, [[[15, 1], M, M], [[16, 1], M, M], [[7, 2], M, M], [[17, 1], M, M], [[18, 1], M, M], [[5, 3], M, M], [[19, 1], M, M], [[20, 1], M, M], [[25, 1], M, M]]);
    expect(r).toMatchObject({ score: [15 + 16 + 14 + 17 + 18 + 15 + 19 + 20 + 25], winners: [0] });
  });

  test('Count-Up: highest total after the rounds wins', async ({ page: p }) => {
    await p.goto(page('index.html'));
    const T20 = [20, 3], ONE = [1, 1];
    const v = []; for (let i = 0; i < 8; i++) { v.push([T20, T20, T20]); v.push([ONE, ONE, ONE]); }
    expect(await play(p, 'countup', { rounds: 8 }, v, 2)).toMatchObject({ score: [1440, 24], winners: [1 - 1] });
  });

  for (const g of ['bobs', 'halveit', 'countup']) {
    test(`${g} plays from the keypad and records stats`, async ({ page: p }) => {
      await startGame(p, g);
      await tap(p, 1, 2);
      if (g !== 'halveit') await expect(p.locator('#strip')).toContainText('+');
      const rounds = await p.evaluate(() => pDerive(S.party).rounds);
      // two players (the default), three darts a round
      for (let i = 0; i < rounds * 6 - 1; i++) await tap(p, 20, 1);
      await expect(p.locator('#modal')).toBeVisible();
      expect(await p.evaluate((g) => DATA.games.filter((x) => x.type === g).length, g)).toBe(2);
    });
  }
});

test.describe('match history', () => {
  test('a finished X01 match appears with a report that can be copied', async ({ page: p, context }) => {
    await startGame(p);
    const T20 = () => tap(p, 20, 3), M = () => tap(p, 0, 0);
    // Player 1: 180, 180, 141 (T20 T19 D12); Player 2 misses
    for (const v of [[T20, T20, T20], [M, M, M], [T20, T20, T20], [M, M, M]]) for (const d of v) await d();
    await T20(); await tap(p, 19, 3); await tap(p, 12, 2);
    await expect(p.locator('#modal')).toBeVisible();
    await p.locator('#mNext').click(); // confirms the result, which saves the legs
    await p.evaluate(() => { hideModal(); goHome('play'); setHome('stats'); S.st.tab = 'matches'; S.st.player = 'Player 1'; renderStats(); });
    const row = p.locator('#histList .plrow').first();
    await expect(row).toContainText('X01');
    await expect(row).toContainText('Player 1 won');
    await row.click();
    await expect(p.locator('#mbox')).toContainText('Average');
    await expect(p.locator('#mbox')).toContainText('167.00');
    const text = await p.evaluate(() => histText(histReport(histAll()[0])));
    expect(text).toContain('Winner: Player 1');
    expect(text).toContain('180s 2');
    expect(text).toContain('high out 141');
    expect(text).toContain('best leg 9 darts');
  });

  test('party games appear in the history', async ({ page: p }) => {
    await startGame(p, 'countup');
    for (let i = 0; i < 48; i++) await tap(p, 20, 1);
    await expect(p.locator('#modal')).toBeVisible();
    await p.evaluate(() => { hideModal(); goHome('play'); setHome('stats'); S.st.tab = 'matches'; S.st.player = 'Player 1'; renderStats(); });
    await expect(p.locator('#histList .plrow').first()).toContainText('Count-Up');
  });
});

test.describe('CSV export and import', () => {
  test('exported CSV imports back into an empty device with nothing lost', async ({ page: p }) => {
    await p.goto(page('index.html'));
    const r = await p.evaluate(() => {
      DATA.legs.push({ id: 'm1-0-0', match: 'm1', player: 'Ann "The Arrow" O\'Neil, Jr', start: 501, dbl: true, date: 1700000000000, multi: true, won: true, darts: [], nd: 15, scored: 501, f9s: 300, f9d: 9, b: { 60: 1, 100: 1, 140: 1, 180: 1 }, dAtt: 2, dHit: 1, co: 81 });
      DATA.games.push({ id: 'g1-0', game: 'g1', type: 'countup', player: '=SUM(A1)', date: 1700000001000, multi: false, won: false, nd: 24, visits: 8, score: 400, darts: [] });
      DATA.matches.push({ id: 'm1', date: 1700000000000, players: ['Ann "The Arrow" O\'Neil, Jr', 'Bob'], winner: 'Ann "The Arrow" O\'Neil, Jr', legs: [1, 0], sets: null, start: 501 });
      DATA.alias.daddy = 'Bob';
      const lines = [CSV_COLS.join(',')].concat(csvRows().map((r) => CSV_COLS.map((c) => csvCell(c === 'record' ? JSON.stringify(r.record) : r[c])).join(',')));
      const text = '﻿' + lines.join('\r\n') + '\r\n';
      const j = csvToBackup(text);
      return { text, legs: j.legs, games: j.games, matches: j.matches, alias: j.alias, before: { legs: DATA.legs, games: DATA.games, matches: DATA.matches } };
    });
    expect(r.legs).toEqual(r.before.legs);
    expect(r.games).toEqual(r.before.games);
    expect(r.matches).toEqual(r.before.matches);
    expect(r.alias).toEqual({ daddy: 'Bob' });
    expect(r.text).toContain("'=SUM(A1)"); // no formula injection in spreadsheets
    expect(r.text.split('\r\n')[0]).toBe('﻿kind,date,player,game,won,darts,score,average,first_9,180s,140+,100+,checkout,high_out,opponents,record');

    // import through the Import CSV button on a fresh device, twice: the second time adds nothing
    const p2 = await p.context().newPage();
    await p2.goto(page('index.html'));
    for (let i = 0; i < 2; i++) {
      await p2.locator('#stFile').setInputFiles({ name: 'stats.csv', mimeType: 'text/csv', buffer: Buffer.from(r.text) });
      await expect(p2.locator('#toast')).toContainText(i === 0 ? 'Restored 1 leg' : 'Nothing new');
    }
    expect(await p2.evaluate(() => [DATA.legs.length, DATA.games.length, DATA.matches.length])).toEqual([1, 1, 1]);
  });

  test('a CSV that is not an export is refused politely', async ({ page: p }) => {
    await p.goto(page('index.html'));
    await p.locator('#stFile').setInputFiles({ name: 'x.csv', mimeType: 'text/csv', buffer: Buffer.from('a,b\n1,2\n') });
    await expect(p.locator('#toast')).toContainText("isn't");
  });
});

test.describe('share the app', () => {
  test('Settings shows a QR code for the app and a share link', async ({ page: p }) => {
    await openApp(p);
    await p.evaluate(() => setHome('settings'));
    await p.locator('#setList [data-p="backup"]').click();
    await p.locator('#shareQR').click();
    await expect(p.locator('#qrBig svg')).toBeVisible();
    await expect(p.locator('#mbox .qrurl')).toContainText('index.html');
  });

  test('the QR generator in the scorer is the same as on the TV page', async () => {
    const fs = require('fs');
    const grab = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').match(/function qrMatrix[\s\S]*?\nfunction qrSVG[\s\S]*?\n  return[^\n]*/)[0];
    expect(grab('index.html')).toBe(grab('tv.html'));
  });

  test('a QR code for the live address fits and has finder patterns', async ({ page: p }) => {
    await p.goto(page('index.html'));
    const m = await p.evaluate(() => qrMatrix('https://bezoon5.github.io/JimsBarDartsScoringApp/'));
    const n = m.length, e = n - 7;
    expect((n - 17) % 4).toBe(0);
    const finder = (r, c) => [0, 6].every((k) => m[r + k][c] && m[r][c + k]) && m[r + 3][c + 3] === 1;
    expect(finder(0, 0) && finder(0, e) && finder(e, 0)).toBe(true);
  });
});

test.describe('pool', () => {
  async function openPool(p) {
    await p.goto(page('index.html'));
    await p.locator('#poolBtn').click();
    await expect(p.locator('#vPPlay')).toBeVisible();
  }
  const frame = async (p, w, how = 'pot') => {
    await p.locator(`#pBtns button[data-w="${w}"]`).click();
    await p.locator(`#mbox [data-h="${how}"]`).click();
  };

  test('race to 3 with take-turns breaks, a dish, a foul and undo', async ({ page: p }) => {
    await openPool(p);
    await p.locator('#pList input[data-pi="0"]').fill('Dave');
    await p.locator('#pList input[data-pi="1"]').click();
    await p.locator('#pList input[data-pi="1"]').fill('Sam');
    await p.locator('#pStart').click();
    await p.locator('#mbox [data-s="0"]').click();
    await expect(p.locator('#pgame')).toBeVisible();
    await frame(p, 0);
    expect(await p.evaluate(() => poolDerive(S.pm).brk)).toBe(1);
    await frame(p, 1, 'dish');
    await p.locator('#pFoul').click();
    await p.locator('#mbox [data-s="1"]').click();
    await frame(p, 0, 'foul8');
    let st = await p.evaluate(() => poolDerive(S.pm));
    expect(st.fr).toEqual([2, 1]);
    expect(st.dish).toEqual([0, 1]);
    expect(st.fouls).toEqual([0, 1]);
    expect(st.matchBall).toEqual([true, false]);
    await p.locator('#pUndo').click();
    expect(await p.evaluate(() => poolDerive(S.pm).fr)).toEqual([1, 1]);
    await frame(p, 0);
    await frame(p, 0);
    st = await p.evaluate(() => poolDerive(S.pm));
    expect(st.over).toBe(true);
    expect(st.winner).toBe(0);
    expect(await p.evaluate(() => DATA.pmatches.length)).toBe(1);
    await expect(p.locator('#mbox')).toContainText('Dave');
  });

  test('sets, winner breaks and a handicap start', async ({ page: p }) => {
    await openPool(p);
    const st = await p.evaluate(() => {
      PS.players = ['Ann', 'Bob']; PS.race = 2; PS.sets = 2; PS.brk = 'winner'; PS.hcap = true; PS.hc = { bob: 1 }; savePS();
      newPool(); S.pm.first = 0; hideModal();
      pFrame(1, 'pot'); // Bob starts 1 up, wins set 1
      const a = poolDerive(S.pm);
      pFrame(0, 'pot'); pFrame(0, 'pot'); // Ann levels on sets... needs 2 frames from 0 v 1
      const b = poolDerive(S.pm);
      return { a: { sets: a.sets, fr: a.fr, brk: a.brk, setNo: a.setNo }, b: { sets: b.sets, over: b.over, brk: b.brk } };
    });
    expect(st.a).toEqual({ sets: [0, 1], fr: [0, 1], brk: 1, setNo: 2 });
    expect(st.b).toEqual({ sets: [1, 1], over: false, brk: 0 });
  });

  test('the TV page draws the pool scoreboard', async ({ page: p, context }) => {
    await openPool(p);
    await p.evaluate(() => { PS.players = ['Dave', 'Sam']; newPool(); S.pm.first = 0; hideModal(); pFrame(0, 'pot'); renderPool(); });
    const snap = await p.evaluate(() => JSON.stringify(tvSnap()));
    expect(JSON.parse(snap).pool.sides[0].fr).toBe(1);
    const tv = await context.newPage();
    await tv.goto(page('tv.html'));
    await p.evaluate((s) => { const d = JSON.parse(s); d.t = Date.now(); d.id = 'x' + Math.random(); localStorage.setItem('oche.tv', JSON.stringify(d)); }, snap);
    await expect(tv.locator('.poolboard .pl-score').first()).toHaveText('1');
    const text = await tv.locator('#tvStage').innerText();
    expect(text.match(/[^\x00-\xff]/)).toBeNull();
  });

  test('darts still opens from the splash', async ({ page: p }) => {
    await openApp(p);
    await expect(p.locator('#vPlay')).toBeVisible();
    await expect(p.locator('#vPPlay')).toBeHidden();
  });
});

test.describe('board video on the TV', () => {
  test('the straightened picture puts 20 at 12 o\'clock whatever the camera angle', async ({ page: p }) => {
    await openApp(p);
    const r = await p.evaluate(() => {
      // a camera turned 110 degrees and squashed: board mm -> picture
      const th = 110 * Math.PI / 180, a = 1.45 * Math.cos(th), b = .95 * Math.sin(th), c = -1.45 * Math.sin(th), d = .95 * Math.cos(th);
      cam.Hinv = [a / 1280, -c / 1280, .5, b / 720, -d / 720, .5, 0, 0, 1]; cam.k = 0;
      const m = tvvMesh();
      // vertex list repeats corners; find the output's top-middle point and map it back to the board
      let top = null; for (let k = 0; k < m.length; k += 4) if (Math.abs(m[k]) < 1e-6 && Math.abs(m[k + 1] - 1) < 1e-6) { top = [m[k + 2], m[k + 3]]; break; }
      const H = inv3(cam.Hinv), [x, y] = applyH(H, top[0], top[1]);
      return { x, y, seg: scoreAt(x * 0.75, y * 0.75)[0], ready: tvvReady() };
    });
    expect(Math.abs(r.x)).toBeLessThan(0.5);
    expect(r.y).toBeGreaterThan(200);
    expect(r.seg).toBe(20);
    expect(r.ready).toBe(false); // no TV linked and no camera on: nothing is streamed
  });

  test('Link a TV offers the three TV views and remembers the choice', async ({ page: p }) => {
    await openApp(p);
    await p.evaluate(() => tvPair());
    const seg = p.locator('#tvvSeg button');
    await expect(seg).toHaveText([/side by side/i, /big board/i, /scores only/i]);
    await p.locator('#tvvSeg button[data-v="big"]').click();
    await expect(p.locator('#tvvSeg button[data-v="big"]')).toHaveClass(/on/);
    expect(await p.evaluate(() => TVV.view)).toBe('big');
  });

  test('the TV page lays out board video beside the scores', async ({ page: p }) => {
    await p.goto(page('tv.html'));
    await expect(p.locator('#tvCam')).toBeHidden();
    expect(await p.locator('#tvCamV').getAttribute('muted')).not.toBeNull();
  });
});

test.describe('2.29: dart marks, phantom darts and Link a TV on a sideways iPad', () => {
  test('the TV marks each dart on the board video and lights up its bed', async ({ page: p }) => {
    await p.goto(page('tv.html'));
    await p.evaluate(() => {
      const bc = new BroadcastChannel('jimsbar-tv');
      bc.postMessage({ k: 'snap', id: 'm' + Math.random(), t: Date.now(), live: true, title: '501', bcls: 'board', board: '', strip: '', cam: 'side',
        marks: [{ x: 2, y: 103, n: 20, m: 3, l: 'T20', i: 0 }, { x: -60, y: -150, n: 3, m: 1, l: '3', i: 1 }, { x: 150, y: 150, n: 0, m: 0, l: 'Miss', i: 2 }] });
    });
    await expect(p.locator('#tvMarks circle')).toHaveCount(2);
    await expect(p.locator('#tvMarks path.mkseg')).toHaveCount(2);
    await expect(p.locator('#tvMarks path.mkseg.fl')).toHaveCount(2); // just landed: flashing
    await expect(p.locator('#tvMarks path.mkx')).toHaveCount(1); // a miss is an X with no bed
    await expect(p.locator('#tvMarks .mkl')).toHaveText(['T20', '3', 'Miss']);
    // the darts come out: the marks go
    await p.evaluate(() => new BroadcastChannel('jimsbar-tv').postMessage({ k: 'snap', id: 'n' + Math.random(), t: Date.now() + 5, live: true, title: '501', bcls: 'board', board: '', strip: '', cam: 'side', marks: [] }));
    await expect(p.locator('#tvMarks *')).toHaveCount(0);
  });

  test('undoing a dart the camera saw forgets where it was', async ({ page: p }) => {
    await startGame(p);
    const n = await p.evaluate(() => {
      const d = mkDart(20, 1, 0, 120, false); d.det = { x: 0, y: 120 };
      cam.before = [{ P: [[1, 1]], f: null }]; cam.foot = [[[1, 1]]]; addDart(d);
      const before = cam.before.length; undo(); return [before, cam.before.length, cam.foot.length];
    });
    expect(n).toEqual([1, 0, 0]);
  });

  test('only darts placed by the camera are marked on the TV', async ({ page: p }) => {
    await startGame(p);
    const m = await p.evaluate(() => { const d = mkDart(20, 3, 1, 103, false); d.det = { x: 1, y: 103 }; addDart(d); addDart(mkDart(5, 1, null, null, true)); return tvvMarks(); });
    expect(m).toEqual([{ x: 1, y: 103, n: 20, m: 3, l: 'T20', i: 0 }]);
  });

  test('Link a TV fits an iPad held sideways, title and Done on screen', async ({ browser }) => {
    const c = await browser.newContext({ viewport: { width: 1180, height: 820 } });
    const p = await c.newPage();
    await openApp(p);
    await p.evaluate(() => tvPair());
    const top = await p.locator('#mbox .mhead').boundingBox(), done = await p.locator('#tvDone').boundingBox();
    expect(top.y).toBeGreaterThanOrEqual(0);
    expect(done.y + done.height).toBeLessThanOrEqual(820);
    await c.close();
  });
});

test.describe('checkout help, bust and game shot moments, heat map, league night (2.18)', () => {
  const tvSend = async (p, d) => p.evaluate((d) => new BroadcastChannel('jimsbar-tv').postMessage(Object.assign({ id: 'x' + Math.random(), t: Date.now() }, d)), d);

  test('the scorer sends the visit plan and the darts thrown at it', async ({ page: p }) => {
    await p.goto(page('index.html'));
    const x = await p.evaluate(() => {
      newMatch(null, { players: ['A', 'B'], start: 501, custom: 501, doubleOut: true, legs: 1, sets: 1, mode: 'x01' });
      const m = S.match; m.players[0].start = 140; m.players.forEach((pl) => { pl.start = 140; });
      m.leg.turns.push({ p: 0, darts: [mkDart(20, 3)] });
      return tvX01(m);
    });
    expect(x.vrem).toBe(140);
    expect(x.plan).toHaveLength(3);
    expect(x.pdone).toEqual(['T20']);
    expect(x.route.length).toBeGreaterThan(0);
  });

  test('the TV ticks darts that hit the plan and lights the next target', async ({ page: p }) => {
    await p.goto(page('tv.html'));
    const base = { start: 501, dbl: true, sets: 0, setsToWin: 1, legsToWin: 1, setNo: 1, legNo: 1, leg: 0, cur: 0, over: false, done: false, starter: 0,
      players: [{ name: 'Dave', rem: 80, sets: 0, legs: 0, avg: 60, last: null, from: 0 }, { name: 'Sue', rem: 501, sets: 0, legs: 0, avg: 0, last: null, from: 0 }] };
    await tvSend(p, { k: 'snap', live: true, title: 'X01', board: '', strip: '', x: Object.assign({}, base, { thrown: 1, plan: ['T20', 'T20', 'D10'], vrem: 140, pdone: ['T20'], route: ['T20', 'D10'],
      visit: { p: 0, open: true, total: 60, darts: [{ l: 'T20', x: 0, y: 103, m: 3 }] } }) });
    await expect(p.locator('.bc-route.co b.hit')).toHaveText(/T20/);
    await expect(p.locator('.bc-route.co b.nx')).toHaveText('T20');
    await expect(p.locator('.bc-route.co')).toContainText('STARTED ON 140');
    await expect(p.locator('#bcTgt .tgt path')).toHaveCount(1);
  });

  test('the TV shows a bust with the darts crossed out and the caller line', async ({ page: p }) => {
    await p.goto(page('tv.html'));
    await tvSend(p, { k: 'ev', type: 'bust', name: 'Dave', rem: 32, darts: ['T20', '20', '1'], line: 'Too many. Still 32' });
    await expect(p.locator('.fbust .bb')).toHaveText('BUST');
    await expect(p.locator('.fbust .bdarts span')).toHaveCount(3);
    await expect(p.locator('.fbust .fline')).toHaveText('TOO MANY. STILL 32');
  });

  test('bust and game shot lines', async ({ page: p }) => {
    await p.goto(page('index.html'));
    const r = await p.evaluate(() => {
      const m = { doubleOut: true };
      return [bustLine({ darts: [mkDart(16, 1), mkDart(16, 1)] }, 32, m), bustLine({ darts: [mkDart(20, 1)] }, 21, m), bustLine({ darts: [mkDart(20, 3)] }, 32, m),
        gameshotLine([mkDart(20, 2)], 40), gameshotLine([mkDart(20, 3), mkDart(20, 3), mkDart(25, 2)], 170), gameshotLine([mkDart(20, 3), mkDart(16, 2)], 92)];
    });
    expect(r).toEqual(['Needed a double. Still 32', 'Left on one. Still 21', 'Too many. Still 32', 'Double tops', 'The Big Fish', 'Out on double 16']);
  });

  test('a finished match has a heat map for each player', async ({ page: p }) => {
    await p.goto(page('index.html'));
    await p.locator('#enterBtn').click();
    await p.evaluate(() => {
      newMatch(null, { players: ['A', 'B'], start: 501, custom: 501, doubleOut: true, legs: 1, sets: 1, mode: 'x01' });
      const v = [[20, 3], [20, 3], [20, 3], [0, 0], [0, 0], [0, 0], [20, 3], [20, 3], [20, 3], [0, 0], [0, 0], [0, 0], [20, 3], [19, 3], [12, 2]];
      for (const [n, m] of v) addDart(mkDart(n, m));
      nextLeg();
    });
    await p.locator('#mHeat').click();
    await expect(p.locator('#mbox .hmcv')).toHaveCount(2);
    await expect(p.locator('#mbox .hmcell').first()).toContainText('9 darts');
    await p.locator('#hmBack').click();
    await expect(p.locator('#mHeat')).toBeVisible();
  });

  test('league night: everyone plays everyone, the table adds up and nobody plays twice in a row', async ({ page: p }) => {
    await p.goto(page('index.html'));
    const r = await p.evaluate(() => {
      const names = ['A', 'B', 'C', 'D', 'E'], fix = lgBuild(names, false);
      const k = { id: 'k1', fmt: 'league', game: 'x01', o: { start: 501, legs: 2, sets: 1 }, players: names, fix, order: fix.map((_, i) => i), played: [], over: false };
      const pairs = new Set(fix.map((x) => [x.a, x.b].sort().join()));
      let back2back = 0, prev = null;
      const q = lgQueue(k);
      for (const i of q) { const x = k.fix[i]; if (prev && (prev.includes(x.a) || prev.includes(x.b))) back2back++; prev = [x.a, x.b]; x.w = x.a; x.ra = 2; x.rb = 1; k.played.push(i); }
      koFlow(k);
      const t = lgTable(k);
      return { n: fix.length, pairs: pairs.size, back2back, over: k.over, champ: k.champ, pts: t.reduce((a, r) => a + r.pts, 0), p: t.map((r) => r.p) };
    });
    expect(r.n).toBe(10);
    expect(r.pairs).toBe(10);
    expect(r.back2back).toBe(0);
    expect(r.over).toBe(true);
    expect(r.pts).toBe(20);
    expect(r.p).toEqual([4, 4, 4, 4, 4]);
  });

  test('league night plays through the normal match screens and the result reaches the table', async ({ page: p }) => {
    await openApp(p);
    await p.locator('#modeSeg button[data-v="ko"]').click();
    await p.locator('#koFmt button[data-v="league"]').click();
    await expect(p.locator('#koTwiceRow')).toBeVisible();
    await expect(p.locator('#koFinalRow')).toBeHidden();
    await p.evaluate(() => { S.setup.players = ['Ann', 'Bob', 'Cat']; S.setup.legs = 1; S.setup.sets = 1; S.setup.start = 501; saveSetup(); renderHome(); });
    await p.locator('#stepNext').click();
    await p.locator('#startGame').click();
    await expect(p.locator('#koTitle')).toHaveText('League');
    await expect(p.locator('.lgt tbody tr')).toHaveCount(3);
    await p.locator('#koPlay').click();
    await expect(p.locator('#play')).toBeVisible();
    await p.evaluate(() => {
      const v = [[20, 3], [20, 3], [20, 3], [0, 0], [0, 0], [0, 0], [20, 3], [20, 3], [20, 3], [0, 0], [0, 0], [0, 0], [20, 3], [19, 3], [12, 2]];
      for (const [n, m] of v) addDart(mkDart(n, m));
      nextLeg();
    });
    await expect(p.locator('#mKO')).toHaveText('Back to the table');
    await p.locator('#mKO').click();
    await expect(p.locator('.lgt tbody tr').first().locator('.pts')).toHaveText('2');
    await expect(p.locator('.lgf.done')).toHaveCount(1);
  });
});

test.describe('2.19: following the dart point past the barrel', () => {
  test('a faint point beyond the barrel moves the tip, only on the camera side, never more than 10 mm', async ({ page: p }) => {
    await openApp(p);
    const r = await p.evaluate(() => {
      // a 500x100 work picture where picture pixels are board mm, the camera sits off the top of the board
      cam.W = 500; cam.Hh = 100; window.uvOf = (x, y) => [x, y]; cam.H = [1, 0, 0, 0, 1, 0, 0, 0, 1]; cam.k = 0; window.camGround = () => [0, 300];
      const mk = () => new Uint8ClampedArray(500 * 100 * 4).fill(100), f = mk(), a = mk();
      const streak = (x, y0, n) => { for (let y = y0; y < y0 + n; y++) { const q = (y * 500 + x) * 4; f[q] = f[q + 1] = f[q + 2] = 118; } }; // a faint change, under the dart threshold
      streak(20, 61, 5); streak(40, 61, 30); streak(60, 51, 4);
      cam.tipCtx = { f, a, thr: 30 };
      const near = pointExt([20, 60], [0, 1]), long = pointExt([40, 60], [0, 1]);
      window.camGround = () => [0, -300]; const far = pointExt([60, 50], [0, 1]);
      cam.tipCtx = null; const none = pointExt([20, 60], [0, 1]);
      return { near, long, far, none };
    });
    expect(r.near).toEqual([20, 65]);
    expect(r.long[1]).toBeCloseTo(70, 5); // capped at 10 mm
    expect(r.far).toEqual([60, 50]);
    expect(r.none).toEqual([20, 60]);
  });
});

test.describe('2.20: fixing a dart on the picture, touching darts, TV replay and double zoom', () => {
  test('dragging a dart dot to the right spot rescores it and learns that exact spot', async ({ page: p }) => {
    await startGame(p);
    const r = await p.evaluate(() => {
      cam.H = [1, 0, 0, 0, 1, 0, 0, 0, 1]; cam.k = 0; LEARN.s = [];
      const d = mkDart(20, 1, 0, 112, false); d.det = { x: 0, y: 112 }; addDart(d);
      const hit = dotAt(3, 116), missHit = dotAt(80, 0);
      const [n, m] = scoreAt(2, 103); replaceDart(hit.i, mkDart(n, m, 2, 103, false), 'tap');
      const q = LEARN.s[LEARN.s.length - 1];
      return { hit, missHit, label: stripVisit().darts[0].label, q };
    });
    expect(r.hit).toMatchObject({ i: 0 });
    expect(r.missHit).toBeNull();
    expect(r.label).toBe('T20');
    expect(r.q).toMatchObject({ x: 0, y: 112, tx: 2, ty: 103, w: 1.3 });
  });

  test('two darts whose flights touch are split; one fat dart is not', async ({ page: p }) => {
    await openApp(p);
    const r = await p.evaluate(() => {
      // a 400x400 work picture where pixels are board mm and darts point straight down the picture
      cam.W = 400; cam.Hh = 400; cam.N = 160000; cam.pose = {}; cam.tip = 'auto'; cam.roi = {}; cam.tipCtx = null;
      window.uvOf = (x, y) => [x, y]; window.dartDir = () => [0, 1]; cam.H = [1, 0, 0, 0, 1, 0, 0, 0, 1]; cam.k = 0;
      const dart = (P, x, w, y0, y1, fr) => { for (let y = y0; y <= y1; y++) for (let i = 0; i < w; i++) P.push([x + i, y]);
        for (let y = -fr; y <= fr; y++) for (let x2 = -fr; x2 <= fr; x2++) if (x2 * x2 + y * y <= fr * fr) P.push([x + x2, y0 - fr + y]); };
      const uniq = (P) => { const s = new Set(), o = []; for (const q of P) { const k = q[1] * 400 + q[0]; if (!s.has(k)) { s.add(k); o.push(q); } } return o; };
      const two = []; dart(two, 100, 4, 150, 230, 18); dart(two, 132, 4, 147, 228, 18);
      const one = []; dart(one, 100, 9, 150, 230, 24);
      const P2 = uniq(two), P1 = uniq(one), t2 = tipFromBlob(P2), t1 = tipFromBlob(P1);
      return { pair: splitPair(P2, t2), single: splitPair(P1, t1), t2 };
    });
    expect(r.pair).not.toBeNull();
    expect(Math.abs(r.pair.t[0] - r.t2[0])).toBeGreaterThan(20); // the other dart
    expect(r.single).toBeNull();
  });

  test('the TV replay plays the kept frames zoomed in, marks the dart, then goes back to live', async ({ page: p }) => {
    await startGame(p);
    const r = await p.evaluate(() => {
      const out = document.createElement('canvas'); out.width = out.height = 540; TVV.out = out; TVV.pcs = new Map([['tv', {}]]);
      const now = performance.now(); TVR.ring = [];
      for (let i = 0; i < 10; i++) { const c = document.createElement('canvas'); c.width = c.height = 540; TVR.ring.push({ c, t: now - 2000 + i * 200 }); }
      const d = mkDart(20, 3, 2, 103, false); addDart(d);
      const started = tvvReplay([d], '180!'), again = tvvReplay([d], 'x'), box = TVR.on.box.slice();
      const o = out.getContext('2d'), drew = tvrDraw(o);
      TVR.on.t0 -= 60000; const after = tvrDraw(o);
      return { started, again, box, drew, after, on: TVR.on, pool: TVR.pool.length };
    });
    expect(r.started).toBe(true);
    expect(r.again).toBe(false); // one at a time
    expect(r.box[2]).toBeLessThan(540); // zoomed in
    expect(r.drew).toBe(true);
    expect(r.after).toBe(false);
    expect(r.on).toBeNull();
    expect(r.pool).toBe(10);
  });

  test('a single-double finish tells the TV which double to ease in on', async ({ page: p }) => {
    await startGame(p);
    const z = await p.evaluate(() => {
      const real = window.deriveLeg, at = (rem) => { window.deriveLeg = () => ({ rem: [rem], cur: 0 }); const o = tvvZoom(); window.deriveLeg = real; return o; };
      S.match.doubleOut = true;
      const o = { d20: at(40), d16: at(32), bull: at(50), odd: at(41), big: at(60), d1: at(2) };
      S.match.doubleOut = false; o.single = at(40); return o;
    });
    expect(z.d20).toEqual({ x: 0, y: 166, n: 20 });
    expect(z.d16.n).toBe(16);
    expect(z.d16.x).toBeCloseTo(-134.3, 0);
    expect(z.bull).toEqual({ x: 0, y: 0, n: 25 });
    expect(z.odd).toBeNull();
    expect(z.big).toBeNull();
    expect(z.d1.n).toBe(1);
    expect(z.single).toBeNull();
  });

  test('the TV eases the board video in on the double, and not during a replay', async ({ page: p }) => {
    await p.goto(page('tv.html'));
    const send = (extra) => p.evaluate((extra) => {
      document.body.classList.add('cam'); if (!document.getElementById('zst')) { const st = document.createElement('style'); st.id = 'zst'; st.textContent = '#tvCam{width:400px!important;height:400px!important}'; document.head.appendChild(st); }
      const bc = new BroadcastChannel('jimsbar-tv');
      bc.postMessage(Object.assign({ k: 'snap', id: 'z' + Math.random(), t: Date.now(), live: true, title: '501', bcls: 'board', board: '', strip: '', cam: 'side', marks: [] }, extra));
    }, extra);
    await send({ zoom: { x: 0, y: 166, n: 20 } });
    await expect.poll(() => p.evaluate(() => document.getElementById('tvZoom').style.transform)).toContain('scale(1.5)');
    await send({ zoom: { x: 0, y: 166, n: 20 }, replay: 1 });
    await expect.poll(() => p.evaluate(() => document.getElementById('tvZoom').style.transform)).toBe('none');
  });
});
test.describe('voice fixes', () => {
  test('only dart words are understood, chatter is ignored', async ({ page: p }) => {
    await startGame(p);
    const r = await p.evaluate(() => {
      const k = (t) => { const x = micRead(t); return x && (x.kind + (x.d ? ':' + x.d.label : '') + (x.darts ? ':' + x.darts.map((d) => d.label).join(',') : '') + (x.i != null ? '@' + x.i : '') + (x.total ? ':' + x.total : '')); };
      return {
        t20: k('treble twenty'), three: k('treble 20, 5 and 1'), top: k('double top'), bull: k('Bullseye'), miss: k('missed'),
        fix2: k('dart two treble nineteen'), fix2b: k('change dart 2 to double 16'), last: k('change the last one to five'),
        was: k("that was a treble twenty"), no: k('no, double eight'), undo: k('undo'), back: k('go back'), next: k('next'),
        yes: k('yes'), cancel: k('cancel'), total: k('one hundred and forty'), add: k('add treble twenty'),
        chat1: k('I had twenty quid on that'), chat2: k('pass me a drink'), chat3: k('treble'), four: k('twenty twenty twenty twenty'),
        split: k('treble 25'),
        trouble: k('trouble twenty'), trebble: k('dart two trebble nineteen'), tripple: k('tripple 18'), dubble: k('dubble twenty'),
      };
    });
    expect(r).toEqual({
      t20: 'add:T20', three: 'add:T20,5,1', top: 'add:D20', bull: 'add:Bull', miss: 'add:Miss',
      fix2: 'fix:T19@1', fix2b: 'fix:D16@1', last: 'fix:5@last', was: 'fix:T20@last', no: 'no+:D8',
      undo: 'undo', back: 'undo', next: 'next', yes: 'yes', cancel: 'no', total: 'total:140', add: 'add:T20',
      chat1: 'bad', chat2: 'bad', chat3: 'bad', four: 'bad', split: 'add:T20,5',
      trouble: 'add:T20', trebble: 'fix:T19@1', tripple: 'add:T18', dubble: 'add:D20',
    });
  });

  test('a heard score waits on a card and can be cancelled', async ({ page: p }) => {
    await startGame(p);
    await p.evaluate(() => { MIC.wait = 400; micHandle(['treble twenty']); });
    await expect(p.locator('#vcard')).toBeVisible();
    await expect(p.locator('#vcA')).toHaveText('T20');
    await p.locator('#vcNo').click();
    await expect(p.locator('#vcard')).toBeHidden();
    await p.waitForTimeout(600);
    expect((await x01(p)).rem[0]).toBe(501);
    // left alone, it scores after the countdown
    await p.evaluate(() => micHandle(['treble twenty']));
    await expect(p.locator('#vcard')).toBeHidden({ timeout: 3000 });
    expect((await x01(p)).rem[0]).toBe(441);
    // saying no stops it
    await p.evaluate(() => { MIC.wait = 5000; micHandle(['five']); micHandle(['no']); });
    await expect(p.locator('#vcard')).toBeHidden();
    expect((await x01(p)).rem[0]).toBe(441);
  });

  test('fix a dart by voice, and "wait for my OK" needs a yes', async ({ page: p }) => {
    await startGame(p);
    await tap(p, 20, 1); await tap(p, 5, 1);
    await p.evaluate(() => { MIC.ask = true; micHandle(['dart one, treble twenty']); });
    await expect(p.locator('#vcA')).toHaveText('Dart 1: 20 → T20');
    await p.waitForTimeout(400);
    expect((await x01(p)).rem[0]).toBe(476);   // nothing applied yet (20 + 5)
    await p.evaluate(() => micHandle(['yes']));
    await expect(p.locator('#vcard')).toBeHidden();
    expect(await p.evaluate(() => stripVisit().darts.map((d) => d.label))).toEqual(['T20', '5']);
    // a fix for a dart that isn't there is refused
    await p.evaluate(() => micHandle(['dart three double top']));
    await expect(p.locator('#vcard')).toBeHidden();
    await expect(p.locator('#heard')).toHaveText("There's no dart 3 to change");
    // undo by voice, confirmed with the ✓: first the change, then the last dart
    await p.evaluate(() => micHandle(['undo']));
    await expect(p.locator('#vcA')).toHaveText('Undo the last change');
    await p.locator('#vcYes').click();
    expect(await p.evaluate(() => stripVisit().darts.map((d) => d.label))).toEqual(['20', '5']);
    await p.evaluate(() => micHandle(['undo']));
    await p.locator('#vcYes').click();
    expect(await p.evaluate(() => stripVisit().darts.map((d) => d.label))).toEqual(['20']);
  });
});

test('voice: hold the mic to talk, let go, and the heard darts show for checking', async ({ page: p }) => {
  await p.addInitScript(() => {
    window.SpeechRecognition = window.webkitSpeechRecognition = class {
      start() { window.__rec = this; }
      stop() { const alt = [{ transcript: 'treble nineteen' }]; alt.isFinal = true;
        this.onresult && this.onresult({ resultIndex: 0, results: [alt] }); this.onend && this.onend(); }
      abort() { this.onend && this.onend(); }
    };
  });
  await startGame(p);
  const mic = p.locator('#micBtn');
  await expect(mic).toBeVisible();
  const b = await mic.boundingBox();
  await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await p.mouse.down();
  await expect(mic).toHaveClass(/ptt/);
  await p.mouse.up();
  await expect(p.locator('#vcA')).toHaveText('T19');
  await expect(mic).not.toHaveClass(/ptt|on/);   // a hold doesn't switch hands-free on
  await p.locator('#vcYes').click();
  expect((await x01(p)).rem[0]).toBe(444);
});

test.describe('2.33: clear next player, live stats, Requires banner, leg graphic, auto re-calibrate', () => {
  const tvSend = async (p, d) => p.evaluate((d) => new BroadcastChannel('jimsbar-tv').postMessage(Object.assign({ id: 'x' + Math.random(), t: Date.now() }, d)), d);
  const start = (p) => p.evaluate(() => newMatch(null, { players: ['Ann', 'Bob'], start: 501, custom: 501, doubleOut: true, legs: 3, sets: 1, mode: 'x01' }));

  test('after three keypad darts the visit shows as in, says who is next, and can still be fixed', async ({ page: p }) => {
    await openApp(p);
    await start(p);
    await tap(p, 20, 3); await tap(p, 20, 1); await tap(p, 5, 1);
    await expect(p.locator('#strip')).toHaveClass(/past/);
    await expect(p.locator('#strip .pwho')).toContainText('Ann');
    await expect(p.locator('#strip .pwho')).toContainText('85');
    await expect(p.locator('#strip .nextup')).toContainText('Bob');
    await expect(p.locator('#strip .nextup')).toContainText('to throw');
    // fix the last dart of Ann's visit: 5 was really a 1
    await p.locator('#strip .dslot[data-i="2"]').click();
    await tap(p, 1, 1);
    let s = await x01(p);
    expect(s.rem).toEqual([420, 501]);
    expect(s.cur).toBe(1);
    await expect(p.locator('#strip .pwho')).toContainText('81');
    await expect(p.locator('#strip .nextup')).toContainText('Bob');
    // Bob's first dart starts his visit and the strip goes back to normal
    await tap(p, 19, 1);
    await expect(p.locator('#strip')).not.toHaveClass(/past/);
    s = await x01(p);
    expect(s.rem).toEqual([420, 482]);
  });

  test('while the camera waits for the darts to come out, Next means darts out, not three misses', async ({ page: p }) => {
    await openApp(p);
    await start(p);
    const r = await p.evaluate(() => {
      cam.on = true; cam.auto = true;
      for (const [n, m] of [[20, 3], [20, 1], [5, 1]]) addDart(mkDart(n, m));
      const before = { await: cam.awaitRemoval, label: $('#nextBtn').textContent };
      $('#nextBtn').click();
      const s = deriveLeg(S.match);
      const after = { await: cam.awaitRemoval, showLast: cam.showLast, turns: S.match.leg.turns.length, cur: s.cur, past: stripVisit().past };
      cam.on = false; cam.showLast = false;
      return { before, after };
    });
    expect(r.before).toEqual({ await: true, label: 'Done' });
    expect(r.after).toEqual({ await: false, showLast: true, turns: 1, cur: 1, past: true });
  });

  test('the stats bar shows average, best visit and checkout %', async ({ page: p }) => {
    await openApp(p);
    await p.evaluate(() => setScreen('classic'));
    const r = await p.evaluate(() => {
      newMatch(null, { players: ['Ann', 'Bob'], start: 101, custom: 101, doubleOut: true, legs: 3, sets: 1, mode: 'x01' });
      // Ann: T20 1 miss (61, a miss at 40), Bob misses, Ann: 20 then D10 (two more darts on a finish, one hit)
      for (const [n, m] of [[20, 3], [1, 1], [0, 0], [0, 0], [0, 0], [0, 0], [20, 1], [10, 2]]) addDart(mkDart(n, m));
      return { co: coStats(S.match, 0), bar: document.querySelector('#board .pn .pppr').textContent, tv: tvX01(S.match).players[0] };
    });
    expect(r.co).toEqual({ a: 3, h: 1, pct: 33 });
    expect(r.bar).toContain('PPR 60.6');
    expect(r.bar).toContain('BEST 61');
    expect(r.bar).toContain('CO 33%');
    expect(r.tv).toMatchObject({ best: 61, coA: 3, coH: 1, co: 33 });
  });

  test('the TV shows the stats bar, flashes a change, and slides in the Requires banner', async ({ page: p }) => {
    await p.goto(page('tv.html'));
    const pl = (avg, best, rem) => [{ name: 'Dave', rem, sets: 0, legs: 0, avg, last: 60, from: 0, best, coA: 0, coH: 0, co: null }, { name: 'Sue', rem: 501, sets: 0, legs: 0, avg: 0, last: null, from: 0, best: 0, coA: 0, coH: 0, co: null }];
    const base = { start: 501, dbl: true, sets: 0, setsToWin: 1, legsToWin: 1, setNo: 1, legNo: 1, leg: 0, cur: 0, over: false, done: false, starter: 0, thrown: 0, visit: null };
    await tvSend(p, { k: 'snap', live: true, title: 'X01', board: '', strip: '', x: Object.assign({}, base, { players: pl(60, 60, 441) }) });
    await expect(p.locator('#bcRight .sbar').first()).toContainText('AVG60.0');
    await expect(p.locator('#bcRight .sbar').first()).toContainText('CHECKOUT');
    await expect(p.locator('#bcRight .sbar .chg')).toHaveCount(0);
    await tvSend(p, { k: 'snap', live: true, title: 'X01', board: '', strip: '', x: Object.assign({}, base, { players: pl(87.5, 140, 87), route: ['T17', 'D18'], plan: ['T17', 'D18'], vrem: 87, pdone: [] }) });
    await expect(p.locator('#bcRight .sbar').first().locator('.chg')).toHaveCount(2);
    await expect(p.locator('.bc-route.req .rq b')).toHaveText('87');
    await expect(p.locator('.bc-route.req')).toHaveClass(/\bin\b/);
    await expect(p.locator('.bc-route.req .rc b')).toHaveText(['T17', 'D18']);
  });

  test('the game shot box shows each player\'s heat map for the leg', async ({ page: p }) => {
    await openApp(p);
    await start(p);
    await p.evaluate(() => {
      const v = [[20, 3], [20, 3], [20, 3], [19, 1], [19, 1], [19, 1], [20, 3], [20, 3], [20, 3], [19, 1], [19, 1], [19, 1], [20, 3], [19, 3], [12, 2]];
      for (const [n, m] of v) addDart(mkDart(n, m));
    });
    await expect(p.locator('#mbox .lgsum .hmcv')).toHaveCount(2);
    await expect(p.locator('#mbox .lgsum .hmcell.win')).toContainText('Ann');
    await expect(p.locator('#mbox .lgsum .hmcell').first()).toContainText('9 darts · avg 167.0');
    await expect(p.locator('#mbox .lgsum .hmcell').nth(1)).toContainText('6 darts · avg 57.0');
  });

  test('the TV shows the leg graphic with heat maps after the game shot, then the stats', async ({ page: p }) => {
    await p.goto(page('tv.html'));
    const stats = [{ name: 'Ann', avg: 100, legAvg: 100, b180: 0, b140: 1, b100: 1, co: 50, hi: 40, legs: 1, sets: 0 }, { name: 'Bob', avg: 50, legAvg: 50, b180: 0, b140: 0, b100: 0, co: null, hi: 0, legs: 0, sets: 0 }];
    const leg = [{ name: 'Ann', win: true, nd: 15, avg: 100.2, note: '15 darts', pts: [[0, 103], [2, 100]] }, { name: 'Bob', win: false, nd: 12, avg: 50, note: '12 darts', pts: [] }];
    await tvSend(p, { k: 'ev', type: 'gameshot', level: 'leg', name: 'Ann', value: 40, darts: ['D20'], line: 'Double tops', stats, title: 'After leg 1', sets: false, legNo: 1, leg });
    await expect(p.locator('#stats .stc.lg')).toBeVisible({ timeout: 8000 });
    await expect(p.locator('#stats .sth b')).toHaveText('LEG TO ANN');
    await expect(p.locator('#stats .sth small')).toContainText('15 DARTS');
    await expect(p.locator('#stats .lg canvas')).toHaveCount(2);
    await expect(p.locator('#stats .stc:not(.lg)')).toBeVisible({ timeout: 12000 });
    await expect(p.locator('#stats .sth small')).toHaveText('After leg 1');
  });

  test('a knocked camera re-lines itself up after a second look, and asks when it cannot be sure', async ({ page: p }) => {
    await openApp(p);
    await start(p);
    const r = await p.evaluate(() => {
      Object.defineProperty(vid, 'videoWidth', { value: 1280, configurable: true }); Object.defineProperty(vid, 'videoHeight', { value: 720, configurable: true });
      const I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
      Object.assign(cam, { on: true, stage: 'live', H: I, W: 320, Hh: 180, roi: { sx: 0, sy: 0, sw: 1280, sh: 720 }, calRef: { w: 80, h: 45, d: new Uint8Array(3600) } });
      window.calThumb = () => ({ w: 80, h: 45, d: new Uint8Array(3600) });
      window.thumbShift = () => ({ dx: 8, dy: -4, err: 0.1, edge: false });
      window.fitCal = () => ({ H: I, k: 0 });
      window.setH = (H) => { cam.H = H; };
      let better = true;
      // the rings line up far better once the dots have moved with the picture (or, in the second run, no better)
      window.snapToBoard = (costOnly) => { const c = cam.calib[0].u > 0.5 && better ? 2 : 20; return costOnly ? { ok: false, c0: c, n: 5000 } : { ok: false, c0: c }; };
      const out = {};
      cam.pts = [{ u: 0.5, v: 0.5, i: 0 }, { u: 0.3, v: 0.4, i: 1 }, { u: 0.7, v: 0.4, i: 2 }, { u: 0.5, v: 0.2, i: 3 }];
      calWatch({}, true);
      out.first = { pts: cam.pts[0].u, asked: !$('#camMoved').classList.contains('hidden'), again: cam.calWant };
      calWatch({}, true);
      out.fixed = { u: cam.pts[0].u, v: cam.pts[0].v, asked: !$('#camMoved').classList.contains('hidden'), toast: $('#toast').textContent };
      better = false; cam.calRef = { w: 80, h: 45, d: new Uint8Array(3600) }; cam.pts = [{ u: 0.5, v: 0.5, i: 0 }, { u: 0.3, v: 0.4, i: 1 }, { u: 0.7, v: 0.4, i: 2 }, { u: 0.5, v: 0.2, i: 3 }];
      calWatch({}, true); calWatch({}, true);
      out.unsure = { u: cam.pts[0].u, asked: !$('#camMoved').classList.contains('hidden') };
      cam.on = false;
      return out;
    });
    expect(r.first).toEqual({ pts: 0.5, asked: false, again: true });
    expect(r.fixed.u).toBeCloseTo(0.5 + 8 / 320, 6);
    expect(r.fixed.v).toBeCloseTo(0.5 - 4 / 180, 6);
    expect(r.fixed.asked).toBe(false);
    expect(r.fixed.toast).toContain('lined itself up again');
    expect(r.unsure).toEqual({ u: 0.5, asked: true });
  });
});

test.describe('2.22: break of throw, and calling the leg, set and match', () => {
  // the starter scores nothing and the other player wins the leg in 9 darts, or the starter wins it
  const play = (p, sets, legs, plan, names = ['Ann', 'Bob']) => p.evaluate(([sets, legs, plan, names]) => {
    const said = [], evs = []; say = (t) => said.push(t); tvLive = () => true; tvNetSend = (d) => evs.push(d);
    newMatch(null, { players: names, start: 501, custom: 501, doubleOut: true, legs, sets, mode: 'x01' });
    const T = (...v) => { for (const [n, m] of v) addDart(mkDart(n, m)); }, miss = [[0, 0], [0, 0], [0, 0]];
    const out = [];
    for (const w of plan) {
      said.length = 0;
      const v = [[[20, 3], [20, 3], [20, 3]], [[20, 3], [20, 3], [20, 3]], [[20, 3], [19, 3], [12, 2]]]; let i = 0;
      while (!S.match.pending) { if (deriveLeg(S.match).cur === w) T(...v[i++]); else T(...miss); }
      const ev = evs.filter((e) => e.type === 'gameshot').pop();
      const r = { said: said.filter((x) => /^Game shot|Break/.test(x)), brk: ev.brk, x: tvX01(S.match).brk, box: !!document.querySelector('#mbox .brk'), head: document.querySelector('#mbox .mhead small').textContent };
      nextLeg(); r.after = tvX01(S.match).brk; if (!S.match.over) { addDart(mkDart(0, 0)); r.gone = tvX01(S.match).brk; gameUndo(); }
      out.push(r);
    }
    return out;
  }, [sets, legs, plan, names]);

  test('a leg against the throw is a break, a leg with it is not', async ({ page: p }) => {
    await p.goto(page('index.html'));
    const [a, b, c] = await play(p, 1, 3, [1, 1, 1]);
    expect(a).toEqual({ said: ['Game shot, and the first leg, Bob!', 'Break of throw!'], brk: true, x: 1, box: true, head: 'Game shot and the leg', after: 1, gone: -1 });
    expect(b).toEqual({ said: ['Game shot, and the second leg, Bob!'], brk: false, x: -1, box: false, head: 'Game shot and the leg', after: -1, gone: -1 });
    expect(c.said).toEqual(['Game shot, and the match, Bob!', 'Break of throw!']);
    expect(c.head).toBe('Game shot and the match');
  });

  test('sets: legs count again in each set, and the set and match are called', async ({ page: p }) => {
    await p.goto(page('index.html'));
    const r = await play(p, 2, 2, [0, 0, 0, 0]);
    expect(r.map((x) => x.said[0])).toEqual(['Game shot, and the first leg, Ann!', 'Game shot, and the first set, Ann!', 'Game shot, and the first leg, Ann!', 'Game shot, and the match, Ann!']);
    expect(r.map((x) => x.brk)).toEqual([false, true, true, false]);
  });

  test('no break of throw with three players', async ({ page: p }) => {
    await p.goto(page('index.html'));
    const [a] = await play(p, 1, 2, [2], ['Ann', 'Bob', 'Cat']);
    expect(a.said).toEqual(['Game shot, and the first leg, Cat!']);
    expect([a.brk, a.x, a.box]).toEqual([false, -1, false]);
  });

  test('the TV shows Break of throw in the score box and on the graphics', async ({ page: p }) => {
    await p.goto(page('tv.html'));
    const send = (d) => p.evaluate((d) => new BroadcastChannel('jimsbar-tv').postMessage(Object.assign({ id: 'x' + Math.random(), t: Date.now() }, d)), d);
    const pl = (name, legs) => ({ name, rem: 501, sets: 0, legs, avg: 50, last: null, from: 0 });
    const x = { start: 501, dbl: true, sets: false, setsToWin: 1, legsToWin: 3, setNo: 1, legNo: 2, leg: 1, cur: 1, thrown: 0, over: false, done: false, starter: 1, brk: 1, players: [pl('Ann', 0), pl('Bob', 1)] };
    await send({ k: 'snap', live: true, title: 'X01', board: '', strip: '', x });
    await expect(p.locator('.sb tr.pl').nth(1).locator('.sc')).toHaveText('BREAK OFTHROW');
    await expect(p.locator('.sb tr.pl').nth(0).locator('.sc')).toHaveText('501');
    await send({ k: 'ev', type: 'gameshot', level: 'leg', name: 'Bob', value: 141, brk: true, darts: ['T20', 'T19', 'D12'], stats: [] });
    await expect(p.locator('.fgs small')).toHaveText('GAME SHOT AND THE LEG');
    await expect(p.locator('.fgs .brkt')).toHaveText('BREAK OF THROW');
    await send({ k: 'snap', live: true, title: 'X01', board: '', strip: '', x: Object.assign({}, x, { thrown: 1, brk: -1 }) });
    await expect(p.locator('.sb td.brk')).toHaveCount(0);
  });
});

test('voice: hands-free acts on the words as soon as they hold still, and only once', async ({ page: p }) => {
  await p.addInitScript(() => {
    window.SpeechRecognition = window.webkitSpeechRecognition = class { start() { window.__rec = this; } stop() {} abort() {} };
  });
  await startGame(p);
  await p.locator('#micBtn').click();
  const say = (t, fin) => p.evaluate(([t, fin]) => { const alt = [{ transcript: t }]; alt.isFinal = fin;
    window.__rec.onresult({ resultIndex: 0, results: [alt] }); }, [t, fin]);
  await say('dart', false);
  await say('dart two', false);
  await p.waitForTimeout(500);
  await expect(p.locator('#vcard')).toBeHidden();          // "dart two" is only half a fix: wait for the rest
  await say('treble twenty', false);
  await expect(p.locator('#vcA')).toHaveText('T20', { timeout: 1000 });
  await say('treble twenty', true);                        // the final result of the same words isn't scored twice
  await expect(p.locator('#vcard')).toBeHidden({ timeout: 3000 });
  expect((await x01(p)).rem[0]).toBe(441);
});

test.describe('2.24: celebrate a ton, a three-dart finish, a bull and a treble 20', () => {
  // plays the darts and returns what the caller said, the moments sent to the TV and the celebration on the scorer
  const throwDarts = (p, darts, o = {}) => p.evaluate(([darts, o]) => {
    const said = [], evs = []; say = (t) => said.push(t); tvLive = () => true; tvNetSend = (d) => { if (d.k === 'ev') evs.push(d); };
    newMatch(null, { players: ['Ann', 'Bob'], start: 501, custom: 501, doubleOut: true, legs: 3, sets: 1, mode: 'x01' });
    said.length = 0;
    if (o.start) S.match.players.forEach((pl) => { pl.start = o.start; });
    if (o.total) micTotal(o.total);
    for (const [n, m] of darts) addDart(mkDart(n, m));
    if (o.next) nextFor();
    return { said, evs: evs.map((e) => [e.type, e.kind || e.value || '', e.title && e.type === 'ton' ? e.title : '']), last: evs[evs.length - 1], cele: document.querySelector('#cele').textContent, box: !!document.querySelector('#mbox .tdf') };
  }, [darts, o]);

  test('a treble 20 and a bull get a quick flourish, plain darts do not', async ({ page: p }) => {
    await p.goto(page('index.html'));
    expect((await throwDarts(p, [[20, 1], [18, 3], [5, 2]])).evs).toEqual([]);
    const r = await throwDarts(p, [[20, 3], [25, 1], [5, 1]]);
    expect(r.evs).toEqual([['dart', 't20', ''], ['dart', 'b25', '']]);
    expect(r.said).toEqual(['Treble twenty!', 'Twenty-five, in the bull!', 'five', 'ninety.']);
    expect((await throwDarts(p, [[25, 2], [25, 1]])).cele).toBe('Bull 25');
    expect((await throwDarts(p, [[25, 2]])).said).toEqual(['Bullseye!']);
  });

  test('100 is a ton, more is a ton plus, and the last dart gets no flourish of its own', async ({ page: p }) => {
    await p.goto(page('index.html'));
    const a = await throwDarts(p, [[20, 1], [20, 1], [20, 3]]);
    expect(a.evs).toEqual([['ton', 100, 'Ton']]);
    expect(a.said.slice(-2)).toEqual(['treble twenty', 'one hundred! A ton, Ann!']);
    expect(a.cele).toBe('100Ton · Ann');
    const b = await throwDarts(p, [[20, 3], [20, 3]], { next: true });
    expect(b.evs).toEqual([['dart', 't20', ''], ['dart', 't20', ''], ['ton', 120, 'Ton plus']]);
    expect(b.said).toEqual(['Treble twenty!', 'Another treble twenty!', 'one hundred and twenty! Ton plus, Ann!']);
    expect((await throwDarts(p, [[20, 3], [20, 3], [20, 3]])).evs.map((e) => e[0])).toEqual(['dart', 'dart', '180']);
  });

  test('a bust or a checkout keeps its own moment', async ({ page: p }) => {
    await p.goto(page('index.html'));
    expect((await throwDarts(p, [[20, 3]], { start: 40 })).evs.map((e) => e[0])).toEqual(['bust']);
    const one = await throwDarts(p, [[25, 2]], { start: 50 });
    expect(one.evs.map((e) => e[0])).toEqual(['gameshot']);
    expect([one.last.three, one.box]).toEqual([false, false]);
    expect(one.said).not.toContain('A three-dart finish!');
  });

  test('a finish with all three darts is called and tagged', async ({ page: p }) => {
    await p.goto(page('index.html'));
    const r = await throwDarts(p, [[19, 1], [1, 1], [20, 2]], { start: 60 });
    expect([r.last.type, r.last.three, r.box]).toEqual(['gameshot', true, true]);
    expect(r.said.slice(-2)).toEqual(['Game shot, and the first leg, Ann!', 'A three-dart finish!']);
  });

  test('a spoken total can be a ton, but never claims a treble 20 it did not see', async ({ page: p }) => {
    await p.goto(page('index.html'));
    expect((await throwDarts(p, [], { total: 60 })).evs).toEqual([]);
    const r = await throwDarts(p, [], { total: 100 });
    expect(r.evs).toEqual([['ton', 100, 'Ton']]);
    expect(r.last.darts).toEqual([]);
  });

  test('the scorer celebration never blocks the keypad, and Undo clears it', async ({ page: p }) => {
    await startGame(p);
    await tap(p, 20, 3);
    await expect(p.locator('#cele')).toContainText('Treble twenty');
    await expect(p.locator('#cele')).toHaveCSS('pointer-events', 'none');
    const c = await p.locator('#cele').boundingBox(), k = await p.locator('#kp').boundingBox();
    expect(c.y + c.height <= k.y + 1 || c.x + c.width <= k.x + 1, 'beside or above the keypad').toBe(true);
    await p.locator('#undoBtn').click();
    await expect(p.locator('#cele')).toBeHidden();
  });

  test('the TV shows each celebration, and a big moment replaces a small one', async ({ page: p }) => {
    await p.goto(page('tv.html'));
    const send = (d) => p.evaluate((d) => new BroadcastChannel('jimsbar-tv').postMessage(Object.assign({ id: 'x' + Math.random(), t: Date.now() }, d)), d);
    await send({ k: 'ev', type: 'dart', kind: 't20', name: 'Ann' });
    await expect(p.locator('.fdart b')).toHaveText('TREBLE TWENTY');
    await send({ k: 'ev', type: 'ton', name: 'Ann', value: 121, title: 'Ton plus', darts: ['T20', 'T20', '1'] });
    await expect(p.locator('.fcel b')).toHaveText('121');
    await expect(p.locator('.fcel .ct')).toHaveText('TON PLUS');
    await expect(p.locator('.fdart')).toHaveCount(0);
    await send({ k: 'ev', type: 'dart', kind: 'bull', name: 'Bob' });
    await send({ k: 'ev', type: 'gameshot', level: 'leg', name: 'Ann', value: 60, three: true, brk: true, darts: ['19', '1', 'D20'], stats: [] });
    await expect(p.locator('.fgs .brkt')).toHaveText(['BREAK OF THROW', 'THREE-DART FINISH']);
    await expect(p.locator('.fdart')).toHaveCount(0);
  });
});

test.describe('camera alignment and the point of the dart', () => {
  // a drawn board with 9.5 mm bands (wider than the official 8), turned a little, as a camera straight on would see it
  const board = (p) => p.evaluate(() => {
    const W = 1280, H = 720, k = 1.9, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d');
    c.fillStyle = '#333'; c.fillRect(0, 0, W, H); c.translate(W / 2, H / 2); c.rotate(0.012);
    const rad = (d) => (d - 90) * Math.PI / 180, seg = (r0, r1, i, col) => { c.beginPath(); c.arc(0, 0, r1 * k, rad(i * 18 - 9), rad(i * 18 + 9)); c.arc(0, 0, r0 * k, rad(i * 18 + 9), rad(i * 18 - 9), true); c.closePath(); c.fillStyle = col; c.fill(); };
    for (let i = 0; i < 20; i++) { const e = i % 2 === 0; seg(15.6, 160.5, i, e ? '#161616' : '#e6d9b8'); seg(98.2, 107.7, i, e ? '#c8202c' : '#127a3c'); seg(160.5, 170, i, e ? '#c8202c' : '#127a3c'); }
    c.fillStyle = '#127a3c'; c.beginPath(); c.arc(0, 0, 15.6 * k, 0, 7); c.fill(); c.fillStyle = '#c8202c'; c.beginPath(); c.arc(0, 0, 6.35 * k, 0, 7); c.fill();
    window.brd = cv; window.bk = k; return true;
  });

  test('measures this board\'s own rings and takes out a small turn', async ({ page: p }) => {
    await openApp(p);
    await board(p);
    const r = await p.evaluate(() => {
      const W = 1280, H = 720, F = { H: [W / bk, 0, -W / 2 / bk, 0, -H / bk, H / 2 / bk, 0, 0, 1], k: 0 }, q = fineFit(brd, W, H, F, null); if (!q) return null;
      const [x, y] = applyH(q.H, ...undK(0.5 + 165 * bk * Math.sin(0.012) / W, 0.5 - 165 * bk * Math.cos(0.012) / H, q.k));
      cam.ring = q.ring; const lab = (rr) => scoreAt(...ringStd([0, rr])).join('x'), o = { ring: q.ring, x, y, inT: lab(98.8), outT: lab(97.4), back: ringStd(ringReal(20, 101)) }; cam.ring = null; return o;
    });
    expect(r).not.toBeNull();
    [15.6, 98.2, 107.7, 160.5].forEach((v, i) => expect(Math.abs(r.ring[i] - v)).toBeLessThan(0.7));
    expect(Math.abs(r.x)).toBeLessThan(0.4); // the 20 is straight up again
    expect(Math.abs(r.y - 165)).toBeLessThan(0.6);
    expect([r.inT, r.outT]).toEqual(['20x3', '20x1']);
    expect(r.back[0]).toBeCloseTo(20, 4);
    expect(r.back[1]).toBeCloseTo(101, 4);
  });

  test('follows the thin steel point across a bright wire to its end, and stops there', async ({ page: p }) => {
    await openApp(p);
    await board(p);
    const r = await p.evaluate(() => {
      const W = 1280, H = 720; Object.defineProperty(vid, 'videoWidth', { get: () => W }); Object.defineProperty(vid, 'videoHeight', { get: () => H });
      cam.H = [W / bk, 0, -W / 2 / bk, 0, -H / bk, H / 2 / bk, 0, 0, 1]; cam.k = 0; cam.ring = null; cam.roi = { sx: 0, sy: 0, sw: W, sh: H }; cam.W = 640; cam.Hh = 360;
      const mk = (dart) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(brd, 0, 0); x.lineCap = 'butt';
        if (dart) { x.strokeStyle = '#ddd'; x.lineWidth = 9; x.beginPath(); x.moveTo(500, 560); x.lineTo(500, 460); x.stroke(); x.strokeStyle = '#555'; x.lineWidth = 2; x.beginPath(); x.moveTo(500, 460); x.lineTo(500, 442); x.stroke(); }
        x.strokeStyle = '#fff'; x.lineWidth = 2; x.beginPath(); x.moveTo(400, 451); x.lineTo(600, 451); x.stroke(); return c; };
      HI.f = [1, 2]; HI.cv = [mk(true), mk(false)]; const q = tipHi([249.75, 230], [0, -1], 1, 2); return q && [q[0] * 2, q[1] * 2];
    });
    expect(Math.abs(r[0] - 500)).toBeLessThan(2.5);
    expect(Math.abs(r[1] - 442)).toBeLessThan(3);
  });

  test('corrections learned before tips were read to the end are dropped once, later ones are kept', async ({ page: p }) => {
    await openApp(p);
    const r = await p.evaluate(() => {
      const q = [{ x: 1, y: 100, tx: 1, ty: 104, w: 1 }]; store.set(kk('oche.learn'), q); store.del(kk('oche.learnv')); learnLoad(); const a = LEARN.s.length;
      LEARN.s = q; learnSave(); learnLoad(); return [a, LEARN.s.length];
    });
    expect(r).toEqual([0, 1]);
  });
});

test.describe('close calls near a wire', () => {
  // the picture is the board in mm, and the camera sits straight on so there is no extra margin on one side
  const setup = (p) => p.evaluate(() => {
    cam.H = cam.Hinv = [1, 0, 0, 0, 1, 0, 0, 0, 1]; cam.k = 0; cam.on = true; cam.auto = true; cam.pose = null; cam.close = 'normal'; LEARN.s = []; LEARN.on = false;
    cam.vcheck = 'off'; // 3.9: these are about the close call card on its own (the visit check has its own tests)
    window.land = (x, y) => { const d = mkDart(...scoreAt(x, y), x, y, false); d.det = { x, y }; hideCC(); addDart(d); offerCloseCall(d, x, y); return d.label; };
    window.from = (n) => { S.match.start = n; S.match.players.forEach((q) => { if (q.start != null) q.start = n; }); };
    window.card = () => (CC ? CC.o.map((o) => o.label).join('|') : null);
    window.strip = () => stripVisit().darts.map((d) => d.label).join(' ');
    // a spot at radius r, so many degrees clockwise from the middle of the 20
    window.at = (r, deg) => [r * Math.sin(deg * Math.PI / 180), r * Math.cos(deg * Math.PI / 180)];
  });

  test('asks at a treble, a double, the bull and between neighbouring numbers, not in the middle of a bed', async ({ page: p }) => {
    await startGame(p);
    await setup(p);
    const r = await p.evaluate(() => {
      const near = (x, y) => wiresNear(x, y, closeMargin(x, y)).map((w) => mkDart(...scoreAt(...w.p), 0, 0).label);
      return { treble: near(0, 100), under: near(0, 97.6), dbl: near(0, 163), out: near(0, 171), bull: near(0, 5), outer: near(0, 14.5),
        next: near(...at(130, 8.3)), other: near(...at(130, -8.3)), trebles: near(...at(103, 8.5)).sort(), corner: near(...at(97.5, 8.3)).sort(), safe: near(0, 130), mid: near(...at(130, 5)) };
    });
    expect(r.treble).toEqual(['20']);
    expect(r.under).toEqual(['T20']);
    expect(r.dbl).toEqual(['20']);
    expect(r.out).toEqual(['D20']);
    expect(r.bull).toEqual(['25']);
    expect(r.outer).toEqual(['20']);
    expect(r.next).toEqual(['1']);
    expect(r.other).toEqual(['5']);
    expect(r.trebles).toEqual(['T1']);
    expect(r.corner).toEqual(['1', 'T20']);
    expect(r.safe).toEqual([]);
    expect(r.mid).toEqual([]);
  });

  test('the pick is scored at once; one tap switches it, no answer keeps it', async ({ page: p }) => {
    await startGame(p);
    await setup(p);
    expect(await p.evaluate(() => land(...at(130, 8.3)))).toBe('20');
    expect((await x01(p)).rem[0]).toBe(481); // scored straight away
    await expect(p.locator('#ccall')).toBeVisible();
    await expect(p.locator('#ccB .pick')).toContainText('20');
    await p.locator('#ccB button').nth(1).click();
    await expect(p.locator('#ccall')).toBeHidden();
    expect((await x01(p)).rem[0]).toBe(500); // now a single 1
    // left alone, it goes when the next dart lands and keeps the camera's pick
    const r = await p.evaluate(() => { land(0, 100); const a = card(); land(0, 130); return { a, b: card(), s: strip(), n: LEARN.s.length }; });
    expect(r).toEqual({ a: 'T20|20', b: null, s: '1 T20 20', n: 1 }); // only an answer teaches the camera
  });

  test('the card goes when the darts come out, on Next, and on undo', async ({ page: p }) => {
    await startGame(p);
    await setup(p);
    const r = await p.evaluate(() => {
      const o = []; land(0, 100); keepEmpty(); o.push(card()); land(0, 100); undo(); o.push(card()); land(0, 100); const open = card(); nextTap(); o.push(card()); return { o, open };
    });
    expect(r).toEqual({ o: [null, null, null], open: 'T20|20' });
  });

  test('in 501 it stays quiet when both beds come to the same thing', async ({ page: p }) => {
    await startGame(p);
    await setup(p);
    const r = await p.evaluate(() => {
      const left = (n) => { S.match.leg.turns = []; from(n); S.match.pending = null; };
      const o = {};
      left(10); land(0, 100); o.bothBust = card();
      left(40); land(0, 161); o.dbl = card() + ' ' + strip();
      return o;
    });
    expect(r.bothBust).toBeNull();
    expect(r.dbl).toBe('20|D20 20');
  });

  test('switching to the double wins the leg, and switching off it takes the win back', async ({ page: p }) => {
    await startGame(p);
    await setup(p);
    await p.evaluate(() => { from(40); land(0, 161); });
    await p.locator('#ccB button').nth(1).click();
    expect(await p.evaluate(() => !!S.match.pending)).toBe(true);
    await p.evaluate(() => { undo(); undo(); land(0, 163); });
    expect(await p.evaluate(() => !!S.match.pending)).toBe(true);
    await p.locator('#ccB button').nth(1).click(); // still reachable above the game shot box
    await expect(p.locator('#modal')).toBeHidden();
    expect(await p.evaluate(() => ({ pend: S.match.pending, s: strip(), wait: cam.awaitRemoval }))).toEqual({ pend: null, s: '20', wait: false });
    expect((await x01(p)).rem[0]).toBe(20);
  });

  test('a bust that was not a bust opens the visit again for the next dart', async ({ page: p }) => {
    await startGame(p);
    await setup(p);
    const r = await p.evaluate(() => {
      from(40); land(0, 100); const bust = { wait: cam.awaitRemoval, c: card() }; ccAnswer(1);
      return { bust, wait: cam.awaitRemoval, s: strip(), rem: deriveLeg(S.match).rem[0] };
    });
    expect(r).toEqual({ bust: { wait: true, c: 'T20|20' }, wait: false, s: '20', rem: 20 });
  });

  test('cricket only asks when a number in play is involved', async ({ page: p }) => {
    await startGame(p, 'cricket');
    await setup(p);
    const r = await p.evaluate(() => { land(...at(130, 8.3 + 18)); const a = card(); land(...at(130, 8.3)); return { a, b: card() }; }); // 1 | 18, then 20 | 1
    expect(r).toEqual({ a: '1|18', b: '20|1' });
    const q = await p.evaluate(() => { undo(); undo(); land(...at(130, -18 - 8.3)); return card(); }); // 5 | 12: neither counts
    expect(q).toBeNull();
  });

  test('killer: the switch works after the camera\'s pick won the game', async ({ page: p }) => {
    await startGame(p, 'killer');
    await setup(p);
    const r = await p.evaluate(() => {
      const km = S.killer; km.players = ['A', 'B']; km.fixed = [20, 1]; km.assign = []; km.turns = []; km.lives = 1; km.pts = 1; km.mult = false; km.suicide = false;
      land(0, 130); land(...at(130, 9.7)); const a = { over: km.over, c: card() }; ccAnswer(1);
      return { a, over: km.over, s: strip(), modal: document.querySelector('#modal').classList.contains('hidden') };
    });
    expect(r).toEqual({ a: { over: true, c: '1|20' }, over: false, s: '20 20', modal: true });
  });

  test('3.9: with the visit check on, the close calls of the visit are marked on it instead of coming back one by one', async ({ page: p }) => {
    await startGame(p);
    await setup(p);
    const r = await p.evaluate(() => {
      cam.vcheck = 'on'; land(0, 100); land(0, 130); land(0, 97.6); hideCC(); showCC();
      return { visit: !!(CC && CC.visit), doubt: [...document.querySelectorAll('#ccB button.doubt')].map(b => b.dataset.k) };
    });
    expect(r).toEqual({ visit: true, doubt: ['1', '3'] });
  });

  test('voice picks a side: treble, twenty, yes', async ({ page: p }) => {
    await startGame(p);
    await setup(p);
    const r = await p.evaluate(() => {
      const say = (xy, t) => { land(...xy); const c = card(); micHandle([t]); const o = [c, card(), strip().split(' ').pop(), !!MIC.pend]; micClear(); hideCC(); return o; };
      const o = { treble: say([0, 97.6], 'treble'), twenty: say([0, 100], 'twenty'), yes: say([0, 100], 'yes') };
      S.match.leg.turns = []; o.one = say(at(130, 8.3), 'it was a one');
      land(...at(103, 8.5)); o.unclear = ccHeard('treble'); o.t1 = ccHeard('treble one'); o.other = ccHeard('double eight'); return o;
    });
    expect(r.treble).toEqual(['20|T20', null, 'T20', false]);
    expect(r.twenty).toEqual(['T20|20', null, '20', false]);
    expect(r.yes).toEqual(['T20|20', null, 'T20', false]);
    expect(r.one).toEqual(['20|1', null, '1', false]);
    expect([r.unclear, r.t1, r.other]).toEqual([null, 1, null]);
  });

  test('close calls left alone come back once the visit is in, until the darts come out', async ({ page: p }) => {
    await startGame(p);
    await setup(p);
    const r = await p.evaluate(() => {
      const end = () => { hideCC(); showCC(); }; // what the camera does after the last dart
      land(0, 100); land(0, 130); land(0, 97.6); const last = card(); end();
      const o = { last, first: card(), txt: $('#ccT').textContent }; ccAnswer(1); o.next = card(); o.s = strip(); ccAnswer(0); o.done = card();
      showCC(); o.again = card(); return o;
    });
    expect(r).toEqual({ last: '20|T20', first: 'T20|20', txt: 'Dart 1: 1 mm from the wire1 more to check after this', next: '20|T20', s: '20 20 20', done: null, again: null });
    const q = await p.evaluate(() => { cleared(); land(0, 100); land(0, 100); replaceDart(0, mkDart(5, 1)); const one = [card(), CQ.length]; cleared(); showCC(); return { one, gone: card() }; });
    expect(q).toEqual({ one: ['T20|20', 1], gone: null }); // a dart changed by hand is not asked about again
  });

  test('sideways, the card sits low on the scoreboard and clear of the darts, the keys and the game shot buttons', async ({ page: p }) => {
    const box = (q) => p.locator(q).boundingBox(), apart = (a, b) => a.x + a.width <= b.x + 1 || b.x + b.width <= a.x + 1 || a.y + a.height <= b.y + 1 || b.y + b.height <= a.y + 1;
    await p.setViewportSize({ width: 1180, height: 790 });
    await startGame(p);
    await setup(p);
    await p.evaluate(() => { from(40); land(0, 100); undo(); land(0, 161); });
    let c = await box('#ccall');
    expect(c.y).toBeGreaterThan(395);
    expect(c.width).toBeGreaterThan(520);
    for (const q of ['#strip', '#play > .inp']) expect(apart(c, await box(q))).toBe(true);
    await p.evaluate(() => { undo(); land(0, 163); });
    await expect(p.locator('#modal')).toBeVisible();
    c = await box('#ccall');
    expect(apart(c, await box('#mbox'))).toBe(true);
    expect(c.y + c.height).toBeLessThanOrEqual(790);
    // on a phone it stays clear of the dart boxes, and of the buttons in the box
    await p.setViewportSize({ width: 390, height: 844 });
    await expect.poll(async () => apart(await box('#ccall'), await box('#mbox .mbtns'))).toBe(true);
  });

  test('it asks less where it gets the beds right and more where it has been wrong, and a confirmed dart keeps what was learned', async ({ page: p }) => {
    await startGame(p);
    await setup(p);
    const r = await p.evaluate(() => {
      const m0 = closeMargin(0, 100), q = (x, y, tx, ty) => ({ x, y, tx, ty, w: 1 });
      const set = (f) => { LEARN.s = Array.from({ length: 12 }, (_, i) => f(i)); learnCheck(false); };
      set((i) => q(i - 6, 99.8, i - 6, 99.8)); const right = closeMargin(0, 100), far = closeMargin(0, -100); // right, close to a wire
      set((i) => q(i * 3 - 18, 130, i * 3 - 18, 130)); const deep = closeMargin(0, 130); // right, but well inside the bed: says little
      set((i) => (i % 2 ? q(i - 6, 101, i - 6, 101) : q(i - 6, 101, i - 6, 97))); const half = closeMargin(0, 100); // wrong every other time
      LEARN.s = []; const d = mkDart(20, 3, 0, 101, false); d.det = { x: 0, y: 97 }; learnFrom(d, d, 'confirm'); // seen at 97, moved to 101 by learning, confirmed
      return { m0, right, far, deep, half, ty: LEARN.s[0].ty };
    });
    expect(r.m0).toBeCloseTo(1.6, 5);
    expect(r.right).toBeLessThan(1.4);
    expect(r.far).toBeCloseTo(1.6, 5);
    expect(r.deep).toBeGreaterThan(r.right);
    expect(r.half).toBeGreaterThan(1.9); // it asks more where it has been wrong
    expect(r.ty).toBe(101);
  });

  test('Often, Normal or Never in Settings, and an old "off" becomes Never', async ({ page: p }) => {
    await openApp(p);
    expect(await p.evaluate(() => [closeMode(null, true), closeMode(null, false), closeMode('often', false)])).toEqual(['normal', 'never', 'often']);
    await p.locator('#nav button[data-v="settings"]').click();
    await p.locator('#setList [data-p="scoring"]').click();
    await expect(p.locator('#setClose .on')).toHaveText('Normal');
    await p.locator('#setClose button[data-v="often"]').click();
    expect(await p.evaluate(() => closeMargin(0, 130))).toBe(3);
    await p.locator('#setClose button[data-v="never"]').click();
    await p.reload();
    expect(await p.evaluate(() => [cam.close, closeMargin(0, 130)])).toEqual(['never', 0]);
  });
});

test.describe('3.0: bigger dart boxes and changing darts', () => {
  const start = (p, o = {}) => p.evaluate((o) => newMatch(null, Object.assign({ players: ['Ann', 'Bob'], start: 501, custom: 501, doubleOut: true, legs: 3, sets: 1, mode: 'x01' }, o)), o);
  const labels = (p) => p.evaluate(() => S.match.leg.turns.map((t) => t.darts.map((d) => d.label).join(' ')));
  const pick = (p, i) => p.locator(`#fix .dslot[data-i="${i}"]`).click();
  const near = (p, n, m) => p.locator(`#fix button[data-n="${n}"][data-m="${m}"]`).click();
  // what the camera does when it sees a dart
  const camDart = (p, n, m) => p.evaluate(([n, m]) => { const d = mkDart(n, m); d.det = { x: d.x, y: d.y }; addDart(d); }, [n, m]);

  test('the boxes are big and the finish is spelled out', async ({ page: p }) => {
    await openApp(p);
    await start(p, { start: 101 });
    const land = await p.evaluate(() => matchMedia('(orientation:landscape) and (min-width:700px)').matches);
    const box = await p.locator('#strip .dslot').first().boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(land ? 66 : 46);
    await expect(p.locator('#strip .dslot.aim')).toHaveText(await p.evaluate(() => checkout(101, 3, true).route.map(tLabel)));
    await expect(p.locator('#strip .stripcap')).toHaveText('Requires 101');
    await tap(p, 20, 1);
    await expect(p.locator('#strip .stripcap')).toHaveText('Requires 81');
    await tap(p, 1, 1); await tap(p, 1, 1);
    await expect(p.locator('#strip .nextup .need')).toContainText('needs 101');
  });

  test('all three darts can be put right at the end of a visit, and the finish follows', async ({ page: p }) => {
    await openApp(p);
    await start(p, { start: 170 });
    await tap(p, 20, 3); await tap(p, 20, 1); await tap(p, 5, 1);
    await p.locator('#strip .dslot[data-i="0"]').click();
    await expect(p.locator('#fix')).toBeVisible();
    await expect(p.locator('#strip')).toBeHidden();
    await near(p, 20, 1);
    await expect(p.locator('#fix .fx-m')).toContainText('Changed');
    await pick(p, 1); await near(p, 5, 3);
    await pick(p, 2); await tap(p, 19, 1); // the keypad works too
    expect(await labels(p)).toEqual(['20 T5 19']);
    await expect(p.locator('#fix .fx-h')).toContainText('scored 54 · 116 left');
    await expect(p.locator('#fix .fx-f').first()).toContainText('leaves 116');
    await expect(p.locator('#fix .fx-f').last()).toContainText('Bob needs 170:T20');
    await expect(p.locator('#nextBtn')).toHaveText('Done');
    await p.locator('#nextBtn').click();
    await expect(p.locator('#fix')).toBeHidden();
    expect((await x01(p)).cur).toBe(1);
    expect(await labels(p)).toEqual(['20 T5 19']);
  });

  test('after a change the keypad goes straight back to scoring', async ({ page: p }) => {
    await openApp(p);
    await start(p);
    await tap(p, 20, 1); await tap(p, 20, 1); await tap(p, 20, 1);
    await p.locator('#strip .dslot[data-i="0"]').click();
    await near(p, 1, 1);
    await tap(p, 19, 1);
    expect(await labels(p)).toEqual(['1 20 20', '19']);
    await expect(p.locator('#fix')).toBeHidden();
  });

  test('a camera dart does not steal a change in progress', async ({ page: p }) => {
    await openApp(p);
    await start(p);
    await tap(p, 20, 1);
    await p.locator('#strip .dslot[data-i="0"]').click();
    await camDart(p, 5, 1);
    await expect(p.locator('#fix')).toBeVisible();
    await tap(p, 20, 3);
    expect(await labels(p)).toEqual(['T20 5']);
    // also when the visit ends and the next player throws while the panel is open
    await p.locator('#strip .dslot[data-i="1"]').click();
    await camDart(p, 1, 1); await camDart(p, 19, 1);
    await tap(p, 12, 1);
    expect(await labels(p)).toEqual(['T20 12 1', '19']);
  });

  test('tapping a score by mistake with no dart picked never scores for the next player', async ({ page: p }) => {
    await openApp(p);
    await start(p);
    await tap(p, 20, 1); await tap(p, 20, 1); await tap(p, 20, 1);
    await p.locator('.pn[data-i="0"] .plast').click();
    await expect(p.locator('#fix .fx-m')).toContainText('Tap the dart');
    await tap(p, 5, 1);
    expect(await labels(p)).toEqual(['20 20 20']);
  });

  test('Undo takes back a change, not a dart, one change at a time', async ({ page: p }) => {
    await openApp(p);
    await start(p);
    await tap(p, 20, 1); await tap(p, 5, 1); await tap(p, 1, 1);
    await p.locator('#strip .dslot[data-i="0"]').click();
    await near(p, 20, 3); await pick(p, 1); await near(p, 5, 3);
    await expect(p.locator('#undoBtn')).toHaveText('Undo fix');
    await p.locator('#undoBtn').click();
    expect(await labels(p)).toEqual(['T20 5 1']);
    await p.locator('#undoBtn').click();
    expect(await labels(p)).toEqual(['20 5 1']);
    await p.locator('#nextBtn').click();
    await expect(p.locator('#undoBtn')).toHaveText('Undo');
    await p.locator('#undoBtn').click();
    expect(await labels(p)).toEqual(['20 5']);
  });

  test('a wrong change that busts does not lose the darts after it', async ({ page: p }) => {
    await openApp(p);
    await start(p, { start: 60 });
    await tap(p, 5, 1); await tap(p, 5, 1); await tap(p, 5, 1);
    await p.locator('#strip .dslot[data-i="0"]').click();
    await tap(p, 20, 3); // 60 on a single-treble finish: bust on dart 1
    expect(await labels(p)).toEqual(['T20']);
    expect((await x01(p)).bust).toBe(true);
    await pick(p, 0); await tap(p, 1, 1);
    expect(await labels(p)).toEqual(['1 5 5']);
    expect((await x01(p)).rem).toEqual([49, 60]);
  });

  test('an older visit can be changed after the next player has thrown', async ({ page: p }) => {
    await openApp(p);
    await start(p);
    for (const n of [20, 20, 20, 19, 19, 19, 18]) await tap(p, n, 1);
    await p.locator('#strip .fixlast').click();
    await expect(p.locator('#fix .fx-h')).toContainText('Bob');
    await p.locator('#fix [data-go="-1"]').click();
    await expect(p.locator('#fix .fx-h')).toContainText('Ann');
    await pick(p, 2); await near(p, 20, 3);
    const s = await x01(p);
    expect(s.rem).toEqual([501 - 100 - 18, 501 - 57]);
    expect(s.cur).toBe(0);
    expect(await labels(p)).toEqual(['20 20 T20', '19 19 19', '18']);
  });

  test('a phantom dart can be taken out', async ({ page: p }) => {
    await openApp(p);
    await start(p);
    await tap(p, 20, 1); await tap(p, 3, 1); await tap(p, 20, 1);
    await p.locator('#strip .dslot[data-i="1"]').click();
    await p.locator('#fix [data-del]').click();
    expect(await labels(p)).toEqual(['20 20']);
    expect((await x01(p)).cur).toBe(0);
    await tap(p, 1, 1);
    expect(await labels(p)).toEqual(['20 20 1']);
  });

  test('un-busting a visit has the camera watch for the next dart; a change that ends it waits for the darts out', async ({ page: p }) => {
    await openApp(p);
    await start(p, { start: 40 });
    const r = await p.evaluate(() => {
      cam.on = true; cam.auto = true; const out = [];
      const put = (n, m) => { const d = mkDart(n, m); d.det = { x: d.x, y: d.y }; addDart(d); };
      put(5, 1); put(20, 2);
      out.push(cam.awaitRemoval);
      replaceDart(1, mkDart(5, 1)); out.push(cam.awaitRemoval, deriveLeg(S.match).cur);
      replaceDart(1, mkDart(20, 2)); out.push(cam.awaitRemoval, deriveLeg(S.match).cur);
      cam.on = false; return out;
    });
    expect(r).toEqual([true, false, 0, true, 1]);
  });

  test('a change that wins the leg shows the game shot, and Undo brings the visit back', async ({ page: p }) => {
    await openApp(p);
    await start(p, { start: 40 });
    await tap(p, 5, 1); await tap(p, 5, 1); await tap(p, 5, 1); await tap(p, 1, 1);
    await p.locator('#strip .fixlast').click();
    await pick(p, 0); await tap(p, 20, 2);
    await expect(p.locator('#modal')).toContainText('Ann');
    expect(await labels(p)).toEqual(['D20']);
    await p.locator('#mUndo').click();
    await expect(p.locator('#modal')).toBeHidden();
    expect(await labels(p)).toEqual(['5 5 5', '1']);
    expect((await x01(p)).rem).toEqual([25, 39]);
  });

  test('changes work in cricket, killer and practice', async ({ page: p }) => {
    await openApp(p);
    const r = await p.evaluate(() => {
      const out = {};
      newParty('cricket', null, null); [[20, 3], [19, 1], [5, 1], [18, 1]].forEach(([n, m]) => addDart(mkDart(n, m)));
      openFix({ t: S.party.turns[0], i: 1 }); input(mkDart(19, 3)); out.cricket = pDerive(S.party).marks[0][19]; closeFix(); fixUndo(); out.back = pDerive(S.party).marks[0][19];
      S.setup.players = ['Ann', 'Bob', 'Cy']; newKiller({ players: ['Ann', 'Bob', 'Cy'] });
      [20, 19, 18].forEach((n) => addDart(mkDart(n, 1)));
      const km = S.killer; [[20, 2], [1, 1], [1, 1], [5, 1]].forEach(([n, m]) => addDart(mkDart(n, m)));
      openFix({ t: km.turns[0], i: 1 }); input(mkDart(20, 1)); out.killer = km.turns[0].darts.map((d) => d.label).join(' '); closeFix();
      S.practice = { id: 'p1', player: 'Ann', target: 'free', date: Date.now(), darts: [] }; S.mode = 'practice'; openPlay(); [20, 20, 20, 5].forEach((n) => addDart(mkDart(n, 1)));
      openFix({ base: 0, i: 2 }); input(mkDart(20, 3)); out.practice = S.practice.darts.map((d) => d.label).join(' ');
      return out;
    });
    expect(r).toEqual({ cricket: 3, back: 1, killer: 'D20 20 1', practice: '20 20 T20 5' });
  });

  test('the TV never shows the panel or its buttons', async ({ page: p }) => {
    await openApp(p);
    await start(p);
    for (const n of [20, 20, 20, 19]) await tap(p, n, 1);
    await expect(p.locator('#strip .fixlast')).toBeVisible();
    await p.locator('#strip .dslot[data-i="0"]').click();
    const strip = await p.evaluate(() => tvSnap().strip);
    expect(strip).not.toContain('fixlast');
    expect(strip).toContain('>19<');
    expect(strip).not.toContain('edit');
  });
});

test.describe('3.0.2: the TV after a knockout', () => {
  const send = (p, d) => p.evaluate((d) => { d.id = 'x' + Math.random(); d.t = Date.now(); new BroadcastChannel('jimsbar-tv').postMessage(d); }, d);
  const koHtml = (p) => p.evaluate(() => {
    const x = (a, b, w, ra, rb) => ({ a, b, w, ra, rb });
    const k = { id: 'k1', game: 'x01', o: { start: 501, legs: 3, sets: 1 }, players: ['Dave Shaw', 'Sue', 'Anna', 'Mick'], rounds: [[x('Dave Shaw', 'Sue', 'Dave Shaw', 3, 1), x('Anna', 'Mick', null)], [x(null, null)]] };
    koFlow(k); return koHTML(k, true);
  });

  test('the knockout leaves the TV when a match starts', async ({ page: p }) => {
    await startGame(p);
    const html = await koHtml(p);
    const snap = await p.evaluate(() => Object.assign(tvSnap(), { live: true }));
    await p.goto(page('tv.html'));
    await send(p, { k: 'snap', live: true, title: 'Knockout', ko: { html, champ: null, league: false } });
    await expect(p.locator('#tvBoard .bracket')).toBeVisible();
    await send(p, snap);
    await expect(p.locator('#bc')).toBeVisible();
    await expect(p.locator('#tvBoard')).toBeHidden();
  });

  test('a long champion name fits on the TV', async ({ page: p }) => {
    await p.goto(page('tv.html'));
    await send(p, { k: 'snap', live: true, title: 'Knockout', ko: { html: '', champ: 'Christopher Montgomery-Smith', league: false } });
    await expect(p.locator('#tvWinName')).toBeVisible();
    const b = await p.locator('#tvWinName').boundingBox();
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width).toBeLessThanOrEqual(p.viewportSize().width);
  });
});

test.describe('3.2: @JimsPerfectBar always at the top of the TV', () => {
  test('the title stays above the code screen, the scores, the celebrations and the winner', async ({ page: p }) => {
    await p.setViewportSize({ width: 1280, height: 720 });
    await p.goto(page('tv.html'));
    const send = (d) => p.evaluate((d) => new BroadcastChannel('jimsbar-tv').postMessage(Object.assign({ id: 'x' + Math.random(), t: Date.now() }, d)), d);
    const onTop = async (what) => {
      await expect(p.locator('#tvAd'), what).toBeVisible();
      await expect(p.locator('#tvAd'), what).toHaveText('@JimsPerfectBar');
      const r = await p.evaluate(() => {
        const ad = document.getElementById('tvAd'), a = ad.getBoundingClientRect();
        const clear = [.1, .5, .9].every((k) => { const e = document.elementFromPoint(a.left + a.width * k, a.top + a.height / 2); return e === ad || ad.contains(e); });
        const below = ['tv', 'tvStage', 'tvIdle'].map((i) => document.getElementById(i).getBoundingClientRect()).filter((b) => b.height).every((b) => b.top >= a.bottom - 1 && b.bottom <= innerHeight + 1);
        return { top: a.top, clear, below };
      });
      expect(r, what).toEqual({ top: 0, clear: true, below: true });
    };
    await onTop('code screen');
    const pl = (name) => ({ name, rem: 501, sets: 0, legs: 0, avg: 0, last: null, from: 0 });
    await send({ k: 'snap', live: true, title: 'X01', board: '', strip: '', x: { start: 501, dbl: true, sets: false, setsToWin: 1, legsToWin: 1, setNo: 1, legNo: 1, leg: 0, cur: 0, thrown: 0, over: false, done: false, starter: 0, players: [pl('Ann'), pl('Bob')] } });
    await expect(p.locator('#bc')).toBeVisible();
    await onTop('scores');
    await send({ k: 'ev', type: 'ton', name: 'Ann', value: 121, title: 'Ton plus', darts: ['T20', 'T20', '1'] });
    await expect(p.locator('.fcel b')).toHaveText('121');
    await onTop('celebration');
    await send({ k: 'snap', live: true, title: 'Knockout', ko: { html: '', champ: 'Ann', league: false } });
    await expect(p.locator('#tvWinName')).toBeVisible();
    await onTop('winner');
  });
});

test.describe('3.1: phantom darts, a knocked camera, keeping the camera on, and the TV zoom', () => {
  test('a camera dart whose spot looks just as it did before is taken off; a real one stays', async ({ page: p }) => {
    await startGame(p);
    const r = await p.evaluate(() => {
      cam.W = 100; cam.Hh = 100; cam.mask = new Uint8Array(100 * 100).fill(1); cam._al = null; const F0 = new Uint8ClampedArray(100 * 100 * 4).fill(90), F1 = F0.slice(); const P = [];
      for (let y = 40; y < 60; y++) for (let x = 48; x < 52; x++) { P.push([x, y]); const q = (y * 100 + x) * 4; F1[q] = F1[q + 1] = F1[q + 2] = 200; }
      const look = (f) => { cam.ghostT = 0; return ghostCheck(f, 30); };
      const d = mkDart(3, 1, 0, -150, false); d.det = { x: 0, y: -150 }; addDart(d);
      cam.before = [{ P, f: F0, t: performance.now() - 5000 }]; cam.foot = [P];
      const real1 = look(F1), real2 = look(F1), kept = stripVisit().darts.length;
      const g1 = look(F0), g2 = look(F0);
      return { real1, real2, kept, g1, g2, left: stripVisit().darts.length, before: cam.before.length };
    });
    expect(r).toEqual({ real1: false, real2: false, kept: 1, g1: false, g2: true, left: 0, before: 0 });
  });

  test('a big slide and a small turn of the picture are measured', async ({ page: p }) => {
    await openApp(p);
    const m = await p.evaluate(() => {
      const w = 170, h = 130; let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      // a smooth random texture, like a board picture at quarter size
      const base = new Float32Array(w * h); for (let k = 0; k < 60; k++) { const cx = rnd() * w, cy = rnd() * h, r = 4 + rnd() * 14, v = rnd() * 200 - 100;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const d = (x - cx) ** 2 + (y - cy) ** 2; if (d < r * r) base[y * w + x] += v; } }
      const A = { w, h, d: new Uint8Array(w * h) }, B = { w, h, d: new Uint8Array(w * h) };
      for (let i = 0; i < w * h; i++) A.d[i] = Math.max(0, Math.min(255, 128 + base[i]));
      const ang = 3 * Math.PI / 180, c = Math.cos(ang), s = Math.sin(ang), sx = 16, sy = -10;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const X = x - sx - w / 2, Y = y - sy - h / 2, ox = Math.round(c * X + s * Y + w / 2), oy = Math.round(-s * X + c * Y + h / 2);
        B.d[y * w + x] = ox >= 0 && oy >= 0 && ox < w && oy < h ? A.d[oy * w + ox] : 128; }
      const same = bigMove(A, A);
      return { m: bigMove(A, B), same };
    });
    expect(m.same).toBeNull(); // nothing moved: nothing to put right
    expect(m.m.dx).toBeCloseTo(64, -1); // 16 quarter-size pixels = 64 work pixels
    expect(m.m.dy).toBeCloseTo(-40, -1);
    expect(m.m.rot * 180 / Math.PI).toBeCloseTo(3, 0);
  });

  test('once the camera has been used, the next game turns it back on; Stop forgets it', async ({ page: p }) => {
    await startGame(p);
    const r = await p.evaluate(async () => {
      window.camStart = async () => { cam.on = true; return true; };
      cam.H = [1, 0, 0, 0, 1, 0, 0, 0, 1]; cam.Hinv = cam.H; cam.pts = [1, 2, 3, 4, 5].map(i => ({ u: i / 10, v: i / 10, i }));
      const before = camWanted; cam.on = true; cam.stage = 'live'; minimise(); const after = camWanted;
      cam.on = false; cam.view = 'none'; openPlay(); await new Promise(r => setTimeout(r, 50));
      const resumed = { on: cam.on, view: cam.view, stage: cam.stage };
      document.getElementById('cfStop').click(); const stopped = camWanted;
      return { before, after, resumed, stopped };
    });
    expect(r.before).toBe(false); // off when the app opens
    expect(r.after).toBe(true);
    expect(r.resumed).toEqual({ on: true, view: 'mini', stage: 'live' });
    expect(r.stopped).toBe(false);
  });

  test('the TV zoom moves to the next player\'s double when the turn passes', async ({ page: p }) => {
    await startGame(p);
    const z = await p.evaluate(() => {
      const m = S.match, D = (n, mu) => input(mkDart(n, mu), 'key'), n = () => (tvvZoom() || {}).n;
      m.start = 101; m.players.forEach(q => q.start = 101); m.doubleOut = true;
      D(20, 3); D(9, 1); D(0, 0); D(20, 3); D(11, 3); D(0, 0); // player 1 on 32, player 2 on 8
      const a = n(); D(0, 0); const b = n(); D(0, 0); D(0, 0); const c = n();
      return { a, b, c };
    });
    expect(z).toEqual({ a: 16, b: 16, c: 4 });
  });

  test('the TV pans from one double to the other', async ({ page: p }) => {
    await p.goto(page('tv.html'));
    const send = (zoom) => p.evaluate((zoom) => {
      document.body.classList.add('cam'); if (!document.getElementById('zst')) { const st = document.createElement('style'); st.id = 'zst'; st.textContent = '#tvCam{width:400px!important;height:400px!important}'; document.head.appendChild(st); }
      new BroadcastChannel('jimsbar-tv').postMessage({ k: 'snap', id: 'z' + Math.random(), t: Date.now(), live: true, title: '501', bcls: 'board', board: '', strip: '', cam: 'side', marks: [], zoom });
    }, zoom);
    const tf = () => p.evaluate(() => document.getElementById('tvZoom').style.transform);
    await send({ x: -134.3, y: -97.6, n: 16 });
    await expect.poll(tf).toContain('scale(1.5)');
    const d16 = await tf();
    await send({ x: 134.3, y: 97.6, n: 4 });
    await expect.poll(tf).not.toBe(d16);
    expect(await tf()).toContain('scale(1.5)');
  });
});

test.describe('3.6: Done clear of the keys, and camera set-up on a phone held sideways', () => {
  const SIZES = [[1180, 740], [1366, 950], [820, 1100], [844, 390], [667, 331], [390, 664]];
  // three darts in with the camera on, waiting for them to come out
  const waiting = (p) => p.evaluate(() => {
    newMatch(null, { players: ['Ann', 'Alexandra'], start: 501, custom: 501, doubleOut: true, legs: 3, sets: 1, mode: 'x01' });
    cam.on = true; cam.auto = true; cam.view = 'mini';
    for (const [n, m] of [[20, 3], [20, 1], [5, 1]]) addDart(mkDart(n, m));
  });

  test('Classic screen: "Pull your darts" never lies over a key, Undo or Next', async ({ page: p }) => {
    await openApp(p);
    await p.evaluate(() => setScreen('classic'));
    for (const [width, height] of SIZES) {
      await p.setViewportSize({ width, height });
      await waiting(p);
      await expect(p.locator('#banner')).toBeVisible();
      const hit = await p.evaluate(() => {
        const R = (e) => e.getBoundingClientRect(), b = R($('#banner'));
        return $$('#play .inp button, #strip .dslot').filter((k) => { const r = R(k); return r.width && r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top; }).length;
      });
      expect(hit, `${width}x${height}`).toBe(0);
    }
  });

  test('Classic screen: tapping Done twice takes the darts out once and scores nothing', async ({ page: p }) => {
    await openApp(p);
    await p.evaluate(() => setScreen('classic'));
    await waiting(p);
    const box = await p.locator('#bannerBtn').boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await p.mouse.click(x, y); await p.mouse.click(x, y);
    const r = await p.evaluate(() => ({ wait: cam.awaitRemoval, turns: S.match.leg.turns.length, edit: S.edit || null }));
    expect(r).toEqual({ wait: false, turns: 1, edit: null });
  });

  test('tapping Darts out twice does not give the next player three misses', async ({ page: p }) => {
    await openApp(p);
    await waiting(p);
    const r = await p.evaluate(() => {
      $('#nextBtn').click(); $('#nextBtn').click();
      const twice = S.match.leg.turns.length;
      cam.clearedAt -= 600; $('#nextBtn').click();
      return { twice, later: S.match.leg.turns.length };
    });
    expect(r).toEqual({ twice: 1, later: 2 });
  });

  test('Classic screen: Done stays away while a dart is being changed', async ({ page: p }) => {
    await openApp(p);
    await p.evaluate(() => setScreen('classic'));
    await waiting(p);
    await p.locator('#strip .dslot[data-i="0"]').click();
    await expect(p.locator('#fix')).toBeVisible();
    await expect(p.locator('#banner')).toBeHidden();
    await p.evaluate(() => closeFix());
    await expect(p.locator('#banner')).toBeVisible();
  });

  test('on a phone held sideways the steps sit beside the picture, with the buttons in sight', async ({ page: p }) => {
    await openApp(p);
    for (const [width, height] of [[844, 390], [667, 331]]) {
      await p.setViewportSize({ width, height });
      for (const stage of ['points', 'adjust', 'teach']) {
        const r = await p.evaluate((stage) => {
          cam.on = true; cam.snapped = true;
          const at = (a) => ({ u: .5 + .3 * Math.sin(a * Math.PI / 180), v: .5 - .3 * Math.cos(a * Math.PI / 180) });
          cam.calib = stage === 'points' ? [] : CALPTS.map((c, i) => Object.assign(c.bull ? { u: .5, v: .5 } : at(c.a), { i }));
          if (stage === 'teach') cam.teach = { i: 0, samples: [], waiting: false, started: true };
          openFull(stage);
          const R = (s) => $(s).getBoundingClientRect(), g = R('#cfStage'), q = R('.cf-panel');
          const btns = $$('.cf-panel .cf-btns button').filter((b) => b.offsetWidth).map((b) => b.getBoundingClientRect());
          const o = { tall: g.height / innerHeight, wide: g.width / innerWidth, beside: q.left >= g.right - 1, msg: $('#cfMsg').offsetHeight, low: Math.max(...btns.map((b) => b.bottom)) <= innerHeight, n: btns.length };
          cam.on = false; cam.teach = null; $('#camFull').classList.add('hidden'); cam.view = 'none';
          return o;
        }, stage);
        expect(r, `${stage} ${width}x${height}`).toMatchObject({ tall: 1, beside: true, msg: 0, low: true });
        expect(r.wide).toBeGreaterThan(.65);
        expect(r.n).toBeGreaterThan(1);
      }
    }
  });

  test('a camera error still shows on a phone held sideways', async ({ page: p }) => {
    await openApp(p);
    await p.setViewportSize({ width: 844, height: 390 });
    await p.evaluate(() => { cam.on = false; openFull('points'); cfMsg('Camera blocked'); });
    await expect(p.locator('#cfMsg')).toBeVisible();
  });
});

test.describe('3.5: re-lining up the camera at a safe moment', () => {
  test('a kept re-calibration goes in as the darts come out', async ({ page: p }) => {
    await startGame(p);
    const r = await p.evaluate(() => {
      let applied = 0; window.calApply = () => { applied++; return true; };
      cam.on = true; cam.pts = [1, 2, 3, 4, 5].map(i => ({ u: i / 10, v: i / 10, i }));
      const pts = cam.pts.map(q => ({ ...q, u: q.u + .001 }));
      cam.calPend = { pts, ring: null, mean: .5, worst: .8 };
      const ok = calPendRun();
      return { ok, applied, same: cam.calib === pts, left: cam.calPend };
    });
    expect(r).toEqual({ ok: true, applied: 1, same: true, left: null });
  });

  test('Recal in the middle of a visit waits for the darts to come out instead of asking for 9 taps', async ({ page: p }) => {
    await startGame(p);
    const r = await p.evaluate(() => {
      let opened = 0; window.openFull = () => { opened++; };
      cam.on = true; cam.pts = [1, 2, 3, 4, 5].map(i => ({ u: i / 10, v: i / 10, i })); cam.awaitRemoval = true;
      quickSnap(); const waiting = cam.calPend;
      cam.on = false; cam.pts = null; cam.calPend = null; quickSnap();
      return { waiting, opened };
    });
    expect(r.waiting).toEqual({ snap: true });
    expect(r.opened).toBe(1); // no saved points: straight to the 9 taps
  });
});

test.describe('3.7: sharper point finding', () => {
  test('several looks at a dart: the middle of them sets the bed, and the camera does not learn from it', async ({ page: p }) => {
    await startGame(p);
    const r = await p.evaluate(() => {
      cam.corr = null; LEARN.on = false; const learnt = LEARN.s.length;
      const d = mkDart(20, 1, 0, 110, false); d.det = { x: 0, y: 110 }; addDart(d);
      // the first look said single 20; the next two put the point in the treble
      const L = { d, pts: [[0, 110], [0, 103], [0.4, 103.5]] };
      lookScore(L, stripVisit());
      const now = stripVisit().darts[0];
      return { label: now.label, follows: L.d === now, learnt: LEARN.s.length - learnt };
    });
    expect(r).toEqual({ label: 'T20', follows: true, learnt: 0 });
  });

  test('a dart the player has changed is left alone', async ({ page: p }) => {
    await startGame(p);
    const r = await p.evaluate(() => {
      const d = mkDart(20, 1, 0, 110, false); d.det = { x: 0, y: 110 }; addDart(d);
      const mine = mkDart(1, 1, 30, 110, false); S.edit = refOf(stripVisit(), 0); replaceDart(0, mine, 'key'); S.edit = null;
      cam.looks = [{ d, pts: [[0, 103], [0, 103], [0, 103]], raw: [0, 0], dir: [0, 1], foot: [] }];
      const HIf = HI.f.slice(); HI.f[0] = 'now'; HI.cv[0] = HI.cv[0] || document.createElement('canvas');
      lookAgain('now'); HI.f = HIf;
      return { label: stripVisit().darts[0].label, looks: cam.looks.length };
    });
    expect(r).toEqual({ label: '1', looks: 0 });
  });

  test('the accuracy test reads what the player ended up with from a recording log', () => {
    const { truthFromLog, replayDarts } = require(path.join(ROOT, 'scripts', 'accuracy.js'));
    const V = truthFromLog({ seconds: 60, events: [
      { t: 1, type: 'det', label: '20' }, { t: 2, type: 'det', label: '5' }, { t: 3, type: 'det', label: '1' },
      { t: 4, type: 'fix', i: 1, to: 'T5' }, { t: 5, type: 'cleared' },
      { t: 6, type: 'det', label: '3' }, { t: 7, type: 'undo' }, { t: 8, type: 'input', label: '19' }, { t: 9, type: 'takeout' },
    ] });
    expect(V.map(v => v.labels)).toEqual([['20', 'T5', '1'], ['19']]);
    const D = replayDarts([{ t: 1, type: 'det', label: 'D13' }, { t: 1, type: 'det', label: '1' }, { t: 3, type: 'fix', how: 'ghost', from: 'D13' },
      { t: 4, type: 'fix', how: 'look', from: '1', to: 'T1' }]);
    expect(D.map(d => d.label)).toEqual(['T1']);
  });
});

test.describe('highlights', () => {
  // a pretend camera and recorder: enough for the app to decide when to record, what to keep and what to throw away
  async function withCamera(p) {
    await startGame(p);
    await p.evaluate(() => {
      window.made = [];
      window.MediaRecorder = class {
        static isTypeSupported(t) { return t === 'video/mp4'; }
        constructor() { this.state = 'inactive'; this.mimeType = 'video/mp4'; made.push(this); }
        start() { this.state = 'recording'; }
        stop() { this.state = 'inactive'; if (this.ondataavailable) this.ondataavailable({ data: new Blob(['clip']) }); if (this.onstop) this.onstop(); }
      };
      Object.assign(cam, { on: true, stage: 'live', stream: {}, k: 0, H: [1, 0, 0, 0, 1, 0, 0, 0, 1], Hinv: [1, 0, 0, 0, 1, 0, 0, 0, 1], awaitRemoval: false, auto: true });
      window.dart = (n, m) => { addDart(mkDart(n, m)); hlTick(); };
      window.end = () => { if (HL.endAt) HL.endAt = 1; hlTick(); return HL.q; };
      window.running = () => made.filter(r => r.state === 'recording').length;
      window.startAt = v => { S.match.players.forEach(x => { x.start = v; }); hlDrop(); HL.skip = null; hlTick(); };
      HL.list = []; hlTick();
    });
  }

  test('a 180 is kept, with the player, the date and the darts', async ({ page: p }) => {
    await withCamera(p);
    const r = await p.evaluate(async () => {
      const armed = running(); dart(20, 3); dart(20, 3); dart(20, 3); await end();
      return { armed, after: running(), list: HL.list.map(m => ({ kind: m.kind, score: m.score, name: m.name, darts: m.darts.map(d => d.label).join(' '), times: m.times.length })), who: S.match.players[0].name, stored: !!(await hlClip(HL.list[0].id)).raw };
    });
    expect(r).toMatchObject({ armed: 1, after: 0, stored: true });
    expect(r.list).toEqual([{ kind: '180', score: 180, name: r.who, darts: 'T20 T20 T20', times: 3 }]);
  });

  test('recording stops as soon as the visit cannot be one, and nothing is kept', async ({ page: p }) => {
    await withCamera(p);
    const r = await p.evaluate(async () => {
      dart(7, 1); const one = running(); dart(20, 3); const two = running(); dart(20, 3); await end(); return { one, two, n: HL.list.length, held: HL.held.length };
    });
    expect(r).toEqual({ one: 0, two: 0, n: 0, held: 0 });
  });

  test('the Big Fish is kept, a small finish is not, and the lowest finish can be chosen', async ({ page: p }) => {
    await withCamera(p);
    const r = await p.evaluate(async () => {
      startAt(170); dart(20, 3); dart(20, 3); dart(25, 2); await end(); const fish = HL.list.map(hlTitle);
      const may = (before, ...d) => hlMay({ before, darts: d.map(([n, m]) => mkDart(n, m)) });
      return { fish, before: HL.list[0].before, low: may(62, [19, 3]), on: may(121, [17, 1]), off: may(167, [7, 1]),
        win: [100, 130, 170].map(min => { HL.min = min; return !!hlWin({ checkout: true, darts: [mkDart(20, 3), mkDart(20, 1), mkDart(20, 2)] }); }) };
    });
    expect(r).toEqual({ fish: ['170 · The Big Fish'], before: 170, low: false, on: true, off: false, win: [true, false, false] });
  });

  test('a leg won on the bull is kept whatever it was worth, even with the first dart; other small finishes are not', async ({ page: p }) => {
    await withCamera(p);
    const r = await p.evaluate(async () => {
      const out = [], go = async (v, ...d) => { HL.list = []; S.match.leg.turns = []; S.match.pending = null; cam.awaitRemoval = false; hideModal(); startAt(v); d.forEach(x => dart(...x)); await end(); out.push(HL.list.map(hlTitle).join() || 'none'); };
      await go(50, [25, 2]); await go(82, [16, 2], [25, 2]); await go(60, [20, 1], [20, 2]); await go(126, [19, 3], [19, 1], [25, 2]);
      HL.bull = false; await go(50, [25, 2]); return out;
    });
    expect(r).toEqual(['50 bull finish', '82 bull finish', 'none', '126 bull finish', 'none']);
  });

  test('a bull read as 25 and put right afterwards is still kept, with its video ending on that dart', async ({ page: p }) => {
    await withCamera(p);
    const r = await p.evaluate(async () => {
      startAt(75); dart(25, 1); dart(25, 1); dart(5, 1); await end(); const before = HL.list.length, t = S.match.leg.turns[0];
      S.edit = { t, i: 1 }; replaceDart(1, mkDart(25, 2), 'key'); hlTick(); await HL.q; return { before, after: HL.list.map(m => [hlTitle(m), m.darts.length, m.times.length]) };
    });
    expect(r).toEqual({ before: 0, after: [['75 bull finish', 2, 2]] });
  });

  test('the computer winning on the bull is not filmed', async ({ page: p }) => {
    await withCamera(p);
    const n = await p.evaluate(async () => { startAt(50); S.match.players[0].name = 'Computer 40'; dart(25, 2); await end(); return [botSeat(0), HL.held.length, HL.list.length]; });
    expect(n).toEqual([true, 0, 0]);
  });

  test('a misread dart put right afterwards still keeps the 180, and one put back takes it away', async ({ page: p }) => {
    await withCamera(p);
    const r = await p.evaluate(async () => {
      dart(20, 3); dart(20, 1); dart(20, 3); await end(); const before = HL.list.length, t = S.match.leg.turns[0];
      S.edit = { t, i: 1 }; replaceDart(1, mkDart(20, 3), 'key'); hlTick(); await HL.q; const right = HL.list.length;
      S.edit = { t, i: 1 }; replaceDart(1, mkDart(5, 1), 'key'); hlTick(); await HL.q; return { before, right, back: HL.list.length };
    });
    expect(r).toEqual({ before: 0, right: 1, back: 0 });
  });

  test('a long wait swaps the recording with an overlap, and darts still in the board are not filmed', async ({ page: p }) => {
    await withCamera(p);
    const r = await p.evaluate(() => {
      const a = HL.recs[0]; a.t0 -= 26000; hlTick(); const both = running(); HL.recs[1].t0 -= 5000; hlTick(); const one = running(), swapped = HL.recs[0] !== a;
      cam.awaitRemoval = true; hlTick(); return { both, one, swapped, waiting: running() };
    });
    expect(r).toEqual({ both: 2, one: 1, swapped: true, waiting: 0 });
  });

  test('it switches itself off if the scoring slows down while recording', async ({ page: p }) => {
    await withCamera(p);
    const r = await p.evaluate(() => {
      window.tick = () => {}; const go = (g, n) => { for (let i = 0; i < n; i++) { HL.lastTick = performance.now() - g; hlTimed(); } };
      const rec = HL.recs; HL.recs = []; go(250, 130); HL.recs = rec; go(255, 130); const fine = !!HL.slow; go(420, 240); hlTick(); return { fine, slow: !!HL.slow, running: running() };
    });
    expect(r).toEqual({ fine: false, slow: true, running: 0 });
  });

  // 4.14: no camera, every dart tapped in
  async function byHand(p) {
    await startGame(p);
    await p.evaluate(() => {
      HL.list = []; hlTick(); window.dart = (n, m) => { addDart(mkDart(n, m)); hlTick(); }; window.startAt = v => S.match.players.forEach(x => { x.start = v; });
    });
  }

  test('a 180 scored by hand is kept to be drawn, and Undo takes it away', async ({ page: p }) => {
    await byHand(p);
    const r = await p.evaluate(async () => {
      dart(20, 3); dart(20, 3); dart(20, 3); hlTick(); await HL.q; const a = HL.list.slice(), m = a[0], beds = m.darts.map(d => scoreAt(d.x, d.y).join());
      gameUndo(); hlTick(); await HL.q; const undone = HL.list.length; dart(20, 3); await HL.q; const again = HL.list.length;
      dart(5, 1); dart(20, 3); dart(20, 3); await HL.q; return { n: a.length, kind: m.kind, drawn: m.drawn, times: m.times.length, beds, stored: !!await hlClip(m.id), undone, again, end: HL.list.length };
    });
    expect(r).toEqual({ n: 1, kind: '180', drawn: true, times: 3, beds: ['20,3', '20,3', '20,3'], stored: true, undone: 0, again: 1, end: 1 });
  });

  test('finishes scored by hand follow the same rules, corrections count, and the match over card offers them', async ({ page: p }) => {
    await byHand(p);
    const r = await p.evaluate(async () => {
      S.match.legsToWin = 1; startAt(120); dart(20, 3); dart(20, 1); dart(1, 2); await HL.q; const none = HL.list.length, t = S.match.leg.turns[0];
      S.edit = { t, i: 2 }; replaceDart(2, mkDart(20, 2), 'key'); hlTick(); await HL.q; return { none, list: HL.list.map(hlTitle), pending: !!S.match.pending };
    });
    expect(r).toEqual({ none: 0, list: ['120 finish'], pending: true });
    await p.evaluate(() => nextLeg());
    await expect(p.locator('#mHl')).toContainText('Watch or share the 120 finish');
  });

  test('the highlight button appears even if the match over card opened first', async ({ page: p }) => {
    await byHand(p);
    await p.evaluate(() => { S.match.legsToWin = 1; startAt(50); addDart(mkDart(25, 2)); nextLeg(); });
    await expect(p.locator('#mHl')).toContainText('50 bull finish');
    await expect(p.locator('#mHl')).toHaveCount(1);
  });

  test('a highlight scored by hand is not doubled or brought back by a reload, and the computer and the off switch keep none', async ({ page: p }) => {
    await byHand(p);
    await p.evaluate(async () => { dart(20, 3); dart(20, 3); dart(20, 3); await HL.q; });
    const back = async () => { await p.reload(); return p.evaluate(async () => { await hlLoad(); S.match = store.get(Object.keys(localStorage).find(k => /\.match$/.test(k)), null); S.mode = 'game'; openPlay(); hlTick(); await HL.q; return HL.list.length; }); };
    expect(await back()).toBe(1);
    await p.evaluate(async () => { const id = HL.list[0].id; HL.hand.forEach(h => { h.id = null; }); await hlDelete(id); hlTick(); await HL.q; });
    expect(await back()).toBe(0);
    const n = await p.evaluate(async () => {
      const go = async () => { [1, 2, 3].forEach(() => { addDart(mkDart(20, 3)); hlTick(); }); await HL.q; return HL.list.length; };
      S.match.leg.turns = []; HL.hand = []; S.match.players[0].name = 'Computer 40'; const bot = await go();
      S.match.leg.turns = []; HL.hand = []; S.match.players[0].name = 'Dad'; HL.on = false; const off = await go(); HL.on = true; hlTick(); await HL.q; return [bot, off, HL.list.length];
    });
    expect(n).toEqual([0, 0, 1]);
  });

  test('a visit filmed by the camera is not drawn as well; one the camera missed is', async ({ page: p }) => {
    await withCamera(p);
    const r = await p.evaluate(async () => {
      dart(20, 3); dart(20, 3); dart(20, 3); await end(); hlTick(); await HL.q; const filmed = HL.list.map(m => !!m.drawn);
      cam.on = false; cam.awaitRemoval = false; hlTick(); dart(20, 3); dart(20, 3); dart(20, 3); await HL.q; return { filmed, both: HL.list.map(m => !!m.drawn).sort() };
    });
    expect(r).toEqual({ filmed: [false], both: [false, true] });
  });

  test('a drawn highlight still gives a picture to share where no video can be made', async ({ page: p }) => {
    await byHand(p);
    await p.evaluate(async () => {
      window.MediaRecorder = undefined; window.shared = null; navigator.canShare = () => true; navigator.share = async d => { shared = d.files[0].type; };
      dart(20, 3); dart(20, 3); dart(20, 3); await HL.q; hlShow(HL.list[0].id);
    });
    await expect(p.locator('#hlBox img')).toBeVisible({ timeout: 15000 });
    await p.locator('#hlSave').click();
    await expect.poll(() => p.evaluate(() => shared)).toBe('image/png');
  });

  test('the switch and the lowest finish are remembered', async ({ page: p }) => {
    await openApp(p);
    await p.evaluate(() => setHome('settings'));
    await p.locator('#setList [data-p="scoring"]').click();
    await p.locator('#setHlMin button[data-v="130"]').click();
    await p.locator('#setHlBull').click();
    await p.locator('#setHl').click();
    await expect(p.locator('#setHlMin')).toBeHidden();
    await p.reload();
    expect(await p.evaluate(() => [HL.on, HL.min, HL.bull])).toEqual([false, 130, false]);
  });

  test('a finished video plays from the Stats tab, is shared as a file, and can be deleted', async ({ page: p }) => {
    await openApp(p);
    await p.evaluate(async () => {
      const m = { id: 'h1', at: new Date(2026, 11, 27, 20, 41).getTime(), name: 'Dad', kind: '180', score: 180, times: [4000, 6000, 8000], darts: [1, 2, 3].map(() => ({ label: 'T20', v: 60, n: 20, m: 3, x: 0, y: 103 })), where: '501', match: null };
      await hlPut(m, { id: 'h1', raw: new ArrayBuffer(8), type: 'video/mp4', made: new ArrayBuffer(8), madeType: 'video/mp4' });
      window.shared = null; navigator.canShare = () => true; navigator.share = async d => { shared = { name: d.files[0].name, type: d.files[0].type }; };
      await hlLoad(); S.st.tab = 'matches'; setHome('stats');
    });
    await expect(p.locator('#hlList')).toContainText('180 · Dad');
    await p.locator('#hlList .plrow').click();
    await expect(p.locator('#hlBox video')).toBeVisible();
    await p.locator('#hlSave').click();
    await expect.poll(() => p.evaluate(() => shared)).toEqual({ name: '180-Dad-2026-12-27.mp4', type: 'video/mp4' });
    await p.locator('#hlDel').click(); await p.locator('#hlDel').click();
    await expect(p.locator('#hlCard')).toBeHidden();
    expect(await p.evaluate(async () => { await HL.q; return (await hlClip('h1')) === undefined; })).toBe(true);
  });

  test('the edit joins darts thrown close together and leaves out long waits', async ({ page: p }) => {
    await openApp(p);
    const r = await p.evaluate(() => hlPlan({ times: [20700, 22700, 40700] }, 43).seg.map(s => s.map(x => +x.toFixed(1))));
    expect(r).toEqual([[18.4, 23], [38.4, 41.5]]);
  });
});

test.describe('3.9: camera check, pictures of corrected darts, visit check', () => {
  test('the camera check spots a board that runs off the edge of the picture', async ({ page: p }) => {
    await startGame(p);
    const r = await p.evaluate(() => {
      for (const [k, v] of [['videoWidth', 1280], ['videoHeight', 720], ['readyState', 4]]) Object.defineProperty(vid, k, { get: () => v, configurable: true });
      // board mm to picture: centred left to right, but the bull only a fifth of the way down, so the top of the board is cut off
      const Hi = [1 / 400, 0, .5, 0, -1 / 230, .2, 0, 0, 1]; cam.on = true; cam.k = 0; setH(inv3(Hi), false); cam.pose = null;
      const out = camCheck(); cam.on = false; return out.map(o => o.k);
    });
    expect(r).toContain('cut');
  });

  test('the check is shown on the camera screen', async ({ page: p }) => {
    await startGame(p);
    const t = await p.evaluate(() => { cam.chk = [{ k: 'tight', bad: false, t: 'The board is right at the top edge of the picture (around the 3)', fix: 'Tilt the camera.' }]; chkRender(); return $('#cfChk').textContent; });
    expect(t).toContain('top edge');
  });

  test('changing a camera dart keeps its two pictures on the device', async ({ page: p }) => {
    await startGame(p);
    const n = await p.evaluate(async () => {
      MR.keep = true; await mrTx('readwrite', s => s.clear());
      const o = mkDart(20, 1, 0, 110, false); o.det = { x: 0, y: 110 }; addDart(o);
      const cv = () => { const c = document.createElement('canvas'); c.width = c.height = 40; c.getContext('2d').fillRect(0, 0, 20, 20); return c; };
      cam.snaps = [{ d: o, b: cv(), a: cv(), det: { label: '20', x: 0, y: 110, u: .5, v: .5, px: 900 }, t: Date.now() }];
      S.edit = refOf(stripVisit(), 0); replaceDart(0, mkDart(20, 3, 0, 103, false), 'key'); S.edit = null;
      for (let i = 0; i < 40 && !(await mrTx('readonly', s => s.count())); i++) await new Promise(r => setTimeout(r, 50));
      const all = await mrTx('readonly', s => s.getAll());
      return all.map(r => [r.from, r.to, !!r.before, !!r.after]);
    });
    expect(n).toEqual([['20', 'T20', true, true]]);
  });

  test('after the third dart the visit check shows all three; the tick puts it away for that visit', async ({ page: p }) => {
    await startGame(p);
    const r = await p.evaluate(() => {
      cam.on = true; cam.vcheck = 'on';
      for (const [n, x, y] of [[20, 0, 110], [1, 30, 110], [5, -30, 110]]) { const d = mkDart(n, 1, x, y, false); d.det = { x, y }; addDart(d); }
      hideCC(); showCC();
      const shown = !$('#ccall').classList.contains('hidden') && $('#ccall').classList.contains('vc'), boxes = [...document.querySelectorAll('#ccB button')].map(b => b.dataset.k);
      document.querySelector('#ccB button[data-k="0"]').click(); const gone = $('#ccall').classList.contains('hidden'); showCC();
      const stays = $('#ccall').classList.contains('hidden'); cam.on = false; return { shown, boxes, gone, stays };
    });
    expect(r).toEqual({ shown: true, boxes: ['1', '2', '3', '0'], gone: true, stays: true });
  });

  test('tapping a dart on the visit check opens it for changing', async ({ page: p }) => {
    await startGame(p);
    const e = await p.evaluate(() => {
      cam.on = true; cam.vcheck = 'on';
      for (const [n, x, y] of [[20, 0, 110], [1, 30, 110], [5, -30, 110]]) { const d = mkDart(n, 1, x, y, false); d.det = { x, y }; addDart(d); }
      hideCC(); showCC(); document.querySelector('#ccB button[data-k="2"]').click(); const r = S.edit && S.edit.i; cam.on = false; return r;
    });
    expect(e).toBe(1);
  });

  test('with the visit check open, a spoken "correct" ticks it off and a spoken change still works', async ({ page: p }) => {
    await startGame(p);
    const r = await p.evaluate(() => {
      cam.on = true; cam.vcheck = 'on';
      const visit = () => { for (const [n, x, y] of [[20, 0, 110], [1, 30, 110], [5, -30, 110]]) { const d = mkDart(n, 1, x, y, false); d.det = { x, y }; addDart(d); } hideCC(); showCC(); return !!(CC && CC.visit); };
      const out = [];
      for (const w of ['yes', 'ok', 'correct']) { out.push(visit()); micHandle([w]); out.push(CC, $('#ccall').classList.contains('hidden')); showCC(); out.push(CC); keepEmpty(); cam.awaitRemoval = false; cam.showLast = false; }
      out.push(visit()); micHandle(['dart two treble twenty']); micApply(); out.push(stripVisit().darts.map((d) => d.label)); cam.on = false; return out;
    });
    const ticked = [true, null, true, null];
    expect(r).toEqual([...ticked, ...ticked, ...ticked, true, ['20', 'T20', '5']]);
  });
});

test.describe('4.1: the Rows game screen', () => {
  const SIZES = [[1180, 740], [1366, 950], [820, 1100], [844, 390], [390, 844], [390, 664], [375, 667]];
  const start = (p, o = {}) => p.evaluate((o) => newMatch(null, Object.assign({ players: ['Ann', 'Alexandra'], start: 501, custom: 501, doubleOut: true, legs: 3, sets: 1, mode: 'x01' }, o)), o);
  const lit = (p, q) => p.evaluate((q) => $$(q).filter((e) => e.offsetWidth).map((e) => e.textContent), q);

  test('Settings switches to Classic and back, and it is remembered', async ({ page: p }) => {
    await openApp(p);
    await start(p);
    await expect(p.locator('html')).toHaveAttribute('data-scr', 'rows');
    await expect(p.locator('#board .rdial')).toBeVisible();
    await expect(p.locator('#kp .krw')).toBeVisible();
    await p.evaluate(() => goHome('settings'));
    await p.locator('#setList [data-p="scoring"]').click();
    await expect(p.locator('#setScr button')).toHaveText(['Board', 'Classic', 'Rows']);
    await expect(p.locator('#setScr .on')).toHaveText('Rows');
    await p.locator('#setScr button[data-v="classic"]').click();
    await p.reload();
    await expect(p.locator('html')).toHaveAttribute('data-scr', 'classic');
    await p.locator('#enterBtn').click();
    await start(p);
    await expect(p.locator('#kp .krw')).toBeHidden();
    await expect(p.locator('#kp .kr.top')).toBeVisible();
    await expect(p.locator('#board .pn .plast').first()).toBeVisible();
    await expect(p.locator('#opps')).toBeHidden();
  });

  test('one tap scores any single, double or treble, and every bed has one key', async ({ page: p }) => {
    await openApp(p);
    await start(p);
    const keys = await p.evaluate(() => $$('#kp .k').filter((k) => k.offsetWidth).map((k) => mkDart(+k.dataset.n, +k.dataset.m).label + '=' + k.textContent));
    expect(keys.length).toBe(63);
    expect(new Set(keys).size).toBe(63);
    for (const k of keys) { const [a, b] = k.split('='); if (!/miss/i.test(b)) expect(a.toUpperCase()).toBe(b.toUpperCase()); }
    await tap(p, 20, 3); await tap(p, 19, 2); await tap(p, 7, 1);
    expect(await p.evaluate(() => S.match.leg.turns[0].darts.map((d) => d.label))).toEqual(['T20', 'D19', '7']);
    await expect(p.locator('#opps .prem').first()).toHaveText('396');
  });

  test('the keys never move while a visit is being scored', async ({ page: p }) => {
    await openApp(p);
    await start(p, { start: 170 });
    const at = async () => { const b = await p.locator('.krc').first().boundingBox(); return [Math.round(b.x), Math.round(b.y), Math.round(b.height)]; };
    const first = await at();
    for (const [n, m] of [[20, 3], [20, 1], [5, 1], [20, 3]]) { await tap(p, n, m); expect(await at()).toEqual(first); }
  });

  test('the bed to aim for is outlined, and scores that would bust are faded but still work', async ({ page: p }) => {
    await openApp(p);
    await start(p, { start: 40 });
    expect(await lit(p, '#kp .kaim')).toEqual(['D20']);
    const faded = await lit(p, '#kp .kbust');
    for (const l of ['T20', '20', 'D20', '1']) expect(faded.includes(l), l).toBe(l === 'T20');
    await tap(p, 20, 3);
    expect(await p.evaluate(() => S.match.leg.turns[0].bust)).toBe(true);
    await start(p, { start: 101 });
    const route = await p.evaluate(() => checkout(101, 3, true).route.map(tLabel));
    await expect(p.locator('#strip .dslot.aim')).toHaveText(route);
  });

  test('everything fits and nothing overlaps, at every size, with and without the camera', async ({ page: p }) => {
    await openApp(p);
    for (const [width, height] of SIZES) for (const cam of [false, true]) for (const players of [['Ann'], ['Ann', 'Alexandra'], ['Ann', 'Bob', 'Cat', 'Dee', 'Eve', 'Flo', 'Gus', 'Hal']]) {
      await p.setViewportSize({ width, height });
      await start(p, { players });
      const r = await p.evaluate((on) => {
        cam.on = on; cam.auto = on; cam.view = 'mini'; cam.awaitRemoval = false; cam.showLast = false;
        for (const [n, m] of [[20, 3], [20, 1], [5, 1]]) addDart(mkDart(n, m));
        rowsSize();
        const R = (e) => e.getBoundingClientRect(), vis = (q) => $$(q).filter((e) => e.offsetWidth);
        const parts = ['.ptop', '#camBar', '#board .rdial', '#strip', '#opps', '#play .inp'].flatMap(vis), bad = [];
        parts.forEach((a, i) => parts.slice(i + 1).forEach((b) => { const x = R(a), y = R(b); if (x.left < y.right - 1 && x.right > y.left + 1 && x.top < y.bottom - 1 && x.bottom > y.top + 1) bad.push((a.id || a.className) + ' x ' + (b.id || b.className)); }));
        vis('#play .inp button, #strip .dslot, #opps .pn').forEach((e) => { const x = R(e); if (x.bottom > innerHeight + 1 || x.right > innerWidth + 1 || x.left < -1) bad.push('off ' + e.textContent); });
        return bad;
      }, cam);
      expect(r, `${width}x${height} ${cam} ${players.length}`).toEqual([]);
    }
    await p.evaluate(() => { cam.on = false; });
  });

  test('Done is the Next button: nothing pops up over the game, and a double tap does it once', async ({ page: p }) => {
    await openApp(p);
    await start(p);
    await p.evaluate(() => { cam.on = true; cam.auto = true; cam.view = 'mini'; for (const [n, m] of [[20, 3], [20, 1], [5, 1]]) addDart(mkDart(n, m)); });
    await expect(p.locator('#banner')).toBeHidden();
    await expect(p.locator('#nextBtn')).toHaveText('Done');
    const b = await p.locator('#nextBtn').boundingBox();
    await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    expect(await p.evaluate(() => ({ wait: cam.awaitRemoval, turns: S.match.leg.turns.length }))).toEqual({ wait: false, turns: 1 });
    await expect(p.locator('#nextBtn')).toHaveText('Next player');
    await p.evaluate(() => { cam.on = false; });
  });

  test('Undo, X and Next are one size, and the last row reads Bull, 25, Miss', async ({ page: p }) => {
    await openApp(p);
    for (const [width, height] of SIZES) {
      await p.setViewportSize({ width, height });
      await start(p);
      const r = await p.evaluate(() => ['#undoBtn', '#clrBtn', '#nextBtn'].map((q) => { const e = $(q), b = e.getBoundingClientRect(); return { w: Math.round(b.width), h: Math.round(b.height), cut: e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1 }; }));
      for (const b of r) { expect(Math.abs(b.w - r[0].w)).toBeLessThan(2); expect(b.h).toBe(r[0].h); expect(b.cut).toBe(false); }
    }
    expect(await p.locator('.krm .k').allTextContents()).toEqual(['Bull', '25', 'Miss']);
  });

  test('X clears the visit on show, leaves earlier ones alone, and Undo brings it back', async ({ page: p }) => {
    await openApp(p);
    await start(p);
    const darts = () => p.evaluate(() => S.match.leg.turns.map((t) => t.darts.map((d) => d.label).join(' ')));
    const x = p.locator('#clrBtn');
    for (const l of [[20, 3], [20, 1], [5, 1], [19, 3], [19, 1]]) await tap(p, ...l);
    await x.click();
    expect(await darts()).toEqual(['T20 20 5']);
    await x.click(); // a second tap never takes the other player's darts
    expect(await darts()).toEqual(['T20 20 5']);
    await p.locator('#undoBtn').click();
    expect(await darts()).toEqual(['T20 20 5', 'T19 19']);
    await p.locator('#undoBtn').click();
    expect(await darts()).toEqual(['T20 20 5', 'T19']);
    // a finished visit still on show, right after the third dart
    await tap(p, 1, 1); await tap(p, 1, 1);
    await x.click();
    expect(await darts()).toEqual(['T20 20 5']);
    expect((await x01(p)).rem).toEqual([416, 501]);
    await p.locator('#undoBtn').click();
    expect(await x01(p)).toMatchObject({ rem: [416, 442], cur: 0 });
    // a new dart after X is kept, and Undo then only takes that dart
    await tap(p, 20, 1); await x.click(); await tap(p, 7, 1); await p.locator('#undoBtn').click();
    expect(await darts()).toEqual(['T20 20 5', 'T19 1 1']);
  });

  test('X works in the other games, in practice and against the computer', async ({ page: p }) => {
    await openApp(p);
    const r = await p.evaluate(() => {
      const out = {}, go = (k, f) => { f(); for (const [n, m] of [[1, 1], [2, 1]]) addDart(mkDart(n, m)); const a = turnsArr(), n = () => S.mode === 'practice' ? a.length : a.reduce((x, t) => x + t.darts.length, 0), one = n(); clearVisit(); const none = n(); undo(); out[k] = [one, none, n()]; };
      go('atc', () => newParty('atc', { players: ['Ann', 'Bob'] })); go('cricket', () => newParty('cricket', { players: ['Ann', 'Bob'] }));
      go('killer', () => newKiller({ players: ['Ann', 'Bob'], keepNums: true, nums: [1, 2] }));
      go('practice', () => { S.practice = { id: 'p1', player: 'Ann', target: 'T20', date: Date.now(), darts: [] }; S.mode = 'practice'; openPlay(); });
      newMatch(null, { players: ['Ann', 'Computer 35'], start: 501, custom: 501, doubleOut: true, legs: 1, sets: 1, mode: 'x01' });
      for (let i = 0; i < 3; i++) addDart(mkDart(20, 1));
      botRush(); const t = () => S.match.leg.turns.length, had = t(); clearVisit(); const left = t(); undo(); out.bot = [had, left, t()];
      clearTimeout(BOT.t); return out;
    });
    expect(r).toEqual({ atc: [2, 0, 2], cricket: [2, 0, 2], killer: [2, 0, 2], practice: [2, 0, 2], bot: [2, 0, 2] });
  });

  test('the close call card stays off the scores, the dart boxes and the keys', async ({ page: p }) => {
    await openApp(p);
    for (const [width, height] of SIZES) {
      await p.setViewportSize({ width, height });
      await start(p);
      const r = await p.evaluate(async () => {
        cam.on = true; cam.auto = true; cam.view = 'mini'; cam.awaitRemoval = false;
        addDart(mkDart(20, 3)); updateCamUI();
        $('#ccT').textContent = 'Dart 1: 2 mm from the wire'; $('#ccB').innerHTML = '<button class="m3 pick">T20<small>Scored</small></button><button class="m1">20<small>Switch</small></button>';
        $('#ccall').classList.remove('hidden'); ccPlace(); await new Promise((f) => setTimeout(f, 120)); rowsSize(); ccPlace();
        const R = (e) => e.getBoundingClientRect(), c = R($('#ccall'));
        const over = $$('#play .inp button, #strip .dslot, #board .prem, #opps .prem').filter((e) => { const x = R(e); return x.width && x.left < c.right && x.right > c.left && x.top < c.bottom && x.bottom > c.top; }).map((e) => e.className + e.textContent);
        hideCC(); cam.on = false; return over.concat(c.bottom > innerHeight ? ['off'] : []);
      });
      expect(r, `${width}x${height}`).toEqual([]);
    }
  });

  test('the other games use it too', async ({ page: p }) => {
    await openApp(p);
    for (const [t, big] of [['atc', '3'], ['shanghai', '3'], ['countup', '3']]) {
      await p.evaluate((t) => newParty(t, { players: ['Ann', 'Bob'] }), t);
      await tap(p, 1, 1); await tap(p, 2, 1);
      await expect(p.locator('#board .rdial .prem')).toHaveText(t === 'shanghai' ? '1' : big);
      await expect(p.locator('#opps .pname')).toHaveText('Bob');
      await p.evaluate(() => goHome('play'));
    }
    await p.evaluate(() => newParty('cricket', { players: ['Ann', 'Bob'] }));
    await expect(p.locator('#play')).toHaveClass(/\b(crk|crmode)\b/);
    expect((await lit(p, '#kp .k')).length).toBe(21);
  });

  test('the TV follows: the score in the dartboard, and the earlier layout for Classic', async ({ page: p }) => {
    await openApp(p);
    await start(p, { start: 121 });
    const x = await p.evaluate(() => { addDart(mkDart(20, 3)); return Object.assign(tvX01(S.match), { h2h: null }); });
    await p.goto(page('tv.html'));
    const send = (scr) => p.evaluate(([x, scr]) => new BroadcastChannel('jimsbar-tv').postMessage({ k: 'snap', id: 'r' + Math.random(), t: Date.now(), live: true, title: '121', bcls: 'board', board: '', strip: '', scr, x }), [x, scr]);
    await send('rows');
    await expect(p.locator('#bcRows .bw-s')).toHaveText('61');
    await expect(p.locator('#bcRows .bw-b.m3')).toHaveText('T20');
    await expect(p.locator('#bcRows .bw-b.aim')).toContainText(x.route[0]);
    await expect(p.locator('#bcRows .bw-o1')).toHaveText('121');
    await expect(p.locator('#bcRight')).toBeHidden();
    await send('');
    await expect(p.locator('#bcRight .sb')).toBeVisible();
    await expect(p.locator('#bcRows')).toBeHidden();
  });
});

// 4.1.1: from a real iPhone, where the Bull, 25, Miss row was squeezed thin with an empty band under it
test('rows: the bottom keys fill their row and the keypad gets most of the screen', async ({ page }) => {
  await openApp(page);
  const r = await page.evaluate(() => {
    setScreen('rows'); newMatch(null, { ...S.setup, players: ['Ann', 'Bob'] }); openPlay();
    const box = (q) => document.querySelector(q).getBoundingClientRect();
    const krm = box('#kp .krm'), miss = box('#kp .krm .k:last-child'), undo = box('#undoBtn');
    return { krm: krm.height, miss: miss.height, gap: undo.top - miss.bottom, below: innerHeight - undo.bottom, row: box('#kp .kro').height, tall: innerHeight > innerWidth, dial: box('#board .rdial').height, h: innerHeight };
  });
  expect(Math.abs(r.krm - r.miss)).toBeLessThan(1);
  expect(r.gap).toBeLessThan(20);
  if (r.tall) { expect(r.dial).toBeLessThan(r.h * 0.2); expect(r.row).toBeGreaterThan(r.h * 0.034); }
});

test.describe('4.3: a shorter Settings page', () => {
  const open = (p, pg) => p.locator(`#setList [data-p="${pg}"]`).click();

  test('each row opens its group, Back returns, and the gear always starts at the first page', async ({ page: p }) => {
    await openApp(p);
    const gear = p.locator('#nav button[data-v="settings"]');
    await gear.click();
    for (const id of ['#voiceToggle', '#voiceVol']) await expect(p.locator(id)).toBeVisible();
    const pages = await p.locator('#setList [data-p]').evaluateAll((l) => l.map((e) => e.dataset.p));
    expect(pages).toEqual(['caller', 'scoring', 'players', 'backup', 'about']);
    expect(await p.locator('.setpg').evaluateAll((l) => l.map((e) => e.dataset.p))).toEqual(pages);
    for (const pg of pages) {
      await open(p, pg);
      await expect(p.locator('#setMain')).toBeHidden();
      await expect(p.locator('.setpg:visible')).toHaveCount(1);
      await expect(p.locator('#setTitle')).toHaveText(await p.locator(`.setpg[data-p="${pg}"]`).getAttribute('data-t'));
      expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await p.locator('#setBack').click();
      await expect(p.locator('#setMain')).toBeVisible();
    }
    await open(p, 'about');
    await gear.click();
    await expect(p.locator('#setMain')).toBeVisible();
    await p.locator('#setTvBtn').click();
    await expect(p.locator('#modal')).toBeVisible();
  });

  test('the rows say what is chosen now, and a change shows on the way back', async ({ page: p }) => {
    await openApp(p);
    await p.evaluate(() => { setVoice(true); setHome('settings'); });
    await expect(p.locator('#ssCall')).toHaveText('Automatic voice, on this device');
    await p.locator('#voiceToggle').click();
    await expect(p.locator('#ssCall')).toHaveText('Caller off');
    await expect(p.locator('#ssScore')).toHaveText('Rows, close calls normal');
    await open(p, 'scoring');
    await p.locator('#setScr button[data-v="board"]').click();
    await p.locator('#setClose button[data-v="never"]').click();
    await p.locator('#setBack').click();
    await expect(p.locator('#ssScore')).toHaveText('Board, close calls never');
    await open(p, 'players');
    await p.locator('#setWalk').click();
    await p.locator('#setBack').click();
    await expect(p.locator('#ssPl')).toContainText('walk-ons off');
  });

  test('the backup link on the Stats tab opens the backup page', async ({ page: p }) => {
    await openApp(p);
    await p.evaluate(() => { setHome('stats'); document.querySelector('#stToSet').click(); });
    await expect(p.locator('#stBackup')).toBeVisible();
  });

  test('with pool chosen the darts settings are left out', async ({ page: p }) => {
    await openApp(p);
    await p.evaluate(() => { setSport('pool'); setHome('settings'); });
    await expect(p.locator('#setList [data-p="scoring"]')).toBeHidden();
    await expect(p.locator('#setMicRow')).toBeHidden();
    await expect(p.locator('#setList [data-p="caller"]')).toBeVisible();
  });
});

test.describe('4.5: learning from every dart, and the check as the darts come out', () => {
  const setup = (p) => p.evaluate(() => {
    cam.H = cam.Hinv = [1, 0, 0, 0, 1, 0, 0, 0, 1]; cam.k = 0; cam.on = true; cam.auto = true; cam.pose = null; cam.close = 'normal'; cam.vcheck = 'off'; LEARN.s = []; learnCheck(false);
    window.cd = (x, y, l) => { const d = mkDart(...(l || scoreAt(x, y)), x, y, false); d.det = { x, y }; return d; };
  });

  test('darts left alone teach the camera once the next visit starts; one put right later is forgotten as right', async ({ page: p }) => {
    await startGame(p);
    await setup(p);
    const r = await p.evaluate(() => {
      const A = cd(0, 97), B = cd(0, 130), C = cd(0, 110); [A, B, C].forEach(addDart);
      const before = LEARN.s.length; learnStands(); const n = LEARN.s.map((q) => q.h + q.y); learnStands(); const again = LEARN.s.length;
      learnFrom(A, mkDart(20, 3), 'fix'); return { before, n, again, after: LEARN.s.map((q) => q.h + q.y).sort() };
    });
    expect(r.before).toBe(0);
    expect(r.n).toEqual(['ok97', 'ok110']); // the one in the middle of the bed says nothing
    expect(r.again).toBe(2);
    expect(r.after).toEqual(['fix97', 'ok110']);
  });

  test('corrections that agree move later darts; right darts near the wire hold that back; without corrections nothing moves', async ({ page: p }) => {
    await openApp(p);
    await setup(p);
    const r = await p.evaluate(() => {
      const fix = (x, y) => learnFrom(cd(x, y), mkDart(20, 3), 'fix'); for (let i = 0; i < 6; i++) fix(i * 2 - 5, 97 - (i % 3) * 0.5);
      const on = LEARN.on, up = learnShift(0, 97)[1], away = Math.hypot(...learnShift(0, -120));
      for (let i = 0; i < 12; i++) learnOk(cd(i - 6, 98.6), 0.5); const held = learnShift(0, 97)[1];
      LEARN.s = []; for (let i = 0; i < 12; i++) learnOk(cd(i - 6, 98.6), 0.5); return { on, up, away, held, okOnly: LEARN.on, many: LEARN.s.length };
    });
    expect(r.on).toBe(true);
    expect(r.up).toBeGreaterThan(1.5);
    expect(r.away).toBeLessThan(0.01);
    expect(r.held).toBeLessThan(r.up);
    expect(r.okOnly).toBe(false);
    expect(r.many).toBe(12);
  });

  test('undoing a correction brings back what was learned before it, and old samples still load', async ({ page: p }) => {
    await startGame(p);
    await setup(p);
    const r = await p.evaluate(() => {
      addDart(cd(0, 97)); learnOk(stripVisit().darts[0], 0.5); const a = LEARN.s.map((q) => q.h); replaceDart(0, mkDart(20, 3)); const b = LEARN.s.map((q) => q.h); fixUndo(); const c = LEARN.s.map((q) => q.h);
      store.set(kk('oche.learn'), [{ x: 1, y: 97, tx: 1, ty: 101, w: 1 }]); store.set(kk('oche.learnv'), 2); learnLoad(); return { a, b, c, old: LEARN.s.length, g: typeof LEARN.s[0].g };
    });
    expect(r).toEqual({ a: ['ok'], b: ['fix'], c: ['ok'], old: 1, g: 'number' });
  });

  // a picture 100 px square: F1 has the piece in it, F0 is the empty board
  const pics = (p) => p.evaluate(() => {
    cam.W = 100; cam.Hh = 100; cam.mask = new Uint8Array(1e4).fill(1); cam._al = null; cam.thr = 30; window.F0 = new Uint8ClampedArray(4e4).fill(90); window.F1 = F0.slice(); window.PX = [];
    for (let y = 40; y < 60; y++) for (let x = 48; x < 52; x++) { PX.push([x, y]); const q = (y * 100 + x) * 4; F1[q] = F1[q + 1] = F1[q + 2] = 200; }
  });

  test('a third dart tight beside another, counted as a miss, is offered once the board is empty', async ({ page: p }) => {
    await startGame(p);
    await setup(p);
    await pics(p);
    const r = await p.evaluate(() => {
      addDart(cd(-10, -130)); addDart(cd(20, -140)); cam.before = [{ P: [], t: 0 }]; cam.pieces = [{ x: 33, y: -142, P: PX, f: F1 }];
      takeout(F0); return { card: CC && CC.o.map((o) => o.label), strip: stripVisit().darts.map((d) => d.label) };
    });
    expect(r.card).toEqual(['Miss', '17']);
    expect(r.strip[2]).toBe('Miss');
    await expect(p.locator('#ccall')).toBeVisible();
    await p.locator('#ccB button').nth(1).click();
    expect(await p.evaluate(() => stripVisit().darts.map((d) => d.label)[2])).toBe('17');
    await expect(p.locator('#ccall')).toBeHidden();
  });

  test('a hidden point is offered at once and again as the darts come out, not after an answer, if it was only a wobble, or when turned off', async ({ page: p }) => {
    await startGame(p);
    await setup(p);
    await pics(p);
    const r = await p.evaluate(() => {
      const out = {}, visit = () => { cam.showLast = false; cam.awaitRemoval = false; addDart(cd(0, 130)); addDart(cd(0, 137)); const d = cd(42, 43); d.det.hid = 1; addDart(d); cam.awaitRemoval = false; cam.showLast = true; const pc = { x: 19, y: 101, P: PX, f: F1, of: d }; cam.pieces = [pc]; return [d, pc]; };
      const card = () => (CC ? CC.o.map((o) => o.label).join('|') : null);
      let [d, pc] = visit(); offerCloseCall(d, 42, 43, pc); out.now = card(); hideCC(); pullCheck(F0, [pc]); out.pull = card(); ccAnswer(0); out.kept = stripVisit().darts[2].label; out.learnt = LEARN.s.length; pullCheck(F0, [pc]); out.answered = card();
      S.fixes = []; [d, pc] = visit(); pullCheck(F1, [pc]); out.wobble = card(); PULL.on = false; pullCheck(F0, [pc]); out.off = card(); PULL.on = true;
      replaceDart(2, mkDart(1, 3)); pullCheck(F0, [pc]); out.changed = card(); return out;
    });
    expect(r).toEqual({ now: '18|T1', pull: '18|T1', kept: '18', learnt: 0, answered: null, wobble: null, off: null, changed: null });
  });
});

test.describe('4.6: even and odd columns, and whose throw it is', () => {
  const go = (p, players, o = {}) => p.evaluate(([players, o]) => { setScreen('rows'); newMatch(null, { ...S.setup, players, start: 501, legsToWin: 1, ...o }); openPlay(); }, [players, o]);

  test('evens run down the left and odds down the right, in cricket too', async ({ page: p }) => {
    await openApp(p);
    await go(p, ['Ann', 'Bob']);
    const cols = () => p.evaluate(() => $$('#kp .krc').map((c) => [...c.querySelectorAll('.kro')].filter((r) => r.offsetWidth).map((r) => [...r.children].map((k) => k.textContent).join(' '))));
    const line = (n) => `${n} D${n} T${n}`;
    expect(await cols()).toEqual([[20, 18, 16, 14, 12, 10, 8, 6, 4, 2].map(line), [19, 17, 15, 13, 11, 9, 7, 5, 3, 1].map(line)]);
    await tap(p, 19, 3); await tap(p, 2, 2);
    expect(await p.evaluate(() => S.match.leg.turns[0].darts.map((d) => d.label))).toEqual(['T19', 'D2']);
    await p.evaluate(() => { goHome('play'); newParty('cricket', { players: ['Ann', 'Bob'] }); });
    expect(await cols()).toEqual([[20, 18, 16].map(line), [19, 17, 15].map(line)]);
  });

  test('the bar names who is throwing, counts their darts down and moves on with the turn', async ({ page: p }) => {
    await openApp(p);
    await go(p, ['Ann', 'Bob']);
    const bar = p.locator('#turnBar'), left = p.locator('#turnBar .td');
    await expect(bar).toBeVisible();
    await expect(bar).toContainText('Ann');
    await expect(left).toHaveAttribute('aria-label', '3 darts left');
    await tap(p, 20, 1); await tap(p, 20, 1);
    await expect(left).toHaveAttribute('aria-label', '1 dart left');
    await tap(p, 20, 1);
    await expect(bar).toContainText('Bob');
    await expect(left).toHaveAttribute('aria-label', '3 darts left');
    await p.locator('#undoBtn').click();
    await expect(bar).toContainText('Ann');
    // the slide must not make the page wider, or the phone shifts the cards under the finger
    expect(await p.evaluate(() => { const e = $('#turnBar'); e.classList.remove('sw'); void e.offsetWidth; e.classList.add('sw'); return document.documentElement.scrollWidth - innerWidth; })).toBeLessThanOrEqual(0);
    const clear = await p.evaluate(async () => { document.getAnimations().forEach((a) => { try { a.finish(); } catch {} }); const R = (e) => e.getBoundingClientRect(), b = R($('#turnBar')); return $$('#play .rdial, #opps .pn, #strip .dslot, #kp .k').filter((e) => e.offsetWidth).filter((e) => { const x = R(e); return x.left < b.right && x.right > b.left && x.top < b.bottom - 0.5 && x.bottom > b.top; }).length; });
    expect(clear).toBe(0);
    await p.evaluate(() => setScreen('classic'));
    await expect(bar).toBeHidden();
  });

  test('it is there for the other games, not for one player, and gone while a dart is changed', async ({ page: p }) => {
    await openApp(p);
    const bar = p.locator('#turnBar');
    await go(p, ['Ann']);
    await expect(bar).toBeHidden();
    await expect(p.locator('#board .rhub .pname')).toBeVisible();
    await p.evaluate(() => { goHome('play'); newParty('cricket', { players: ['Ann', 'Bob'] }); });
    await expect(bar).toContainText('Ann');
    await p.evaluate(() => { goHome('play'); newKiller({ players: ['Ann', 'Bob'], keepNums: true, nums: [20, 5] }); openPlay(); });
    await expect(bar).toContainText('Ann');
    await p.evaluate(() => goHome('play'));
    await go(p, ['Ann', 'Bob']);
    await tap(p, 20, 1);
    await p.locator('#strip .dslot[data-i="0"]').click();
    await expect(bar).toBeHidden();
  });

  test('against a friend online it says when it is your throw', async ({ page: p }) => {
    await openApp(p);
    await go(p, ['Ann', 'Bob']);
    await p.evaluate(() => { S.match.rp = { code: 'abcdefgh', pid: 'x', peer: 'y', host: true, seat: 0, n: 1, rev: 1 }; turnBar(); });
    await expect(p.locator('#turnBar')).toContainText('Your throw');
    await p.evaluate(() => { S.match.rp.seat = 1; turnBar(); });
    await expect(p.locator('#turnBar')).toContainText(/Ann\s*is throwing/);
    await p.evaluate(() => { delete S.match.rp; });
  });
});

test.describe('4.7: self-test of what the camera learned', () => {
  // rows of [how many, seen y, right y, how], side by side at the top of the board. g is preset, so only the self-test can hold a lesson back
  const learn = (p, rows) => p.evaluate((rows) => {
    LEARN.s = rows.flatMap(([n, y, ty, h]) => Array.from({ length: n }, (_, i) => ({ x: i - n / 2, y, tx: i - n / 2, ty, h, w: h === 'ok' ? 0.5 : 1, g: 1, ax: i - n / 2, ay: y })));
    learnCheck(false); return [LEARN.on, LEARN.stat.test.on, LEARN.stat.test.off];
  }, rows);
  const FIX = [4, 97, 101, 'fix']; // under the treble wire, should have been treble 20

  test('it uses a lesson that gets more saved darts right, and sets one aside that spoils more than it fixes', async ({ page: p }) => {
    await openApp(p);
    expect(await learn(p, [FIX])).toEqual([true, 4, 0]);
    expect(await learn(p, [FIX, [6, 106, 106, 'ok']])).toEqual([false, 0, 6]); // the same shift would push these over the outer wire
    expect(await p.evaluate(() => LEARN.s.length)).toBe(10); // kept, so it can win later
    expect(await learn(p, [[1, 97, 101, 'fix']])).toEqual([false, 0, 0]); // one dart is not tested with its own lesson
  });

  test('a lesson set aside is tested again with the next darts, and leaves the score alone meanwhile', async ({ page: p }) => {
    await openApp(p);
    const r = await p.evaluate(() => {
      cam.H = cam.Hinv = [1, 0, 0, 0, 1, 0, 0, 0, 1]; cam.k = 0;
      const cd = (x, y) => { const d = mkDart(...scoreAt(x, y), x, y, false); d.det = { x, y }; return d; }, T = () => LEARN.stat.test;
      LEARN.s = []; learnFrom(cd(0, 97), mkDart(20, 3), 'fix'); const one = [LEARN.on, T().pass];
      for (let i = 1; i < 5; i++) learnFrom(cd(i, 97), mkDart(20, 3), 'fix'); const five = [LEARN.on, T().on > T().off];
      LEARN.s = []; learnCheck(false); return { one, five, none: T(), off: LEARN.on };
    });
    expect(r).toEqual({ one: [false, false], five: [true, true], none: null, off: false });
  });

  test('Detection settings shows the last self-test', async ({ page: p }) => {
    await openApp(p);
    await learn(p, [FIX, [6, 106, 106, 'ok']]);
    await p.evaluate(() => renderCF());
    expect(await p.locator('#learnTxt').textContent()).toBe('Not adjusting yet · 4 corrections, 6 darts it got right near a wire · Self-test on the last 10: 0 right with what it learned, 6 without');
  });
});

test.describe('4.8: nothing cut off or on top of something else', () => {
  const NAMES = ['Dave Hopkins', 'Christopher', 'Sam', 'Jo'];
  const begin = (p, mode, players, extra) => p.evaluate(([mode, players, extra]) => {
    VOICE.on = false; Object.assign(S.setup, { mode, players, legs: 2, sets: 1, start: 501, hcap: false, bulloff: false }, extra); saveSetup(); renderHome();
    document.querySelector('#startGame').click();
  }, [mode, players, extra || {}]);
  const throwAll = (p, darts) => p.evaluate((L) => L.forEach(([n, m]) => input(mkDart(n, m))), darts);
  // boxes that share pixels
  const overlaps = (p, sel) => p.evaluate((sel) => {
    const L = [...document.querySelectorAll(sel)].filter((e) => e.offsetWidth).map((e) => [e.textContent, e.getBoundingClientRect()]), out = [];
    L.forEach(([a, r], i) => L.slice(i + 1).forEach(([b, q]) => { if (r.left < q.right - 1 && q.left < r.right - 1 && r.top < q.bottom - 2 && q.top < r.bottom - 2) out.push(a + ' / ' + b); }));
    return out;
  }, sel);

  test('with four players and sets, names, legs and scores do not overlap', async ({ page: p }) => {
    await openApp(p);
    await begin(p, 'x01', NAMES, { sets: 3, legs: 3 });
    await throwAll(p, [[20, 3], [20, 3], [20, 3], [5, 1]]);
    expect(await overlaps(p, '#opps .pname, #opps .osub, #opps .prem, #opps .rme')).toEqual([]);
    // a smaller iPad has less room for the sets and legs
    if (p.viewportSize().width > 700) await p.setViewportSize({ width: 1024, height: 768 });
    expect(await overlaps(p, '#opps .pname, #opps .osub, #opps .prem, #opps .rme')).toEqual([]);
  });

  test('the bull-off message is on one line, clear of the keys', async ({ page: p }) => {
    await openApp(p);
    await begin(p, 'x01', NAMES.slice(0, 2), { bulloff: true });
    const r = await p.evaluate(() => { const m = document.querySelector('.bullmsg'), s = document.querySelector('#strip').getBoundingClientRect(), q = m.getBoundingClientRect(); return { h: q.height, in: q.bottom <= s.bottom + 1 && q.top >= s.top - 1 }; });
    expect(r.in).toBe(true);
    expect(r.h).toBeLessThan(45);
  });

  test('headings are never cut, whatever the page or game', async ({ page: p }) => {
    await openApp(p);
    const cut = (sel) => p.evaluate((sel) => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => { const e = document.querySelector(sel); ok(e.scrollWidth > e.clientWidth + 1 ? e.textContent : ''); }))), sel);
    for (const pg of ['scoring', 'players', 'backup']) { await p.evaluate((pg) => setHome('settings', pg), pg); expect(await cut('#setTitle')).toBe(''); }
    for (const g of ['killer', 'cricket', 'bobs', 'halveit']) { await p.evaluate(() => goHome('play')); await begin(p, g, NAMES.slice(0, 2)); expect(await cut('#playTitle')).toBe(''); }
  });

  test('the line under the darts leaves out the name on the scorer and keeps it for the TV', async ({ page: p }) => {
    await openApp(p);
    await begin(p, 'bobs', NAMES.slice(0, 2));
    const cap = p.locator('#strip .stripcap');
    expect(await cap.innerText()).toMatch(/^round 1 of 20/i);
    expect(await p.evaluate(() => { const d = document.createElement('div'); d.innerHTML = tvSnap().strip; return d.querySelector('.stripcap').textContent; })).toMatch(/^Dave Hopkins: round 1 of 20/);
    expect(await cap.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
  });

  test('a treble 20 never covers the score', async ({ page: p }) => {
    await openApp(p);
    await begin(p, 'x01', NAMES.slice(0, 2));
    await throwAll(p, [[20, 3]]);
    await p.waitForTimeout(400);
    const r = await p.evaluate(() => { const c = document.querySelector('#cele .cl').getBoundingClientRect(), s = document.querySelector('#board .prem').getBoundingClientRect(); return { clear: c.top >= s.bottom - 4, wide: c.right <= innerWidth && c.left >= 0 }; });
    expect(r).toEqual({ clear: true, wide: true });
  });

  test('long names in the next match fit', async ({ page: p }) => {
    await openApp(p);
    await begin(p, 'ko', ['Alexandra', 'Dave Hopkins', 'Christopher'], { ko: { game: 'x01', draw: 'list', final: true, fmt: 'league', twice: false } });
    await p.waitForTimeout(200);
    expect(await p.evaluate(() => [...document.querySelectorAll('#ko .vs>span')].filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.textContent))).toEqual([]);
  });

  test('the beer button sits beside a big button stuck to the bottom, not on it', async ({ page: p }) => {
    await openApp(p);
    await p.evaluate(() => { S.setup.mode = 'ko'; saveSetup(); setStep(2); renderHome(); beerPut(); beerPut(); });
    expect(await p.evaluate(() => { const b = document.querySelector('#beerBtn').getBoundingClientRect(), c = document.querySelector('#stepNext').getBoundingClientRect(); return b.left >= c.right - 1 || b.top >= c.bottom || b.bottom <= c.top; })).toBe(true);
  });
});

test.describe('4.9: Stats tabs, a shorter players page, bigger on an iPad', () => {
  const NM = ['Dave Hopkins', 'Christopher', 'Alexandra', 'Jo'];
  const seed = (p, names = NM.slice(0, 2)) => p.evaluate((names) => {
    Object.assign(S.setup, { mode: 'x01', start: 101, legs: 1, sets: 1, players: names, hcap: false });
    for (let g = 0; g < 2; g++) { newMatch(); for (const [n, m] of [[1, 1], [20, 1], [20, 2], [1, 1], [20, 1], [20, 2], [20, 2]]) input(mkDart(n, m)); document.querySelector('#mNext').click(); hideModal(); }
    S.match = null; goHome('play');
  }, names);
  const step3 = (p, names) => p.evaluate((names) => { S.setup.mode = 'x01'; S.setup.players = names; goHome('play'); typeof goStep === 'function' ? goStep(3) : setStep(3); renderHome(); }, names);

  test('Stats opens on the averages, and each tab shows only its own part', async ({ page: p }) => {
    await openApp(p); await seed(p);
    await p.evaluate(() => { setHome('stats'); S.st.player = 'Dave Hopkins'; renderStats(); });
    await expect(p.locator('#stTiles .sum')).toHaveCount(9);
    const see = async () => p.evaluate(() => ['stTiles', 'seaCard', 'badgeCard', 'histCard'].filter((i) => document.getElementById(i).offsetParent));
    expect(await see()).toEqual(['stTiles']);
    await p.locator('#stTab [data-v=table]').click(); expect(await see()).toEqual(['seaCard']);
    await expect(p.locator('#stPlayer')).toBeHidden();
    await p.locator('#stTab [data-v=badges]').click(); expect(await see()).toEqual(['badgeCard']);
    await p.locator('#stTab [data-v=matches]').click(); expect(await see()).toEqual(['histCard']);
    await expect(p.locator('#histList .plrow')).toHaveCount(2);
  });

  test('the tiles and the full table agree, and every number is still there', async ({ page: p }) => {
    await openApp(p); await seed(p);
    await p.evaluate(() => { setHome('stats'); S.st.player = 'Dave Hopkins'; renderStats(); });
    const tile = (n) => p.locator('#stTiles .sum', { has: p.locator(`small:text-is("${n}")`) }).locator('b').innerText();
    await expect(p.locator('#stTable')).toBeHidden();
    await p.locator('#stMore summary').click();
    const row = (n) => p.locator('#stTable .tr', { has: p.locator(`.lab:text-is("${n}")`) }).locator('.n').first().innerText();
    expect(await tile('Average')).toBe(await row('PPR'));
    expect(await tile('Checkout')).toBe(await row('Checkout %'));
    expect(await tile('Won')).toBe(await row('Win %'));
    expect(await tile('First 9')).toBe(await row('First 9 PPR'));
    await expect(p.locator('#stSum')).toBeVisible(); await expect(p.locator('#stClear')).toBeVisible();
  });

  test('the drop-downs pick the game, how many and the start score', async ({ page: p }) => {
    await openApp(p); await seed(p);
    await p.evaluate(() => { setHome('stats'); S.st.player = 'Dave Hopkins'; renderStats(); });
    await p.locator('#stStart').selectOption('501');
    await expect(p.locator('#stTiles')).toContainText('Finish a leg');
    await p.locator('#stStart').selectOption('all'); await expect(p.locator('#stTiles .sum')).toHaveCount(9);
    await p.locator('#stRecent').selectOption('0'); expect(await p.evaluate(() => S.st.recent)).toBe(0);
    await p.locator('#stMode').selectOption('killer');
    await expect(p.locator('#stStart')).toBeHidden(); await expect(p.locator('#stTiles')).toContainText('Finish a game of Killer');
    await p.locator('#stMode').selectOption('x01'); await expect(p.locator('#stStart')).toBeVisible();
  });

  test('with nothing played, every tab says so instead of being empty', async ({ page: p }) => {
    await openApp(p); await p.evaluate(() => setHome('stats'));
    for (const t of ['table', 'badges', 'matches']) { await p.locator(`#stTab [data-v=${t}]`).click(); await expect(p.locator('#stNone')).toBeVisible(); }
    await p.locator('#stTab [data-v=avg]').click(); await expect(p.locator('#stNone')).toBeHidden(); await expect(p.locator('#stMore')).toBeHidden();
  });

  test('past players are names to tap, and one already playing is not offered', async ({ page: p }) => {
    await openApp(p); await seed(p, NM.slice(0, 2)); await seed(p, NM.slice(2, 4));
    await step3(p, ['Dave Hopkins', 'Player 2']);
    const names = () => p.locator('#pastP b').allInnerTexts().then((x) => x.map((s) => s.toLowerCase()).sort());
    expect(await names()).toEqual(['alexandra', 'christopher', 'jo']);
    await p.locator('#pastP button', { hasText: 'Jo' }).click();
    expect(await p.evaluate(() => S.setup.players)).toEqual(['Dave Hopkins', 'Jo']);
    expect(await names()).toEqual(['alexandra', 'christopher']);
    await p.locator('#plist [data-x="1"]').click();
    expect(await names()).toEqual(['alexandra', 'christopher', 'jo']);
  });

  test('a long list of past players starts short', async ({ page: p }) => {
    await openApp(p);
    for (let i = 0; i < 6; i++) await seed(p, ['Regular ' + 'ABCDEF'[i], 'Guest ' + 'ABCDEF'[i]]);
    await step3(p, ['Player 1']);
    await expect(p.locator('#pastP button')).toHaveCount(9);
    await p.locator('#pastMore').click(); await expect(p.locator('#pastP button')).toHaveCount(12);
  });

  test('New name is ready to type over', async ({ page: p }) => {
    await openApp(p); await step3(p, ['Dave Hopkins']);
    await p.locator('#addPlayer').click(); await p.keyboard.type('Zoe');
    expect(await p.evaluate(() => S.setup.players)).toEqual(['Dave Hopkins', 'Zoe']);
  });

  test('the players page fits one phone screen with two players', async ({ page: p }) => {
    await openApp(p); await seed(p);
    await p.setViewportSize({ width: 390, height: 844 }); await step3(p, NM.slice(0, 2));
    const r = await p.evaluate(() => { const c = document.querySelector('#h2hNote').getBoundingClientRect(), b = document.querySelector('#startGame').getBoundingClientRect(); return [c.bottom <= b.top, b.bottom <= innerHeight, [...document.querySelectorAll('.addgrid button')].every((e) => e.scrollWidth <= e.clientWidth + 1)]; });
    expect(r).toEqual([true, true, true]);
  });

  test('on an iPad all nine games fill the screen without scrolling to them', async ({ page: p }) => {
    await openApp(p);
    for (const [w, h] of [[1194, 834], [1024, 768]]) {
      await p.setViewportSize({ width: w, height: h }); await p.evaluate(() => { goHome('play'); });
      const r = await p.evaluate(() => { const b = [...document.querySelectorAll('#modeSeg button')].map((e) => e.getBoundingClientRect()); return { in: b[8].bottom <= innerHeight, wide: (b[2].right - b[0].left) / innerWidth }; });
      expect(r.in).toBe(true); expect(r.wide).toBeGreaterThan(0.75);
    }
  });

  test('Killer on an iPad: one full-width card each, nothing cut, even with nine lives', async ({ page: p }) => {
    await openApp(p);
    for (const [w, h] of [[1194, 834], [1024, 768]]) for (const lives of [3, 9]) {
      await p.setViewportSize({ width: w, height: h });
      await p.evaluate(([n, lives]) => { hideModal(); goHome('play'); Object.assign(S.setup, { mode: 'killer', players: n }); S.setup.k.lives = lives; newKiller(); [20, 19, 7, 3].forEach((x) => input(mkDart(x, 1))); hurrahHide(); }, [NM, lives]);
      const r = await p.evaluate(() => { const B = document.querySelector('#board').getBoundingClientRect(), c = [...document.querySelectorAll('.kcard')].map((e) => e.getBoundingClientRect()), s = document.querySelector('#strip').getBoundingClientRect();
        return { n: c.length, full: c.every((q) => q.width > B.width * 0.9), in: c[3].bottom <= s.top + 1, cut: [...document.querySelectorAll('.kname')].some((e) => e.scrollWidth > e.clientWidth), over: [...document.querySelectorAll('.kinfo')].some((e) => e.scrollHeight > e.closest('.kcard').clientHeight) }; });
      expect(r).toEqual({ n: 4, full: true, in: true, cut: false, over: false });
    }
  });
});

test.describe('4.10: the Board screen', () => {
  const SIZES = [[1180, 740], [1366, 950], [820, 1100], [844, 390], [390, 844], [390, 664], [375, 667]];
  const start = (p, o = {}) => p.evaluate((o) => { setScreen('board'); newMatch(null, Object.assign({ players: ['Ann', 'Alexandra'], start: 501, custom: 501, doubleOut: true, legs: 3, sets: 1, mode: 'x01' }, o)); }, o);
  // where a bed is on the screen: its angle on the board, and how far out it is drawn
  const spot = (p, n, m, far) => p.evaluate(([n, m, far]) => {
    const r = document.querySelector('#bd svg').getBoundingClientRect(), k = Math.min(r.width / 502, r.height / 518), R0 = n === 25 ? (m === 2 ? 0 : 25) : m === 3 ? 136 : m === 2 ? 221 : far ? 177 : 80, a = (n === 25 ? 0 : SEG.indexOf(n) * 18) * Math.PI / 180;
    const c = [r.left + r.width / 2, r.top + r.height / 2]; return n ? [c[0] + R0 * Math.sin(a) * k, c[1] - R0 * Math.cos(a) * k] : [c[0] + 218 * k, c[1] + 222 * k];
  }, [n, m, far]);
  const hit = async (p, n, m, far) => p.mouse.click(...await spot(p, n, m, far));
  const darts = (p) => p.evaluate(() => S.match.leg.turns.flatMap((t) => t.darts.map((d) => d.label)));

  test('is chosen in Settings or with the switch on the game screen, and is remembered', async ({ page: p }) => {
    await openApp(p);
    await p.evaluate(() => goHome('settings'));
    await p.locator('#setList [data-p="scoring"]').click();
    await expect(p.locator('#setInput')).toBeHidden();
    await p.locator('#setScr button[data-v="board"]').click();
    await expect(p.locator('#setScr .on')).toHaveText('Board');
    await p.reload();
    await p.locator('#enterBtn').click();
    await p.evaluate(() => newMatch(null, { players: ['Ann', 'Bob'], start: 501, custom: 501, doubleOut: true, legs: 1, sets: 1, mode: 'x01' }));
    await expect(p.locator('#bd svg')).toBeVisible();
    await expect(p.locator('#kp')).toBeHidden();
    await p.locator('#inMode button[data-v="keypad"]').click();
    await expect(p.locator('#bd')).toBeHidden();
    await expect(p.locator('#kp .krw')).toBeVisible();
    await p.evaluate(() => { setScreen('board'); setScreen('classic'); });
    await expect(p.locator('#kp .kr.top')).toBeVisible();
    await expect(p.locator('#bd')).toBeHidden();
  });

  test('is the standard screen, unless Rows or Classic was picked before', async ({ browser }) => {
    for (const [keys, want] of [[{}, 'board'], [{ input: 'keypad' }, 'board'], [{ screen: 'rows', input: 'keypad' }, 'rows'], [{ screen: 'classic', input: 'keypad' }, 'classic'], [{ screen: 'classic' }, 'classic'], [{ bdStd: 1, input: 'keypad' }, 'rows']]) {
      const c = await browser.newContext(), p = await c.newPage();
      await p.addInitScript((keys) => { try { for (const k in keys) localStorage.setItem('oche.' + k, JSON.stringify(keys[k])); } catch {} }, keys);
      await p.goto(page('index.html'));
      expect(await p.evaluate(() => scrNow()), JSON.stringify(keys)).toBe(want);
      await c.close();
    }
  });

  test('every bed scores what it says, from where it is drawn', async ({ page: p }) => {
    await openApp(p);
    await start(p);
    const bad = await p.evaluate(() => {
      const out = [], at = (r, i) => { const a = i * 18 * Math.PI / 180; return bdAt(r * Math.sin(a), -r * Math.cos(a)); };
      SEG.forEach((n, i) => { for (const [r, m] of [[40, 1], [120, 1], [124, 3], [148, 3], [152, 1], [206, 1], [210, 2], [236, 2]]) { const d = at(r, i), e = at(r, i + 0.45), f = at(r, i - 0.45); for (const q of [d, e, f]) { const s = scoreAt(q.x, q.y); if (q.n !== n || q.m !== m || s[0] !== n || s[1] !== m) out.push([n, r, q.label]); } } });
      if (at(15, 3).label !== 'Bull' || at(19, 3).label !== '25' || at(33, 9).label !== '25') out.push('bull');
      if (at(245, 4).label !== 'Miss' || [[230, 230], [-230, 230], [230, -230], [-230, -230], [0, -256], [250, 0]].some(([x, y]) => bdAt(x, y).label !== 'Miss')) out.push('outside');
      return out;
    });
    expect(bad).toEqual([]);
  });

  test('has the colours of a real dartboard in every theme, and fills the width of a phone', async ({ page: p }) => {
    await p.setViewportSize({ width: 390, height: 844 });
    await openApp(p);
    for (const players of [['Ann'], ['Ann', 'Bob']]) {
      await start(p, { players });
      for (const t of ['villa', 'neon', 'chalk']) {
        const r = await p.evaluate((t) => { try { applyTheme(t); } catch {} const c = (n, m) => getComputedStyle($(`#bd .bb[data-n="${n}"][data-m="${m}"]`)).fill; return [c(25, 2), c(25, 1), c(20, 3), c(20, 2), c(1, 3), c(1, 2)]; }, t);
        expect(r[0]).toBe('rgb(210, 35, 42)'); expect(r[1]).toBe('rgb(12, 138, 72)');
        expect(r.slice(2)).toEqual([r[0], r[0], r[1], r[1]]);
      }
      // wide as the screen, straight under the dart boxes, and it stays put while a dart is put right
      await p.evaluate(() => addDart(mkDart(20, 1)));
      const at = () => p.evaluate(() => { const b = $('#bd svg').getBoundingClientRect(); return [Math.round(b.width), Math.round(b.height), Math.round(b.top)]; });
      const a = await at(), strip = await p.evaluate(() => $('#strip').getBoundingClientRect().bottom);
      expect(a[0]).toBe(390); expect(a[1]).toBe(402);
      // the same distance above the scores, between them and the dart boxes, and under the boxes
      const g = await p.evaluate(() => { const R = (q) => $(q).getBoundingClientRect(), panel = R('.ptop').bottom, top = Math.min(R('#opps').top, $('#turnBar').offsetWidth ? R('#turnBar').top : 1e9), b = R('#strip .dslot:not([data-i])'); return [top - panel, b.top - R('#opps').bottom, R('#play .inp').top - b.bottom].map(Math.round); });
      expect(g).toEqual([7, 7, 7]); expect(a[2] - strip).toBeLessThan(11);
      if (players.length === 1) expect(await p.evaluate(() => { const n = $('#board .pname').getBoundingClientRect(), o = $('#opps').getBoundingClientRect(), l = $$('#opps .rme span').pop().getBoundingClientRect(); return n.height > 15 && l.bottom <= o.bottom; })).toBe(true);
      await p.locator('#strip .dslot[data-i="0"]').click();
      expect(await at()).toEqual(a);
      // in any font, and with nothing cut off
      for (const t of ['villa', 'arena', 'chalk']) for (const css of ['', '#fix *{font-family:serif!important}', '#fix *{font-family:monospace!important;line-height:1.3!important}']) {
        const r = await p.evaluate(([t, css]) => { try { applyTheme(t); } catch {} const s = document.createElement('style'); s.textContent = css; document.head.append(s); const f = $('#fix'), o = [f.scrollHeight - f.clientHeight, Math.round($('#bd svg').getBoundingClientRect().top)]; s.remove(); return o; }, [t, css]);
        expect(r[0], t + css).toBeLessThan(2); expect(r[1], t + css).toBe(a[2]);
      }
      await p.locator('#nextBtn').click();
    }
  });

  test('one tap scores a dart; sliding before letting go picks the bed next door', async ({ page: p }) => {
    await openApp(p);
    await start(p);
    await hit(p, 20, 3); await hit(p, 19, 2); await hit(p, 7, 1);
    await hit(p, 25, 2); await hit(p, 5, 1, true); await hit(p, 0, 0);
    expect(await darts(p)).toEqual(['T20', 'D19', '7', 'Bull', '5', 'Miss']);
    await p.mouse.move(...await spot(p, 1, 3)); await p.mouse.down();
    await expect(p.locator('#bdTip')).toHaveText('T1');
    await p.mouse.move(...await spot(p, 20, 3));
    await expect(p.locator('#bdTip')).toHaveText('T20');
    expect((await darts(p)).length).toBe(6);
    await p.mouse.up();
    expect((await darts(p)).slice(6)).toEqual(['T20']);
    // letting go off the board scores nothing
    await p.mouse.move(...await spot(p, 1, 3)); await p.mouse.down(); await p.mouse.move(5, 5); await p.mouse.up();
    expect((await darts(p)).length).toBe(7);
    // and the keyboard works too
    await p.locator('#bd [aria-label="Treble 20"]').focus(); await p.keyboard.press('Enter');
    expect((await darts(p)).slice(6)).toEqual(['T20', 'T20']);
  });

  test('shows the darts of the visit, the bed to aim for and the scores that would bust', async ({ page: p }) => {
    await openApp(p);
    await start(p, { start: 40 });
    await expect(p.locator('#bdMarks .ln.aim')).toHaveCount(1);
    await expect(p.locator('#bd .bb.aim')).toHaveAttribute('data-n', '20');
    await expect(p.locator('#bd .bb[data-n="20"][data-m="3"]')).toHaveClass(/off/);
    await expect(p.locator('#bd .bb[data-n="20"][data-m="2"]')).not.toHaveClass(/off/);
    await hit(p, 4, 1); await hit(p, 4, 1);
    await expect(p.locator('#bdMarks .mk text')).toHaveText(['1', '2']);
  });

  test('a dart the camera got wrong is put right with one tap on the board, and the camera learns from it', async ({ page: p }) => {
    await openApp(p);
    await start(p);
    await p.evaluate(() => { window.learnt = []; const was = learnFrom; learnFrom = (o, d, how) => { learnt.push([o.label, d.label, how]); return was(o, d, how); };
      const d = mkDart(1, 3, 20, 101, false); d.det = { x: 20, y: 101, label: 'T1' }; addDart(d); addDart(mkDart(5, 1)); });
    await p.locator('#strip .dslot[data-i="0"]').click();
    await expect(p.locator('#bdMarks .mk.pick text')).toHaveText('1');
    await expect(p.locator('#fix')).toContainText('Pick one, or tap the board');
    await hit(p, 20, 3);
    expect(await darts(p)).toEqual(['T20', '5']);
    expect(await p.evaluate(() => learnt)).toEqual([['T1', 'T20', 'fix']]);
    await p.locator('#undoBtn').click();
    expect(await darts(p)).toEqual(['T1', '5']);
  });

  test('putting a dart right offers the beds nearest to where the camera saw it', async ({ page: p }) => {
    await openApp(p);
    await start(p);
    // just on the 1 side of the wire between treble 20 and treble 1, near the inside of the ring
    await p.evaluate(() => { const a = 9.6 * Math.PI / 180, d = mkDart(1, 3, 101.5 * Math.sin(a), 101.5 * Math.cos(a), false); d.det = { x: d.x, y: d.y, label: 'T1' }; addDart(d); });
    await p.locator('#strip .dslot[data-i="0"]').click();
    await expect(p.locator('#fix .fx-s [data-n]')).toHaveText(['T20', '1', '20']);
    await expect(p.locator('#bdMarks .sug')).toHaveCount(3);
    await expect(p.locator('#fix .del')).toBeVisible();
    await p.locator('#fix .fx-s [data-n]').first().click();
    expect(await darts(p)).toEqual(['T20']);
    await expect(p.locator('#bdMarks .sug')).toHaveCount(0);
    // a double near the edge offers Miss; every bed has something to offer
    const r = await p.evaluate(() => [bdNear(mkDart(20, 2, 0, 169, false))[0], THROWS.every((t) => bdNear(mkDart(t.n, t.m)).length === 3)]);
    expect([r[0].n, r[1]]).toEqual([0, true]);
  });

  test('each section recorded is lit until the next player throws, the newest one flashing', async ({ page: p }) => {
    await openApp(p);
    await start(p);
    const lit = (d) => p.evaluate((d) => $$('#bdMarks .hit').filter((e) => d === undefined || e.getAttribute('d') === d).length, d);
    const bed = (n, m, i = 0) => p.evaluate(([n, m, i]) => bdBeds(n, m)[i].getAttribute('d'), [n, m, i]);
    await hit(p, 20, 3);
    expect(await lit(await bed(20, 3))).toBe(1);
    await expect(p.locator('#bdMarks .hit.new')).toHaveCount(1);
    await hit(p, 5, 1, true);
    expect(await lit(await bed(5, 1, 1))).toBe(1); expect(await lit()).toBe(2);
    await hit(p, 0, 0);
    // all three are still there once the visit is in
    expect(await lit()).toBe(4); // both Miss corners light up
    await p.locator('#undoBtn').click(); expect(await lit()).toBe(2);
    await hit(p, 1, 1); expect(await lit()).toBe(3);
    await hit(p, 19, 2); // the other player's first dart
    expect(await lit()).toBe(1); expect(await lit(await bed(19, 2))).toBe(1);
  });

  test('the bull-off is settled by where the board was tapped', async ({ page: p }) => {
    await openApp(p);
    await start(p, { bullOff: true });
    await p.evaluate(() => { if (!S.match.bull) { S.match.bull = { rounds: [{ active: [0, 1], throws: [] }] }; renderPlay(); } });
    await hit(p, 25, 1);
    expect(await p.evaluate(() => { const d = S.match.bull.rounds[0].throws[0].d; return [d.a, Math.round(bullScore(d))]; })).toEqual([false, 11]);
  });

  test('cricket and killer play on the board too', async ({ page: p }) => {
    await openApp(p);
    await p.evaluate(() => { setScreen('board'); S.setup.players = ['Ann', 'Bob']; newParty('cricket'); });
    await expect(p.locator('#bd svg')).toBeVisible();
    await expect(p.locator('#bd .bb[data-n="3"][data-m="1"]').first()).toHaveClass(/off/);
    await expect(p.locator('#bd .bb[data-n="20"][data-m="3"]')).not.toHaveClass(/off/);
    await hit(p, 20, 3);
    expect(await p.evaluate(() => S.party.turns[0].darts[0].label)).toBe('T20');
  });

  test('everything fits and nothing overlaps, at every size, with and without the camera', async ({ page: p }) => {
    await openApp(p);
    const all = [];
    for (const [width, height] of SIZES) for (const cam of [false, true]) for (const players of [['Ann'], ['Ann', 'Alexandra'], ['Ann', 'Bob', 'Cat', 'Dee'], ['Ann', 'Bob', 'Cat', 'Dee', 'Eve', 'Flo', 'Gus', 'Hal']]) {
      await p.setViewportSize({ width, height });
      await start(p, { players });
      const r = await p.evaluate((on) => {
        cam.on = on; cam.auto = on; cam.view = 'mini'; cam.awaitRemoval = false; cam.showLast = false;
        for (const [n, m] of [[20, 3], [20, 1], [5, 1]]) addDart(mkDart(n, m));
        rowsSize();
        document.getAnimations().forEach((x) => x.cancel());
        const R = (e) => e.getBoundingClientRect(), vis = (q) => $$(q).filter((e) => e.offsetWidth || e.ownerSVGElement);
        const parts = ['.ptop', '#camBar', '#turnBar', '#board .prem', '#strip', '#opps', '#play .inp'].flatMap(vis), bad = [];
        parts.forEach((a, i) => parts.slice(i + 1).forEach((b) => { const x = R(a), y = R(b); if (x.left < y.right - 1 && x.right > y.left + 1 && x.top < y.bottom - 1 && x.bottom > y.top + 1) bad.push((a.id || a.className) + ' x ' + (b.id || b.className)); }));
        vis('#play .inp button, #strip .dslot, #opps .pn').forEach((e) => { const x = R(e); if (x.bottom > innerHeight + 1 || x.right > innerWidth + 1 || x.left < -1) bad.push('off ' + e.textContent); });
        $$('#opps .pn').forEach((n) => { const x = R(n); n.querySelectorAll('.pname,.prem,.plast').forEach((e) => { const y = R(e); if (e.offsetWidth && (y.top < x.top - 2 || y.bottom > x.bottom + 2)) bad.push('spills ' + e.className + ' ' + e.textContent); }); });
        const s = R(document.querySelector('#bd svg')), size = Math.min(s.width, s.height); if (size < Math.min(innerWidth, innerHeight) * 0.62) bad.push('board only ' + Math.round(size));
        return [...new Set(bad)];
      }, cam);
      if (r.length) all.push(`${width}x${height} ${cam ? 'camera' : ''} ${players.length}: ${r.join(', ')}`);
    }
    await p.evaluate(() => { cam.on = false; });
    expect(all).toEqual([]);
  });
});
