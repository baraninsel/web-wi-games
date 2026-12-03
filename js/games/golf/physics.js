// Golf topu fiziği: hava direnci + Magnus kaldırması, rüzgâr, zemine göre zıplama / yuvarlanma,
// eğimler, ağaçlar, delik (cup) yakalama, su ve saha dışı. Atışın tamamı önceden hesaplanır,
// render bu yolu oynatır.
import { G, BALL_R, BALL_M, AIR_RHO, BALL_A, CUP_R, STEP, RPM, S, SURF, CLUBS } from './constants.js';
import { mulberry32 } from './rng.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const K_AIR = (0.5 * AIR_RHO * BALL_A) / BALL_M;
const DEG = Math.PI / 180;

/** Hava kuvvetleri katsayıları (spin oranı S = Rω/v) */
const cd = (sr) => 0.235 + 0.2 * Math.min(sr, 0.5);
const cl = (sr) => { const s = Math.min(sr, 0.35); return Math.max(0, 1.75 * s - 2.2 * s * s); };

/**
 * Atış: hole, p0 {x,y,z} (topun merkezi), v0 {x,y,z}, spin {x,y,z} (rad/s, açısal hız vektörü)
 * opts: { rngSeed, wind, maxT, sampleDt }
 * Döner: { path: Float32Array [t,x,y,z]*, events: [{t, type, ...}], rest: {x,y,z}, outcome, surface, carry, total }
 */
