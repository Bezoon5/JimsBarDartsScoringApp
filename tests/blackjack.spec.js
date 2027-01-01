// Blackjack against the House, drink orders and the floating beer button (3.3).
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

// Play one round on the dealer's device with the cards given in dealing order: each player's first card, the dealer's
// face-up card, each player's second card, the dealer's face-down card, then whatever is drawn.
const round = (p, cards, bets, moves) => p.evaluate(({ cards, bets, moves }) => {
  BJ.T = null; bjOpen(); const T = BJ.T;
  bets.forEach((b, i) => bjSit('here000' + i, 'P' + i, true));
  while (T.shoe.length < 200) T.shoe.push('2C');
  T.shoe.push(...cards.split(' ').reverse());
  T.seats.forEach((s, i) => bjBet(s, bets[i])); bjDeal();
  for (const m of moves) if (T.turn) bjPlay(T.seats[T.turn.s], m);
  const waiting = T.phase; if (T.phase === 'house') for (let i = 0; i < 15 && T.phase === 'house'; i++) bjStep();
  return { waiting, phase: T.phase, dealer: T.dealer, seats: T.seats.map((s) => ({ chips: s.chips, net: s.net, loans: s.loans, r: s.hands.map((h) => h.r), n: s.hands.map((h) => h.c.length) })) };
}, { cards, bets, moves });

test.describe('blackjack rules', () => {
  test.beforeEach(async ({ page: p, context }) => { await relay(context, newNet()); await p.goto(url('index.html')); });

  test('counting aces', async ({ page: p }) => {
    const v = await p.evaluate(() => [['AS', 'KD'], ['AS', 'AD', '9C'], ['AS', '6D', 'TC'], ['TS', '9D', '5C'], ['AS', '6D']].map((c) => bjVal(c)));
    expect(v).toEqual([{ t: 21, soft: true }, { t: 21, soft: true }, { t: 17, soft: false }, { t: 24, soft: false }, { t: 17, soft: true }]);
  });

  test('the shoe is six full decks', async ({ page: p }) => {
    expect(await p.evaluate(() => { const n = {}; bjShoe().forEach((c) => { n[c] = (n[c] || 0) + 1; }); return [Object.keys(n).length, [...new Set(Object.values(n))]]; })).toEqual([52, [6]]);
  });

  test('blackjack pays 3 to 2, a win pays even, a tie gives the bet back', async ({ page: p }) => {
    // P0 blackjack, P1 20 beats 19, P2 19 ties, P3 18 loses
    const r = await round(p, 'AS KS TD 9H TC KD QS 9C 9D 9S', [25, 100, 100, 100], ['stand', 'stand', 'stand']);
    expect(r.dealer).toEqual(['TC', '9S']);
    expect(r.seats.map((s) => [s.r[0], s.net, s.chips])).toEqual([['bj', 37, 1037], ['win', 100, 1100], ['push', 0, 1000], ['lose', -100, 900]]);
  });

  test('a dealer blackjack ends the hand at once and only ties a player blackjack', async ({ page: p }) => {
    const r = await round(p, 'AS TS AD KD TC KC', [100, 100], []);
    expect(r.waiting).toBe('house');
    expect(r.seats.map((s) => [s.r[0], s.net])).toEqual([['push', 0], ['lose', -100]]);
  });

  test('the dealer draws to 17, stands on soft 17, and does not draw when everyone is bust', async ({ page: p }) => {
    expect((await round(p, 'TS 6D 9S TC 5H', [100], ['stand'])).dealer).toEqual(['6D', 'TC', '5H']);
    expect((await round(p, 'TS 6D 9S AC', [100], ['stand'])).dealer).toEqual(['6D', 'AC']);
    const bust = await round(p, 'TS 6D 6S TC TD', [100], ['hit']);
    expect(bust.dealer).toEqual(['6D', 'TC']);
    expect(bust.seats[0].r).toEqual(['bust']);
  });

  test('double takes one card for twice the bet', async ({ page: p }) => {
    const r = await round(p, '6S TD 5S 7C TH', [100], ['double']);
    expect(r.seats[0]).toMatchObject({ net: 200, chips: 1200, n: [3] });
  });

  test('split plays two hands; 21 on one is not a blackjack; split aces get one card each', async ({ page: p }) => {
    const r = await round(p, '8S TD 8D 7C 3H TC TH', [100], ['split', 'hit', 'stand']);
    expect(r.seats[0]).toMatchObject({ net: 200, r: ['win', 'win'] });
    const a = await round(p, 'AS TD AD 7C KH 5C', [100], ['split']);
    expect(a.waiting).toBe('house');
    expect(a.seats[0]).toMatchObject({ net: 0, r: ['win', 'lose'], n: [2, 2] });
  });

  test('no double or split without the chips, and the House lends to a player who is out', async ({ page: p }) => {
    const r = await round(p, '8S TD 8D 7C', [1000], ['split', 'double', 'stand']);
    expect(r.seats[0]).toMatchObject({ net: -1000, chips: 500, loans: 1, n: [2] });
  });

  test('five seats at most, and no two players with one name', async ({ page: p }) => {
    expect(await p.evaluate(() => { bjOpen(); return ['Ann', 'ann', 'B', 'C', 'D', 'E', 'F', ' '].map((n, i) => bjSit('phone000' + i, n)); })).toEqual(['', 'taken', '', '', '', '', 'full', 'name']);
  });

  test('a player who leaves on their turn passes the turn on', async ({ page: p }) => {
    expect(await p.evaluate(() => { bjOpen(); const T = BJ.T; ['A', 'B', 'C'].forEach((n) => bjSit('here000' + n, n, true)); T.shoe.push(...Array(8).fill('9C')); T.seats.forEach((s) => bjBet(s, 25)); bjDeal(); const a = T.seats[T.turn.s].n; bjLeave('here000A'); const b = T.seats[T.turn.s].n; bjLeave('here000B'); const c = T.seats[T.turn.s].n; bjLeave('here000C'); return [a, b, c, T.phase]; })).toEqual(['A', 'B', 'C', 'house']);
  });
});

