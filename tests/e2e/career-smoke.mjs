// 0.5.0 career smoke: the promotion card in a real game (upgrade -> the lifestyle expense), the first finished game without a profile
// (the quiet "create a profile" prompt, then the career block credits that game), a rank-up from a seeded near-threshold profile (the
// dialog, the unlocked start rank, a game at that rank), seniority by moving the clock (the warning chip, the reset, the drop, a junior
// profile that only waits), the profile / picker / edit screens, and 360x800 + 320x568 layout with axe.
// Run: npm run build && node tests/e2e/career-smoke.mjs   (AXE_PATH=path/to/axe.min.js adds the accessibility checks)
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { weekNumber, addDays } from '../../src/daily/calendar.js';
import { createEngine, newMatch, playMatch, serialize } from '../../src/engine/index.js';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('/opt/node-tools/node_modules/playwright')); }

const PORT = Number(process.env.SMOKE_PORT || 4185);
const URL_BASE = process.env.SMOKE_URL || `http://localhost:${PORT}/`;
const OUT = process.env.SMOKE_OUT || new URL('../../test-results/career/', import.meta.url).pathname;
const AXE = process.env.AXE_PATH && existsSync(process.env.AXE_PATH) ? readFileSync(process.env.AXE_PATH, 'utf8') : null;
const exe = process.env.CHROMIUM_PATH || ['/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium/chrome-linux/chrome'].find(existsSync);
mkdirSync(OUT, { recursive: true });

let server;
async function startServer() {
  if (process.env.SMOKE_URL) return;
  server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(URL_BASE); if (r.ok) return; } catch { /* wait */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('preview server did not start');
}

const failures = [];
const check = (cond, msg) => { if (!cond) { failures.push(msg); console.error(`FAIL: ${msg}`); } else console.log(`ok: ${msg}`); };
async function noHScroll(page, label) {
  const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  check(r.sw <= r.cw, `no horizontal scroll on ${label} (${r.sw}/${r.cw})`);
}
async function tapTargets(page, label) {
  const small = await page.evaluate(() => [...document.querySelectorAll('button, [role="button"], a[href], label.age-chip, label.rank-chip, label.cr-fox-cell')]
    .filter((el) => el.offsetParent !== null || getComputedStyle(el).position === 'fixed')
    .filter((el) => !el.closest('.ch-chip'))
    .map((el) => { const r = el.getBoundingClientRect(); return { cls: String(el.className), w: Math.round(r.width), h: Math.round(r.height), vis: r.width > 0 && r.height > 0 }; })
    .filter((x) => x.vis && (x.w < 47.5 || x.h < 47.5)));
  check(small.length === 0, `touch targets >= 48px on ${label}${small.length ? ` (too small: ${JSON.stringify(small.slice(0, 3))})` : ''}`);
}
async function axe(page, label) {
  if (!AXE) return;
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getComputedTiming().iterations === Infinity), null, { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(150);
  await page.evaluate(AXE);
  const res = await page.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'] })).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`));
  check(res.length === 0, `axe: 0 violations on ${label}${res.length ? ` ${JSON.stringify(res)}` : ''}`);
}
async function layout(page, tag) {
  await page.waitForTimeout(350);
  await noHScroll(page, tag);
  await tapTargets(page, tag);
  await page.screenshot({ path: `${OUT}/${tag.replace(/[^\w-]+/g, '_')}.png` });
}

// ---- the clock: Wednesday 2026-11-11, and weeks away from it ----
const WED = '2026-11-11';
const W = weekNumber(WED);
const nowOf = (key) => `${key}T10:00:00+02:00`;
const dayKeyOf = (offsetDays) => addDays(WED, offsetDays);

const profile = (extra = {}) => ({
  id: 'p1', name: 'נועה', age: '14plus', fox: 'teacher', since: '2026-10-01', games: 3,
  ranks: { teacher: { rank: 2, xp: 50 }, nurse: { rank: 1, xp: 20 } }, peak: { teacher: 2, nurse: 1 },
  lastPlayWeek: W, settledWeek: W - 1, missed: 0, lastPlayDate: WED, lastGame: null, achievements: {},
  counters: { badPasses: 0, challengeStreak: 0, wins: 1, wonProfessions: ['teacher'] }, ...extra,
});
const career = (...profiles) => ({ v: 1, active: profiles[0]?.id ?? null, profiles });

const SKIP_STORY = { seenIntro: '1', tutorial: { storyDone: true, helpOn: false, quizDone: true } };
const newCtx = (browser, { w = 360, h = 800 } = {}) => browser.newContext({
  viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'he-IL', timezoneId: 'Asia/Jerusalem',
  reducedMotion: 'reduce', permissions: ['clipboard-read', 'clipboard-write'],
});
/** Opens the app at `at` (a date key) with the given storage. */
async function open(ctx, { at = WED, storage = {}, path = '', waitFor = '[data-screen]' } = {}) {
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date(nowOf(at)));
  await page.addInitScript((s) => {
    if (!sessionStorage.getItem('__seeded')) {
      sessionStorage.setItem('__seeded', '1');
      for (const [k, v] of Object.entries(s)) localStorage.setItem(`passivo.${k}`, typeof v === 'string' ? v : JSON.stringify(v));
    }
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
  }, { ...SKIP_STORY, ...storage });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.errors = errors;
  await page.goto(`${URL_BASE}${path}`);
  await page.waitForSelector(waitFor);
  await page.waitForTimeout(450);
  return page;
}
const ls = (page, key) => page.evaluate((k) => localStorage.getItem(`passivo.${k}`), key);
const stored = async (page, key) => JSON.parse((await ls(page, key)) ?? 'null');
const screenOf = (page) => page.evaluate(() => document.querySelector('section[data-screen]')?.dataset.screen ?? null);

