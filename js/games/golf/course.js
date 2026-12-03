// Prosedürel golf sahaları: her tema için tohumlu 9 delik (6 tema × 9 = 54 delik) + rastgele "Karışık".
// Bir delik; yükseklik (heightAt), zemin türü (surfaceAt) ve render için alan değerleri (fields) verir.
// Koordinatlar: x yana, z ileri-geri (tee (0,0)'da, delik genelde −z yönünde), y yukarı.
import { mulberry32, hashStr, makeNoise } from './rng.js';
import { S, THEMES, PARS } from './constants.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export const FRINGE_W = 1.6;
export const COURSES = THEMES.map((t) => ({ id: t.id, name: t.name, emoji: t.emoji }));

/** Tema için 9 deliğin par sırası (tohumlu karışık, toplam par 36). */
export function courseLayout(themeIdx, seed = THEMES[themeIdx].seed) {
  const r = mulberry32(seed * 7919 + 3);
  const pars = PARS.slice();
  for (let i = pars.length - 1; i > 0; i--) { const j = (r() * (i + 1)) | 0; [pars[i], pars[j]] = [pars[j], pars[i]]; }
  return pars;
}

/**
 * themeIdx: 0..5, holeIdx: 0..8, seed: (isteğe bağlı) farklı saha için
 */
export function makeHole(themeIdx, holeIdx, seed = THEMES[themeIdx].seed) {
  const th = THEMES[themeIdx];
  const par = courseLayout(themeIdx, seed)[holeIdx % 9];
  const key = `${th.id}:${seed}:${holeIdx}`;
  for (let attempt = 0; attempt < 12; attempt++) {
    const h = buildHole(th, themeIdx, holeIdx, par, hashStr(key + ':' + attempt));
    if (h.valid) return h;
  }
  return buildHole(th, themeIdx, holeIdx, par, hashStr(key + ':x'), true);
}

