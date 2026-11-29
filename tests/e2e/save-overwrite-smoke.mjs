// PR21 review, task 1: starting a new normal game warns ONLY when it would erase a game in progress.
// Run: npm run build && npm run smoke:save   (serves dist on SMOKE_PORT, default 4195; SHOTS=dir saves the dialog screenshots)
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync } from 'node:fs';
import { createEngine, newMatch, serialize, deserialize, playMatch } from '../../src/engine/index.js';
import { dayKey } from '../../src/daily/calendar.js';
import { launchOptions, previewServer } from './env.mjs';

const readData = (name) => JSON.parse(readFileSync(new URL(`../../src/data/${name}.he.json`, import.meta.url), 'utf8'));
const engine = createEngine({ professions: readData('professions'), cards: readData('cards') });
const fullSave = serialize(newMatch(engine, { mode: 'full', seed: 100, players: [{ professionId: 'engineer' }] }));
const dailySave = serialize(newMatch(engine, { mode: 'family', seed: 101, players: [{ professionId: 'teacher' }], daily: { date: dayKey() } }));
// v0.5.1 (e): games with some turns played, to compare the number in the dialog / home line with the one on the board
const playedN = (n, roundCap) => serialize(playMatch(engine, newMatch(engine, { mode: 'family', seed: 7, ...(roundCap ? { roundCap } : {}), players: [{ professionId: 'teacher' }] }), ['sensible'], n));
const SKIP = { seenIntro: '1', tutorial: JSON.stringify({ storyDone: true, helpOn: false, quizDone: true }) };
const NO_STORY = { seenIntro: '1', tutorial: JSON.stringify({ storyDone: false, helpOn: false, quizDone: true }) }; // the first-game story has not been seen
// a finished one-player normal game (a real win) to open the end screen with: the first seed the sensible bot wins
let wonSave = null;
for (let seed = 1; seed < 60 && !wonSave; seed++) {
  const m = playMatch(engine, newMatch(engine, { mode: 'family', seed, players: [{ professionId: 'teacher' }] }), ['sensible'], 2000);
  if (m.status === 'won') wonSave = serialize(m);
}
assert.ok(wonSave, 'a won game for the end-screen test');
const SHOTS = process.env.SHOTS; if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const server = await previewServer({ url: process.env.SMOKE_URL || '', port: Number(process.env.SMOKE_PORT || 4195) });
const browser = await chromium.launch(launchOptions());
const ls = (page, k) => page.evaluate((key) => localStorage.getItem(`passivo.${key}`), k);
async function open(storage, { w = 390, h = 844, touch = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, locale: 'he-IL', ...(touch ? { hasTouch: true } : {}) });
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript((s) => { if (!sessionStorage.__seeded) { sessionStorage.__seeded = '1'; for (const [k, v] of Object.entries(s)) localStorage.setItem(`passivo.${k}`, v); } }, { ...SKIP, ...storage });
  await page.goto(server.url); await page.waitForSelector('[data-screen="start"]');
  page.errors = errors;
  return { ctx, page };
}
/** Home -> choose the family mode -> Start -> players -> pick the teacher -> "go": the moment a new game would be written. */
async function startFamilyTeacher(page) {
  await page.locator('.mode-card[data-mode="family"]').click();
  await page.locator('[data-action="start"]').click();
  await page.locator('[data-action="players-next"]').click();
  await page.waitForSelector('[data-screen="pick"]');
  await page.locator('[data-prof="teacher"]').click();
  await page.locator('[data-action="go"]').click();
}
const dialog = (page) => page.locator('.overwrite-sheet');

