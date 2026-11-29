// v0.5.1 (e): the save details (home "resume" line, overwrite dialog) and the board HUD read ONE turn number (boardTurn).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createEngine, newMatch, act, boardTurn } from '../src/engine/index.js';

const read = (p) => JSON.parse(readFileSync(new URL(`../src/data/${p}`, import.meta.url), 'utf8'));
const engine = createEngine({ professions: read('professions.he.json'), cards: read('cards.he.json') });
const players = (n) => Array.from({ length: n }, (_, i) => ({ name: `p${i}`, professionId: engine.data.professions[i].id }));
const withTurn = (m, turn) => act(m, (s) => ({ ...s, turn }));

describe('boardTurn', () => {
  it('short game: one turn played = round 2 (the next roll), capped at the round limit', () => {
    let m = newMatch(engine, { mode: 'family', seed: 1, roundCap: 12, players: players(1) });
    expect(boardTurn(m)).toBe(1); // before the first roll the board says round 1 of 12
    m = { ...withTurn(m, 1), turnMark: 1 }; // one turn played and over, the next roll not yet made
    expect(boardTurn(m)).toBe(2); // the save used to say "turn 1" while the board said "round 2"
    expect(boardTurn({ ...withTurn(m, 11), turnMark: 11 })).toBe(12);
    expect(boardTurn({ ...withTurn(m, 13), turnMark: 13 })).toBe(12);
  });
  it('standard single player: the turns played (the board counts them the same way)', () => {
    const m = withTurn(newMatch(engine, { mode: 'full', seed: 1, players: players(1) }), 5);
    expect(boardTurn(m)).toBe(5);
  });
  it('hot-seat: the turn being played, the next one until the current player has rolled', () => {
    let m = withTurn(newMatch(engine, { mode: 'full', seed: 1, players: players(2) }), 3);
    expect(boardTurn({ ...m, turnMark: 3 })).toBe(4);
    expect(boardTurn({ ...m, turnMark: 2 })).toBe(3);
  });
});
