// Golf oyun motoru (render'dan bağımsız). 1-4 oyuncu, her oyuncunun kendi topu.
// Sıra: tee'de oyuncu sırasıyla, sonra deliğe en uzak olan vurur.
import { CLUBS, PUTTER, SW, S, SURF, SURF_NAME, MAX_STROKES, PRECISION, CPU_SKILL, BALL_R, THEMES } from './constants.js';
import { makeHole } from './course.js';
import { simulate, launchFor, clubTable, puttRange, headingOf, dirOf } from './physics.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const DEG = Math.PI / 180;
const gauss = () => {
  let u = 0, v = 0;
  while (!u) u = Math.random();
  while (!v) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
};
const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };

export const CALLS = { '-4': 'Kondor!', '-3': 'Albatros!', '-2': 'Eagle!', '-1': 'Birdie!', 0: 'Par', 1: 'Bogey', 2: 'Double Bogey', 3: 'Triple Bogey' };
export function callFor(strokes, par) {
  if (strokes === 1) return 'Hole in One!';
  const d = strokes - par;
  return CALLS[d] || (d > 0 ? `+${d}` : `${d}`);
}

const INTRO_T = 4.2;
const RESULT_T = 2.0;
const HOLED_T = 2.6;
const HOLE_OVER_T = 6;

export class GolfGame {
  /**
   * players: [{ name, color, hand, human, cid }]
   * course: tema sırası (0..5) ya da 'mix'; holes: 3 | 9; precision: easy|normal|hard; cpu: easy|normal|hard
   */
  constructor({ players, course = 0, holes = 9, precision = 'normal', cpu = 'normal', seed = null, startHole = 0 }) {
    this.listeners = {};
    this.prec = PRECISION[precision] || PRECISION.normal;
    this.precision = precision;
    this.skill = CPU_SKILL[cpu] || CPU_SKILL.normal;
    this.mix = course === 'mix';
    this.themeIdx = this.mix ? 0 : clamp(+course || 0, 0, THEMES.length - 1);
    this.seed = seed ?? (this.mix ? (Math.random() * 1e9) | 0 : null);
    this.nHoles = holes;
    this.startHole = startHole;
    this.players = players.map((p, i) => ({
      ...p, idx: i,
      scores: [], strokes: 0, done: false, holed: false,
      ball: { x: 0, y: 0, z: 0 }, lie: S.TEE, prev: null,
      club: 0, aimBase: 0, aimOff: 0, power: 0,
      stats: { longest: 0, putts: 0, fairways: 0, gir: 0, birdies: 0 },
    }));
    this.holeNo = 0;
    this.hole = null;
    this.phase = 'loading';
    this.phaseT = 0;
    this.time = 0;
    this.cur = 0;
    this.shot = null;
    this.cpuJob = null;
    this.timer = null;
    clubTable();
    this.after(0.05, () => this.startHole_(0));
  }

  on(ev, fn) { (this.listeners[ev] ||= []).push(fn); }
  emit(ev, data) { for (const fn of this.listeners[ev] || []) fn(data); }
  after(t, fn) { this.timer = { at: this.time + t, fn }; }
  get current() { return this.players[this.cur]; }

  holeFor(n) {
    if (this.mix) {
      const th = (this.seed + n * 7) % THEMES.length;
      return makeHole(th, (n + this.startHole) % 9, (this.seed + n * 1013) >>> 0);
    }
    return makeHole(this.themeIdx, (n + this.startHole) % 9, this.seed ?? undefined);
  }

  /* ------------------------------------------------------------ delik */

  startHole_(n) {
    this.holeNo = n;
    const h = this.hole = this.holeFor(n);
    for (const p of this.players) {
      p.strokes = 0; p.done = false; p.holed = false;
      p.ball = { x: 0, y: h.tee.y + BALL_R + 0.03, z: 0 };
      p.lie = S.TEE; p.prev = null; p.aimOff = 0;
      p.onGreenIn = null;
    }
    // onur sırası: önceki delikte en az vuruş yapan önce
    if (n > 0) {
      this.order = this.players.slice().sort((a, b) => (a.scores[n - 1] - b.scores[n - 1]) || (a.idx - b.idx)).map((p) => p.idx);
    } else this.order = this.players.map((p) => p.idx);
    this.phase = 'intro';
    this.phaseT = 0;
    this.emit('hole', { hole: h, n, total: this.nHoles });
    this.after(INTRO_T, () => this.nextTurn());
  }

