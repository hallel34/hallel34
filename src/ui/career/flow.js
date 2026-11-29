// 0.5.0 career flow: one lazy chunk (with the career strings and styles) that the app shell loads on demand: the weekly settling on
// launch and its return screen, the profile / picker / edit screens, the end-of-game block and rank-up after a finished game.
// Home never loads it (it reads the active profile from the device store itself, src/career/lite.js).
import { ensureCareerStrings as ensureStringsOnly } from '../../i18n/index.js';
import { ensureRanks } from '../ranks.js';
import { toast } from '../fx.js';
import { setCoinScale } from '../format.js';
import { setLearnMode } from '../../learn/context.js';
import { dayKey } from '../../daily/calendar.js';
import { currentState } from '../../engine/index.js';
import { activeProfile, withProfile, removeProfile, setActive, setAge, editProfile, isProtectedAge, recordOf, awardDaily } from '../../career/career.js';
import { finishGame } from '../../career/finish.js';
import { loadCareer, saveCareer, syncActive, addProfile, updateCareer } from '../../career/store.js';
import { setCareerJunior, t } from './copy.js';
import {
  createReturnScreen, createProfileScreen, createPicker, openEditSheet, openAchievementSheet, createEndBlock, createCreatePrompt, openRankUp, openCareerIntro,
} from './screens.js';