test.describe('phones round the table', () => {
  async function setUp(browser) {
    const net = newNet(), made = [];
    const device = async (f) => {
      const c = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true }); await relay(c, net); made.push(c);
      c.on('weberror', (e) => errors.push(e.error().message));
      const p = await c.newPage(); await p.goto(url(f)); return p;
    };
    const house = await device('index.html');
    await house.locator('#bjBtn').click(); await house.locator('[data-x="open"]').click();
    return { device, house, code: await house.evaluate(() => BAR.own), close: () => Promise.all(made.map((c) => c.close())) };
  }
  const sit = async (p, name) => { await p.locator('#bjName').fill(name); await p.locator('[data-x="sit"]').click(); await expect(p.locator('.bjs.me .nm')).toHaveText(name); };

  test('two phones join by link and by code, bet, play and are paid; the hidden card stays hidden', async ({ browser }) => {
    const t = await setUp(browser), { house } = t;
    const a = await t.device('index.html?bj=' + t.code); await sit(a, 'Ann');
    const b = await t.device('index.html');
    await b.locator('#bjBtn').click(); await b.locator('#bjCodeIn').fill(t.code.toLowerCase()); await b.locator('[data-x="join"]').click(); await sit(b, 'Bob');
    await house.evaluate(() => BJ.T.shoe.push(...'TS 9S TD 9D 8S 7C'.split(' ').reverse()));
    await a.locator('[data-x="bet"]').click();
    await b.locator('[data-x="chip"][data-v="100"]').click(); await b.locator('[data-x="bet"]').click();
    await expect(a.locator('[data-x="stand"]')).toBeVisible();
    await expect(b.locator('#bjCtl')).toContainText('Ann is playing');
    expect(await a.evaluate(() => BG.st.dl)).toEqual(['TD', 'XX']);
    expect(await a.evaluate(() => JSON.stringify(BG.st))).not.toContain('7C');
    await a.locator('[data-x="stand"]').click();
    await b.locator('[data-x="stand"]').click();
    await expect(a.locator('.bjs.me .bjr')).toHaveText('Win', { timeout: 8000 });
    await expect(b.locator('.bjs.me .ch').first()).toContainText('1,000');
    await expect(b.locator('.bjs.me .bjr')).toHaveText('Push');
    await t.close();
  });

  test('a repeated or late request does nothing', async ({ browser }) => {
    const t = await setUp(browser), a = await t.device('index.html?bj=' + t.code); await sit(a, 'Ann');
    await t.house.evaluate(() => { BJ.T.shoe.push(...'2S 9S 3D 9D 2H 2C 2D'.split(' ').reverse()); bjBet(BJ.T.seats[0], 25); bjDeal(); bjChanged(); });
    await a.locator('[data-x="hit"]').click();
    await expect(a.locator('.bjs.me .bjc')).toHaveCount(3);
    const n = await t.house.evaluate((pid) => {
      const at = bjAt(bjPub(), 0), m = { k: 'a', pid, n: Date.now() + 1e6, a: 'hit', at };
      bjAsked(m); bjAsked(m); bjAsked(Object.assign({}, m, { n: m.n + 1 })); return BJ.T.seats[0].hands[0].c.length;
    }, await a.evaluate(() => myPid));
    expect(n).toBe(4);
    await t.close();
  });

  test('a phone gets its seat back after a reload, and closing the table tells it', async ({ browser }) => {
    const t = await setUp(browser), a = await t.device('index.html?bj=' + t.code); await sit(a, 'Ann');
    await a.goto(url('index.html')); await a.locator('#bjBtn').click();
    await expect(a.locator('.bjs.me .nm')).toHaveText('Ann');
    await t.house.reload(); await t.house.locator('#bjBtn').click();
    await expect(t.house.locator('.bjs .nm')).toHaveText('Ann');
    await t.house.locator('#bjTable').click(); await t.house.locator('#bjEnd').click(); await t.house.locator('#bjEnd').click();
    await expect(a.locator('#bjFelt')).toContainText('This table has closed');
    await t.close();
  });

  test('a drink order rings the bar on another screen, and the answer comes back', async ({ browser }) => {
    const t = await setUp(browser), a = await t.device('index.html?bj=' + t.code);
    await t.house.locator('#bjBack').click(); await t.house.locator('#enterBtn').click();
    await a.locator('#beerBtn').click(); await a.locator('[data-d="gin"]').click(); await a.locator('#dkP').click();
    await a.locator('#dkName').fill('<b>Ann'); await a.locator('#dkNote').fill('No ice'); await a.locator('#dkGo').click();
    await expect(t.house.locator('#drinkbar')).toContainText('<b>Ann'); // shown as typed, not as HTML
    await expect(t.house.locator('#drinkbar')).toContainText('2 × Gin & tonic');
    await expect(a.locator('.dkst')).toContainText('The bar has it');
    await t.house.locator('#drinkbar [data-st="ok"]').click();
    await expect(a.locator('.dkst')).toContainText('On its way');
    await expect(t.house.locator('#drinkbar')).toHaveCount(0);
    await t.close();
  });

  test('phone alerts go to ntfy only when turned on', async ({ browser }) => {
    const t = await setUp(browser), a = await t.device('index.html?bar=' + t.code), sent = [];
    await a.context().route('https://ntfy.sh/**', (r) => { sent.push(JSON.parse(r.request().postData())); r.fulfill({ status: 200, body: '{}' }); });
    const order = async () => { await a.locator('#dkName').fill('Ann'); await a.locator('#dkGo').click(); await expect(a.locator('.dkst em').first()).toHaveText('The bar has it'); };
    await order(); expect(sent).toEqual([]);
    await t.house.evaluate(() => { openDrinks(); dkSetup(); }); await t.house.locator('#dkNt').click();
    await expect.poll(() => a.evaluate(() => DK.nt)).toMatch(/^jimsbar-/);
    await a.evaluate(() => { DK.mine = []; dkSheet(); }); await order();
    await expect.poll(() => sent.length).toBe(1);
    expect(sent[0]).toMatchObject({ title: 'Drinks order', message: 'Ann would like: Pint' });
    await t.close();
  });
});