try {
  // (a) a full-mode game in progress + a new family game -> the dialog, in Hebrew, naming what is erased
  let { ctx, page } = await open({ save: fullSave, mode: 'full' });
  await startFamilyTeacher(page);
  await dialog(page).waitFor();
  const text = await dialog(page).innerText();
  assert.match(text, /תמחק/, 'the dialog says the saved game will be erased');
  assert.ok(text.includes('מלא') && text.includes('מהנדס'), 'it names the saved game (mode and profession)');
  await page.waitForSelector('[data-action="overwrite-keep"]:not([disabled])'); // the buttons are inert for a moment after the sheet appears
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('data-action')), 'overwrite-keep', 'the safe choice (keep) has the focus');
  assert.ok(text.includes('מצב מלא'), 'the mode reads "מצב מלא", not a bare "מלא"');
  assert.equal(await page.locator('[data-action="overwrite-keep"]').evaluate((e) => e.classList.contains('btn-primary')), true, 'keep is the primary button');
  assert.equal(await page.locator('[data-action="overwrite-confirm"]').evaluate((e) => e.classList.contains('btn-secondary')), true, 'erasing is the secondary button');
  const ys = await page.evaluate(() => ['overwrite-confirm', 'overwrite-keep'].map((a) => document.querySelector(`[data-action="${a}"]`).getBoundingClientRect().top));
  assert.ok(ys[0] < ys[1], 'the destructive button is ABOVE the safe one (the safe one sits where the previous screen\'s CTA was)');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'no sideways scroll');
  if (SHOTS) { await page.waitForSelector('[data-action="overwrite-keep"]:not([disabled])'); await page.waitForTimeout(300); await page.screenshot({ path: `${SHOTS}/save-dialog-390x844.png` }); }
  console.log('PASS (a) destructive replacement shows the dialog');

  // (b) keep: the save is byte-identical, we are back on the pick, resume still works
  await page.locator('[data-action="overwrite-keep"]').click();
  await page.waitForSelector('.overwrite-sheet', { state: 'detached' });
  assert.equal(await ls(page, 'save'), fullSave, 'cancel keeps the saved game byte for byte');
  await page.waitForSelector('[data-screen="pick"]');
  console.log('PASS (b) cancel keeps the data');

  // (b2) Escape (dismiss) = keep, and the first-game story flag is never marked by a cancelled start
  await page.locator('[data-prof="teacher"]').click();
  await page.locator('[data-action="go"]').click();
  await dialog(page).waitFor();
  await page.keyboard.press('Escape');
  await page.waitForSelector('.overwrite-sheet', { state: 'detached' });
  assert.equal(await ls(page, 'save'), fullSave, 'dismissing the dialog keeps the save');
  console.log('PASS (b2) dismiss = keep');

  // (c) confirm: the save is replaced by the new family game
  await page.locator('[data-prof="teacher"]').click();
  await page.locator('[data-action="go"]').click();
  await dialog(page).waitFor();
  await page.locator('[data-action="overwrite-confirm"]').click();
  await page.waitForSelector('[data-screen="board"]');
  const now = deserialize(await ls(page, 'save'));
  assert.equal(now.mode, 'family'); assert.equal(now.players[0].state.profession.id, 'teacher');
  assert.notEqual(await ls(page, 'save'), fullSave);
  console.log('PASS (c) confirm overwrites');
  assert.deepEqual(page.errors, []); await ctx.close();

  // (d) plain resume of the saved game: no dialog
  ({ ctx, page } = await open({ save: fullSave, mode: 'full' }));
  await page.locator('[data-action="resume"]').click();
  await page.waitForSelector('[data-screen="board"]');
  assert.equal(await dialog(page).count(), 0, 'resume never asks');
  assert.equal(await ls(page, 'save'), fullSave);
  console.log('PASS (d) plain resume shows nothing'); await ctx.close();

  // (e) only an independent daily save exists: a normal start shows nothing and leaves the daily save alone
  ({ ctx, page } = await open({ dailySave }));
  await startFamilyTeacher(page);
  await page.waitForSelector('[data-screen="board"]');
  assert.equal(await dialog(page).count(), 0, 'a daily save is a separate slot: no warning');
  assert.equal(await ls(page, 'dailySave'), dailySave, 'the daily save is untouched');
  console.log('PASS (e) independent daily save: no dialog'); await ctx.close();

  // (f) no save at all: no dialog
  ({ ctx, page } = await open({}));
  await startFamilyTeacher(page);
  await page.waitForSelector('[data-screen="board"]');
  assert.equal(await dialog(page).count(), 0);
  console.log('PASS (f) no save: no dialog'); await ctx.close();

  // (k) P1 data loss: a second tap on the profession sheet's "go" button 60-800 ms after the first must NEVER confirm the erase (touch, 390x844)
  for (const gap of [60, 200, 400, 800]) {
    ({ ctx, page } = await open({ save: fullSave, mode: 'full' }, { touch: true }));
    await page.locator('.mode-card[data-mode="family"]').click(); await page.locator('[data-action="start"]').click(); await page.locator('[data-action="players-next"]').click();
    await page.waitForSelector('[data-screen="pick"]'); await page.locator('[data-prof="teacher"]').click(); await page.waitForTimeout(600);
    const box = await page.locator('[data-action="go"]').boundingBox(); const x = box.x + box.width / 2; const y = box.y + box.height / 2;
    await page.touchscreen.tap(x, y); await page.waitForTimeout(gap); await page.touchscreen.tap(x, y); await page.waitForTimeout(1500);
    assert.equal(await ls(page, 'save'), fullSave, `a double tap with a ${gap} ms gap never erases the save`);
    assert.equal(await page.locator('[data-screen="board"]').count(), 0, `no new game started after a ${gap} ms double tap`);
    assert.deepEqual(page.errors, []); await ctx.close();
  }
  // and a deliberate tap after the delay still works
  ({ ctx, page } = await open({ save: fullSave, mode: 'full' }, { touch: true }));
  await startFamilyTeacher(page); await dialog(page).waitFor();
  await page.waitForSelector('[data-action="overwrite-confirm"]:not([disabled])');
  const cb = await page.locator('[data-action="overwrite-confirm"]').boundingBox();
  await page.touchscreen.tap(cb.x + cb.width / 2, cb.y + cb.height / 2);
  await page.waitForSelector('[data-screen="board"]');
  assert.equal(deserialize(await ls(page, 'save')).mode, 'family', 'a deliberate tap after the delay confirms');
  console.log('PASS (k) double tap 60/200/400/800 ms never erases; a deliberate tap works'); await ctx.close();

  // (l) the system Back button dismisses the sheet as keep
  ({ ctx, page } = await open({ save: fullSave, mode: 'full' }));
  await startFamilyTeacher(page); await dialog(page).waitFor();
  await page.evaluate(() => history.back());
  await page.waitForSelector('.overwrite-sheet', { state: 'detached' });
  assert.equal(await ls(page, 'save'), fullSave, 'Back keeps the saved game');
  console.log('PASS (l) Back = keep'); await ctx.close();

  // (m) a save from a NEWER app version cannot be read but is still a game in progress: ask (generic line); keep leaves it byte for byte
  const newer = JSON.stringify({ schemaVersion: 999, kind: 'match', players: [{ id: 'p1' }], mode: 'family' });
  ({ ctx, page } = await open({ save: newer }));
  await startFamilyTeacher(page); await dialog(page).waitFor();
  assert.ok((await dialog(page).innerText()).includes('גרסה חדשה'), 'a generic "newer version" details line');
  await page.locator('[data-action="overwrite-keep"]').click();
  assert.equal(await ls(page, 'save'), newer, 'keep leaves the unreadable newer save untouched');
  await page.locator('[data-prof="teacher"]').click(); await page.locator('[data-action="go"]').click(); await dialog(page).waitFor();
  await page.locator('[data-action="overwrite-confirm"]').click();
  await page.waitForSelector('[data-screen="board"]'); assert.notEqual(await ls(page, 'save'), newer);
  console.log('PASS (m) newer-schema save asks'); await ctx.close();


  // (n) v0.5.1: the exact Hebrew of the dialog, and the turn in the details is the number the board shows
  ({ ctx, page } = await open({ save: fullSave, mode: 'full' }));
  await startFamilyTeacher(page); await dialog(page).waitFor();
  assert.equal(await dialog(page).locator('.dialog-title').innerText(), 'להחליף את המשחק השמור?');
  assert.ok((await dialog(page).locator('.dialog-text').innerText()).includes('התחלת משחק חדש תמחק אותו. אי אפשר לשחזר משחק שנמחק.'), 'the sentence about erasing');
  assert.equal((await page.locator('[data-action="overwrite-confirm"]').innerText()).trim(), 'למחוק ולהתחיל משחק חדש');
  assert.equal((await page.locator('[data-action="overwrite-keep"]').innerText()).trim(), 'להשאיר את המשחק השמור');
  console.log('PASS (n) exact dialog strings'); await ctx.close();
  for (const [label, n, cap, want] of [['short game, one turn played (the board is on round 2)', 1, 12, 'סיבוב 2 מתוך 12'], ['standard game, three turns played', 3, null, 'תור 3']]) {
    const sv = playedN(n, cap);
    ({ ctx, page } = await open({ save: sv }));
    const resumeText = await page.locator('[data-action="resume"]').innerText();
    assert.ok(resumeText.includes(want), `${label}: the home resume line says "${want}" (${resumeText})`);
    await startFamilyTeacher(page); await dialog(page).waitFor();
    assert.ok((await dialog(page).innerText()).includes(want), `${label}: the dialog says "${want}"`);
    await page.locator('[data-action="overwrite-keep"]').click();
    await page.waitForSelector('.overwrite-sheet', { state: 'detached' });
    await page.goto(server.url); await page.waitForSelector('[data-screen="start"]');
    await page.locator('[data-action="resume"]').click(); await page.waitForSelector('[data-screen="board"]');
    const hud = (await page.locator('.hud-turn').innerText()).replace(/^[\s·]+/, '').trim();
    assert.equal(hud, want, `${label}: the board HUD says the same (${hud})`);
    assert.deepEqual(page.errors, []); await ctx.close();
  }
  console.log('PASS (n2) save details and board agree on the turn number');

  // (g) cancelling must not mark the first-game story as done (the story would run before the new game; a cancelled start never reaches it)
  ({ ctx, page } = await open({ save: fullSave, mode: 'full', ...NO_STORY }));
  await startFamilyTeacher(page); await dialog(page).waitFor();
  await page.locator('[data-action="overwrite-keep"]').click();
  await page.waitForSelector('[data-screen="pick"]');
  assert.equal(JSON.parse(await ls(page, 'tutorial')).storyDone, false, 'cancel leaves the story flag untouched');
  assert.equal(await ls(page, 'save'), fullSave);
  console.log('PASS (g) cancel does not mark the story as seen'); await ctx.close();

  // (h) a double tap on confirm acts once: one new game, no errors
  ({ ctx, page } = await open({ save: fullSave, mode: 'full' }));
  await startFamilyTeacher(page); await dialog(page).waitFor();
  await page.waitForSelector('[data-action="overwrite-confirm"]:not([disabled])'); // the buttons arm after a moment
  await page.locator('[data-action="overwrite-confirm"]').dblclick({ force: true });
  await page.waitForSelector('[data-screen="board"]');
  assert.equal(deserialize(await ls(page, 'save')).mode, 'family');
  assert.deepEqual(page.errors, []);
  console.log('PASS (h) double tap on confirm acts once'); await ctx.close();

  // (i) a malformed normal save is not a game in progress: no dialog, no crash
  for (const bad of ['{not json', JSON.stringify({ schemaVersion: 1 }), JSON.stringify({ schemaVersion: 999, players: [] })]) {
    ({ ctx, page } = await open({ save: bad }));
    await startFamilyTeacher(page); await page.waitForSelector('[data-screen="board"]');
    assert.equal(await dialog(page).count(), 0, `a malformed save never asks (${bad.slice(0, 20)})`);
    assert.deepEqual(page.errors, []); await ctx.close();
  }
  console.log('PASS (i) malformed or old saves: no dialog, no crash');

  // (j) end screen "play again": the finished game's slot is empty, so no dialog; if a game in progress appeared meanwhile (another tab) it asks
  ({ ctx, page } = await open({ save: wonSave }));
  await page.locator('[data-action="resume"]').click();
  await page.waitForSelector('[data-screen="win"]');
  assert.equal(await ls(page, 'save'), null, 'the end screen cleared the finished game from the normal slot');
  await page.locator('[data-action="again"]').first().click();
  await page.waitForSelector('[data-screen="board"]');
  assert.equal(await dialog(page).count(), 0, 'play again with an empty normal slot never asks');
  await ctx.close();
  ({ ctx, page } = await open({ save: wonSave }));
  await page.locator('[data-action="resume"]').click();
  await page.waitForSelector('[data-screen="win"]');
  await page.evaluate((j) => localStorage.setItem('passivo.save', j), fullSave); // a game in progress written elsewhere
  await page.locator('[data-action="again"]').first().click();
  await dialog(page).waitFor();
  await page.locator('[data-action="overwrite-keep"]').click();
  assert.equal(await ls(page, 'save'), fullSave, 'cancel on the end screen keeps the other game');
  assert.equal(await page.locator('[data-screen="win"]').count() > 0, true, 'and stays on the end screen');
  console.log('PASS (j) play again: empty slot silent, a foreign game in progress asks'); await ctx.close();

  // desktop screenshot of the dialog
  if (SHOTS) {
    ({ ctx, page } = await open({ save: fullSave, mode: 'full' }, { w: 1280, h: 800 }));
    await startFamilyTeacher(page); await dialog(page).waitFor(); await page.waitForSelector('[data-action="overwrite-keep"]:not([disabled])'); await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOTS}/save-dialog-1280x800.png` }); await ctx.close();
  }
  console.log('SAVE OVERWRITE SMOKE PASSED');
} finally { await browser.close(); server.stop(); }