export function simulate(hole, p0, v0, spin, opts = {}) {
  const rng = mulberry32((opts.rngSeed ?? 1) >>> 0);
  const wind = opts.wind || hole.wind || { x: 0, z: 0 };
  const maxT = opts.maxT ?? 40;
  const sampleDt = opts.sampleDt ?? 1 / 60;
  const p = { ...p0 };
  const v = { ...v0 };
  const w = { ...spin };
  const path = [];
  const events = [];
  let t = 0, nextSample = 0;
  let mode = 'air'; // air | roll
  let carry = null;
  let outcome = 'rest';
  let lastDry = { x: p0.x, y: p0.y, z: p0.z };
  let stillT = 0;
  let inTree = new Set();
  let surf = hole.surfaceAt(p.x, p.z);
  const start = { x: p0.x, z: p0.z };
  const pin = hole.pin;
  const push = () => { path.push(t, p.x, p.y, p.z); };
  push();

  const dt = STEP;
  while (t < maxT) {
    t += dt;
    if (mode === 'air') {
      // hava hızı (yerden 0..3 m arasında rüzgâr artar)
      const wk = clamp((p.y - hole.heightAt(p.x, p.z)) / 6 + 0.35, 0.35, 1);
      const rx = v.x - wind.x * wk, ry = v.y, rz = v.z - wind.z * wk;
      const sp = Math.hypot(rx, ry, rz) || 1e-6;
      const wm = Math.hypot(w.x, w.y, w.z);
      const sr = (BALL_R * wm) / sp;
      const D = K_AIR * cd(sr) * sp;
      let ax = -D * rx, ay = -D * ry - G, az = -D * rz;
      if (wm > 1) {
        // Magnus: ω̂ × v̂ yönünde
        const L = K_AIR * cl(sr) * sp * sp;
        let mx = w.y * rz - w.z * ry, my = w.z * rx - w.x * rz, mz = w.x * ry - w.y * rx;
        const mm = Math.hypot(mx, my, mz) || 1;
        ax += (L * mx) / mm; ay += (L * my) / mm; az += (L * mz) / mm;
      }
      v.x += ax * dt; v.y += ay * dt; v.z += az * dt;
      p.x += v.x * dt; p.y += v.y * dt; p.z += v.z * dt;
      // spin azalması (~%4/sn)
      const decay = Math.exp(-dt / 24);
      w.x *= decay; w.y *= decay; w.z *= decay;

      // ağaçlar
      treeHits();

      // su yüzeyi
      const wl = hole.waterLevelAt(p.x, p.z);
      if (wl > -1e8 && p.y - BALL_R <= wl) {
        p.y = wl; push();
        events.push({ t, type: 'splash', x: p.x, y: wl, z: p.z });
        outcome = 'water';
        if (carry == null) carry = Math.hypot(p.x - start.x, p.z - start.z);
        break;
      }

      const gh = hole.heightAt(p.x, p.z);
      if (p.y - BALL_R <= gh) {
        surf = hole.surfaceAt(p.x, p.z);
        if (carry == null) { carry = Math.hypot(p.x - start.x, p.z - start.z); events.push({ t, type: 'land', x: p.x, y: gh, z: p.z, surf }); }
        if (surf === S.WATER) { outcome = 'water'; p.y = gh + BALL_R; push(); events.push({ t, type: 'splash', x: p.x, y: gh, z: p.z }); break; }
        // doğrudan deliğe düşme
        const dh = Math.hypot(p.x - pin.x, p.z - pin.z);
        if (dh < CUP_R + 0.01 && Math.hypot(v.x, v.z) < 4.5) { holed(); break; }
        if (dh < CUP_R + 0.025 && Math.hypot(v.x, v.z) < 6) {
          // bayrak direğine / delik kenarına çarpıp düşebilir
          if (rng() < 0.55) { holed(); break; }
        }
        p.y = gh + BALL_R;
        bounce(surf);
      }
    } else {
      // yuvarlanma: zemine yapışık, eğim + yuvarlanma direnci
      const n = hole.normalAt(p.x, p.z);
      surf = hole.surfaceAt(p.x, p.z);
      const sp = SURF[surf];
      if (surf === S.WATER) {
        const wl = hole.waterLevelAt(p.x, p.z);
        p.y = wl > -1e8 ? wl : p.y;
        push();
        events.push({ t, type: 'splash', x: p.x, y: p.y, z: p.z });
        outcome = 'water';
        break;
      }
      // yerçekiminin yüzeye paralel bileşeni (5/7: yuvarlanan küre)
      const gx = G * n.x * n.y, gz = G * n.z * n.y; // −g·(ŷ − (ŷ·n)n) yatay izdüşümü
      let ax = (5 / 7) * gx, az = (5 / 7) * gz;
      const vh = Math.hypot(v.x, v.z);
      const fr = sp.roll * G * n.y;
      if (vh > 1e-4) {
        ax -= (fr * v.x) / vh; az -= (fr * v.z) / vh;
      }
      const nvx = v.x + ax * dt, nvz = v.z + az * dt;
      // sürtünme yön değiştirmesin (durma)
      if (vh > 1e-4 && nvx * v.x + nvz * v.z <= 0 && Math.hypot(gx, gz) * (5 / 7) < fr * 1.15) {
        v.x = 0; v.z = 0;
      } else if (vh <= 1e-4 && Math.hypot(gx, gz) * (5 / 7) < fr * 1.15) {
        v.x = 0; v.z = 0;
      } else { v.x = nvx; v.z = nvz; }
      const ox = p.x, oz = p.z;
      p.x += v.x * dt; p.z += v.z * dt;
      // delik
      const cupRes = cupCheck(ox, oz);
      if (cupRes === 'in') { holed(); break; }
      const gh = hole.heightAt(p.x, p.z);
      // tümsekten havalanma: zemin aşağı kaçarsa uçuşa geç
      const vyExpect = -(n.x * v.x + n.z * v.z) / Math.max(n.y, 0.3);
      v.y = vyExpect;
      if (p.y - BALL_R > gh + 0.02 && vh > 3) { mode = 'air'; }
      else p.y = gh + BALL_R;
      treeHits();
      if (Math.hypot(v.x, v.z) < 0.02) {
        stillT += dt;
        if (stillT > 0.25) break;
      } else stillT = 0;
    }
    if (surf !== S.WATER && surf !== S.OOB && mode === 'roll') lastDry = { x: p.x, y: p.y, z: p.z };
    if (t >= nextSample) { push(); nextSample += sampleDt; }
  }
  push();

  function holed() {
    outcome = 'holed';
    p.x = pin.x; p.z = pin.z; p.y = pin.y + BALL_R;
    events.push({ t, type: 'cup', x: pin.x, y: pin.y, z: pin.z });
    push();
    // deliğin içine düş
    t += 0.12; p.y = pin.y - 0.08; push();
  }

  function cupCheck(ox, oz) {
    // hareket çizgisinin delik merkezine en yakın noktası
    const dx = p.x - ox, dz = p.z - oz;
    const L2 = dx * dx + dz * dz;
    let u = L2 > 0 ? ((pin.x - ox) * dx + (pin.z - oz) * dz) / L2 : 0;
    u = clamp(u, 0, 1);
    const cx = ox + dx * u, cz = oz + dz * u;
    const d = Math.hypot(pin.x - cx, pin.z - cz);
    if (d > CUP_R) return null;
    const vh = Math.hypot(v.x, v.z);
    // yakalama: hız ne kadar düşük ve merkeze ne kadar yakınsa o kadar kolay
    const off = d / CUP_R; // 0 merkez .. 1 kenar
    const vCap = 1.6 * Math.sqrt(Math.max(0, 1 - off * off)) + 0.25;
    if (vh < vCap) return 'in';
    if (!p._lipped) {
      p._lipped = true;
      // dudak: yön sapar, hız düşer
      const sgn = ((pin.x - cx) * dz - (pin.z - cz) * dx) > 0 ? -1 : 1;
      const ang = sgn * (0.35 + 0.6 * (1 - off)) * clamp(1.6 / vh, 0.2, 1);
      const c = Math.cos(ang), s = Math.sin(ang);
      const nx = v.x * c - v.z * s, nz = v.x * s + v.z * c;
      v.x = nx * 0.78; v.z = nz * 0.78;
      events.push({ t, type: 'lip', x: pin.x, z: pin.z });
    }
    return null;
  }

  function bounce(sf) {
    const n = hole.normalAt(p.x, p.z);
    const s = SURF[sf];
    const vn = v.x * n.x + v.y * n.y + v.z * n.z; // < 0 içeri
    if (vn >= 0) return;
    let tx = v.x - vn * n.x, ty = v.y - vn * n.y, tz = v.z - vn * n.z;
    // temas noktası hızı: u = v_t + ω × (−R n)
    const rnx = -BALL_R * n.x, rny = -BALL_R * n.y, rnz = -BALL_R * n.z;
    let ux = tx + (w.y * rnz - w.z * rny), uy = ty + (w.z * rnx - w.x * rnz), uz = tz + (w.x * rny - w.y * rnx);
    const um = Math.hypot(ux, uy, uz);
    // yumuşak zemin: hızlı inişte daha az sekme
    const e = s.e / (1 + Math.abs(vn) / 14);
    const Jmax = s.mu * (1 + e) * Math.abs(vn); // sürtünme impulsu sınırı (birim kütle)
    const Jroll = (2 / 7) * um; // kaymadan yuvarlanmaya geçiş için gereken
    const J = Math.min(Jmax, Jroll);
    if (um > 1e-6) {
      const ix = (-J * ux) / um, iy = (-J * uy) / um, iz = (-J * uz) / um;
      tx += ix; ty += iy; tz += iz;
      // Δω = (r × J) / I,  I = 2/5 m R²
      const k = 1 / ((2 / 5) * BALL_R * BALL_R);
      w.x += k * (rny * iz - rnz * iy); w.y += k * (rnz * ix - rnx * iz); w.z += k * (rnx * iy - rny * ix);
    }
    // çim topun inişte gömülmesi (pitch mark): dik inişte yatay hız daha çok kaybolur
    const vtm = Math.hypot(tx, ty, tz);
    const sinI = Math.abs(vn) / Math.hypot(vtm, vn);
    const plow = 1 - s.plow * sinI * Math.min(1, Math.abs(vn) / 6);
    tx *= plow; ty *= plow; tz *= plow;
    const nvn = -vn * e;
    v.x = tx + nvn * n.x; v.y = ty + nvn * n.y; v.z = tz + nvn * n.z;
    // sert zeminde topa küçük rastgelelik (tümsekler)
    if (sf !== S.GREEN) {
      const j = (sf === S.ROUGH || sf === S.DEEP ? 0.05 : 0.02) * Math.hypot(tx, tz);
      v.x += (rng() - 0.5) * j; v.z += (rng() - 0.5) * j;
    }
    events.push({ t, type: 'bounce', x: p.x, y: p.y - BALL_R, z: p.z, surf: sf, v: Math.abs(vn) });
    if (nvn < 0.6 || sf === S.SAND) {
      mode = 'roll';
      if (sf === S.SAND) { v.x *= 0.25; v.z *= 0.25; }
    }
  }

  function treeHits() {
    const near = hole.treesNear(p.x, p.z);
    for (const tr of near) {
      const dx = p.x - tr.x, dz = p.z - tr.z;
      const dh = Math.hypot(dx, dz);
      if (dh > tr.r + 0.5) { inTree.delete(tr); continue; }
      const yy = p.y - tr.y;
      // gövde
      const trunkTop = tr.kind === 'palm' ? tr.h * 0.9 : tr.h * 0.42;
      if (dh < 0.28 && yy > 0 && yy < trunkTop) {
        const nx = dx / (dh || 1), nz = dz / (dh || 1);
        const vn = v.x * nx + v.z * nz;
        if (vn < 0) { v.x -= 1.5 * vn * nx; v.z -= 1.5 * vn * nz; v.x *= 0.6; v.z *= 0.6; }
        p.x = tr.x + nx * 0.3; p.z = tr.z + nz * 0.3;
        events.push({ t, type: 'trunk', x: p.x, y: p.y, z: p.z });
        continue;
      }
      // taç
      let inside = false;
      if (tr.kind === 'pine' || tr.kind === 'snowpine') {
        const y0 = tr.h * 0.22, y1 = tr.h;
        if (yy > y0 && yy < y1) inside = dh < tr.r * (1 - (yy - y0) / (y1 - y0)) * 1.05;
      } else if (tr.kind === 'palm') {
        inside = Math.abs(yy - tr.h * 0.92) < 0.9 && dh < tr.r;
      } else {
        const cy = tr.h * 0.66, ry = tr.h * 0.38;
        inside = (dh * dh) / (tr.r * tr.r) + ((yy - cy) * (yy - cy)) / (ry * ry) < 1;
      }
      if (inside) {
        if (!inTree.has(tr)) { inTree.add(tr); events.push({ t, type: 'leaves', x: p.x, y: p.y, z: p.z }); }
        // yapraklar topu yavaşlatır ve saptırır
        const k = Math.exp(-dt * 9);
        v.x *= k; v.y *= k; v.z *= k;
        v.x += (rng() - 0.5) * 6 * dt * 10; v.z += (rng() - 0.5) * 6 * dt * 10;
        w.x *= 0.98; w.y *= 0.98; w.z *= 0.98;
      } else inTree.delete(tr);
    }
  }

  surf = outcome === 'holed' ? S.GREEN : hole.surfaceAt(p.x, p.z);
  if (outcome === 'rest' && surf === S.OOB) outcome = 'oob';
  if (outcome === 'rest' && surf === S.WATER) outcome = 'water';
  const total = Math.hypot(p.x - start.x, p.z - start.z);
  return {
    path: Float32Array.from(path), events, rest: { x: p.x, y: p.y, z: p.z }, outcome, surface: surf,
    carry: carry ?? total, total, lastDry, duration: t,
  };
}