  /** Delik tanıtımını atla (bir oyuncu hazırsa) */
  skipIntro() {
    if (this.phase === 'intro' && this.phaseT > 0.8) { this.timer = null; this.nextTurn(); }
  }

  distToPin(p) { return Math.hypot(p.ball.x - this.hole.pin.x, p.ball.z - this.hole.pin.z); }

  nextTurn() {
    const left = this.players.filter((p) => !p.done);
    if (!left.length) return this.holeOver();
    let next;
    const teeing = left.filter((p) => p.strokes === 0);
    if (teeing.length) next = this.order.map((i) => this.players[i]).find((p) => !p.done && p.strokes === 0);
    else next = left.slice().sort((a, b) => this.distToPin(b) - this.distToPin(a))[0];
    this.cur = next.idx;
    this.beginTurn();
  }

  beginTurn() {
    const p = this.current;
    const h = this.hole;
    this.phase = 'aim';
    this.phaseT = 0;
    this.shot = null;
    const d = this.distToPin(p);
    p.putting = p.lie === S.GREEN || (p.lie === S.FRINGE && d < 22);
    p.club = this.autoClub(p);
    p.aimOff = 0;
    p.aimBase = this.autoAim(p);
    p.range = puttRange(d);
    p.power = 0;
    this.emit('turn', this.turnInfo(p));
    this.updatePreview();
    if (!p.human) this.planCpu();
  }

  turnInfo(p = this.current) {
    const h = this.hole;
    const d = this.distToPin(p);
    const wind = h.wind;
    const aim = this.aimOf(p);
    const rel = wind.speed > 0.2 ? angDiff(headingOf(wind.x, wind.z), aim) / DEG : 0; // + = sola doğru esiyor
    return {
      player: p.idx, hole: this.holeNo + 1, holes: this.nHoles, par: h.par, length: Math.round(h.length),
      stroke: p.strokes + 1, dist: d, lie: p.lie, lieName: SURF_NAME[p.lie], club: p.club, putting: p.putting,
      range: p.range, aimOff: p.aimOff / DEG, wind: { speed: wind.speed, rel },
      hint: this.powerHint(p),
    };
  }

  /** Mesafeye uygun sopa (Wii'deki gibi otomatik seçilir, oyuncu değiştirebilir) */
  autoClub(p) {
    if (p.putting) return PUTTER;
    const d = this.distToPin(p);
    const tbl = clubTable();
    const lieMul = p.lie === S.TEE || p.lie === S.FAIRWAY ? 1 : SURF[p.lie].lie;
    if (p.lie === S.SAND && d < 70) return SW;
    let pick = 0;
    for (let i = 0; i < PUTTER; i++) if (tbl[i].carry * lieMul >= d * 0.94) pick = i;
    if (pick === 0 && p.lie !== S.TEE) pick = 1; // yerden 3 wood
    return pick;
  }

  /** Varsayılan yön: sopa yeşile yetişiyorsa bayrağa, yetişmiyorsa hat üzerinde uygun noktaya */
  autoAim(p) {
    const h = this.hole;
    const toPin = headingOf(h.pin.x - p.ball.x, h.pin.z - p.ball.z);
    if (p.putting) return toPin;
    const c = clubTable()[p.club];
    const reach = c.total * (p.lie === S.TEE || p.lie === S.FAIRWAY ? 1 : SURF[p.lie].lie);
    const d = this.distToPin(p);
    if (reach >= d * 0.97) return toPin;
    const nr = h.near(p.ball.x, p.ball.z);
    let best = null;
    for (let s = nr.s; s <= h.length; s += 2) {
      const q = h.pointAt(s);
      const dd = Math.hypot(q.x - p.ball.x, q.z - p.ball.z);
      if (dd >= reach * 0.96) { best = q; break; }
    }
    if (!best) return toPin;
    return headingOf(best.x - p.ball.x, best.z - p.ball.z);
  }