/** One UI action of a sensible player; the promotion card is answered with `promo` ('promotion-keep' or 'promotion-upgrade'), and only once the harness says `go`. */
function decide({ policy, promo, go }) {
  const q = (s, r = document) => r.querySelector(s);
  for (const s of ['win', 'over', 'start']) if (q(`section[data-screen="${s}"]`)) return { done: s };
  const layers = [...document.querySelectorAll('#modal-root .layer')].filter((l) => !l.hasAttribute('data-closing'));
  const top = layers[layers.length - 1];
  const board = q('.screen-board');
  const cash = Number(board?.dataset.cash || 0);
  const expenses = Number(board?.dataset.expenses || 0);
  const L = '#modal-root .layer:last-child';
  if (top) {
    const btn = (a) => q(`[data-action="${a}"]:not([disabled])`, top);
    if (q('.summary-card', top)) return { click: `${L} [data-action="summary-ok"]` };
    const card = q('.card', top);
    if (card) {
      const kind = card.dataset.card;
      // keyed by the card's identity (data-promotion), never by a bare action name
      if (card.dataset.promotion) return go ? { click: `${L} [data-promotion] [data-action="${promo}"]`, promotion: true } : { hold: true, promotion: true };
      if (kind === 'opportunity' && card.dataset.kind === 'choice' && btn('choose-a')) return { click: `${L} [data-action="choose-a"]` };
      if (kind === 'opportunity' && card.dataset.guess === 'ask') return { click: `${L} [data-action="guess-skip"]` };
      if (kind === 'opportunity') {
        const good = card.dataset.kind !== 'stock' && Number(card.dataset.payback) <= 130 && cash - Number(card.dataset.cost) >= expenses * 0.5;
        return { click: `${L} [data-action="${card.dataset.afford === 'true' && good && btn('buy') ? 'buy' : 'pass'}"]` };
      }
      if (kind === 'expense') for (const a of ['pay', 'loan', 'sell']) if (btn(a)) return { click: `${L} [data-action="${a}"]` };
      if (kind === 'charity') return { click: `${L} [data-action="skip"]` };
      if (kind === 'market' && btn('accept') && policy === 'buyer') return { click: `${L} [data-action="accept"]` };
      if (q('.btn-option:not([disabled])', top)) return { clickEl: true };
      if (btn('ok')) return { click: `${L} [data-action="ok"]` };
      if (btn('decline')) return { click: `${L} [data-action="decline"]` };
      if (q('.audit-opt:not([disabled])', top)) return { click: `${L} .audit-opt` };
    }
    if (btn('take')) return { click: `${L} [data-action="take"]` };
    if (q('.sell-row [data-action="sell"]', top)) return { click: `${L} .sell-row [data-action="sell"]` };
    if (btn('cancel')) return { click: `${L} [data-action="cancel"]` };
    return { wait: true };
  }
  if (q('[data-action="roll"]:not([disabled])')) return { click: '[data-action="roll"]' };
  return { wait: true };
}
/**
 * decide() and the click in ONE page task: the card that was judged is the card that is clicked (no gap in which a card can close and the
 * promotion open), and no click is forced (a disabled button simply does nothing and the loop looks again).
 */
const STEP = `(arg) => {
  const decide = ${decide.toString()};
  const d = decide(arg);
  if (d.click) { const el = document.querySelector(d.click); d.clicked = !!el && !el.disabled; if (d.clicked) el.click(); }
  else if (d.clickEl) {
    const layers = [...document.querySelectorAll('#modal-root .layer')].filter((l) => !l.hasAttribute('data-closing'));
    const els = [...(layers[layers.length - 1]?.querySelectorAll('.btn-option:not([disabled])') ?? [])];
    d.clicked = els.length > 0; if (d.clicked) els[els.length - 1].click();
  }
  return d;
}`;
const STEP_FN = new Function(`return ${STEP}`)(); // a real function, so page.evaluate calls it with the argument
/**
 * The text of every promotion sentence a player can read: the card before the choice and the log / fox lines after it. A node that was
 * moved between sentences left an amount missing (QA 0.5.0 P1-2); the amounts must be in every sentence, in family, full and junior.
 */
