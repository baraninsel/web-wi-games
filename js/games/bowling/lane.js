// Pist üzerindeki top fiziği: kayma -> kanca -> yuvarlanma.
// Topun alt noktasının zemine göre kayma hızı u = v + ω × (−R ŷ) sürtünmeyle sıfıra iner.
// Yağlı bölümde sürtünme çok düşüktür (top kayar), kuru bölümde yüksektir (falso tutar ve top döner).
import { BALL_R, G, LANE_HALF, OIL_LEN, STEP, HEAD_Z, HANDOFF_Z, GUTTER_W } from './constants.js';

const K = 0.4; // dolu küre: I = K·M·R²
const ROLL_RES = 0.007; // yuvarlanma direnci (g cinsinden)

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Yağ deseni: ortası daha yağlı (ev deseni), sonlara doğru incelir. */
export function friction(x, z) {
  const d = -z; // faul çizgisinden uzaklık
  const outside = smooth(0.22, 0.48, Math.abs(x));
  const oil = 0.032 + 0.035 * outside;
  const dry = 0.19;
  return oil + (dry - oil) * smooth(OIL_LEN - 2.2, OIL_LEN + 0.6, d);
}

/**
 * Atış başlangıç durumu.
 * x: faul çizgisindeki yanal konum, speed m/s, ang rad (+ sağa), spin −1..1 (+ sola kanca).
 */
export function launch({ x, speed, ang, spin }) {
  const vx = speed * Math.sin(ang);
  const vz = -speed * Math.cos(ang);
  // İleri dönüş: top elden biraz dönerek çıkar; yan dönüş falsoyu taşır.
  const fwd = 0.5;
  return {
    x, y: BALL_R, z: -0.15,
    vx, vy: 0, vz,
    wx: fwd * vz / BALL_R,
    wy: spin * 6,
    wz: spin * 15,
    rolling: false, gutter: 0, t: 0,
    hookStartZ: null,
  };
}

/** Bir sabit adım. Topun oluğa düşüp düşmediğini b.gutter ile (−1/1) işaretler. */
export function stepLane(b, dt = STEP) {
  b.t += dt;
  if (b.gutter) {
    // Olukta düz ilerler
    b.vx = 0;
    b.x += (b.gutter * (LANE_HALF + GUTTER_W / 2) - b.x) * Math.min(1, dt * 8);
    b.y += (BALL_R - 0.07 - b.y) * Math.min(1, dt * 10);
    const s = Math.hypot(b.vz);
    b.vz *= Math.max(0, 1 - 0.02 * dt);
    b.wx = b.vz / BALL_R; b.wz = 0; b.wy *= 0.98;
    b.z += b.vz * dt;
    void s;
    return;
  }
  const ux = b.vx + BALL_R * b.wz;
  const uz = b.vz - BALL_R * b.wx;
  const u = Math.hypot(ux, uz);
  const mu = friction(b.x, b.z);
  const dec = mu * G;
  if (u > 0.003) {
    const maxDu = (1 + 1 / K) * dec * dt;
    let ax, az;
    if (u <= maxDu) {
      // bu adımda kayma biter: tam yuvarlanmaya geç
      ax = -ux / (1 + 1 / K) / dt;
      az = -uz / (1 + 1 / K) / dt;
    } else {
      ax = -dec * ux / u;
      az = -dec * uz / u;
    }
    b.vx += ax * dt; b.vz += az * dt;
    b.wz += ax / (K * BALL_R) * dt;
    b.wx += -az / (K * BALL_R) * dt;
    if (b.hookStartZ == null && Math.abs(ax) > 0.6) b.hookStartZ = b.z;
    b.rolling = false;
  } else {
    b.rolling = true;
  }
  // yuvarlanma direnci + eksen dönüşünün yavaşça sönmesi
  const v = Math.hypot(b.vx, b.vz);
  if (v > 0.05) {
    const k = Math.max(0, 1 - ROLL_RES * G * dt / v);
    b.vx *= k; b.vz *= k;
    if (b.rolling) { b.wx = b.vz / BALL_R; b.wz = -b.vx / BALL_R; }
  }
  b.wy *= 1 - 0.15 * dt;
  b.x += b.vx * dt;
  b.z += b.vz * dt;
  if (Math.abs(b.x) > LANE_HALF + 0.02) b.gutter = Math.sign(b.x);
}

/** Topu pinlere (veya oluk sonuna) kadar ilerletir, yolu döndürür. */
export function simulateLane(start, untilZ = HEAD_Z) {
  const b = { ...start };
  const path = [];
  let i = 0;
  while (b.z > untilZ && b.t < 8 && Math.hypot(b.vx, b.vz) > 0.2) {
    stepLane(b);
    if ((i++ & 7) === 0) path.push({ x: b.x, z: b.z });
  }
  return { ball: b, path };
}

/**
 * Bilgisayar ve yardım için: verilen konum/hız/falso ile topun hedef x'e
 * (baş lobut hizasında) ulaşması için gereken atış açısını bulur.
 */
export function solveAngle({ x, speed, spin }, targetX) {
  let lo = -0.12, hi = 0.12;
  const at = (ang) => {
    const r = simulateLane(launch({ x, speed, ang, spin }), HEAD_Z);
    return r.ball.gutter ? r.ball.gutter * 9 : r.ball.x;
  };
  for (let i = 0; i < 26; i++) {
    const mid = (lo + hi) / 2;
    if (at(mid) < targetX) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

export { HANDOFF_Z };