export function createCareerFlow(ctx) {
  const { engine, mount, goStart, goPlayers } = ctx;
  /** The career strings and the rank data (titles, figures) load together. */
  const ensureCareerStrings = () => Promise.all([ensureStringsOnly(), ensureRanks(engine)]);
  let pickedThisSession = false;
  const professionIds = engine.data.professions.map((p) => p.id);

  /**
   * Words and coins for a protected / junior profile (up to 10), the plain ones otherwise. After a game ({ scale: false }) the coin scale stays
   * the game's own (its seat age), so the end screen shows one currency (QA 0.5.0 P2-6).
   */
  function speak(profile, { scale = true } = {}) {
    const kid = !!profile && isProtectedAge(profile.age);
    setCareerJunior(kid);
    if (scale) setCoinScale(profile?.age === 'upTo10');
    setLearnMode(profile && profile.age === '14plus' ? 'full' : 'family');
    return kid;
  }

  // ---------- launch ----------
  /** Settles the weeks that ended; shows the picker (two or more profiles) or the return screen. Resolves true when it showed a screen. */
  async function boot() {
    await ensureCareerStrings();
    const today = dayKey();
    const before = activeProfile(loadCareer());
    if (!before) return false;
    const { career, profile, events } = syncActive(today);
    if (career.profiles.length >= 2 && !pickedThisSession) { pickedThisSession = true; openPicker(events.length ? { events, before, after: profile } : null); return true; }
    pickedThisSession = true;
    if (events.length) { showReturn({ events, before, after: profile }); return true; }
    return false;
  }

  function showReturn({ events, before, after }) {
    speak(after);
    mount(createReturnScreen({ engine, events, before, after, today: dayKey(), onPlay: () => goPlayers(), onHome: () => goStart() }));
  }

  // ---------- the picker ----------
  async function openPicker(pendingReturn = null) {
    await ensureCareerStrings(); // the strings can still be missing on a launch that skipped boot() (QA 0.5.0 P1-1)
    const career = loadCareer();
    speak(activeProfile(career));
    mount(createPicker({
      engine, career,
      onSelect: (id) => {
        updateCareer((c) => setActive(c, id));
        const picked = activeProfile(loadCareer());
        if (pendingReturn && picked?.id === pendingReturn.after?.id) showReturn(pendingReturn); else goStart();
      },
      onAdd: () => createProfileSheet(() => openPicker(pendingReturn)),
      onClose: () => goStart(),
    }));
  }

  // ---------- the profile ----------
  async function openProfile({ focusAchievement = null } = {}) {
    await ensureCareerStrings(); // never render the screen before its strings (QA 0.5.0 P1-1: raw keys on a launch with nothing to settle)
    const career = loadCareer();
    const profile = activeProfile(career);
    if (!profile) { openCareerIntro({ onCreate: () => createProfileSheet(() => openProfile()) }); return; }
    speak(profile);
    const screen = createProfileScreen({
      engine, career, profile, today: dayKey(), focusAchievement,
      onBack: () => goStart(),
      onEdit: () => editSheet(profile),
      onSwitch: () => openPicker(),
      onAchievement: (a, earnedOn, variant) => openAchievementSheet({ a, earnedOn, variant }),
    });
    mount(screen, { start: () => screen.start?.() });
  }

  async function editSheet(profile) {
    await ensureCareerStrings();
    openEditSheet({
      engine, profile,
      onSave: ({ name, age, fox }) => {
        const today = dayKey();
        updateCareer((c) => {
          let p = c.profiles.find((x) => x.id === profile.id);
          p = editProfile(p, { name, fox });
          if (age && age !== p.age) p = setAge(p, age, today).profile; // age edits are free; growing out of the guard gets a grace week
          return withProfile(c, p);
        });
        openProfile();
      },
      onDelete: () => { updateCareer((c) => removeProfile(c, profile.id)); goStart(); },
    });
  }

  async function createProfileSheet(done, { onCreated = null } = {}) {
    await ensureCareerStrings();
    openEditSheet({
      engine, profile: null,
      onSave: ({ name, age, fox }) => {
        const out = addProfile({ name, age, fox }, dayKey());
        if (out.profile) onCreated?.(out.profile);
        done?.(out.profile);
      },
    });
  }

  /** One dialog for the rank reached, even when the game raised several ranks at once (spec 3.3). */
  async function showRankUps(rankUps, win, kid) {
    if (!rankUps.length) return;
    const first = rankUps[0];
    const last = rankUps[rankUps.length - 1];
    await openRankUp({ engine, up: { professionId: last.professionId, from: first.from, to: last.to }, win, kid });
  }

  // ---------- after a finished game ----------
  /**
   * The career part of a finished single-player game: { el, run } for the end card (the block, or the "save your progress" prompt on a
   * device without a profile), or null when the game does not count. The game is credited here, once.
   */
  async function afterGame(m) {
    if (!m || m.players.length !== 1 || m.players[0].bot || m.daily || m.mission) return null;
    const state = currentState(m);
    // a short game that ends by its rounds: match 'won' + shortFinish while the player's state is still 'playing' (v0.5.1: it counts, 10 XP, no win)
    const roundsOver = m.status === 'won' && !!m.shortFinish && state.status === 'playing';
    if (!recordOf(state, { roundsOver })) return null;
    await ensureCareerStrings();
    const today = dayKey();
    const profile = activeProfile(loadCareer());
    const win = m.status === 'won' && !roundsOver; // a rounds-over end is never celebrated as a win
    if (!profile) {
      setCareerJunior(false);
      const holder = { el: null, run: null };
      const el = createCreatePrompt({
        onCreate: () => createProfileSheet(null, { onCreated: (created) => {
          // the first game counts for the new profile: credit it and swap the prompt for the block
          const res = finishGame({ engine, profile: created, state, today, roundsOver });
          if (!res) return;
          updateCareer((c) => withProfile(c, res.profile));
          const kid = speak(res.profile, { scale: false });
          const block = createEndBlock({ engine, res, before: created, kid, onAchievement: (a, earnedOn, variant) => openAchievementSheet({ a, earnedOn, variant }) });
          holder.el.replaceWith(block.el);
          holder.el = block.el;
          block.run().then(() => showRankUps(res.rankUps, win, kid));
        } }),
      });
      holder.el = el;
      return { el, run: () => {}, prompt: true };
    }
    const res = finishGame({ engine, profile, state, today, professionIds, roundsOver });
    if (!res) return null;
    updateCareer((c) => withProfile(c, res.profile));
    const kid = speak(res.profile, { scale: false });
    const block = createEndBlock({ engine, res, before: profile, kid, onAchievement: (a, earnedOn, variant) => openAchievementSheet({ a, earnedOn, variant }) });
    return { el: block.el, res, run: async () => { await block.run(); await showRankUps(res.rankUps, win, kid); } };
  }

  /**
   * The daily challenge's XP (v0.5.1): 10 on success, 5 for finishing without success, 0 for a give-up; once per day per profile; a completed daily
   * also counts as an active week. `entry` = the stored daily result ({ outcome, date, ... }). Resolves { xp, rankUps } or null (no profile / nothing paid).
   */
  async function afterDaily(entry, professionId) {
    const profile = activeProfile(loadCareer());
    if (!profile || !entry || !professionId) return null;
    const res = awardDaily(profile, { outcome: entry.outcome, professionId, today: entry.date && /^\d{4}-\d{2}-\d{2}$/.test(entry.date) ? entry.date : dayKey() });
    if (!res.credited) { if (res.profile !== profile) updateCareer((c) => withProfile(c, res.profile)); return null; }
    updateCareer((c) => withProfile(c, res.profile));
    await ensureCareerStrings();
    const kid = speak(res.profile, { scale: false });
    toast(t('career.endBlock.toast', { xp: res.xp }), 3500);
    if (res.rankUps.length) await showRankUps(res.rankUps, false, kid);
    return { xp: res.xp, rankUps: res.rankUps };
  }

  /** A friend-challenge game gives XP and keeps seniority, with one line (no career block on the compare screen). */
  async function afterChallenge(m) {
    const profile = activeProfile(loadCareer());
    if (!profile || !m || m.players.length !== 1) return;
    const state = currentState(m);
    const res = finishGame({ engine, profile, state, today: dayKey(), professionIds });
    if (!res) return;
    updateCareer((c) => withProfile(c, res.profile));
    await ensureCareerStrings();
    speak(res.profile, { scale: false });
    toast(t('career.endBlock.toast', { xp: res.xp.game + res.xp.achievements }), 3500);
  }

  return { boot, openProfile, openPicker, afterGame, afterChallenge, afterDaily, ready: ensureCareerStrings };
}
