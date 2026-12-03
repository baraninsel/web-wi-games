// Ortak hareket sensörü kalibrasyonu (golf için; bowling aynı kayıtları kullanır):
//  - jiroskop eksen eşlemesi (48 olası sıra/işaret; yerçekiminin dönüşünden öğrenilir) -> 'salla.gmap'
//  - ivme işareti (sigma; telefona dik bakarken yerçekimi tepkisi yukarı olmalı) -> 'salla.sigma'

const PERMS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
export const MAPS = [];
for (const p of PERMS) for (const a of [1, -1]) for (const b of [1, -1]) for (const c of [1, -1]) MAPS.push({ p, s: [a, b, c] });
export const mapW = (m, w) => [m.s[0] * w[m.p[0]], m.s[1] * w[m.p[1]], m.s[2] * w[m.p[2]]];
export const store = {
  get(k, d) { try { const v = localStorage.getItem('salla.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('salla.' + k, JSON.stringify(v)); } catch (e) { /* yok say */ } },
};

export const DEG = Math.PI / 180;
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const norm = (a) => Math.hypot(a[0], a[1], a[2]);
export const unit = (a) => { const n = norm(a) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/* ---- kuaterniyonlar [w, x, y, z] ---- */
export const qmul = (a, b) => [
  a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
  a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
  a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
  a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
];
export const qconj = (q) => [q[0], -q[1], -q[2], -q[3]];
export const qnorm = (q) => { const n = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return [q[0] / n, q[1] / n, q[2] / n, q[3] / n]; };
/** Gövde çerçevesinde açısal hız w (rad/s) ile dt kadar ilerlet: q ← q ⊗ exp(w dt / 2) */
export function qstep(q, w, dt) {
  const a = norm(w) * dt;
  if (a < 1e-9) return q;
  const s = Math.sin(a / 2) / (norm(w) || 1);
  return qnorm(qmul(q, [Math.cos(a / 2), w[0] * s, w[1] * s, w[2] * s]));
}
/** q'nun eksen etrafındaki dönüş açısı (salınım-büküm ayrıştırması, radyan, −π..π) */
export function twistAngle(q, axis) {
  let a = 2 * Math.atan2(q[1] * axis[0] + q[2] * axis[1] + q[3] * axis[2], q[0]);
  if (a > Math.PI) a -= 2 * Math.PI;
  if (a < -Math.PI) a += 2 * Math.PI;
  return a;
}
/** q = r ⊗ t, t eksen etrafında: r'yi döndür */
export function removeTwist(q, axis) {
  const p = q[1] * axis[0] + q[2] * axis[1] + q[3] * axis[2];
  const t = qnorm([q[0], axis[0] * p, axis[1] * p, axis[2] * p]);
  return qmul(q, qconj(t));
}
export function qrot(q, v) {
  const r = qmul(qmul(q, [0, v[0], v[1], v[2]]), qconj(q));
  return [r[1], r[2], r[3]];
}

/**
 * Her devicemotion olayında feed() çağrılır. Döner: { t, dt, wRaw (°/s), w (°/s, eşlenmiş), a (m/s², sigma düzeltilmiş), n (|a|) }
 */
export class MotionCal {
  constructor() {
    this.sigma = store.get('sigma', 1);
    this.mapIdx = store.get('gmap', 0);
    this.mapErr = new Float64Array(MAPS.length);
    this.mapN = 0;
    this.prevCal = null;
    this.upEma = 0;
    this.calibrated = false;
    this.lastT = 0;
  }

  feed(e, now, { learnSigma = true } = {}) {
    const dt = this.lastT ? Math.min(0.05, (now - this.lastT) / 1000) : 0.016;
    this.lastT = now;
    const ag = e.accelerationIncludingGravity;
    const la = e.acceleration;
    const n = ag && ag.y != null ? Math.hypot(ag.x, ag.y, ag.z) : 0;
    if (learnSigma && n > 8.3 && n < 11.3) {
      const up = (ag.y * 0.6 + ag.z * 0.8) / n;
      this.upEma = this.upEma * 0.97 + up * 0.03;
      if (Math.abs(this.upEma) > 0.55) {
        const sg = this.upEma > 0 ? 1 : -1;
        if (sg !== this.sigma) store.set('sigma', sg);
        this.sigma = sg; this.calibrated = true;
      }
    }
    const rr = e.rotationRate;
    if (!rr) return null;
    const wRaw = [rr.beta || 0, rr.gamma || 0, rr.alpha || 0];
    let g = null;
    if (n) {
      if (la && la.x != null) g = [ag.x - la.x, ag.y - la.y, ag.z - la.z];
      else if (n > 8.6 && n < 11) g = [ag.x, ag.y, ag.z];
    }
    this._learnMap(now, wRaw, g);
    const w = mapW(MAPS[this.mapIdx], wRaw);
    const a = n ? [ag.x * this.sigma, ag.y * this.sigma, ag.z * this.sigma] : null;
    return { t: now, dt, wRaw, w, a, n };
  }

  _learnMap(t, wRaw, g) {
    const prev = this.prevCal;
    this.prevCal = { t, w: wRaw, g };
    if (!prev || !g || !prev.g) return;
    const dt = (t - prev.t) / 1000;
    if (dt <= 0.004 || dt > 0.06) return;
    const wm = [(wRaw[0] + prev.w[0]) / 2 * DEG, (wRaw[1] + prev.w[1]) / 2 * DEG, (wRaw[2] + prev.w[2]) / 2 * DEG];
    if (norm(wm) < 25 * DEG || norm(wm) > 1500 * DEG) return;
    const gm = scale([g[0] + prev.g[0], g[1] + prev.g[1], g[2] + prev.g[2]], 0.5);
    const act = scale(sub(g, prev.g), 1 / dt);
    const an = dot(act, act);
    if (an < 1) return;
    for (let i = 0; i < MAPS.length; i++) {
      const pred = scale(cross(mapW(MAPS[i], wm), gm), -1);
      const d = sub(act, pred);
      this.mapErr[i] = this.mapErr[i] * 0.995 + dot(d, d) / (an + dot(pred, pred));
    }
    this.mapN++;
    if (this.mapN % 20 === 0 && this.mapN >= 40) {
      let best = 0, second = -1;
      for (let i = 1; i < MAPS.length; i++) if (this.mapErr[i] < this.mapErr[best]) best = i;
      for (let i = 0; i < MAPS.length; i++) if (i !== best && (second < 0 || this.mapErr[i] < this.mapErr[second])) second = i;
      if (best !== this.mapIdx && this.mapErr[best] < 0.4 * this.mapErr[second]) {
        this.mapIdx = best;
        store.set('gmap', best);
      }
    }
  }
}