function scanPromotionText(label, card, snippets) {
  const money = /₪\s?[\d,]+|\d[\d,]*\s?מטבע/g;
  check((card.match(money) || []).length >= 6, `${label}: the promotion card shows its amounts in every sentence (${(card.match(money) || []).length} found)`);
  const empty = (t) => /(עוד|ב-|של|נשארים|נשאר|יוצאים) {2,}\S/.test(t) || /ב- *[,.]/.test(t) || /(?:של|עוד|ב-) *$/.test(t);
  check(!empty(card), `${label}: no empty slot in the card text (${JSON.stringify(card.match(/.{14} {2,}.{10}/)?.[0] ?? '')})`);
  // the log chip can be replaced within the same task that wrote it, so the log line or the fox line may be the one caught: one of them must be
  check(snippets.length >= 1 && snippets.some((x) => /\d/.test(x)), `${label}: a sentence after the choice carries its amounts (${JSON.stringify(snippets[0] ?? null)})`);
  check(snippets.every((x) => !empty(x)), `${label}: no empty slot in the log and fox text (${snippets.length} sentences)`);
  check(!/אביזר/.test(card + snippets.join(' ')), `${label}: no accessory is promised`);
}
async function playToEnd(page, { policy = 'buyer', promo = 'promotion-keep', budgetMs = Number(process.env.SMOKE_GAME_MS || 300000), stopAfterPromotion = false } = {}) {
  const deadline = Date.now() + budgetMs;
  const seen = { promotion: 0, lifestyle: false, rolls: 0, cardText: '', snippets: [] };
  let go = false;
  while (Date.now() < deadline) {
    const d = await page.evaluate(STEP_FN, { policy, promo, go });
    if (d.done) return { done: d.done, ...seen };
    if (d.hold) {
      // the promotion card is open: read it, watch the page for the sentences that follow, then answer it (the next step clicks)
      for (let i = 0; i < 20 && !/₪|מטבע/.test(seen.cardText); i++) {
        seen.cardText = await page.evaluate(() => document.querySelector('#modal-root .layer:last-child [data-promotion]')?.innerText ?? '');
        if (!/₪|מטבע/.test(seen.cardText)) await page.waitForTimeout(100);
      }
      await layout(page, `promotion-card-${page.viewportSize().width}x${page.viewportSize().height}`);
      await page.evaluate(() => {
        window.__promoText = [];
        const grab = () => {
          const t = document.body.textContent;
          for (const m of t.matchAll(/(קידום בעבודה:.{0,110}|המשכורת עלתה, ורמת.{0,150}|המשכורת עלתה, וההוצאות.{0,150}|שדרגתם.{0,200}|מעכשיו יוצאים.{0,150}|עכשיו נשארים.{0,120})/g)) { if (!window.__promoText.some((x) => x.startsWith(m[0].slice(0, 30)))) window.__promoText.push(m[0]); }
        };
        new MutationObserver(grab).observe(document.body, { subtree: true, childList: true, characterData: true });
      });
      go = true;
      continue;
    }
    if (d.promotion && d.clicked) {
      seen.promotion += 1;
      go = false;
      await page.waitForTimeout(700);
      if (seen.promotion === 1) seen.snippets = await page.evaluate(() => window.__promoText ?? []);
      if (stopAfterPromotion) return { done: 'promotion', ...seen };
      const save = await stored(page, 'save');
      const st = save?.players?.[0]?.state;
      seen.status = JSON.stringify({ promo: st?.promotion?.status, exp: st?.profession?.expenses?.map((e) => e.id).slice(-2) });
      if (promo === 'promotion-upgrade') seen.lifestyle = !!st?.profession?.expenses?.some((e) => e.id === 'lifestyle') && st?.promotion?.status === 'upgraded';
      else seen.kept = st?.promotion?.status === 'kept';
    }
    if (d.click === '[data-action="roll"]' && d.clicked) seen.rolls += 1;
    await page.waitForTimeout(d.clicked ? 15 : 40);
  }
  return { done: 'timeout', ...seen };
}
/** From home: start -> players -> pick `prof` -> (sheet) go. Returns after the board is up. */
async function startGame(page, { prof = 'teacher', rank = null, mode = 'family', age = null } = {}) {
  await page.locator(`.mode-card[data-mode="${mode}"]`).click();
  await page.locator('[data-action="start"]').click();
  await page.waitForSelector('[data-screen="players"]');
  if (age) await page.locator(`input[data-age="${age}"]`).check({ force: true });
  await page.locator('[data-action="players-next"]').click();
  await page.waitForSelector('[data-screen="pick"]');
  await page.locator(`.prof-card[data-prof="${prof}"]`).click();
  await page.waitForSelector('.pick-sheet');
  if (rank !== null) await page.locator(`.rank-chip input[data-rank="${rank}"]`).check({ force: true });
  await page.waitForTimeout(250);
  await page.locator('[data-action="go"]').click();
  await page.waitForSelector('section[data-screen="board"]');
}

