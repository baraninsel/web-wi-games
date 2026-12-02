import { BALL_R, G, NET_H, DOUBLES_HALF_W, STEP } from './constants.js';

const SPIN_BOUNCE = {
  top: { rest: 0.76, fric: 0.9 },
  flat: { rest: 0.7, fric: 0.82 },
  slice: { rest: 0.56, fric: 0.7 },
};
const DRAG = 0.04;

export function makeBall() {
  return { x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0, spin: 'flat', spinAcc: 0, netHit: false, bounces: 0, rolling: false };
}

export function cloneBall(b) {
  return { ...b };
}

/** Bir fizik adımı. events dizisine {type:'bounce'|'net', ...} ekler. */
export function stepBall(b, dt, events) {
  if (b.rolling) {
    const f = Math.max(0, 1 - 1.5 * dt);
    b.vx *= f; b.vz *= f;
    b.x += b.vx * dt; b.z += b.vz * dt;
    return;
  }
  b.vy -= (G + b.spinAcc) * dt;
  const d = 1 - DRAG * dt;
  b.vx *= d; b.vz *= d;
  const pz = b.z;
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  b.z += b.vz * dt;

  // File
  if (!b.netHit && pz !== 0 && Math.sign(pz) !== Math.sign(b.z)) {
    if (b.y < NET_H + BALL_R && Math.abs(b.x) < DOUBLES_HALF_W + 0.9 && b.y > 0) {
      b.netHit = true;
      b.z = Math.sign(pz) * 0.06;
      b.vz = -b.vz * 0.1;
      b.vx *= 0.3;
      b.vy = Math.min(b.vy, 0) * 0.2;
      events && events.push({ type: 'net', x: b.x, y: b.y });
    }
  }

  // Zemin
  if (b.y < BALL_R && b.vy < 0) {
    b.y = BALL_R;
    const s = SPIN_BOUNCE[b.spin] || SPIN_BOUNCE.flat;
    const surf = b.surf || { rest: 1, fric: 1 };
    const impact = -b.vy;
    b.vy = impact * s.rest * surf.rest;
    const f = Math.min(1, s.fric * surf.fric);
    b.vx *= f; b.vz *= f;
    if (b.spin === 'top') { b.vx *= 1.06; b.vz *= 1.06; }
    b.spinAcc *= 0.3;
    b.bounces++;
    events && events.push({ type: 'bounce', x: b.x, z: b.z, impact, n: b.bounces });
    if (b.vy < 0.6) { b.vy = 0; b.rolling = true; }
  }
}

/** Topun gelecekteki yolunu hesaplar (aynı sabit adımla => birebir aynı sonuç). */
export function predict(b, maxT = 3.2) {
  const c = cloneBall(b);
  const out = [];
  const ev = [];
  let firstBounce = null;
  let netHit = false;
  for (let t = STEP; t <= maxT; t += STEP) {
    ev.length = 0;
    stepBall(c, STEP, ev);
    for (const e of ev) {
      if (e.type === 'bounce' && !firstBounce) firstBounce = { x: e.x, z: e.z, t };
      if (e.type === 'net') netHit = true;
    }
    out.push({ t, x: c.x, y: c.y, z: c.z, bounces: c.bounces, netHit: c.netHit });
    if (c.bounces >= 2 || c.rolling) break;
  }
  return { path: out, firstBounce, netHit };
}
