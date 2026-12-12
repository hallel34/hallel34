import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { countUp } from '../src/ui/fx.js';

// A frame clock we drive by hand: each queued rAF callback gets the timestamp we choose.
let queue = [];
let realRaf;
let realNow;
beforeEach(() => {
  queue = [];
  realRaf = globalThis.requestAnimationFrame;
  realNow = performance.now;
  globalThis.requestAnimationFrame = (fn) => { queue.push(fn); return queue.length; };
});
afterEach(() => {
  globalThis.requestAnimationFrame = realRaf;
  performance.now = realNow;
});
const frame = (ts) => { const q = queue; queue = []; q.forEach((fn) => fn(ts)); };

describe('countUp (cash counter)', () => {
  it('never shows an amount outside from..to, even when the first frame is stamped before the call', async () => {
    // the page clock says 10,000 ms, but the first frame began at 8,800 ms (a throttled / backgrounded page)
    performance.now = () => 10000;
    const seen = [];
    const done = countUp(9000, 3500, (v) => seen.push(v), 450);
    frame(8800);
    frame(8900);
    frame(9100);
    frame(9300);
    frame(9500);
    await done;
    expect(seen.length).toBeGreaterThan(1);
    for (const v of seen) expect(v >= 3500 && v <= 9000).toBe(true);
    expect(seen.at(-1)).toBe(3500);
  });

  it('counts up as well as down, and ends on the exact amount', async () => {
    const seen = [];
    const done = countUp(3500, 6000, (v) => seen.push(v), 450);
    for (let ts = 1000; ts <= 1500; ts += 16) frame(ts);
    await done;
    for (const v of seen) expect(v >= 3500 && v <= 6000).toBe(true);
    for (let i = 1; i < seen.length; i++) expect(seen[i] >= seen[i - 1]).toBe(true);
    expect(seen.at(-1)).toBe(6000);
  });
});
