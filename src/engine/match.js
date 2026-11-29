// Local multiplayer (hot-seat) match layer. Pure and serializable: a match holds 1-4 players, each with their own
// engine state (own profession, cash, deck, rng). Actions are applied to the current player's state; the turn passes
// with endTurn(). A one-player match behaves exactly like the plain single-player game.
import { EngineError } from './engine.js';
import { SCHEMA_VERSION, MIN_PLAYERS, MAX_PLAYERS, NAME_MAX, AGE_BANDS, JUNIOR_AGE } from './config.js';
import { passiveIncome, totalExpenses, monthlyCashFlow, netWorth } from './selectors.js';

const SEED_STEP = 7919; // player i plays with seed + i * SEED_STEP (player 0 keeps the match seed)
const fail = (msg) => { throw new EngineError(msg); };

export const cleanName = (name) => String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);

/**
 * Makes typed names unique (case-insensitive): a repeat gets " 2", " 3"... Empty names stay empty (the UI shows a default label).
 * ['דנה','דנה','דנה'] -> ['דנה','דנה 2','דנה 3']
 */
export function uniqueNames(names) {
  const seen = new Set();
  const key = (n) => n.toLocaleLowerCase();
  return names.map((raw) => {
    const name = cleanName(raw);
    if (!name) return '';
    let out = name;
    for (let k = 2; seen.has(key(out)); k++) {
      const suffix = ` ${k}`;
      out = `${name.slice(0, NAME_MAX - suffix.length).trimEnd()}${suffix}`;
    }
    seen.add(key(out));
    return out;
  });
}

/** A player's age band, or null (not given / unknown). */
export const cleanAge = (age) => (AGE_BANDS.includes(age) ? age : null);
/** 'צעירים': a family game with a player aged 10 or under plays on round rules (every player: the rules are game-wide). */
export const isJuniorSetup = (mode, players) => mode === 'family' && players.some((p) => cleanAge(p?.age) === JUNIOR_AGE);
/** The player sees amounts in coins (a junior player of a junior game). */
export const seesCoins = (m, player) => !!m?.junior && cleanAge(player?.age) === JUNIOR_AGE;

/**
 * @param engine createEngine(...) result
 * @param promotion v0.5.0: every seat's game has the in-game promotion (never with `daily`); a seat's `rank` above 0 is refused with `daily`.
 * @param rngVersion null = the engine default (2; the daily follows its date); 1 only for tests / measurements.
 * @param players [{ name?, professionId, age?, bot?, rank? }] 1-4 entries; `rank` (0-3, v0.5.0 career) is the rank that seat plays at; an empty name means "use the default label" (UI side).
 *   `bot` (a BOTS policy name) marks a seat the device plays itself (schema 7).
 */
