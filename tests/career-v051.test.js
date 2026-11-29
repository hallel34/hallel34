// v0.5.1 career rules: XP for a short game that ends in rounds, XP for a completed daily, the demotion flag (default OFF), and old profiles still load.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  createEngine, XP_WIN, XP_LOSS, XP_ROUNDS_OVER, XP_DAILY_WIN, XP_DAILY_FINISH, XP_DAILY_GIVEUP, CAREER_FLAGS, DAILY_RNG_V2_FROM, DAILY_TURN_CAP,
} from '../src/engine/index.js';
import { addDays, weekNumber } from '../src/daily/calendar.js';
import {
  CAREER_SCHEMA, emptyCareer, parseCareer, createProfile, gameXp, standing, syncSeniority, seniorityView, awardGame, awardDaily, dailyXp, recordOf,
} from '../src/career/career.js';
import { finishGame } from '../src/career/finish.js';
import { chipView } from '../src/career/lite.js';

const read = (p) => JSON.parse(readFileSync(new URL(`../src/data/${p}`, import.meta.url), 'utf8'));
const engine = createEngine({ professions: read('professions.he.json'), cards: read('cards.he.json') });
const SUN = '2026-11-08';
const day = (n) => addDays(SUN, n);
const W = weekNumber(SUN);
const fresh = (age = '14plus') => createProfile(emptyCareer(), { name: 'נועה', age, fox: 'teacher' }, SUN).profile;

describe('(a) a short game that ends in rounds', () => {
  const playing = engine.newGame({ mode: 'family', professionId: 'teacher', seed: 5 });
  it('is a finished game: flat XP, not a win, nothing for achievements; without the flag it is still not a record', () => {
    expect(recordOf(playing)).toBeNull();
    const rec = recordOf(playing, { roundsOver: true });
    expect(rec).toMatchObject({ roundsOver: true, won: false, professionId: 'teacher' });
    expect(gameXp({ won: false, roundsOver: true, gameRank: 0, careerRank: 0, doubled: false })).toBe(XP_ROUNDS_OVER);
    expect(XP_ROUNDS_OVER).toBe(10);
    expect(XP_ROUNDS_OVER).toBeGreaterThanOrEqual(XP_LOSS);
    expect(XP_ROUNDS_OVER).toBeLessThan(XP_WIN);
  });
  it('a finished (won / lost) state is not affected by the flag, and a roundsOver mission or daily is still not a record', () => {
    expect(recordOf({ ...playing, status: 'won' }, { roundsOver: true }).roundsOver).toBe(false);
    expect(recordOf(playing, { roundsOver: true, mission: true })).toBeNull();
    expect(recordOf({ ...playing, daily: { date: '2026-11-20' } }, { roundsOver: true })).toBeNull();
  });
  it('finishGame credits it once, counts the week as active, adds no achievement and no win counter', () => {
    const p = fresh();
    const out = finishGame({ engine, profile: p, state: playing, today: SUN, roundsOver: true });
    expect(out.xp.game).toBe(XP_ROUNDS_OVER * (out.xp.doubled ? 2 : 1));
    expect(out.profile.lastPlayWeek).toBe(W);
    expect(out.newAchievements).toEqual([]);
    expect(out.profile.counters.wins ?? 0).toBe(p.counters.wins ?? 0);
    expect(out.profile.achievements).toEqual(p.achievements);
    expect(finishGame({ engine, profile: out.profile, state: playing, today: SUN, roundsOver: true })).toBeNull(); // the same game is never paid twice
    expect(finishGame({ engine, profile: p, state: playing, today: SUN })).toBeNull(); // a game still playing without the flag stays unpaid
  });
});

describe('(b) a completed daily challenge', () => {
  it('pays 10 for a win, 5 for a finish that is not a win, nothing for giving up', () => {
    expect([XP_DAILY_WIN, XP_DAILY_FINISH, XP_DAILY_GIVEUP]).toEqual([10, 5, 0]);
    expect(dailyXp('won')).toBe(10);
    expect(dailyXp('failed')).toBe(5);
    expect(dailyXp('gaveUp')).toBe(0);
  });
  it('once a day, into the day profession, and the week counts as active', () => {
    const p = fresh();
    const a = awardDaily(p, { outcome: 'won', professionId: 'cook', today: day(1) });
    expect(a.credited).toBe(true);
    expect(a.xp).toBe(10);
    expect(standing(a.profile, 'cook').xp).toBe(10);
    expect(a.profile.lastPlayWeek).toBe(W);
    const again = awardDaily(a.profile, { outcome: 'won', professionId: 'cook', today: day(1) });
    expect(again.credited).toBe(false);
    expect(again.xp).toBe(0);
    expect(standing(again.profile, 'cook').xp).toBe(10);
    const next = awardDaily(a.profile, { outcome: 'failed', professionId: 'cook', today: day(2) });
    expect(next.xp).toBe(5);
    expect(standing(next.profile, 'cook').xp).toBe(15);
  });
  it('giving up pays nothing and does not make the week active', () => {
    const p = fresh();
    const g = awardDaily(p, { outcome: 'gaveUp', professionId: 'cook', today: day(8) });
    expect(g.credited).toBe(false);
    expect(g.xp).toBe(0);
    expect(g.profile.lastPlayWeek).toBe(p.lastPlayWeek);
    expect(standing(g.profile, 'cook').xp).toBe(0);
  });
  it('the daily itself is unchanged: 40 turns, the v2 seed date stays 2026-11-17', () => {
    expect(DAILY_TURN_CAP).toBe(40);
    expect(DAILY_RNG_V2_FROM).toBe('2026-11-17');
  });
});

