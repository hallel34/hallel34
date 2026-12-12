// Feedback effects: haptics, sound, count-up, floating text, coin burst, confetti.
// Motion uses only transform/opacity via WAAPI. Everything degrades under reduced motion.
import { h } from './dom.js';
import { getPrefs, motionOK } from './prefs.js';
import coinSmall from '../assets/coin-small.svg?url';

// spec 4.4/4.5: tap 10ms, buy [15,40,15], stepper tick 8ms, take loan [20,30,20], guess correct 20 / wrong 40, win once.
const HAPTICS = {
  roll: 15, land: 10, purchase: [15, 40, 15], loan: [20, 30, 20], tick: 8, correct: 20, wrong: 40,
  win: [20, 40, 20, 40, 60], error: 40, tap: 10,
  dieSettle: 12, // v4 die: one tick when the die lands (spec 6.1, settle phase)
};
/** Vibration is motion: off when the player turned haptics off, or under prefers-reduced-motion / the in-app reduced-motion switch. */
export function haptic(name) {
  if (!getPrefs().haptics || !motionOK() || !('vibrate' in navigator)) return;
  try { navigator.vibrate(HAPTICS[name] ?? 10); } catch { /* ignore */ }
}

// ---- Tiny synthesized sounds (no audio files, offline friendly) ----
let ctx;
const TONES = {
  roll: [[300, 0.05], [380, 0.05], [460, 0.05]],
  land: [[260, 0.06]],
  coin: [[880, 0.07], [1320, 0.12]],
  payday: [[660, 0.08], [880, 0.08], [1100, 0.12]],
  error: [[180, 0.15]],
  win: [[523, 0.12], [659, 0.12], [784, 0.12], [1047, 0.3]],
  tap: [[500, 0.03]],
};
/** Sound effects follow the same rule (prefers-reduced-motion asks for a calmer app: no feedback noise either). */
export function sound(name) {
  if (!getPrefs().sound || !motionOK()) return;
  try {
    ctx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    let at = ctx.currentTime;
    for (const [freq, len] of TONES[name] || []) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.12, at + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + len);
      osc.connect(gain).connect(ctx.destination);
      osc.start(at);
      osc.stop(at + len + 0.02);
      at += len * 0.9;
    }
  } catch { /* audio unavailable */ }
}

/** Reads a duration token such as --dur-fast ("180ms") as a number of milliseconds. */
export function cssMs(name, fallback = 200) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  if (v.endsWith('ms')) return parseFloat(v);
  if (v.endsWith('s')) return parseFloat(v) * 1000;
  return fallback;
}
/** A CSS custom property as a trimmed string (an easing, an angle), or the fallback when it is unset. */
export function cssVar(name, fallback = '') {
  const v = typeof getComputedStyle === 'function' ? getComputedStyle(document.documentElement).getPropertyValue(name).trim() : '';
  return v || fallback;
}

export const cssPx = (name, fallback = 0) => {
  const v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name));
  return Number.isFinite(v) ? v : fallback;
};

export function animate(el, keyframes, options) {
  if (!el.animate) return { finished: Promise.resolve(), cancel() {} };
  return el.animate(keyframes, { fill: 'both', ...options });
}

/** Counts a number up/down with rAF. `render(value)` writes the text. Resolves when done. */
export function countUp(from, to, render, duration = cssMs('--dur-countup', 700)) {
  if (!motionOK() || from === to || duration <= 1) { render(to); return Promise.resolve(); }
  return new Promise((resolve) => {
    // The clock starts at the FIRST frame's own timestamp. A rAF timestamp can be earlier than a performance.now() read
    // just before it (the frame began before the call, and much earlier in a throttled or backgrounded page): with
    // performance.now() as the start, p went below 0 and the cubic easing threw the shown amount far outside the
    // from..to range for a frame (e.g. ₪108,373 while ₪9,000 counted down to ₪3,500). p is also clamped to 0..1.
    let start = null;
    const tick = (now) => {
      if (start === null) start = now;
      const p = Math.min(1, Math.max(0, (now - start) / duration));
      const eased = 1 - (1 - p) ** 3;
      render(Math.round(from + (to - from) * eased));
      if (p < 1) requestAnimationFrame(tick); else resolve();
    };
    requestAnimationFrame(tick);
  });
}

/**
 * Floating "+₪1,200" pill.
 * `within` (the board plaza): the pill is confined to that box (spec 4.9): it starts 12px + 16px under the plaza's top edge, drifts
 * up at most 16px (never above the plaza top + 12px), its width is capped to the plaza width - 24px, so it can never cover the top
 * tile row, the HUD or a pawn. Reduced motion: it fades in place. Without `within` it rises 40px from the anchor (legacy).
 */