  aimOf(p) { return p.aimBase + p.aimOff; }

  powerHint(p) {
    const d = this.distToPin(p);
    if (p.putting) return clamp(d / p.range, 0, 1);
    const c = clubTable()[p.club];
    return clamp(d / c.total, 0, 1);
  }

  /* --------------------------------------------------------- telefon */

  canControl(idx) { return idx === this.cur && this.phase === 'aim'; }

  setClub(idx, club) {
    if (!this.canControl(idx)) return;
    const p = this.current;
    club = clamp(Math.round(club), 0, PUTTER);
    if (club === p.club) return;
    p.club = club;
    p.putting = club === PUTTER;
    this.emit('club', { player: idx, club, hint: this.powerHint(p), range: p.range });
    this.updatePreview();
  }

  setAim(idx, deg) {
    if (!this.canControl(idx)) return;
    const p = this.current;
    const lim = p.club === PUTTER ? 30 : 60;
    p.aimOff = clamp(deg, -lim, lim) * DEG;
    this.emit('aim', { player: idx, aim: this.aimOf(p) });
    this.updatePreview();
  }

  meter(idx, a, holding, done = false, f = null) {
    if (!this.canControl(idx)) return;
    this.emit('meter', { player: idx, a, holding, done, f });
  }

  practice(idx, power) {
    if (!this.canControl(idx)) return;
    this.emit('practice', { player: idx, power: clamp(power, 0, 1.2) });
  }

  /** Önizleme: tam güçle düz vuruşun düşeceği / duracağı yer */
  updatePreview() {
    const p = this.current;
    if (!p) return;
    const h = this.hole;
    const aim = this.aimOf(p);
    if (p.club === PUTTER) {
      const dv = dirOf(aim);
      this.emit('preview', { player: p.idx, putt: true, aim, range: p.range, end: { x: p.ball.x + dv.x * p.range, z: p.ball.z + dv.z * p.range } });
      return;
    }
    const L = launchFor({ club: p.club, power: 1, aim, lie: p.lie });
    const r = simulate(h, p.ball, L.v, L.w, { rngSeed: 7, maxT: 14 });
    const land = r.events.find((e) => e.type === 'land' || e.type === 'splash') || { x: r.rest.x, y: r.rest.y, z: r.rest.z, t: r.duration };
    // uçuş yolu (inişe kadar) önizleme çizgisi için
    const pts = [];
    const P = r.path;
    for (let i = 0; i < P.length; i += 4) { if (P[i] > land.t) break; if ((i / 4) % 6 === 0) pts.push(P[i + 1], P[i + 2], P[i + 3]); }
    pts.push(land.x, land.y ?? h.heightAt(land.x, land.z), land.z);
    this.emit('preview', { player: p.idx, putt: false, aim, land: { x: land.x, z: land.z }, rest: r.rest, carry: r.carry, pts });
  }

  /**
   * Vuruş. sw: { power (0..1.15), face (°, + sola kapalı), path (° + sola), tempo? }
   */
  swing(idx, sw) {
    if (!this.canControl(idx)) return null;
    const p = this.current;
    const putt = p.club === PUTTER;
    const pr = this.prec;
    const dz = (x, k = 1) => { const a = Math.abs(x) - pr.dead * k; return a <= 0 ? 0 : a * Math.sign(x) * pr.scale; };
    let power = clamp(+sw.power || 0, 0, 1.15);
    if (power < 0.02) return null;
    let face = dz(+sw.face || 0, putt ? 0.6 : 1) * (putt ? 0.8 : 1);
    let path = dz(+sw.path || 0, putt ? 0.6 : 1);
    if (!p.human) { face = +sw.face || 0; path = +sw.path || 0; }
    // aşırı sallama (kırmızı bölge): top rastgele kıvrılır
    if (power > 1 && !putt && p.human) {
      const over = (power - 1) / 0.15;
      face += gauss() * over * 9 * (0.5 + pr.scale);
    }
    return this.hit(p, { power, face, path });
  }