function buildHole(th, themeIdx, holeIdx, par, seed, force = false) {
  const r = mulberry32(seed);
  const rr = (a, b) => a + (b - a) * r();
  const noise = makeNoise(seed ^ 0x9e3779b9);
  const noise2 = makeNoise(seed ^ 0x51ed27);

  /* ------------------------------------------------ hat (polyline) */
  const L = par === 3 ? rr(118, 182) : par === 4 ? rr(285, 385) : rr(430, 505);
  const segFr = par === 3 ? [1] : par === 4 ? (() => { const a = rr(0.55, 0.68); return [a, 1 - a]; })() : (() => { const a = rr(0.38, 0.46), b = rr(0.3, 0.36); return [a, b, 1 - a - b]; })();
  let head = rr(-0.14, 0.14);
  const pts = [{ x: 0, z: 0 }];
  const bends = [];
  segFr.forEach((f, i) => {
    if (i > 0) {
      const straight = r() < 0.25;
      const mag = straight ? rr(0, 0.1) : rr(0.2, 0.55);
      let sgn = r() < 0.5 ? -1 : 1;
      if (i === 2 && r() < 0.6) sgn = -Math.sign(bends[0] || 1); // S biçimi
      bends.push(sgn * mag);
      head += sgn * mag;
    }
    const p = pts[pts.length - 1];
    pts.push({ x: p.x + Math.sin(head) * L * f, z: p.z - Math.cos(head) * L * f });
  });
  const segs = [];
  let cum = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    segs.push({ a, b, len, dx: (b.x - a.x) / len, dz: (b.z - a.z) / len, s0: cum });
    cum += len;
  }
  const Ltot = cum;

  /** Hatta en yakın nokta: d (uzaklık), s (hat boyunca), side (+ sol/− sağ, ileri bakarken), past (yeşil arkası), pre (tee arkası) */
  const near = (x, z) => {
    let best = null;
    for (let i = 0; i < segs.length; i++) {
      const g = segs[i];
      const qx = x - g.a.x, qz = z - g.a.z;
      const tRaw = qx * g.dx + qz * g.dz;
      const t = clamp(tRaw, 0, g.len);
      const px = g.a.x + g.dx * t, pz = g.a.z + g.dz * t;
      const d = Math.hypot(x - px, z - pz);
      if (!best || d < best.d) {
        // ileri (dx,dz) için sol taraf: (dz, -dx)'in tersi... ileri −z iken sol −x
        const cr = g.dx * qz - g.dz * qx; // >0: ileri yöne göre sağ
        best = { d, s: g.s0 + t, side: cr > 0 ? -1 : 1, past: i === segs.length - 1 ? Math.max(0, tRaw - g.len) : 0, pre: i === 0 ? Math.max(0, -tRaw) : 0 };
      }
    }
    return best;
  };

  /* ------------------------------------------------ fairway */
  const wfBase = rr(th.wf[0], th.wf[1]);
  const wr = th.wr;
  const oob = th.oob;
  const fwStart = par === 3 ? (r() < 0.55 ? Ltot - rr(40, 60) : Infinity) : rr(18, 42);
  const wfAt = (s) => {
    let w = wfBase + 2.6 * noise(s / 45, 7.3);
    if (s > Ltot - 45) w *= lerp(1, 0.78, sstep(Ltot - 45, Ltot - 15, s));
    return w;
  };

  /* ------------------------------------------------ green */
  const last = segs[segs.length - 1];
  const C = pts[pts.length - 1];
  const ga = rr(12, 16.5), gb = rr(9.5, 13);
  const gAng = Math.atan2(last.dx, -last.dz) + rr(-0.35, 0.35);
  const gc = Math.cos(gAng), gs = Math.sin(gAng);
  // yerel: u ileri (delik yönü), v yan
  const gLocal = (x, z) => {
    const qx = x - C.x, qz = z - C.z;
    return { u: qx * gs - qz * gc, v: qx * gc + qz * gs };
  };
  const gWob = [rr(0, 6.28), rr(0, 6.28), rr(0.05, 0.12), rr(0.03, 0.08)];
  const greenM = (x, z) => {
    const { u, v } = gLocal(x, z);
    const th2 = Math.atan2(v, u);
    const wob = 1 + gWob[2] * Math.sin(2 * th2 + gWob[0]) + gWob[3] * Math.sin(3 * th2 + gWob[1]);
    const rho = Math.hypot(u / ga, v / gb) / wob;
    return (rho - 1) * Math.sqrt(ga * gb);
  };

  /* ------------------------------------------------ bunkerler */
  const bunkers = [];
  const addBunker = (x, z, rad, lobes = 2) => {
    const circles = [{ x, z, r: rad }];
    for (let k = 1; k < lobes; k++) {
      const a = rr(0, 6.28), d = rad * rr(0.5, 0.9);
      circles.push({ x: x + Math.cos(a) * d, z: z + Math.sin(a) * d, r: rad * rr(0.55, 0.85) });
    }
    bunkers.push({ circles, x, z, r: rad * 1.6 });
  };
  const nGreenside = Math.round(clamp(rr(0.6, 2.6) * th.bunkers, 0, 4));
  for (let k = 0; k < nGreenside; k++) {
    const side = r() < 0.5 ? -1 : 1;
    const a = gAng + Math.PI + side * rr(0.5, 2.2); // önden/yanlardan
    const rad = th.id === 'links' ? rr(2.2, 3.2) : rr(3, 5.5);
    let x = C.x + Math.sin(a) * 1, z = C.z - Math.cos(a) * 1;
    // yeşilin kenarına kadar it
    for (let d = 2; d < 40; d += 0.5) {
      x = C.x + Math.sin(a) * d; z = C.z - Math.cos(a) * d;
      if (greenM(x, z) > FRINGE_W + 0.6 + rad) break;
    }
    addBunker(x, z, rad, th.id === 'links' ? 1 : 2 + ((r() * 2) | 0));
  }
  const landing = par === 3 ? [] : par === 4 ? [rr(195, 240)] : [rr(200, 240), rr(330, 380)];
  for (const sL of landing) {
    if (sL > Ltot - 50) continue;
    const nb = Math.round(rr(0.3, 1.6) * th.bunkers);
    for (let k = 0; k < nb; k++) {
      const p = pointAt(segs, sL + rr(-25, 25));
      const side = r() < 0.5 ? -1 : 1;
      const lat = wfAt(sL) * rr(0.55, 1.15);
      const rad = th.id === 'links' ? rr(2, 3.2) : rr(4, 7);
      addBunker(p.x - p.dz * lat * side, p.z + p.dx * lat * side, rad, th.id === 'links' ? 1 : 2 + ((r() * 2) | 0));
    }
  }
  if (th.id === 'links') {
    // fairway ortasında küçük çömlek bunkerler
    const n = 2 + ((r() * 4) | 0);
    for (let k = 0; k < n && Ltot > 160; k++) {
      const s = rr(90, Ltot - 60);
      const p = pointAt(segs, s);
      const lat = rr(-0.6, 0.6) * wfAt(s);
      addBunker(p.x - p.dz * lat, p.z + p.dx * lat, rr(1.8, 2.6), 1);
    }
  }
  const bunkerM = (x, z) => {
    let m = 99;
    for (const b of bunkers) {
      if (Math.abs(x - b.x) > b.r + 6 || Math.abs(z - b.z) > b.r + 6) continue;
      for (const c of b.circles) m = Math.min(m, Math.hypot(x - c.x, z - c.z) - c.r);
    }
    return m < 50 ? m + 0.5 * noise2(x / 2.5, z / 2.5) : m;
  };

  /* ------------------------------------------------ su */
  const ponds = [];
  const waterRoll = r();
  if (waterRoll < th.water) {
    const kind = par === 3 ? (r() < 0.7 ? 'front' : 'side') : (par === 5 && r() < 0.45 ? 'creek' : 'side');
    if (kind === 'front') {
      const dist = rr(16, 30) + ga;
      const p = pointAt(segs, Math.max(45, Ltot - dist));
      const rad = rr(9, 15);
      ponds.push(makePond(p.x + rr(-6, 6), p.z, rad, r, 3));
    } else if (kind === 'creek') {
      const s = rr(0.48, 0.62) * Ltot;
      const p = pointAt(segs, s);
      const circles = [];
      const w = wfBase + wr + 30;
      for (let k = -w; k <= w; k += 6) circles.push({ x: p.x - p.dz * k + rr(-2, 2), z: p.z + p.dx * k + rr(-2, 2), r: rr(4.5, 6.5) });
      ponds.push({ circles, x: p.x, z: p.z, r: w + 8 });
    } else {
      const s = rr(0.35, 0.8) * Ltot;
      const p = pointAt(segs, s);
      const side = r() < 0.5 ? -1 : 1;
      const rad = rr(14, 24);
      const lat = wfAt(s) + rad * rr(0.35, 0.8);
      ponds.push(makePond(p.x - p.dz * lat * side, p.z + p.dx * lat * side, rad, r, 4));
    }
    if (th.id === 'lake' && r() < 0.6 && par !== 3) {
      const s = rr(0.15, 0.45) * Ltot;
      const p = pointAt(segs, s);
      const side = r() < 0.5 ? -1 : 1;
      const rad = rr(12, 20);
      const lat = wfAt(s) + rad * rr(0.5, 0.9);
      ponds.push(makePond(p.x - p.dz * lat * side, p.z + p.dx * lat * side, rad, r, 3));
    }
  }
  const seaSide = r() < 0.5 ? -1 : 1;
  const seaDist = wfBase + wr + rr(14, 26);
  const pondM = (x, z) => {
    let m = 99;
    for (const p of ponds) {
      if (Math.abs(x - p.x) > p.r + 20 || Math.abs(z - p.z) > p.r + 20) continue;
      for (const c of p.circles) m = Math.min(m, Math.hypot(x - c.x, z - c.z) - c.r);
    }
    return m < 60 ? m + 1.2 * noise2(x / 7, z / 7 + 40) : m;
  };

  /* ------------------------------------------------ tee */
  const t0 = segs[0];
  const teeM = (x, z) => {
    const along = -(x * t0.dx + z * t0.dz); // geriye doğru
    const lat = x * t0.dz - z * t0.dx;
    return Math.max(Math.abs(lat) - 3.2, Math.abs(along - 2) - 5.5);
  };

  /* ------------------------------------------------ alanlar */
  const fairM = (x, z, nr = near(x, z)) => {
    let fw = nr.d - wfAt(nr.s) + 1.3 * noise(x / 9, z / 9);
    if (nr.s < fwStart) fw += (fwStart - nr.s) * 1.6;
    fw += nr.past * 0.8 + nr.pre * 0.25;
    return fw;
  };
  const seaM = (x, z, nr) => {
    if (!th.sea) return 99;
    return seaDist - nr.side * seaSide * nr.d + 3 * noise2(x / 18, z / 18) + nr.pre * 0.3;
  };

  /** [fairway, green, bunker, su] kenar uzaklıkları (negatif = içinde) */
  const fields = (x, z) => {
    const nr = near(x, z);
    return [fairM(x, z, nr), greenM(x, z), bunkerM(x, z), Math.min(pondM(x, z), seaM(x, z, nr)), teeM(x, z)];
  };

  const surfaceFrom = (f) => {
    if (f[3] < 0) return S.WATER;
    if (f[1] < 0) return S.GREEN;
    if (f[1] < FRINGE_W) return S.FRINGE;
    if (f[2] < 0) return S.SAND;
    if (f[4] < 0) return S.TEE;
    if (th.sea && f[3] < 7) return S.SAND; // kumsal
    if (f[0] < 0) return S.FAIRWAY;
    if (f[0] < wr) return S.ROUGH;
    if (f[0] < oob) return S.DEEP;
    return S.OOB;
  };
  const surfaceAt = (x, z) => surfaceFrom(fields(x, z));

  /* ------------------------------------------------ yükseklik */
  const amp = th.amp;
  const te = rr(-0.6, 0.6) * amp, ge = rr(-0.6, 0.6) * amp;
  const baseH = (x, z, nr) => {
    const b = amp * noise.fbm(x / 120 + 3.1, z / 120 - 1.7, 3) * 1.4 + amp * 0.18 * noise(x / 26, z / 26);
    const soft = amp * 0.45 * noise.fbm(x / 190 - 5, z / 190 + 2, 2) + amp * 0.06 * noise(x / 32 + 9, z / 32);
    const wc = sstep(wfBase + wr + 34, wfBase + 4, nr.d);
    let h = lerp(b, soft, wc);
    h += amp * 0.35 * sstep(wfBase + wr, wfBase + wr + 45, nr.d); // yanlarda tümsekler
    if (th.id === 'links') h += 0.55 * noise2(x / 11, z / 11) * (1 - sstep(-4, 4, greenM(x, z)) * 0.0);
    const wp = sstep(wfBase + wr + 70, wfBase + wr + 20, nr.d);
    h += lerp((te + ge) / 2, lerp(te, ge, sstep(0, Ltot, nr.s)), wp);
    return h;
  };
  // gölleri çanağa oturt
  for (const p of ponds) {
    let lv = Infinity;
    for (const c of p.circles) lv = Math.min(lv, baseH(c.x, c.z, near(c.x, c.z)));
    p.level = lv - 0.35;
  }
  const seaLevel = th.sea ? Math.min(te, ge) - amp * 0.9 - 1.5 : -99;

  // green yüzeyi: eğim + tümsekler
  const gTilt = rr(0.008, 0.024);
  const gTiltA = gAng + Math.PI + rr(-1.2, 1.2); // çoğunlukla arkadan öne doğru iner
  const gBumps = [];
  for (let k = 0; k < 2; k++) {
    gBumps.push({ u: rr(-0.6, 0.6) * ga, v: rr(-0.6, 0.6) * gb, a: rr(-0.28, 0.28), s: rr(3.5, 6) });
  }
  let gH0 = 0;
  const greenH = (x, z) => {
    const { u, v } = gLocal(x, z);
    const qx = x - C.x, qz = z - C.z;
    let h = gH0 + gTilt * (qx * Math.sin(gTiltA) - qz * Math.cos(gTiltA));
    for (const b of gBumps) h += b.a * Math.exp(-((u - b.u) ** 2 + (v - b.v) ** 2) / (2 * b.s * b.s));
    return h;
  };
  gH0 = baseH(C.x, C.z, near(C.x, C.z)) + 0.25;
  const teeH = baseH(0, 0, near(0, 0)) + 0.45;

  const heightAt = (x, z) => {
    const nr = near(x, z);
    let h = baseH(x, z, nr);
    // göller: çevreyi su seviyesine yaklaştır, içini çukurlaştır
    for (const p of ponds) {
      if (Math.abs(x - p.x) > p.r + 30 || Math.abs(z - p.z) > p.r + 30) continue;
      let m = 99;
      for (const c of p.circles) m = Math.min(m, Math.hypot(x - c.x, z - c.z) - c.r);
      m += 1.2 * noise2(x / 7, z / 7 + 40);
      if (m < 14) h = lerp(p.level + 0.3, h, sstep(0, 14, m));
      if (m < 0) h = p.level - 0.15 - 1.4 * sstep(0, 5, -m);
    }
    if (th.sea) {
      const sm = seaM(x, z, nr);
      if (sm < 30) h = lerp(seaLevel + 0.5, h, sstep(0, 30, sm));
      if (sm < 0) h = seaLevel - 0.2 - 2 * sstep(0, 8, -sm);
    }
    const gm = greenM(x, z);
    if (gm < 10) h = lerp(greenH(x, z), h, sstep(FRINGE_W * 0.5, 10, gm));
    const tm = teeM(x, z);
    if (tm < 4) h = lerp(teeH, h, sstep(0, 4, tm));
    const bm = bunkerM(x, z);
    if (bm < 1.2) h += 0.18 * sstep(1.2, 0.3, bm) - 0.75 * sstep(0.2, 3, -bm) - 0.18 * sstep(-0.4, 0.4, -bm);
    return h;
  };
  const normalAt = (x, z) => {
    const e = 0.2;
    const hx = (heightAt(x + e, z) - heightAt(x - e, z)) / (2 * e);
    const hz = (heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e);
    const n = Math.hypot(hx, 1, hz);
    return { x: -hx / n, y: 1 / n, z: -hz / n };
  };
  /** Bu noktadaki su seviyesi (su değilse −Infinity) */
  const waterLevelAt = (x, z) => {
    for (const p of ponds) {
      let m = 99;
      for (const c of p.circles) m = Math.min(m, Math.hypot(x - c.x, z - c.z) - c.r);
      if (m + 1.2 * noise2(x / 7, z / 7 + 40) < 0) return p.level;
    }
    if (th.sea && seaM(x, z, near(x, z)) < 0) return seaLevel;
    return -Infinity;
  };

  /* ------------------------------------------------ bayrak */
  let pin = null;
  for (let k = 0; k < 40 && !pin; k++) {
    const u = rr(-0.62, 0.62) * ga, v = rr(-0.6, 0.6) * gb;
    const x = C.x + u * gs + v * gc;
    const z = C.z - u * gc + v * gs;
    if (greenM(x, z) > -3.2) continue;
    const n = normalAt(x, z);
    const slope = Math.hypot(n.x, n.z) / n.y;
    if (slope > 0.032) continue;
    pin = { x, z };
  }
  if (!pin) pin = { x: C.x, z: C.z };
  pin.y = heightAt(pin.x, pin.z);

  /* ------------------------------------------------ ağaçlar */
  const trees = [];
  const dens = th.trees;
  if (dens > 0) {
    const step = 11 / dens;
    for (let s = -30; s < Ltot + 50; s += step * rr(0.6, 1.4)) {
      for (const side of [-1, 1]) {
        const nrow = 1 + ((r() * (1 + dens * 2.2)) | 0);
        for (let k = 0; k < nrow; k++) {
          const p = pointAt(segs, clamp(s, 0, Ltot));
          const ext = s < 0 ? s : s > Ltot ? s - Ltot : 0;
          const lat = wfAt(clamp(s, 0, Ltot)) + wr * rr(0.15, 1.1) + rr(0, 1) ** 1.6 * (oob - wr) * 0.9 + k * rr(4, 9);
          const x = p.x - p.dz * lat * side + p.dx * ext;
          const z = p.z + p.dx * lat * side + p.dz * ext;
          addTree(x, z);
        }
      }
    }
    // yeşilin arkasında birkaç ağaç
    for (let k = 0; k < 6 * dens; k++) {
      const a = gAng + rr(-1.4, 1.4);
      const d = Math.max(ga, gb) + rr(12, 30);
      addTree(C.x + Math.sin(a) * d, C.z - Math.cos(a) * d);
    }
  }
  function addTree(x, z) {
    const f = fields(x, z);
    if (f[0] < wr * 0.15 || f[1] < 9 || f[2] < 3 || f[3] < 3 || f[4] < 6) return;
    if (Math.hypot(x, z) < 12) return;
    for (const t of trees) if (Math.abs(t.x - x) < 3.2 && Math.abs(t.z - z) < 3.2) return;
    const kind = th.treeKind;
    const big = rr(0.75, 1.3);
    const h = (kind === 'pine' || kind === 'snowpine' ? 12 : kind === 'palm' ? 10 : 9) * big;
    const rad = (kind === 'pine' || kind === 'snowpine' ? 2.6 : kind === 'palm' ? 2.8 : kind === 'willow' ? 4.2 : 3.8) * big;
    trees.push({ x, z, y: heightAt(x, z), h, r: rad, kind, rot: rr(0, 6.28), tint: rr(-1, 1) });
  }
  // ağaç arama ızgarası
  const CELL = 12;
  const grid = new Map();
  for (const t of trees) {
    const k = `${Math.floor(t.x / CELL)},${Math.floor(t.z / CELL)}`;
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(t);
  }
  const treesNear = (x, z) => {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    const out = [];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const a = grid.get(`${cx + i},${cz + j}`); if (a) out.push(...a); }
    return out;
  };

  /* ------------------------------------------------ rüzgâr ve sınırlar */
  const windA = rr(0, Math.PI * 2);
  const windS = th.wind * (0.1 + 0.9 * r() ** 1.3);
  const wind = { x: Math.sin(windA) * windS, z: -Math.cos(windA) * windS, speed: windS };

  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
  const mg = wfBase + oob + 6;
  const bounds = { x0: x0 - mg, x1: x1 + mg, z0: z0 - mg, z1: z1 + mg };

  /* ------------------------------------------------ doğrulama */
  let valid = true;
  const check = (x, z, want) => want.includes(surfaceAt(x, z));
  if (!check(0, 0, [S.TEE])) valid = false;
  if (!check(pin.x, pin.z, [S.GREEN])) valid = false;
  for (let a = 0; a < 6.28 && valid; a += 0.4) {
    for (const d of [0, 3, 6]) if (!check(pin.x + Math.cos(a) * d, pin.z + Math.sin(a) * d, [S.GREEN, S.FRINGE])) valid = false;
    if (pondM(C.x + Math.cos(a) * (ga + 4), C.z + Math.sin(a) * (ga + 4)) < 2) valid = false;
  }
  for (let s = 0; s < 30 && valid; s += 3) {
    const p = pointAt(segs, s);
    if (surfaceAt(p.x, p.z) === S.WATER) valid = false;
  }
  // par 4-5: iniş bölgesinde fairway olmalı
  if (par > 3 && valid) {
    let fair = 0;
    for (let s = 180; s < 250; s += 10) { const p = pointAt(segs, Math.min(s, Ltot - 30)); if (surfaceAt(p.x, p.z) === S.FAIRWAY) fair++; }
    if (fair < 4) valid = false;
  }
  if (force) valid = true;

  return {
    valid, theme: th, themeIdx, idx: holeIdx, par, seed,
    length: Ltot, pts, segs, tee: { x: 0, z: 0, y: teeH, dir: { x: t0.dx, z: t0.dz } },
    green: { x: C.x, z: C.z, a: ga, b: gb, ang: gAng }, pin,
    trees, bunkers, ponds, seaLevel, sea: !!th.sea, wind, bounds, wr, oob,
    fields, surfaceFrom, surfaceAt, heightAt, normalAt, waterLevelAt, treesNear, near,
    pointAt: (s) => pointAt(segs, s),
  };
}

function makePond(x, z, rad, r, n) {
  const circles = [{ x, z, r: rad }];
  for (let k = 1; k < n; k++) {
    const a = r() * 6.28, d = rad * (0.4 + r() * 0.5);
    circles.push({ x: x + Math.cos(a) * d, z: z + Math.sin(a) * d, r: rad * (0.45 + r() * 0.4) });
  }
  return { circles, x, z, r: rad * 2 };
}

function pointAt(segs, s) {
  for (const g of segs) {
    if (s <= g.s0 + g.len || g === segs[segs.length - 1]) {
      const t = clamp(s - g.s0, 0, g.len);
      return { x: g.a.x + g.dx * t, z: g.a.z + g.dz * t, dx: g.dx, dz: g.dz };
    }
  }
  return null;
}