/* ---------------------------------------------------------- atış kurma */

/** Düz zemin + rüzgârsız taşıma mesafesi (hız v, açı, spin rpm) */
const FLAT = {
  heightAt: () => 0, normalAt: () => ({ x: 0, y: 1, z: 0 }), surfaceAt: () => S.FAIRWAY, waterLevelAt: () => -Infinity,
  treesNear: () => [], pin: { x: 1e6, y: 0, z: 1e6 }, wind: { x: 0, z: 0 },
};
export function flatCarry(speed, launchDeg, spinRpm) {
  const a = launchDeg * DEG;
  const r = simulate(FLAT, { x: 0, y: BALL_R, z: 0 }, { x: 0, y: Math.sin(a) * speed, z: -Math.cos(a) * speed }, { x: spinRpm * RPM, y: 0, z: 0 }, { maxT: 15, fast: true });
  return { carry: r.carry, total: r.total };
}

// Her sopa için tam vuruş hızı ve hız -> taşıma tablosu (bir kez hesaplanır)
let TABLE = null;
export function clubTable() {
  if (TABLE) return TABLE;
  TABLE = CLUBS.map((c) => {
    if (c.putter) return { ...c, vFull: 0, rows: [] };
    let lo = 10, hi = 95;
    for (let i = 0; i < 26; i++) {
      const mid = (lo + hi) / 2;
      if (flatCarry(mid, c.launch, c.spin).carry < c.carry) lo = mid; else hi = mid;
    }
    const vFull = (lo + hi) / 2;
    const rows = [];
    for (let k = 0; k <= 24; k++) {
      const f = 0.15 + (k / 24) * 1.0; // 0.15..1.15 hız oranı
      const fc = flatCarry(vFull * f, c.launch, c.spin * (0.55 + 0.45 * f));
      rows.push({ f, carry: fc.carry, total: fc.total });
    }
    return { ...c, vFull, rows, total: flatCarry(vFull, c.launch, c.spin).total };
  });
  return TABLE;
}