  hit(p, { power, face, path }) {
    const h = this.hole;
    const aim = this.aimOf(p);
    const L = launchFor({ club: p.club, power, aim, face, path, lie: p.lie }, { puttRange: p.range });
    const seed = (Math.random() * 1e9) | 0;
    const sim = simulate(h, p.ball, L.v, L.w, { rngSeed: seed });
    p.prev = { ...p.ball, lie: p.lie };
    p.strokes++;
    if (p.club === PUTTER) p.stats.putts++;
    this.phase = 'flight';
    this.phaseT = 0;
    this.fxIdx = 0;
    this.shot = { player: p.idx, sim, club: p.club, power, face, path, from: { ...p.ball, lie: p.lie }, speed: L.speed, aim };
    const kmh = Math.round((L.speed || 0) * 3.6);
    this.emit('shot', { player: p.idx, club: p.club, power, face, path, kmh, sim, putt: p.club === PUTTER, from: p.prev });
    return this.shot;
  }

  /* ---------------------------------------------------------- CPU */

  planCpu() {
    const p = this.current;
    const sk = this.skill;
    const h = this.hole;
    this.cpuJob = { gen: this.cpuSearch(p, sk, h), wait: 1.4 + Math.random() * 0.8, result: null };
  }

  *cpuSearch(p, sk, h) {
    const target = h.pin;
    const evalShot = (club, power, aimOff) => {
      const aim = p.aimBase + aimOff;
      const L = launchFor({ club, power, aim, lie: p.lie }, { puttRange: p.range });
      const r = simulate(h, p.ball, L.v, L.w, { rngSeed: 3, maxT: 25 });
      let cost = Math.hypot(r.rest.x - target.x, r.rest.z - target.z);
      if (r.outcome === 'holed') cost = 0;
      if (r.outcome === 'water' || r.outcome === 'oob') cost += 80;
      if (r.surface === S.SAND) cost += 12;
      if (r.surface === S.DEEP) cost += 15;
      if (r.surface === S.ROUGH) cost += 4;
      if (r.outcome === 'rest' && p.club !== PUTTER && r.surface !== S.GREEN && r.surface !== S.FAIRWAY && r.surface !== S.FRINGE) cost += 3;
      return { cost, r };
    };
    let best = { cost: Infinity, power: 1, aimOff: 0, club: p.club };
    if (p.club === PUTTER) {
      const d = this.distToPin(p);
      const base = clamp((d + 0.4) / p.range, 0.05, 1.1);
      for (const aimOff of [0, -2, 2, -4, 4, -7, 7].map((a) => a * DEG / Math.max(1, d / 6))) {
        for (const m of [1, 0.92, 1.1]) {
          const e = evalShot(p.club, base * m, aimOff);
          if (e.cost < best.cost) best = { cost: e.cost, power: base * m, aimOff, club: p.club };
          yield;
        }
      }
    } else {
      const reachPin = this.distToPin(p) <= clubTable()[p.club].total * 1.05;
      const clubs = [p.club];
      if (reachPin && p.club < SW) clubs.push(p.club + 1);
      if (reachPin && p.club > 0) clubs.push(p.club - 1);
      for (const club of clubs) {
        let lo = 0.1, hi = 1.0;
        for (let k = 0; k < 6; k++) {
          const mid = (lo + hi) / 2;
          const e = evalShot(club, mid, 0);
          if (e.cost < best.cost) best = { cost: e.cost, power: mid, aimOff: 0, club };
          // kısa mı uzun mu?
          const dRest = Math.hypot(e.r.rest.x - p.ball.x, e.r.rest.z - p.ball.z);
          const dTarget = reachPin ? this.distToPin(p) : clubTable()[club].total;
          if (dRest < dTarget) lo = mid; else hi = mid;
          yield;
        }
        if (!reachPin) { const e = evalShot(club, 1, 0); if (e.cost < best.cost + 25) best = { cost: e.cost, power: 1, aimOff: 0, club }; yield; break; }
      }
      for (const aimOff of [-4, 4, -8, 8].map((a) => a * DEG)) {
        const e = evalShot(best.club, best.power, aimOff);
        if (e.cost < best.cost) best = { ...best, cost: e.cost, aimOff };
        yield;
      }
    }
    return best;
  }