async function main() {
  await startServer();
  const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox'] });

  // ================= A. no profile: the promotion in a real game, the prompt, creating the profile credits the game =================
  const ctxA = await newCtx(browser);
  const A = await open(ctxA, { path: '?seed=777', waitFor: '[data-screen="start"]' });
  const raw = (t) => /\b(career|profile|achievement|promotion|challenge)\.[a-zA-Z]+/.test(t);
  // v0.5.1: before a profile exists home shows a quiet "קריירה" entry (state none); it opens the intro sheet, whose button creates the profile
  check(await A.locator('.career-chip').count() === 1 && await A.locator('.career-chip').getAttribute('data-career-state') === 'none', 'no profile: the home shows the career entry (state none)');
  check((await A.locator('.career-chip-label').innerText()).trim() === 'קריירה' && !raw(await A.locator('.career-chip').innerText()), 'the career entry says "קריירה" and no raw key');
  {
    const eb = await A.locator('.career-chip').boundingBox();
    check(eb.width >= 47.5 && eb.height >= 47.5, `the career entry is a 48px target (${Math.round(eb.width)}x${Math.round(eb.height)})`);
    await axe(A, 'home with the career entry');
    await A.locator('.career-chip').click();
    await A.waitForSelector('[data-sheet="career-intro"]');
    const introText = await A.locator('[data-sheet="career-intro"]').innerText();
    check(!raw(introText) && /דרגה/.test(introText) && !/איבד|הפסד|ירד|התאפס/.test(introText), 'the intro sheet explains the ladder, no raw key and no loss word');
    await layout(A, 'career-intro-360x800');
    await axe(A, 'career intro sheet');
    await A.keyboard.press('Escape');
    await A.waitForTimeout(400);
    check(await A.locator('[data-sheet="career-intro"]').count() === 0 && await screenOf(A) === 'start', 'closing the intro sheet changes nothing');
    check((await stored(A, 'career'))?.profiles?.length ? false : true, 'no profile was created by looking at the intro');
  }
  await layout(A, 'home-no-profile-360x800');
  await startGame(A);
  const endA = await playToEnd(A, { promo: 'promotion-upgrade' });
  check(endA.done === 'win' || endA.done === 'over', `game A ended (${endA.done}, ${endA.rolls} rolls)${A.errors.length ? ` errors ${JSON.stringify(A.errors.slice(0, 3))}` : ""}`);
  check(endA.promotion === 1, `the promotion card was offered exactly once (${endA.promotion})`);
  check(endA.lifestyle, `upgrade: the lifestyle expense is in the game and the promotion record says upgraded (${endA.status})`);
  await A.waitForSelector('[data-career-prompt]', { timeout: 8000 });
  check(await A.locator('[data-action="cr-create"]').count() === 1, 'the end screen offers "create a profile" (a quiet text button)');
  const actionsInside = await A.evaluate(() => [...document.querySelectorAll('.end-actions .btn')].every((b) => { const r = b.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight + 0.5; }));
  check(actionsInside, 'the end screen buttons stay inside the 360x800 viewport with the prompt');
  await layout(A, `end-prompt-${endA.done}-360x800`);
  await A.locator('[data-action="cr-create"]').click();
  await A.waitForSelector('[data-sheet="profile-edit"]');
  check(await A.locator('[data-action="cr-save"]').isDisabled(), 'the age band is required: "save" is disabled until one is chosen');
  await A.locator('[data-cr-name]').fill('נועה');
  await A.locator('[data-age="14plus"]').check({ force: true });
  await A.locator('[data-fox="nurse"]').check({ force: true });
  await layout(A, 'profile-create-sheet-360x800');
  await axe(A, 'profile create sheet');
  await A.locator('[data-action="cr-save"]').click();
  await A.waitForSelector('[data-career-end]');
  const careerA = await stored(A, 'career');
  check(careerA?.profiles?.length === 1 && careerA.profiles[0].age === '14plus' && careerA.profiles[0].fox === 'nurse', 'the profile is stored with its age and fox');
  check(careerA.profiles[0].games === 1 && Object.values(careerA.profiles[0].ranks).some((r) => r.xp > 0 || r.rank > 0), 'the first game was credited to the new profile (XP in teacher)');
  const blockText = await A.locator('[data-career-end]').innerText();
  check(/ניסיון/.test(blockText), `the career block shows the XP gain (${blockText.replace(/\n/g, ' | ').slice(0, 80)})`);
  await layout(A, `end-career-block-${endA.done}-360x800`);
  await axe(A, 'end screen with the career block');
  // the rank-up dialog (a great first game can raise a rank): one dialog, closed with its button
  await A.waitForTimeout(2500);
  if (await A.locator('[data-rankup]').count()) { await layout(A, 'rank-up-first-game-360x800'); await A.locator('[data-action="cr-rankup-ok"]').click(); await A.waitForTimeout(300); }
  check(await A.locator('[data-rankup]').count() === 0, 'the rank-up dialog is one dialog and closes');
  // home now has the chip
  await A.locator('[data-action="menu"]').click();
  await A.waitForSelector('[data-screen="start"]');
  check(await A.locator('.career-chip').count() === 1, 'home shows the career chip after the profile exists');
  check(await A.locator('.career-chip').getAttribute('data-career-state') === 'kept', 'the chip says the week is kept (a game was finished)');
  await layout(A, 'home-chip-kept-360x800');
  await axe(A, 'home with the career chip');
  // the profile screen
  await A.locator('[data-action="profile"]').click();
  await A.waitForSelector('[data-screen="career-profile"]');
  check(await A.locator('.cr-rank').count() === 8, 'the profile lists a ranks row for each of the 8 professions');
  check(await A.locator('[data-ach-grid] .cr-medal').count() >= 14, 'the achievements grid is shown');
  check(await A.locator('[data-ach="first-freedom"]').getAttribute('data-earned') === (endA.done === 'win' ? 'true' : 'false'), `"first freedom" is earned exactly when the game was won (${endA.done})`);
  await layout(A, 'profile-360x800');
  await axe(A, 'profile screen');
  await A.locator('[data-ach="first-freedom"]').click();
  await A.waitForSelector('[data-sheet="achievement"]');
  await layout(A, 'achievement-sheet-360x800');
  await A.keyboard.press('Escape');
  // edit: age down to "up to 10" -> the chip turns to the name only; then delete
  await A.locator('[data-action="cr-edit"]').click();
  await A.waitForSelector('[data-sheet="profile-edit"]');
  await A.locator('[data-age="upTo10"]').check({ force: true });
  await A.locator('[data-action="cr-save"]').click();
  await A.waitForSelector('[data-screen="career-profile"]');
  check((await stored(A, 'career')).profiles[0].age === 'upTo10', 'the age can be edited freely');
  check(await A.locator('[data-sen="waiting"]').count() === 1, 'a protected profile sees the "career waits" card, no rule, no days');
  await layout(A, 'profile-junior-360x800');
  await A.locator('[data-action="cr-edit"]').click();
  await A.waitForSelector('[data-sheet="profile-edit"]');
  await A.locator('[data-action="cr-delete"]').click();
  await A.waitForSelector('[data-action="cr-delete-confirm"]');
  await A.locator('[data-action="cr-delete-confirm"]').click();
  await A.waitForSelector('[data-screen="start"]');
  check((await stored(A, 'career')).profiles.length === 0 && await A.locator('.career-chip').getAttribute('data-career-state') === 'none', 'deleting the profile removes it and the chip');
  check(A.errors.length === 0, `no page errors on A${A.errors.length ? ` ${JSON.stringify(A.errors.slice(0, 3))}` : ''}`);
  await ctxA.close();

  // ================= B. a rank-up from a seeded profile, and a game at the new rank =================
  const ctxB = await newCtx(browser);
  const B = await open(ctxB, { path: '?seed=4242', storage: { career: career(profile({ ranks: { teacher: { rank: 0, xp: 89 } }, peak: { teacher: 0 } })) }, waitFor: '[data-screen="start"]' });
  await B.locator('.mode-card[data-mode="family"]').click();
  await B.locator('[data-action="start"]').click();
  await B.waitForSelector('[data-screen="players"]');
  await B.locator('[data-action="players-next"]').click();
  await B.waitForSelector('[data-screen="pick"]');
  check(await B.locator('.prof-card[data-prof="teacher"] .pick-rank').count() === 1, 'the pick cards show the rank row');
  await layout(B, 'pick-ranks-360x800');
  await axe(B, 'profession pick with ranks');
  await B.locator('.prof-card[data-prof="teacher"]').click();
  await B.waitForSelector('.pick-sheet');
  const chips = await B.locator('.rank-chip').evaluateAll((els) => els.map((e) => ({ locked: e.classList.contains('is-locked'), checked: !!e.querySelector('input:checked') })));
  check(chips.length === 4 && chips[0].checked && chips.slice(1).every((c) => c.locked), `the start rank chips: rank 1 chosen, ranks 2-4 locked (${JSON.stringify(chips.map((c) => (c.locked ? 'L' : c.checked ? 'X' : '-')))})`);
  await layout(B, 'pick-sheet-rank-360x800');
  await axe(B, 'pick sheet with the rank chips');
  await B.locator('[data-action="go"]').click();
  await B.waitForSelector('section[data-screen="board"]');
  const saveB1 = await stored(B, 'save');
  check(saveB1.players[0].state.rank === undefined && saveB1.promotion === true && saveB1.players[0].state.promotion?.status === 'waiting', 'a rank 0 game carries the promotion rule and no rank field');
  const endB = await playToEnd(B, { promo: 'promotion-keep' });
  check(endB.done === 'win' || endB.done === 'over', `game B ended (${endB.done})`);
  await B.waitForSelector('[data-rankup]', { timeout: 15000 });
  const rankText = await B.locator('[data-rankup]').innerText();
  check(['מחנך/ת כיתה', 'רכז/ת שכבה', 'מנהל/ת בית ספר'].some((x) => rankText.includes(x)), `the rank-up dialog names the new title (${rankText.split('\n').filter(Boolean).slice(1, 2)})`);
  await layout(B, 'rank-up-360x800');
  await axe(B, 'rank-up dialog');
  await B.locator('[data-action="cr-rankup-ok"]').click();
  const careerB = await stored(B, 'career');
  check(careerB.profiles[0].ranks.teacher.rank >= 1 && careerB.profiles[0].peak.teacher >= 1 && careerB.profiles[0].achievements['first-rank-up'], `a rank above 0 reached (rank ${careerB.profiles[0].ranks.teacher.rank}), the history and "first-rank-up" stored`);
  await B.locator('[data-action="menu"]').click();
  await B.waitForSelector('[data-screen="start"]');
  await startGame(B, { prof: 'teacher', rank: 1 });
  const saveB2 = await stored(B, 'save');
  const s2 = saveB2.players[0].state;
  check(s2.rank === 1 && s2.profession.salary === 11200 && s2.profession.rankTitle === 'מחנך/ת כיתה' && s2.dealScale > 1, `a game at rank 1: salary ${s2.profession.salary}, ${s2.profession.rankTitle}, deal scale ${s2.dealScale}`);
  check(B.errors.length === 0, `no page errors on B${B.errors.length ? ` ${JSON.stringify(B.errors.slice(0, 3))}` : ''}`);
  await ctxB.close();

  // ================= B2. the promotion sentences carry their amounts: family, full and junior, keep and upgrade =================
  for (const [label, opts, promo] of [['family', { mode: 'family' }, 'promotion-keep'], ['family upgrade', { mode: 'family' }, 'promotion-upgrade'], ['full', { mode: 'full' }, 'promotion-keep'], ['full upgrade', { mode: 'full' }, 'promotion-upgrade'], ['junior', { mode: 'family', age: 'upTo10' }, 'promotion-keep'], ['junior upgrade', { mode: 'family', age: 'upTo10' }, 'promotion-upgrade']]) {
    const ctxP = await newCtx(browser);
    const P = await open(ctxP, { waitFor: '[data-screen="start"]' });
    await startGame(P, opts);
    const r = await playToEnd(P, { promo, stopAfterPromotion: true });
    check(r.done === 'promotion', `${label}: the promotion card came up (${r.done})`);
    if (r.done === 'promotion') scanPromotionText(label, r.cardText, r.snippets);
    await ctxP.close();
  }

  // ================= B3. the profile screens on a launch with nothing to settle and no earlier game (QA 0.5.0 P1-1) =================
  {
    const ctxQ = await newCtx(browser);
    const Q = await open(ctxQ, { storage: { career: career(profile()) }, waitFor: '[data-screen="start"]' });
    const raw = (t) => /\b(career|profile|achievement|promotion|challenge)\.[a-zA-Z]+/.test(t);
    await Q.locator('[data-action="profile"]').click();
    await Q.waitForSelector('[data-screen="career-profile"]');
    await Q.waitForTimeout(300);
    check(!raw(await Q.locator('section[data-screen="career-profile"]').innerText()), 'the profile screen shows no raw string keys on a launch that loaded no career strings');
    await Q.locator('[data-action="cr-edit"]').click();
    await Q.waitForSelector('[data-sheet="profile-edit"]');
    check(!raw(await Q.locator('[data-sheet="profile-edit"]').innerText()), 'the edit sheet shows no raw string keys');
    await Q.keyboard.press('Escape');
    await Q.waitForTimeout(300);
    await Q.locator('[data-action="cr-switch"]').click().catch(() => {});
    await Q.waitForTimeout(500);
    if (await screenOf(Q) === 'career-picker') check(!raw(await Q.locator('section[data-screen="career-picker"]').innerText()), 'the picker shows no raw string keys');
    await ctxQ.close();
  }

  // ================= C. seniority by moving the clock =================
  const adult = career(profile());
  const show = async (label, at, storage, ctx2) => open(ctx2, { at, storage: { career: storage }, waitFor: '[data-screen]' }).then(async (p) => { console.log(`${label}: ${await screenOf(p)}`); return p; });
  let c; const ctxC = await newCtx(browser);
  // Thursday of the played week: the chip is still green (a game was finished this week)
  let p = await show('same week', dayKeyOf(1), adult, ctxC);
  check(await screenOf(p) === 'start' && await p.locator('.career-chip').getAttribute('data-career-state') === 'kept', 'same week: no return screen, the chip says kept');
  await p.close();
  // v0.5.1 pilot safety: demotion is OFF. Whatever the clock says, no warning, no reset, no drop, no return screen
  // next week, Thursday, no game yet: the chip is calm (open), no sentence, no day count
  p = await show('next week, Thursday', dayKeyOf(8), adult, ctxC);
  check(await p.locator('.career-chip').getAttribute('data-career-state') === 'open', 'Thursday with no game this week: the chip is open, not a warning');
  check(!/יומיים|יום אחד|נשארו|אחרון/.test(await p.locator('.career-chip').getAttribute('aria-label')) && await p.locator('[data-career-warn]').count() === 0, 'Thursday: no day count, no warning sentence');
  await layout(p, 'home-chip-open-360x800');
  await axe(p, 'home with the open chip');
  await p.close();
  // next week, Monday: open, no warning
  p = await show('next week, Monday', dayKeyOf(5), adult, ctxC);
  check(await p.locator('.career-chip').getAttribute('data-career-state') === 'open' && await p.locator('[data-career-warn]').count() === 0, 'Monday: open, no warning');
  await p.close();
  // 1, 2 and 9 weeks away: home straight away, every rank and XP exactly as stored, nothing marked as dropped
  const before = (await stored(await show('baseline', dayKeyOf(1), adult, ctxC), 'career')).profiles[0];
  for (const [label, at] of [['one week missed', 14], ['two weeks missed', 21], ['long absence', 64]]) {
    p = await show(label, dayKeyOf(at), adult, ctxC);
    check(await screenOf(p) === 'start' && await p.locator('section[data-screen="career-return"]').count() === 0, `${label}: no return screen, straight to home`);
    c = await stored(p, 'career');
    check(JSON.stringify(c.profiles[0].ranks) === JSON.stringify(before.ranks) && c.profiles[0].dropped !== true, `${label}: every rank and XP is exactly as it was (nothing reset or dropped)`);
    check(await p.locator('.career-chip').getAttribute('data-career-state') !== 'warn' && await p.locator('[data-career-warn]').count() === 0, `${label}: the chip does not warn`);
    await p.close();
  }
  // a clock moved back restores nothing
  p = await show('clock moved back', dayKeyOf(-14), career(profile({ ranks: { teacher: { rank: 1, xp: 0 } }, lastPlayWeek: W, settledWeek: W + 1 })), ctxC);
  check(await screenOf(p) === 'start' && (await stored(p, 'career')).profiles[0].ranks.teacher.rank === 1, 'a clock moved back: nothing happens and nothing is restored');
  await p.close();
  // junior: any absence only waits
  p = await show('junior after 8 weeks', dayKeyOf(56), career(profile({ age: 'upTo10' })), ctxC);
  check(await p.locator('section[data-screen="career-return"]').getAttribute('data-variant') === 'waited', 'a junior profile: the "your career waited" variant');
  const jtext = await p.locator('section[data-screen="career-return"]').innerText();
  check(!/ותק|ירד|התאפס|שבוע/.test(jtext), 'the junior return screen has no seniority or loss word');
  check((await stored(p, 'career')).profiles[0].ranks.teacher.rank === 2, 'a junior profile keeps every rank');
  await layout(p, 'return-junior-360x800');
  await axe(p, 'return screen (junior)');
  await p.locator('[data-action="cr-home"]').click();
  await p.waitForSelector('[data-screen="start"]');
  check(await p.locator('.career-chip').getAttribute('data-career-state') === 'waiting' && (await p.locator('.career-chip-label').innerText()) === 'נועה', 'the junior chip shows the name only');
  await p.close();
  // the picker: two profiles open it on launch
  p = await show('two profiles', WED, career(profile(), profile({ id: 'p2', name: 'דני', fox: 'cook', age: '11to13' })), ctxC);
  check(await screenOf(p) === 'career-picker' && await p.locator('.cr-tile').count() === 3, 'two profiles: the "who plays?" picker opens on launch (2 tiles + "new profile")');
  await layout(p, 'picker-360x800');
  await axe(p, 'profile picker');
  await p.locator('[data-profile="p2"]').click();
  await p.waitForSelector('[data-screen="start"]');
  check((await stored(p, 'career')).active === 'p2', 'choosing a tile makes that profile the active one');
  await p.close();
  await ctxC.close();

  // ================= D0. Friday (no warning any more) and Saturday (a calm bonus day): the chip name carries its visible text, at both sizes =================
  for (const [w, h] of [[360, 800], [320, 568]]) {
    const ctxF = await newCtx(browser, { w, h });
    p = await open(ctxF, { at: dayKeyOf(9), storage: { career: adult }, waitFor: '[data-screen="start"]' }); // a Friday
    check(await p.locator('.career-chip').getAttribute('data-career-state') === 'open', `Friday with no game: calm, the chip does not warn (${w}x${h})`);
    const nameFri = await p.locator('.career-chip').getAttribute('aria-label');
    check(nameFri.includes((await p.locator('.career-chip-label').textContent()).trim()), `Friday: the accessible name contains the visible text (${w}x${h}: ${nameFri})`);
    await axe(p, `home with the Friday chip at ${w}x${h}`);
    await p.close();
    p = await open(ctxF, { at: dayKeyOf(10), storage: { career: adult }, waitFor: '[data-screen="start"]' }); // a Saturday
    check(await p.locator('.career-chip').getAttribute('data-career-state') === 'bonus', `Saturday with no game: a calm bonus state, not a warning (${w}x${h})`);
    check(await p.locator('[data-career-warn]').count() === 0, 'Saturday: no warning sentence on home');
    const nameSat = await p.locator('.career-chip').getAttribute('aria-label');
    check(/בונוס/.test(nameSat) && !/ירד|התאפס|אחרון/.test(nameSat) && nameSat.includes((await p.locator('.career-chip-label').textContent()).trim()), `Saturday: the name says bonus and carries the visible text (${nameSat})`);
    await axe(p, `home with the Saturday bonus chip at ${w}x${h}`);
    await p.close();
    await ctxF.close();
  }

  // ================= D. 320x568 =================
  const ctxS = await newCtx(browser, { w: 320, h: 568 });
  p = await open(ctxS, { at: dayKeyOf(8), storage: { career: adult }, waitFor: '[data-screen="start"]' });
  check(await p.locator('[data-career-warn]').count() === 0, '320x568: the warning sentence is not shown on home (the chip carries the number)');
  const chipBox = await p.locator('.career-chip').boundingBox();
  check(chipBox.width >= 47.5 && chipBox.height >= 47.5 && chipBox.x >= 0, `320x568: the compact chip is a 48px target inside the screen (${Math.round(chipBox.width)}x${Math.round(chipBox.height)})`);
  await layout(p, 'home-chip-320x568');
  await p.locator('[data-action="profile"]').click();
  await p.waitForSelector('[data-screen="career-profile"]');
  await layout(p, 'profile-320x568');
  await p.locator('[data-action="cr-edit"]').click();
  await p.waitForSelector('[data-sheet="profile-edit"]');
  await layout(p, 'profile-edit-320x568');
  await axe(p, 'profile edit sheet 320x568');
  await p.keyboard.press('Escape');
  await p.close();
  p = await open(ctxS, { at: dayKeyOf(21), storage: { career: adult }, waitFor: '[data-screen]' });
  check(await screenOf(p) === 'start', '320x568: after two weeks away home opens directly (no return screen, demotion is off)');
  await p.close();
  p = await open(ctxS, { storage: { career: career(profile({ ranks: { teacher: { rank: 0, xp: 89 } } })) }, waitFor: '[data-screen="start"]' });
  await p.locator('.mode-card[data-mode="family"]').click();
  await p.locator('[data-action="start"]').click();
  await p.waitForSelector('[data-screen="players"]');
  await p.locator('[data-action="players-next"]').click();
  await p.waitForSelector('[data-screen="pick"]');
  await layout(p, 'pick-ranks-320x568');
  await p.locator('.prof-card[data-prof="teacher"]').click();
  await p.waitForSelector('.pick-sheet');
  await layout(p, 'pick-sheet-rank-320x568');
  await p.close();
  await ctxS.close();


  // ================= E. v0.5.1: a short game that ends in rounds pays 10 XP (flat, not a win) and counts the week =================
  {
    const rd = (n) => JSON.parse(readFileSync(new URL(`../../src/data/${n}.he.json`, import.meta.url), 'utf8'));
    const eng = createEngine({ professions: rd('professions'), cards: rd('cards') });
    // eleven of twelve rounds already played: the next roll ends the game (the match ends 'won' + shortFinish while the player is still 'playing')
    const nearEnd = serialize(playMatch(eng, newMatch(eng, { mode: 'family', seed: 7, roundCap: 12, players: [{ professionId: 'teacher' }] }), ['sensible'], 11));
    const seeded = career(profile({ ranks: { teacher: { rank: 0, xp: 5 } }, peak: { teacher: 0 }, lastPlayWeek: W - 1, settledWeek: W - 2, games: 1, lastGame: null }));
    const ctxE = await newCtx(browser);
    const E = await open(ctxE, { at: WED, storage: { career: seeded, save: nearEnd, mode: 'family', ...SKIP_STORY }, waitFor: '[data-screen="start"]' });
    await E.locator('[data-action="resume"]').click();
    await E.waitForSelector('[data-screen="board"]');
    const endE = await playToEnd(E, { budgetMs: 120000 });
    console.log(`short game end: ${endE.done}`);
    await E.waitForTimeout(1200);
    const after = (await stored(E, 'career')).profiles[0];
    const gained = after.ranks.teacher.xp - 5;
    check(gained === 10 || gained === 20, `a short game that ends in rounds pays 10 XP (20 in the promotion week): +${gained}`);
    check(after.lastPlayWeek === W && after.games === 2, 'the week counts as active and the game is counted once');
    check(after.counters.wins === 1, 'it is not a win: the win counter did not move');
    check(JSON.stringify(after.achievements) === '{}', 'no achievement was earned by a rounds-over end');
    await ctxE.close();
  }


  // ================= F. v0.5.1: a completed daily pays 10 XP once; giving up pays nothing and the week stays as it was =================
  {
    const xpSum = (pr) => Object.values(pr.ranks).reduce((n, r) => n + r.xp + (r.rank * 1000), 0); // ranks weigh more than any XP, so a rank-up is visible too
    const seededD = career(profile({ ranks: { teacher: { rank: 0, xp: 5 }, nurse: { rank: 0, xp: 0 } }, peak: { teacher: 0, nurse: 0 }, lastPlayWeek: W - 1, settledWeek: W - 2, games: 1 }));
    for (const how of ['win', 'giveup']) {
      const ctxD = await newCtx(browser);
      const D = await open(ctxD, { at: WED, path: '?debug=1', storage: { career: seededD, ...SKIP_STORY }, waitFor: '[data-screen="start"]' });
      const b0 = (await stored(D, 'career')).profiles[0];
      await D.locator('[data-action="daily"]').click();
      await D.waitForSelector('[data-screen="board"]');
      if (how === 'win') await D.locator('[data-action="debug-win"]').click();
      else {
        await D.locator('[data-action="home"]').dispatchEvent('click');
        await D.locator('[data-action="daily-giveup"]').dispatchEvent('click');
        await D.locator('[data-action="giveup-confirm"]').dispatchEvent('click');
      }
      await D.waitForSelector('[data-screen="daily"]', { timeout: 20000 });
      await D.waitForTimeout(1500);
      const b1 = (await stored(D, 'career')).profiles[0];
      if (how === 'win') {
        check(xpSum(b1) - xpSum(b0) === 10, `a completed daily pays 10 XP (+${xpSum(b1) - xpSum(b0)})`);
        check(b1.lastPlayWeek === W && b1.lastDailyXp === WED, 'the daily counts as an active week and is marked paid for the day');
        check(b1.games === b0.games, 'it is not a normal game: the games counter did not move');
        check(JSON.stringify(b1.achievements) === JSON.stringify(b0.achievements), 'no achievement from a daily');
      } else {
        check(xpSum(b1) === xpSum(b0) && b1.lastPlayWeek === b0.lastPlayWeek && !b1.lastDailyXp, 'giving up pays nothing and does not make the week active');
      }
      check(D.errors.length === 0, `no page errors (daily ${how})`);
      await ctxD.close();
    }
  }

  console.log(`page errors: ${[A, B].reduce((n, x) => n + x.errors.length, 0)}`);
  await browser.close();
  server?.kill();
  if (failures.length) { console.error(`\n${failures.length} failure(s)`); process.exit(1); }
  console.log('\ncareer smoke: all checks passed');
}

main().catch((e) => { console.error(e); server?.kill(); process.exit(1); });