describe('(g) pilot safety: no demotion because of absence (flag off, code kept)', () => {
  it('the flag defaults to OFF', () => { expect(CAREER_FLAGS.demotion).toBe(false); });
  it('a profile with ranks that did not play for many weeks keeps rank, XP and its state; nothing resets or drops', () => {
    const p = { ...fresh(), ranks: { teacher: { rank: 2, xp: 40 } }, peak: { teacher: 2 }, lastPlayWeek: W, settledWeek: W };
    const r = syncSeniority(p, day(7 * 9));
    expect(r.profile.ranks.teacher).toEqual({ rank: 2, xp: 40 });
    expect(r.profile.dropped).toBeFalsy();
    expect(r.profile.missed ?? 0).toBe(0);
    expect(r.events).toEqual([]);
  });
  it('the home chip never shows the warning state, in the last days of a week or after weeks away', () => {
    const p = fresh();
    for (let d = 0; d < 70; d++) {
      const v = chipView(syncSeniority(p, day(d)).profile, day(d));
      expect(v.state).not.toBe('warn');
      expect(['kept', 'open', 'bonus', 'waiting', 'none']).toContain(v.state);
    }
    void seniorityView;
  });
  it('the demotion code still works when the flag is turned on (kept, not deleted)', () => {
    CAREER_FLAGS.demotion = true;
    try {
      const p = { ...fresh(), ranks: { teacher: { rank: 2, xp: 40 } }, peak: { teacher: 2 }, lastPlayWeek: W, settledWeek: W };
      expect(syncSeniority(p, day(7 * 9)).profile.ranks.teacher).not.toEqual({ rank: 2, xp: 40 });
    } finally { CAREER_FLAGS.demotion = false; }
  });
});

describe('save compatibility: profiles written by 0.5.0 load and keep their XP', () => {
  const old = {
    v: CAREER_SCHEMA, active: 'p1',
    profiles: [{
      id: 'p1', name: 'דנה', age: '14plus', fox: 'teacher', since: SUN, lastPlayWeek: W, settledWeek: W, missed: 0, dropped: false, games: 4, lastGame: 'x',
      ranks: { teacher: { rank: 1, xp: 55 } }, peak: { teacher: 1 }, achievements: { 'first-freedom': SUN }, counters: { wins: 2 },
    }],
  };
  it('an old record (no lastDailyXp, no roundsOver) parses with its XP, ranks and achievements intact', () => {
    const c = parseCareer(JSON.parse(JSON.stringify(old)));
    expect(c.profiles).toHaveLength(1);
    const p = c.profiles[0];
    expect(p.ranks.teacher).toEqual({ rank: 1, xp: 55 });
    expect(p.achievements['first-freedom']).toBe(SUN);
    expect(p.lastDailyXp ?? null).toBeNull();
    expect(p.games).toBe(4);
  });
  it('an old profile can take its first daily XP and a rounds-over game', () => {
    const p = parseCareer(JSON.parse(JSON.stringify(old))).profiles[0];
    const d = awardDaily(p, { outcome: 'won', professionId: 'teacher', today: day(1) });
    expect(standing(d.profile, 'teacher')).toMatchObject({ rank: 1, xp: 65 });
    const g = awardGame(p, { professionId: 'teacher', rank: 1, won: false, roundsOver: true, mode: 'family', junior: false, challenge: false, turns: 12 }, { today: day(1), professionIds: [] });
    expect(g.xp.game).toBe(XP_ROUNDS_OVER);
  });
  it('lastDailyXp survives a save and load round trip', () => {
    const p = fresh();
    const d = awardDaily(p, { outcome: 'won', professionId: 'cook', today: day(1) }).profile;
    const back = parseCareer(JSON.parse(JSON.stringify({ ...emptyCareer(), active: d.id, profiles: [d] }))).profiles[0];
    expect(back.lastDailyXp).toBe(day(1));
  });
});