/** Güç (0..1.15) -> hız oranı: güç, mesafe oranına doğrusal karşılık gelsin diye tablodan ters çevrilir. */
export function speedFrac(clubIdx, power) {
  const c = clubTable()[clubIdx];
  const target = c.carry * Math.max(0.03, power <= 1 ? power : 1 + (power - 1) * 0.6);
  const rows = c.rows;
  if (target <= rows[0].carry) return rows[0].f * (target / rows[0].carry);
  for (let i = 1; i < rows.length; i++) {
    if (rows[i].carry >= target) {
      const a = rows[i - 1], b = rows[i];
      return a.f + ((target - a.carry) / (b.carry - a.carry)) * (b.f - a.f);
    }
  }
  return rows[rows.length - 1].f;
}

/** Putter: yuvarlanma mesafesi d (düz green) için çıkış hızı */
export function puttSpeed(d) { return Math.sqrt(2 * SURF[S.GREEN].roll * G * Math.max(0.05, d)); }

/** Putter menzili: topun deliğe uzaklığına göre (Wii'deki gibi kademeli) */
export function puttRange(dist) {
  for (const r of [3, 6, 10, 15, 22, 30, 45]) if (r >= dist * 1.25) return r;
  return 60;
}

/**
 * Vuruş -> topun başlangıç hızı ve spini.
 * shot: { club, power (0..1.15), aim (rad, dünya yönü: 0 = −z), face (°, + sola kapalı), path (° + sola), lie (zemin) }
 */