test.describe('the beer button', () => {
  test('is on every screen, clear of the other buttons, and stays where it is dragged', async ({ page: p, context }) => {
    await relay(context, newNet()); await p.goto(url('index.html'));
    await expect(p.locator('#drinkBtn')).toContainText('🍺'); await expect(p.locator('#beerBtn')).toBeHidden();
    const clear = async (what) => {
      await expect(p.locator('#beerBtn'), what).toBeVisible();
      await p.evaluate(() => beerPut());
      expect(await p.evaluate(() => {
        const a = document.getElementById('beerBtn').getBoundingClientRect();
        return [...document.querySelectorAll('.ptop button,.bot button,.kp button,.pctl button,.pbtns button')].filter((e) => { const b = e.getBoundingClientRect(); return b.width && b.left < a.right - 6 && b.right > a.left + 6 && b.top < a.bottom - 6 && b.bottom > a.top + 6; }).map((e) => e.outerHTML.slice(0, 60));
      }), what).toEqual([]);
    };
    await p.locator('#enterBtn').click(); await clear('home');
    await p.locator('#modeSeg button[data-v="x01"]').click(); await p.locator('#stepNext').click(); await p.locator('#startGame').click(); await clear('darts');
    await p.evaluate(() => { newPool(); hideModal(); }); await clear('pool');
    await p.evaluate(() => openBJ()); await clear('blackjack');
    const b = await p.locator('#beerBtn').boundingBox();
    await p.mouse.move(b.x + 20, b.y + 20); await p.mouse.down(); await p.mouse.move(150, 400, { steps: 5 }); await p.mouse.up();
    await expect(p.locator('#modal')).toBeHidden(); // a drag is not a tap
    await p.reload(); await p.evaluate(() => openBJ()); await expect(p.locator('#beerBtn')).toBeVisible();
    const c = await p.locator('#beerBtn').boundingBox();
    expect(Math.abs(c.x + 25 - 150)).toBeLessThan(25); expect(Math.abs(c.y + 25 - 400)).toBeLessThan(25);
    await p.locator('#beerBtn').click(); await expect(p.locator('#dkG')).toBeVisible();
  });

  test('BLACKJACK fits its button on the front page', async ({ page: p }) => {
    for (const [width, height] of [[320, 568], [390, 844], [667, 375], [834, 1194], [1133, 744], [1440, 900]]) {
      await p.setViewportSize({ width, height }); await p.goto(url('index.html'));
      expect(await p.evaluate(() => { const b = document.getElementById('bjBtn'), r = document.createRange(); r.selectNodeContents(b); return r.getBoundingClientRect().width <= b.clientWidth && document.getElementById('drinkBtn').getBoundingClientRect().bottom <= innerHeight; }), `${width}x${height}`).toBe(true);
    }
  });
});

