// 4.13: "Save dart pictures": two pictures of every camera dart, what it ended up as, and the zip they are sent in.
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { readZip, pictureTruth } = require('../scripts/accuracy.js');

test.beforeEach(async ({ page: p }, info) => { info.pageErrors = []; p.on('pageerror', (e) => info.pageErrors.push(e.message)); });
test.afterEach(async ({}, info) => { expect(info.pageErrors, 'uncaught page errors').toEqual([]); });

async function withCamera(p, on = true) {
  await p.goto(pathToFileURL(path.resolve(__dirname, '..', 'index.html')).href);
  await p.locator('#enterBtn').click();
  await p.locator('#modeSeg button[data-v="x01"]').click();
  await p.locator('#wizNext, #stepNext').click();
  await p.locator('#startGame').click();
  await expect(p.locator('#play')).toBeVisible();
  await p.evaluate(async (on) => {
    window.MediaRecorder = class {
      static isTypeSupported(t) { return t === 'video/mp4'; }
      constructor() { this.state = 'inactive'; this.mimeType = 'video/mp4'; }
      start() { this.state = 'recording'; }
      stop() { this.state = 'inactive'; if (this.ondataavailable) this.ondataavailable({ data: new Blob(['clip']) }); if (this.onstop) this.onstop(); }
    };
    Object.assign(cam, { on: true, stage: 'live', view: 'mini', stream: { getTracks: () => [], getVideoTracks: () => [] }, k: 0, H: [1, 0, 0, 0, 1, 0, 0, 0, 1], Hinv: [1, 0, 0, 0, 1, 0, 0, 0, 1], awaitRemoval: false, auto: true, close: 'never', vcheck: 'off' });
    if (on) document.querySelector('#cfPics').click();
    // a new pair of pictures, as the camera would have them
    window.look = (n = 40) => { HI.f = [{}, {}]; HI.cv = HI.f.map((_, i) => { const c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'); g.fillStyle = i ? '#a00' : '#0a0'; g.fillRect(0, 0, n, n); return c; }); cam.prev = HI.f[1]; return HI.f; };
    // a dart scored by the camera in the middle of a bed
    window.camDart = (n, m) => { const r = { 1: 130, 2: 166, 3: 103 }[m], [x, y] = pol(r, SEG.indexOf(n) * 18), d = mkDart(n, m, x, y, false), [b, a] = look(); d.det = { x, y }; addDart(d); (DP.on && !DP.full ? dpKeep : snapKeep)(d, { x, y, u: .5, v: .5, n: 900 }, b, a); return d; };
    window.change = (i, d, how) => { S.edit = refOf(stripVisit(), i); replaceDart(i, d, how); S.edit = null; };
    window.kept = async () => { await dpSync(); await DP.q; return (await dpTx('readonly', M => M.getAll())).sort((a, b) => a.at - b.at || a.i - b.i); };
    window.sum = async () => (await kept()).map(e => [e.cam, e.final, e.status]);
    await dpCount();
  }, on);
}

test('the switch is off at first, is remembered, and says what it is keeping', async ({ page: p }) => {
  await withCamera(p, false);
  expect(await p.evaluate(async () => { camDart(20, 1); return (await kept()).length; })).toBe(0);
  await p.evaluate(() => { cam.pts = []; openFull('live'); });
  await expect(p.locator('#cfPics')).toHaveText('Save dart pictures: off');
  await expect(p.locator('#dpRow')).toBeHidden();
  await p.locator('#cfPics').click();
  await expect(p.locator('#cfPics')).toHaveText('Save dart pictures: on');
  await expect(p.locator('#dpTxt')).toContainText('put any wrong darts right');
  await expect(p.locator('#dpSend')).toBeDisabled();
  await p.evaluate(async () => { camDart(20, 1); change(1, mkDart(20, 3, 0, 103, false), 'key'); await kept(); });
  await expect(p.locator('#dpTxt')).toHaveText(/^1 dart kept · 1 corrected/);
  await p.reload();
  expect(await p.evaluate(async () => { await dpCount(); return [DP.on, DP.n, DP.fix]; })).toEqual([true, 1, 1]);
});

test('every dart is kept with its two pictures; corrections, a closer look, a phantom and Undo all end up right', async ({ page: p }) => {
  await withCamera(p);
  const r = await p.evaluate(async () => {
    camDart(20, 1); camDart(5, 1); camDart(1, 1);
    change(1, mkDart(20, 3, 0, 103, false), 'key');              // the player puts the second right
    change(2, mkDart(18, 1, 60, 100, false), 'look');            // the camera's own second look is still the camera's score
    const a = await sum();
    change(0, mkDart(19, 1, -40, -120, false), 'key'); fixUndo(); // changed, and the change taken back
    camDart(7, 1); camDart(3, 1); change(1, null, 'ghost');       // a phantom the camera took off itself
    camDart(9, 1); change(1, null, 'key');                        // one the player took out
    camDart(12, 1); undo(); input(mkDart(14, 2), 'key');          // undone, and the right score keyed in
    const all = await kept(), P = await dpTx('readonly', (M, P) => P.getAll());
    return { a, b: all.map(e => [e.cam, e.final, e.status]), then: all.find(e => e.status === 'undone').then, visit: all[0].visit, pics: P.every(q => q.a.size && q.a.type === 'image/jpeg') };
  });
  expect(r.a).toEqual([['20', '20', 'ok'], ['5', 'T20', 'fixed'], ['18', '18', 'ok']]);
  expect(r.b.filter(x => x[2] !== 'hand')).toEqual([['20', '20', 'ok'], ['5', 'T20', 'fixed'], ['18', '18', 'ok'], ['7', '7', 'ok'], ['3', 'none', 'ghost'], ['9', 'none', 'removed'], ['12', 'none', 'undone']]);
  expect(r.then).toBe('D14');
  expect(r.visit).toEqual(['20', 'T20', '18']);
  expect(r.pics).toBe(true);
});

test('a dart keyed in because the camera missed it keeps one picture; an older visit can still be put right', async ({ page: p }) => {
  await withCamera(p);
  const r = await p.evaluate(async () => {
    camDart(20, 1); look(); input(mkDart(5, 1), 'key'); input(mkDart(1, 1), 'key');// the second has no new picture to show
    camDart(7, 1); const t = S.match.leg.turns[0]; S.edit = { t, i: 0 }; replaceDart(0, mkDart(1, 1, 40, 124, false), 'key'); S.edit = null;
    const all = await kept(), P = await dpTx('readonly', (M, P) => P.getAll());
    return { s: all.map(e => [e.cam, e.final, e.status]).sort(), one: P.filter(q => !q.b).length, txt: document.querySelector('#dpTxt').textContent };
  });
  expect(r.s).toEqual([['20', '1', 'fixed'], ['7', '7', 'ok'], [null, '5', 'hand']].sort());
  expect(r.one).toBe(1);
  expect(r.txt).toMatch(/^3 darts kept · 1 corrected · 1 by hand/);
});

test('darts keep their scores when the leg is won and the next one starts', async ({ page: p }) => {
  await withCamera(p);
  expect(await p.evaluate(async () => {
    S.match.players.forEach(x => { x.start = 40; }); camDart(20, 2); const won = !!S.match.pending; await dpSync();
    document.querySelector('#modal .mbtns button:last-child').click(); camDart(5, 1); return [won, await sum()];
  })).toEqual([true, [['D20', 'D20', 'ok'], ['5', '5', 'ok']]]);
});

test('the zip holds the facts and the pictures, with darts corrected earlier, and can be read back', async ({ page: p }, info) => {
  await withCamera(p, false);
  await p.evaluate(async () => {
    await mrTx('readwrite', s => s.clear()); MR.keep = true;
    camDart(16, 1); change(0, mkDart(8, 1, -100, 50, false), 'key');
    for (let i = 0; i < 40 && !(await mrTx('readonly', s => s.count())); i++) await new Promise(r => setTimeout(r, 50));
    await mrCount(); document.querySelector('#cfPics').click(); camDart(20, 1); camDart(19, 1); change(2, mkDart(19, 3, -30, -98, false), 'tap');
    cam.pts = []; openFull('live'); navigator.canShare = () => false; await kept();
  });
  await expect(p.locator('#dpTxt')).toContainText('1 earlier corrected');
  await p.locator('#dpSend').click();
  await expect(p.locator('#mbox')).toContainText('3 darts');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.locator('#dzGo').click()]);
  expect(dl.suggestedFilename()).toMatch(/-dart-pictures-\d{4}-\d\d-\d\d\.zip$/);
  const f = info.outputPath('p.zip'); await dl.saveAs(f);
  const Z = readZip(fs.readFileSync(f)), J = JSON.parse(Z.get('dart-pictures.json').toString());
  expect(J.darts.map(e => [e.cam, e.final, pictureTruth(e)])).toEqual([['16', '8', '8'], ['20', '20', '20'], ['19', 'T19', 'T19']]);
  for (const e of J.darts) for (const n of [e.before, e.after]) expect(Z.get(n).subarray(0, 2).toString('hex')).toBe('ffd8');
  expect(J.cals[J.darts[1].cal].H).toHaveLength(9);
  // once it is sent, the pictures can be cleared
  await p.locator('#dzClear').click();
  await expect(p.locator('#dpTxt')).toContainText('put any wrong darts right');
  expect(await p.evaluate(async () => [(await kept()).length, await mrTx('readonly', s => s.count())])).toEqual([0, 0]);
});

test('a long evening is split into several zips, each complete; when full it stops and says so', async ({ page: p }) => {
  await withCamera(p);
  const r = await p.evaluate(async () => {
    for (let i = 0; i < 6; i++) camDart(20, 1);
    await kept(); DP.part = DP.bytes / 2.5; const Z = await dpPack(); DP.max = 10; camDart(20, 1); await kept();
    const full = DP.full, n = DP.n; camDart(5, 1); await kept(); const names = [];
    for (const z of Z) { const t = new TextDecoder().decode(await z.arrayBuffer()); names.push([z.name.replace(/.*-(\dof\d)/, '$1'), JSON.parse(t.slice(t.indexOf('{'), t.indexOf('\n}') + 2)).darts.length]); }
    return { names, full, n, after: DP.n, txt: document.querySelector('#dpTxt').textContent };
  });
  expect(r.names).toEqual([['1of3.zip', 2], ['2of3.zip', 2], ['3of3.zip', 2]]);
  expect(r).toMatchObject({ full: true, n: 7, after: 7 });
  expect(r.txt).toContain('Full');
});

test('highlights are still filmed while dart pictures are being saved', async ({ page: p }) => {
  await withCamera(p);
  const r = await p.evaluate(async () => {
    HL.list = []; hlTick(); const armed = HL.recs.length;
    for (let i = 0; i < 3; i++) { camDart(20, 3); hlTick(); }
    HL.endAt = 1; hlTick(); await HL.q; const big = HL.list.map(m => m.kind + ' ' + m.score);
    return { armed, big, clip: !!(await hlClip(HL.list[0].id)).raw, pics: (await kept()).length, video: REC.on };
  });
  expect(r).toEqual({ armed: 1, big: ['180 180'], clip: true, pics: 3, video: false });
});

test('the video is called a video clip, and the two are not mixed up', async ({ page: p }) => {
  await withCamera(p, false);
  await p.evaluate(() => { cam.pts = []; openFull('live'); });
  await expect(p.locator('#cfRec')).toHaveText('● Record video clip');
  await p.locator('#cfRec').click();
  await expect(p.locator('#mbox')).toContainText('Video clip');
  await expect(p.locator('#mbox')).toContainText('Save dart pictures');
  await p.locator('#rhNo').click();
  expect(await p.evaluate(() => document.querySelector('#cbRec').textContent)).toBe('● Video');
  // both buttons can be read in full
  expect(await p.evaluate(() => [...document.querySelectorAll('#cfPics, #cfRec')].filter(b => b.scrollWidth > b.clientWidth + 1).map(b => b.textContent))).toEqual([]);
});