  runCpu(dt) {
    const job = this.cpuJob;
    if (!job) return;
    job.wait -= dt;
    const t0 = (typeof performance !== 'undefined' ? performance : Date).now();
    while (!job.result) {
      const st = job.gen.next();
      if (st.done) { job.result = st.value; break; }
      if ((typeof performance !== 'undefined' ? performance : Date).now() - t0 > 10) break;
    }
    if (!job.result || job.wait > 0) return;
    this.cpuJob = null;
    const p = this.current;
    const best = job.result;
    if (best.club !== p.club) { p.club = best.club; this.emit('club', { player: p.idx, club: p.club, hint: this.powerHint(p), range: p.range }); }
    const sk = this.skill;
    p.aimOff = best.aimOff * (p.club === PUTTER ? sk.read : 1);
    this.emit('aim', { player: p.idx, aim: this.aimOf(p) });
    const putt = p.club === PUTTER;
    const power = clamp(best.power * (1 + gauss() * (putt ? sk.putt : sk.power)), 0.02, 1.08);
    const face = gauss() * (putt ? sk.face * 0.35 : sk.face);
    const path = gauss() * sk.face * 0.6;
    this.emit('cpu_swing', { player: p.idx, power });
    this.cpuPending = { power, face, path, at: this.time + 0.9 };
  }

  /* ---------------------------------------------------------- akış */

  update(dt) {
    if (this.loading) return; // render yeni deliği hazırlıyor
    this.time += dt;
    this.phaseT += dt;
    if (this.timer && this.time >= this.timer.at) { const fn = this.timer.fn; this.timer = null; fn(); }
    if (this.phase === 'aim' && !this.current.human) {
      if (this.cpuJob) this.runCpu(dt);
      else if (this.cpuPending && this.time >= this.cpuPending.at) { const c = this.cpuPending; this.cpuPending = null; this.hit(this.current, c); }
    }
    if (this.phase === 'flight') this.tickFlight();
  }

  tickFlight() {
    const s = this.shot;
    const ev = s.sim.events;
    while (this.fxIdx < ev.length && ev[this.fxIdx].t <= this.phaseT) { this.emit('fx', { ...ev[this.fxIdx], player: s.player }); this.fxIdx++; }
    if (this.phaseT >= s.sim.duration + 0.35) this.finishShot();
  }

