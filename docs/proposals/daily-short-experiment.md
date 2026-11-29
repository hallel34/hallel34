# Proposal (not implemented): a short daily challenge experiment

Status: proposal only. Nothing in the code changes with this document. `DAILY_TURN_CAP` stays 40 and `DAILY_RNG_V2_FROM` stays 2026-11-17.

## Why

The daily challenge is a single-player game of up to 40 turns (one roll per turn). The earlier logged decision (docs/decisions.md, 2026-10-21) chose 40 from the bot data: median 20 turns to win, 90th percentile 32. A human takes longer than a bot, so a daily can feel like a full game and not like "five minutes a day". The owner's wish for a "~12 rounds" daily refers to the short game option (12 rounds), which is a different mode.

## Do not just cut the existing daily to 12

- Win condition: passive income above total expenses is not reachable in 12 turns for most professions (bot median 20). A 12-turn cap on the same goal would make most days a loss.
- The daily seed, the replay checks (`tests/daily.test.js`), the shared result text and the stored history all assume the cap in the saved state (`state.daily.turnCap`). Changing the constant would not break old saves (the cap is stored per game) but would change what "the same day" means for a player comparing results with a friend.

## Proposed experiment

A second daily format, optional, next to the existing one:

1. Length: 10 to 15 turns (start with 12).
2. Goal: a score target, not financial freedom. Candidates (pick one after a simulation):
   - passive income of at least a fixed share of expenses (for example 40 percent) by the last turn;
   - or net worth above a per-profession target;
   - or the highest passive income reached in the time (ranked against the bot median shown as a reference line).
3. Same seed rules as the daily (one seed per date, same cards for everybody), a separate storage slot (like `dailySave`), a separate history so it never touches the existing streak.
4. Career: same XP rule as the daily (10 for reaching the target, 5 for finishing, 0 for giving up), once per day per profile, so it cannot be farmed.

## What to measure before building

- Bot simulation (sensible, cautious, always-buy) at 10, 12 and 15 turns for every profession: share that reach each candidate target. Aim for 35 to 55 percent for the sensible bot, so the target is a real goal and not a given.
- Real play: median session length and the finish rate of the existing daily (the app has no analytics in v1, so this needs a short pilot with the families and a stopwatch, or a local-only counter).
- Whether a second format splits the "play today" call to action on the home screen (design question, not a code question).

## Risks

- Two formats can look like two homework tasks. Keep one home card and let the player choose the format inside it.
- A new target needs its own copy in Hebrew and an educator review (the goal sentence is the first thing a player reads).
- The results text for sharing would need a format marker so friends compare the same game.

## Decision needed from the owner

Whether to run the experiment at all, and which of the three score targets to try first.