export function launchFor(shot, ctx = {}) {
  const tbl = clubTable();
  const c = tbl[shot.club];
  const face = shot.face || 0, path = shot.path || 0;
  if (c.putter) {
    const dir = shot.aim + (0.9 * face + 0.1 * path) * DEG;
    const d = (ctx.puttRange || 10) * clamp(shot.power, 0, 1.15);
    const sp = puttSpeed(d);
    // yuvarlanma: ω = v/R (kaymasız)
    return { v: { x: -Math.sin(dir) * sp, y: 0, z: -Math.cos(dir) * sp }, w: { x: 0, y: 0, z: 0 }, putt: true, dir, speed: sp };
  }
  const lie = SURF[shot.lie ?? S.FAIRWAY];
  let lieMul = lie.lie;
  if (shot.lie === S.SAND && shot.club === 9) lieMul = 0.86; // kum kaması kumda iyi
  if (shot.lie === S.TEE || shot.lie === S.FAIRWAY) lieMul = 1;
  if (shot.club === 0 && shot.lie !== S.TEE) lieMul *= 0.93; // yerden driver
  const f = speedFrac(shot.club, shot.power) * lieMul;
  const speed = c.vFull * f;
  // çıkış yönü: yüz açısı baskın, yol etkisi az
  const start = shot.aim + (0.75 * face + 0.25 * path) * DEG;
  const launch = (c.launch + (shot.lie === S.SAND ? 4 : 0) + (shot.lie === S.ROUGH || shot.lie === S.DEEP ? 1.5 : 0)) * DEG;
  const dx = -Math.sin(start), dz = -Math.cos(start); // + açı = sola
  const v = { x: dx * Math.cos(launch) * speed, y: Math.sin(launch) * speed, z: dz * Math.cos(launch) * speed };
  // spin: geri dönüş ekseni = yatay, yöne dik (sağ el kuralı: ileri giderken top üstten geriye döner)
  const rpm = c.spin * (0.55 + 0.45 * Math.min(1.1, f)) * lie.spinLie;
  // yan dönüş: (yüz − yol) eksen eğimi, + = sola kıvrılır
  const tiltDeg = clamp((face - path) * 2.0 * (0.4 + c.curve), -38, 38);
  const tilt = tiltDeg * DEG;
  // backspin ekseni = sağ vektörü (ω × v yukarı kaldırır). ileri −z iken sağ +x
  const rx = -dz, rz = dx;
  const wm = rpm * RPM;
  // eksen yukarı doğru eğilirse (ω_y > 0) top sola kıvrılır
  const w = { x: rx * Math.cos(tilt) * wm, y: Math.sin(tilt) * wm, z: rz * Math.cos(tilt) * wm };
  return { v, w, speed, dir: start };
}

/** Yön açısı (+ = sola, 0 = −z) <-> vektör */
export const dirOf = (a) => ({ x: -Math.sin(a), z: -Math.cos(a) });
export const headingOf = (x, z) => Math.atan2(-x, -z);