  /** Render için topun anlık konumu (yol üzerinde ara değerleme) */
  ballAt(t) {
    const s = this.shot;
    if (!s) return null;
    const P = s.sim.path;
    const n = P.length / 4;
    if (t <= P[0]) return { x: P[1], y: P[2], z: P[3], i: 0 };
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (P[m * 4] <= t) lo = m; else hi = m; }
    if (t >= P[hi * 4]) return { x: P[hi * 4 + 1], y: P[hi * 4 + 2], z: P[hi * 4 + 3], i: hi };
    const a = lo * 4, b = hi * 4;
    const k = (t - P[a]) / Math.max(1e-6, P[b] - P[a]);
    return { x: P[a + 1] + (P[b + 1] - P[a + 1]) * k, y: P[a + 2] + (P[b + 2] - P[a + 2]) * k, z: P[a + 3] + (P[b + 3] - P[a + 3]) * k, i: lo };
  }

  finishShot() {
    const s = this.shot;
    const p = this.players[s.player];
    const h = this.hole;
    const sim = s.sim;
    let penalty = 0;
    let kind = sim.outcome;
    const from = s.from;
    if (kind === 'holed') {
      p.ball = { x: h.pin.x, y: h.pin.y, z: h.pin.z };
      p.holed = true; p.done = true;
    } else if (kind === 'water') {
      penalty = 1;
      p.ball = this.dropFromWater(sim, from);
      p.lie = h.surfaceAt(p.ball.x, p.ball.z);
    } else if (kind === 'oob') {
      penalty = 1;
      p.ball = { ...from };
      p.lie = from.lie;
    } else {
      p.ball = { ...sim.rest };
      p.lie = sim.surface;
    }
    p.strokes += penalty;
    const dist = Math.hypot(sim.rest.x - from.x, sim.rest.z - from.z);
    if (s.club !== PUTTER && kind !== 'water' && kind !== 'oob') p.stats.longest = Math.max(p.stats.longest, Math.round(dist));
    if (p.strokes === 1 && h.par > 3 && p.lie === S.FAIRWAY) p.stats.fairways++;
    if (!p.onGreenIn && (p.lie === S.GREEN || p.holed)) { p.onGreenIn = p.strokes; if (p.strokes <= h.par - 2) p.stats.gir++; }
    if (!p.done && p.strokes >= MAX_STROKES) { p.done = true; p.pickedUp = true; }
    if (p.lie === S.TEE && kind !== 'oob') p.lie = S.FAIRWAY; // saha dışından sonra yeniden tee'den
    const toPin = this.distToPin(p);
    const res = {
      player: p.idx, kind, penalty, dist, toPin, lie: p.lie, lieName: SURF_NAME[p.lie], strokes: p.strokes,
      carry: sim.carry, club: s.club, ball: { ...p.ball },
    };
    if (p.holed) {
      res.call = callFor(p.strokes, h.par);
      res.diff = p.strokes - h.par;
      if (res.diff < 0) p.stats.birdies++;
      this.phase = 'holed';
      this.phaseT = 0;
      this.emit('result', res);
      this.after(HOLED_T, () => this.nextTurn());
    } else {
      this.phase = 'result';
      this.phaseT = 0;
      this.emit('result', res);
      this.after(RESULT_T, () => this.nextTurn());
    }
  }

  dropFromWater(sim, from) {
    const h = this.hole;
    const P = sim.path;
    let last = { x: from.x, z: from.z };
    for (let i = 0; i < P.length; i += 4) {
      const x = P[i + 1], z = P[i + 3];
      if (h.surfaceAt(x, z) !== S.WATER) last = { x, z };
    }
    // girdiği yerden biraz geri (gelinen yöne doğru), kuru zemine
    let dx = from.x - last.x, dz = from.z - last.z;
    const n = Math.hypot(dx, dz) || 1;
    dx /= n; dz /= n;
    let q = { x: last.x + dx * 2.5, z: last.z + dz * 2.5 };
    for (let k = 0; k < 60 && h.surfaceAt(q.x, q.z) === S.WATER; k++) { q.x += dx * 2; q.z += dz * 2; }
    if (h.surfaceAt(q.x, q.z) === S.WATER) q = { x: from.x, z: from.z };
    return { x: q.x, y: h.heightAt(q.x, q.z) + BALL_R, z: q.z };
  }

  holeOver() {
    const h = this.hole;
    for (const p of this.players) p.scores[this.holeNo] = p.strokes;
    this.phase = 'hole_over';
    this.phaseT = 0;
    this.emit('hole_over', { n: this.holeNo, par: h.par, table: this.table() });
    const last = this.holeNo + 1 >= this.nHoles;
    this.after(HOLE_OVER_T, () => (last ? this.finish() : this.startHole_(this.holeNo + 1)));
  }

  /** Skor kartından sonraki deliğe hemen geç */
  continueNow() {
    if (this.phase === 'hole_over' && this.phaseT > 1.2 && this.timer) { const fn = this.timer.fn; this.timer = null; fn(); }
  }

  pars() { return this.parList ||= Array.from({ length: this.nHoles }, (_, i) => (i === this.holeNo ? this.hole.par : null)); }

  table() {
    this.parList = this.parList || [];
    this.parList[this.holeNo] = this.hole.par;
    return {
      pars: this.parList.slice(),
      rows: this.players.map((p) => ({ idx: p.idx, name: p.name, color: p.color, scores: p.scores.slice(), total: sum(p.scores), toPar: sum(p.scores) - sum(this.parList.slice(0, p.scores.length)) })),
    };
  }

  finish() {
    this.phase = 'over';
    const t = this.table();
    const ranking = t.rows.slice().sort((a, b) => a.total - b.total).map((r) => ({ ...r, stats: this.players[r.idx].stats }));
    this.emit('over', { ranking, table: t });
  }

  /** Telefonun yeniden bağlanması gibi durumlarda güncel sıra bilgisi */
  state() { return this.phase === 'aim' ? this.turnInfo() : null; }
}

function sum(a) { return a.reduce((s, v) => s + (v || 0), 0); }

export { CLUBS, PUTTER };