export function floatText(anchor, node, tone = 'income', { within = null, below = null, duration = 1200 } = {}) {
  const layer = document.getElementById('fx-layer');
  if (!layer || !(anchor || within)) return Promise.resolve();
  const el = h('div', { class: `float-text float-${tone}`, 'aria-hidden': 'true', 'data-float': '' }, node);
  layer.append(el);
  const vw = document.documentElement.clientWidth || 360;
  let x; let y; let travel;
  if (within) {
    const p = within.getBoundingClientRect();
    el.style.maxInlineSize = `${Math.max(80, p.width - 24)}px`;
    const half = (el.offsetWidth || 120) / 2;
    x = p.left + p.width / 2;
    travel = motionOK() ? 16 : 0;
    y = p.top + 12 + travel; // ends at p.top + 12
    x = Math.min(Math.max(x, p.left + 12 + half), p.right - 12 - half);
  } else if (below) {
    // legacy placement (v2 B2): just under the HUD's bottom edge, drifting DOWN a few pixels, so it never covers the HUD text
    const r = anchor.getBoundingClientRect();
    const half = (el.offsetWidth || 120) / 2;
    x = Math.min(Math.max(r.left + r.width / 2, half + 8), vw - half - 8);
    y = below.getBoundingClientRect().bottom + 6;
    travel = motionOK() ? -20 : 0;
  } else {
    const r = anchor.getBoundingClientRect();
    const half = (el.offsetWidth || 120) / 2;
    x = Math.min(Math.max(r.left + r.width / 2, half + 8), vw - half - 8);
    y = r.top;
    travel = motionOK() ? 40 : 0;
  }
  const base = `translate(${x}px, ${y}px)`;
  const fadeAt = Math.max(0.5, 1 - 300 / duration);
  const a = animate(el, [
    { transform: `${base} translate(-50%, 0)`, opacity: 0 },
    { transform: `${base} translate(-50%, ${-travel * 0.3}px)`, opacity: 1, offset: 0.15 },
    { transform: `${base} translate(-50%, ${-travel * fadeAt}px)`, opacity: 1, offset: fadeAt },
    { transform: `${base} translate(-50%, ${-travel}px)`, opacity: 0 },
  ], { duration: motionOK() ? duration : 900, easing: 'cubic-bezier(.16,1,.3,1)' });
  const done = () => el.remove();
  a.finished.then(done, done);
  return a.finished.catch(() => {});
}

/** Coin burst flying from a rect toward a target element (e.g. the statement button). */
export function coinBurst(fromEl, toEl, count = 10) {
  const layer = document.getElementById('fx-layer');
  if (!layer || !fromEl) return Promise.resolve();
  const a = fromEl.getBoundingClientRect();
  const b = (toEl || fromEl).getBoundingClientRect();
  const sx = a.left + a.width / 2;
  const sy = a.top + a.height / 2;
  const tx = b.left + b.width / 2;
  const ty = b.top + b.height / 2;
  const n = motionOK() ? count : 1;
  const jobs = [];
  for (let i = 0; i < n; i++) {
    const coin = h('img', { class: 'fx-coin', src: coinSmall, alt: '', 'aria-hidden': 'true', width: 22, height: 22 });
    layer.append(coin);
    const spread = (Math.random() - 0.5) * 140;
    const up = 40 + Math.random() * 80;
    const kf = motionOK()
      ? [
        { transform: `translate(${sx}px, ${sy}px) scale(.6)`, opacity: 0 },
        { transform: `translate(${sx + spread}px, ${sy - up}px) scale(1.1)`, opacity: 1, offset: 0.35 },
        { transform: `translate(${tx}px, ${ty}px) scale(.5)`, opacity: 0.2 },
      ]
      : [{ transform: `translate(${tx}px, ${ty}px)`, opacity: 0 }, { transform: `translate(${tx}px, ${ty}px)`, opacity: 1 }, { transform: `translate(${tx}px, ${ty}px)`, opacity: 0 }];
    const anim = animate(coin, kf, { duration: 520 + i * 25, delay: i * 30, easing: 'cubic-bezier(.4,0,.3,1)' });
    const rm = () => coin.remove();
    anim.finished.then(rm, rm);
    jobs.push(anim.finished.catch(() => {}));
  }
  return Promise.all(jobs);
}

const CONFETTI_COLORS = ['#F2B53A', '#FFD479', '#E8702A', '#4FD6A0', '#FF9CCB', '#4DA3FF', '#F0524A', '#FFFFFF'];
/** 40 DOM confetti pieces animated with transforms only. Static sparkles under reduced motion. */
export function confetti(container, count = 40) {
  const layer = h('div', { class: 'confetti', 'aria-hidden': 'true' });
  container.append(layer);
  const W = container.clientWidth || 360;
  const H = container.clientHeight || 700;
  if (!motionOK()) {
    for (let i = 0; i < 14; i++) {
      const s = h('span', { class: 'sparkle' });
      s.style.insetInlineStart = `${(i * 37) % 100}%`;
      s.style.insetBlockStart = `${(i * 53) % 60}%`;
      layer.append(s);
    }
    return layer;
  }
  for (let i = 0; i < count; i++) {
    const p = h('i', { class: 'confetti-piece' });
    p.style.background = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
    p.style.borderRadius = i % 3 === 0 ? '50%' : '2px';
    layer.append(p);
    const x = Math.random() * W;
    const drift = (Math.random() - 0.5) * 160;
    const rot = (Math.random() - 0.5) * 1080;
    const dur = cssMs('--dur-confetti', 2800) * (0.7 + Math.random() * 0.6);
    animate(p, [
      { transform: `translate(${x}px, -30px) rotate(0deg)`, opacity: 1 },
      { transform: `translate(${x + drift}px, ${H * 0.55}px) rotate(${rot / 2}deg)`, opacity: 1, offset: 0.6 },
      { transform: `translate(${x + drift * 1.4}px, ${H + 30}px) rotate(${rot}deg)`, opacity: 0.8 },
    ], { duration: dur, delay: Math.random() * 900, easing: 'cubic-bezier(.3,.2,.5,1)', iterations: 2 });
  }
  return layer;
}