test('other players\' cards stay face down on the TV and other phones until their turn', async ({ page: p, context }) => {
  await relay(context, newNet()); await p.goto(url('index.html'));
  const r = await p.evaluate(() => {
    openBJ(); bjOpen(); const T = BJ.T; ['Ann', 'Bob', 'Cat'].forEach((n) => bjSit('here000' + n, n, true));
    T.shoe.push(...'5S 6S AS 9D 5H 6H KS 8C'.split(' ').reverse()); T.seats.forEach((s) => bjBet(s, 25)); bjDeal();
    const see = () => bjTV().seats.map((s) => s.h[0].c.join(' ')), out = [see()], html = () => [...document.querySelectorAll('#bjFelt .bjs')].map((e) => e.querySelectorAll('.back').length);
    bjChanged(); out.push(html()); bjPlay(T.seats[0], 'stand'); out.push(see()); bjChanged(); out.push(html());
    const g = bjPub(); out.push([...bjFeltHTML(g, []).matchAll(/back/g)].length); return out;
  });
  expect(r[0]).toEqual(['5S 5H', 'XX XX', 'AS KS']); // Ann is playing, Bob is waiting, Cat has blackjack
  expect(r[1]).toEqual([0, 2, 0]);
  expect(r[2]).toEqual(['5S 5H', '6S 6H', 'AS KS']);
  expect(r[3]).toEqual([0, 0, 0]);
});