export function newMatch(engine, { mode = 'full', players, seed = 1, daily = null, roundCap = null, rngVersion = null, challenge = null, junior: juniorRule = null, promotion = false } = {}) {
  if (!Array.isArray(players) || players.length < MIN_PLAYERS || players.length > MAX_PLAYERS) {
    fail(`a match needs ${MIN_PLAYERS}-${MAX_PLAYERS} players`);
  }
  if (roundCap !== null && (!Number.isInteger(roundCap) || roundCap < 1)) fail('bad round cap');
  // 0.5.1 friend challenge: one player, the link's seed and rules; `junior` follows the LINK (not the receiver's age)
  if (challenge && (daily || roundCap || players.length !== 1)) fail('a friend challenge is one player, never daily or short');
  const names = uniqueNames(players.map((p) => p.name));
  const junior = !daily && (challenge && juniorRule !== null ? !!juniorRule && mode === 'family' : isJuniorSetup(mode, players));
  return {
    schemaVersion: SCHEMA_VERSION,
    kind: 'match',
    mode,
    seed,
    ...(daily ? { daily: { date: String(daily.date) } } : {}), // a daily challenge (one player); normal matches carry no such field
    ...(roundCap && !daily ? { roundCap } : {}), // schema 8: a short game ends after this many rounds (the daily has its own cap)
    ...(junior ? { junior: true } : {}), // schema 6: a 'צעירים' game (round rules for everyone)
    // 0.5.1: { log (the received link text), name, key, fresh } — optional, so no schema change; its own save slot
    ...(challenge ? { challenge: { ...challenge } } : {}),
    ...(promotion ? { promotion: true } : {}), // v0.5.0: the seats' games have the in-game promotion (rematch keeps it)
    players: players.map((p, i) => ({
      id: `p${i + 1}`,
      name: names[i],
      color: i + 1, // 1-4: token colour and number badge
      professionId: p.professionId,
      ...(p.rank > 0 ? { rank: p.rank } : {}), // v0.5.0: the career rank this seat plays at (absent = 0)
      age: daily ? null : cleanAge(p.age), // schema 6
      bot: typeof p.bot === 'string' && p.bot ? p.bot : null, // schema 7: a seat the device plays itself
      state: engine.newGame({ mode, professionId: p.professionId, seed: seed + i * SEED_STEP, ...(daily ? { daily } : {}), ...(junior ? { junior: true } : {}), ...(rngVersion ? { rngVersion } : {}), ...(challenge ? { challenge: true } : {}), ...(p.rank > 0 ? { rank: p.rank } : {}), ...(promotion ? { promotion: true } : {}) }),
    })),
    currentIndex: 0,
    turns: 0, // completed turns across all players
    turnMark: 0, // the current player's state.turn when their turn began (rolled = state.turn > turnMark)
    status: 'playing', // playing | won | lost
    winnerIndex: null,
  };
}

export const isMultiplayer = (m) => m.players.length > 1;
export const currentPlayer = (m) => m.players[m.currentIndex];
export const currentState = (m) => currentPlayer(m).state;
export const activeCount = (m) => m.players.filter((p) => p.state.status === 'playing').length;

/** Replaces the current player's state (e.g. after an engine action). Detects the winner / a lost match. */
export function setCurrentState(m, state) {
  const next = {
    ...m,
    players: m.players.map((p, i) => (i === m.currentIndex ? { ...p, state } : p)),
  };
  if (state.status === 'won') {
    next.status = 'won';
    next.winnerIndex = m.currentIndex;
  } else if (next.players.every((p) => p.state.status !== 'playing')) {
    next.status = 'lost';
  }
  return next;
}

/**
 * The turn / round number the BOARD shows for the current player, one source for the HUD, the home "resume" line and the overwrite dialog (they used to
 * disagree by one: a saved game with 1 turn played says "round 2 of 12" on the board, because the next roll is round 2).
 *  - short game (roundCap) and hot-seat: the number of the turn being played (the next one until the player has rolled), capped at roundCap
 *  - single player, standard length: the turns played so far (the board shows "התור שלכם" at 0)
 */
export function boardTurn(m) {
  const s = currentState(m);
  const next = s.turn > m.turnMark ? s.turn : s.turn + 1;
  if (m.roundCap) return Math.min(m.roundCap, next);
  return m.players.length > 1 ? next : s.turn;
}

/** Applies an engine action to the current player: act(match, (s) => engine.roll(s)). */
export function act(m, fn) {
  if (m.status !== 'playing') fail('match is over');
  return setCurrentState(m, fn(currentState(m)));
}

/** True when the current player rolled this turn and everything is resolved (or they just went out). */
export function canEndTurn(m) {
  if (m.status !== 'playing') return false;
  const s = currentState(m);
  if (s.status === 'lost') return true;
  return s.status === 'playing' && s.phase === 'roll' && s.turn > m.turnMark;
}

/**
 * What the screen must do when a (new or resumed) match is shown:
 *  'finish'  the match is over (won / everyone out)      -> go to the end screen
 *  'out'     the current player is already out          -> run the out flow (announce, hand over, or end the match)
 *  'resolve' the current player has an open decision    -> reopen it
 *  'settle'  the current player rolled and resolved     -> wait for "continue" (or close the turn)
 *  'auction' a passed deal is out for bidding           -> reopen the auction
 *  'ready'   a fresh turn                               -> roll (hot-seat: confirm whose turn it is first)
 */