/** Error shake: 6px x2, or an opacity blink under reduced motion. */
export function shake(el) {
  if (!el) return Promise.resolve();
  const kf = motionOK()
    ? [{ transform: 'translateX(0)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(0)' }]
    : [{ opacity: 1 }, { opacity: 0.4 }, { opacity: 1 }];
  return animate(el, kf, { duration: cssMs('--dur-fast', 180) * 2.5 + 40 }).finished.catch(() => {});
}

export function pulse(el, scale = 1.12) {
  if (!el || !motionOK()) return Promise.resolve();
  return animate(el, [{ transform: 'scale(1)' }, { transform: `scale(${scale})` }, { transform: 'scale(1)' }], { duration: 420, easing: 'cubic-bezier(.34,1.56,.64,1)' }).finished.catch(() => {});
}

/** Wait helper that collapses under reduced motion. */
export const pause = (ms) => new Promise((r) => setTimeout(r, motionOK() ? ms : Math.min(ms, 30)));

/**
 * A toast never covers a button: it is lifted just above the highest tappable control it would sit on (the roll button, the hand-over
 * button, a card's buttons). When there is no room above (or it still overlaps), it becomes non-interactive and loses its button.
 * Returns true when the toast is clear of every control.
 */
export function placeToast(layer, el) {
  el.style.marginBlockEnd = '0px';
  el.classList.remove('is-passive');
  const w = el.getBoundingClientRect();
  el.style.visibility = 'hidden'; // out of the hit test while measuring: the toast itself must not count as 'on top' of a control
  const base = layer.getBoundingClientRect().bottom;
  const hgt = el.offsetHeight;
  const controls = [...document.querySelectorAll('button, [role="button"], a[href], input, [data-action]')].filter((c) => {
    if (el.contains(c) || c.closest('[inert]')) return false;
    const r = c.getBoundingClientRect();
    if (r.width === 0 || r.height === 0 || getComputedStyle(c).visibility === 'hidden') return false;
    const hit = document.elementFromPoint(Math.min(Math.max(r.left + r.width / 2, 0), innerWidth - 1), Math.min(Math.max(r.top + r.height / 2, 0), innerHeight - 1));
    return !!hit && (c === hit || c.contains(hit));
  }).map((c) => c.getBoundingClientRect());
  const hits = (bottom) => controls.filter((r) => r.left < w.right - 0.5 && r.right > w.left + 0.5 && r.top < bottom - 0.5 && r.bottom > bottom - hgt + 0.5);
  let bottom = base;
  for (let i = 0; i < 6; i += 1) {
    const over = hits(bottom);
    if (!over.length) break;
    bottom = Math.min(...over.map((r) => r.top)) - 8;
  }
  el.style.visibility = '';
  const clear = hits(bottom).length === 0 && bottom - hgt >= 8;
  if (clear) el.style.marginBlockEnd = `${Math.round(base - bottom)}px`;
  else { el.classList.add('is-passive'); el.querySelector('.toast-btn')?.setAttribute('tabindex', '-1'); }
  return clear;
}

/** Short, polite status toast (e.g. "copied"). */
export function toast(text, ms = 2200, { action = null } = {}) {
  const layer = document.getElementById('toast-layer');
  if (!layer) return;
  // an action ({ label, onClick }) makes the toast tappable: a button inside it (the layer itself never takes taps)
  const el = h('div', { class: `toast${action ? ' toast-action' : ''}`, role: 'status' }, text,
    action ? h('button', { type: 'button', class: 'toast-btn', 'data-action': 'toast-action', onClick: () => { action.onClick(); el.remove(); } }, action.label) : null);
  layer.append(el);
  placeToast(layer, el);
  // a sheet may still be sliding in or a new layer may open under it: the toast keeps stepping aside while it lives
  const keep = action ? setInterval(() => { if (!el.isConnected) clearInterval(keep); else placeToast(layer, el); }, 200) : 0;
  animate(el, [{ opacity: 0, transform: motionOK() ? 'translateY(12px)' : 'none' }, { opacity: 1, transform: 'none' }], { duration: 200 });
  setTimeout(() => {
    clearInterval(keep);
    animate(el, [{ opacity: 1 }, { opacity: 0 }], { duration: 200 }).finished.then(() => el.remove(), () => el.remove());
  }, ms);
}