test('the chance of winning on the TV matches known blackjack odds', async ({ page: p }) => {
  await p.goto(url('index.html'));
  const o = await p.evaluate(() => ({ ends: bjEnds(6, false), t20: bjOdds(['TS', 'KS'], ['6D', 'XX']), t16: bjOdds(['TS', '6S'], ['TD', 'XX']), eleven: bjOdds(['6S', '5S'], ['6D', 'XX']), bust: bjOdds(['TS', '6S', 'KD'], ['TD', 'XX']), known: bjOdds(['TS', '9S'], ['TD', '8C'], true) }));
  expect(o.ends[0]).toBeCloseTo(0.4232, 3); // a dealer showing 6 busts 42% of the time (dealer stands on all 17s)
  expect(o.t20.win).toBeGreaterThan(77); expect(o.t20.win).toBeLessThan(82);
  expect(o.t16.bust).toBe(62); expect(o.t16.win).toBeGreaterThan(18); expect(o.t16.win).toBeLessThan(27);
  expect(o.eleven.bust).toBe(0);
  expect(o.bust.win).toBe(0);
  expect(o.known.win).toBe(100);
});

test('the TV shows the table and a drink order, in plain characters', async ({ page: p }) => {
  await p.setViewportSize({ width: 1280, height: 720 });
  await p.goto(url('index.html'));
  const snap = await p.evaluate(() => { openBJ(); bjOpen(); ['Ann', 'Bob', 'Cat', 'Dan', 'Eve'].forEach((n) => bjSit('here000' + n, n, true)); BJ.T.shoe.push(...Array(12).fill('8D')); BJ.T.seats.forEach((s) => bjBet(s, 25)); bjDeal(); bjPlay(BJ.T.seats[0], 'split'); return tvSnap(); });
  await p.goto(url('tv.html'));
  const send = (d) => p.evaluate((d) => new BroadcastChannel('jimsbar-tv').postMessage(Object.assign(d, { id: 'x' + Math.random(), t: Date.now() })), d);
  await send(snap);
  await expect(p.locator('.pk-r')).toHaveCount(5);
  await expect(p.locator('.pk-r.on .n')).toHaveText('Ann');
  await expect(p.locator('.pk-r.on .pk-w')).toContainText('%');
  await expect(p.locator('.pk-d .bj-c.back')).toHaveCount(1);
  await expect(p.locator('.pk-l .bj-c.back')).toHaveCount(8);
  expect((await p.locator('#tvStage').innerText()).match(/[^\x00-\xff]/)).toBeNull();
  const s = await p.locator('#tvStage').boundingBox(); expect(s.y + s.height).toBeLessThanOrEqual(720);
  await send({ k: 'ev', type: 'drink', name: 'Ann', what: '2 × Pint', note: '' });
  await expect(p.locator('.fxdk')).toContainText('2 x Pint');
});