export function resumePlan(m) {
  if (m.status !== 'playing') return 'finish';
  if (m.auction) return 'auction';
  const s = currentState(m);
  if (s.status === 'lost') return 'out';
  if (s.status !== 'playing') return 'finish';
  if (s.pending) return 'resolve';
  if (canEndTurn(m)) return 'settle';
  return 'ready';
}

/** Hot-seat with a single player left in the game: they play on without any pass-the-phone steps. */
export const lastPlayerStanding = (m) => m.players.length > 1 && activeCount(m) === 1;

/** Index of the next player still in the game after `from` (cyclic), or -1. */
export function nextActiveIndex(m, from = m.currentIndex) {
  for (let step = 1; step <= m.players.length; step++) {
    const i = (from + step) % m.players.length;
    if (m.players[i].state.status === 'playing') return i;
  }
  return -1;
}

/** Hands the turn to the next player still playing. A single player simply keeps going. */
export function endTurn(m) {
  if (!canEndTurn(m)) fail('turn is not finished');
  const i = nextActiveIndex(m);
  if (i < 0) return { ...m, status: 'lost' };
  const next = { ...m, turns: m.turns + 1, currentIndex: i, turnMark: m.players[i].state.turn };
  // v0.4 short mode: once every surviving player has completed `roundCap` rounds, the match ends here and the
  // leader on the road to freedom wins (standings rank by progress, then net worth). A player who reached 100%
  // earlier already ended the match in setCurrentState — the cap only decides games nobody finished.
  if (next.roundCap && next.players.every((p) => p.state.status !== 'playing' || p.state.turn >= next.roundCap)) {
    const top = standings(next)[0];
    if (top && top.status !== 'lost') {
      next.status = 'won';
      next.winnerIndex = top.index;
      next.shortFinish = true;
    }
  }
  return next;
}

/** Per-player summary, best first (winner, then closest to freedom). */
export function standings(m) {
  const rows = m.players.map((p, index) => {
    const s = p.state;
    const passive = passiveIncome(s);
    const expenses = totalExpenses(s);
    return {
      index, id: p.id, name: p.name, color: p.color, professionId: p.professionId, status: s.status,
      winner: m.winnerIndex === index, passive, expenses, cashFlow: monthlyCashFlow(s), cash: s.cash,
      netWorth: netWorth(s), turns: s.turn, progress: expenses > 0 ? passive / expenses : 0,
    };
  });
  const rank = (r) => (r.winner ? 3 : r.status === 'lost' ? 0 : r.status === 'playing' ? 1 : 2);
  return rows
    .map((r, i) => ({ r, i }))
    .sort((a, b) => rank(b.r) - rank(a.r) || b.r.progress - a.r.progress || b.r.netWorth - a.r.netWorth || a.i - b.i)
    .map(({ r }, place) => ({ ...r, place: place + 1 }));
}

/** Same players, mode and professions; a new seed. A short game stays short. */
export function rematch(engine, m, seed) {
  return newMatch(engine, {
    mode: m.mode, seed, roundCap: m.roundCap ?? null,
    players: m.players.map((p) => ({ name: p.name, professionId: p.professionId, age: p.age ?? null, rank: p.rank ?? 0 })),
    promotion: !!m.promotion,
  });
}

/** Wraps a pre-match single-player state (save schema 1) into a one-player match. */
export function matchFromState(state) {
  return {
    schemaVersion: SCHEMA_VERSION,
    kind: 'match',
    mode: state.mode,
    seed: state.seed,
    players: [{ id: 'p1', name: '', color: 1, professionId: state.profession?.id, age: null, state: { ...state, schemaVersion: SCHEMA_VERSION } }],
    currentIndex: 0,
    turns: 0,
    turnMark: state.phase === 'roll' ? state.turn : Math.max(0, state.turn - 1),
    status: state.status === 'won' ? 'won' : state.status === 'lost' ? 'lost' : 'playing',
    winnerIndex: state.status === 'won' ? 0 : null,
  };
}
