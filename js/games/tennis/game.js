import {
  HALF_LEN, SINGLES_HALF_W, DOUBLES_HALF_W, SERVICE_LINE, NET_H, BALL_R, G, STEP,
  teamSign, rightSign, DIFFICULTY,
} from './constants.js';
import { makeBall, stepBall, predict } from './ball.js';
import { Scoring } from './scoring.js';

// Zemin: sekme yüksekliği (rest) ve hız kaybı (fric) çarpanları
export const SURFACES = {
  hard: { rest: 1, fric: 1 },
  grass: { rest: 0.86, fric: 1.07 },
  clay: { rest: 1.1, fric: 0.86 },
};

const gauss = () => {
  let u = 0, v = 0;
  while (!u) u = Math.random();
  while (!v) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

// Vuruş zamanlama penceresi (saniye). Negatif = erken.
// Wii tarzı: yön zamanlamayla seçilir, top çoğunlukla içeri düşer; hata sadece kötü zamanlamada.
const EARLY_WINDOW = 0.32;   // bundan erken sallarsan ıska (o top için hakkın yanar)
const LATE_WINDOW = 0.22;    // bundan geç sallarsan ıska
const SWING_IGNORE = 1.0;    // temastan bu kadar önceki sallamalar (önceki vuruşun devamı) yok sayılır
const TIMING_SCALE = 0.18;   // bu kadar erken/geç => tam köşe
const TOSS_VY = 5.2;
const TOSS_IDEAL = 0.58; // atıştan sonra ideal vuruş anı
const REACH = 1.7;
const MAX_AGE = 0.35; // en fazla bu kadar gecikmiş vuruş geri sarılarak işlenir
const LATE_REACH = 3.4;

/**
 * Tenis oyun motoru (render'dan bağımsız).
 * players: [{ name, color, hand:'R'|'L', human:boolean, team:0|1, slot:0|1 }]
 */
export class TennisGame {
  constructor({ mode = '1v1', players, format = '3games', difficulty = 'normal', surface = 'hard', training = false }) {
    this.training = training;
    this.surface = surface;
    this.mode = mode;
    this.halfW = mode === '2v2' ? DOUBLES_HALF_W : SINGLES_HALF_W;
    this.skill = (DIFFICULTY[difficulty] || DIFFICULTY.normal).skill;
    this.listeners = {};
    this.time = 0;
    this.acc = 0;
    this.ball = makeBall();
    this.ballVisible = false;

    this.players = players.map((p, i) => ({
      ...p,
      idx: i,
      x: 0, z: teamSign(p.team) * (HALF_LEN - 1),
      vx: 0, vz: 0,
      tx: 0, tz: teamSign(p.team) * (HALF_LEN - 1),
      homeX: 0, homeZ: teamSign(p.team) * (HALF_LEN - 1),
      speed: p.human ? 7.2 : 5.2 + this.skill * 2.2,
      plan: null,
      pending: null,
      anim: { swingStart: -10, swingType: 'fh', runPhase: 0, moving: 0, celebrate: -10, sad: -10 },
    }));

    const t0 = this.players.filter((p) => p.team === 0).sort((a, b) => a.slot - b.slot);
    const t1 = this.players.filter((p) => p.team === 1).sort((a, b) => a.slot - b.slot);
    this.teams = [t0, t1];
    const order = training ? [t1[0]] : mode === '2v2' ? [t0[0], t1[0], t0[1], t1[1]] : [t0[0], t1[0]];
    this.teamNames = this.teams.map((t) => t.map((p) => p.name).join(' & '));
    this.score = new Scoring(format, this.teamNames, order.map((p) => p.idx));

    this.phase = 'intro';
    this.phaseT = 0;
    this.rally = null;
    this.fault = false; // ilk servis hatası yapıldı mı
    this.lastServeKmh = 0;
    this.stats = { rallyLen: 0, longestRally: 0, aces: [0, 0] };
    this.streak = 0;
    this.bestStreak = 0;
    this.ball.surf = SURFACES[surface] || SURFACES.hard;
    if (training) {
      // Top makinesi hiç kaçırmaz
      for (const p of this.teams[1]) p.speed = 9;
    }
  }

  on(type, fn) { (this.listeners[type] ||= []).push(fn); }
  emit(type, data) { (this.listeners[type] || []).forEach((f) => f(data)); }

  get server() { return this.players[this.score.serverIndex()]; }

  /* ------------------------------------------------------------ dış giriş */

  /** İnsan oyuncunun vuruşu. age = gecikme tahmini (sn). */
  swing(playerIdx, { power = 0.6, spin = 'flat', lob = false } = {}, age = 0) {
    const p = this.players[playerIdx];
    if (!p) return;
    const ts = this.time - age;

    if (this.phase === 'serve_ready' && p === this.server) {
      this.toss(age);
      return;
    }
    if (this.phase === 'toss' && p === this.server) {
      const dt = ts - this.tossT - TOSS_IDEAL;
      if (dt > -0.34 && dt < 0.36 && this.ball.y > 1.6) {
        this.hitServe(p, { dt, power, spin });
      } else {
        this.startSwingAnim(p, 'serve');
        this.emit('swing', { player: p.idx, result: 'miss' });
      }
      return;
    }
    if (this.phase !== 'rally') {
      this.startSwingAnim(p, 'fh');
      return;
    }

    const plan = p.plan;
    if (!plan) {
      this.startSwingAnim(p, 'fh');
      this.emit('swing', { player: p.idx, result: 'miss' });
      return;
    }
    const rel = ts - plan.t; // negatif => erken
    if (plan.burned) {
      // Bu top için hakkını kullandın (rastgele sallamayla oynanmasın)
      this.startSwingAnim(p, plan.side);
      return;
    }
    if (rel < -SWING_IGNORE) {
      // Top daha çok uzakta: önceki vuruşun devamı/rastgele hareket, ceza yok
      return;
    }
    if (rel < -EARLY_WINDOW) {
      plan.burned = true;
      this.startSwingAnim(p, plan.side);
      this.emit('swing', { player: p.idx, result: 'early' });
      return;
    }
    plan.burned = true;
    const params = { rel, power, spin, lob };
    if (rel <= 0) {
      if (this.time < plan.t) {
        p.pending = params;
        this.startSwingAnim(p, plan.side, plan.t - 0.14);
        return;
      }
      // Zamanında sallanmış ama mesaj temas anından sonra ulaştı: geri sar
      if (this.retroHit(p, plan.t, params)) return;
    } else if (rel <= LATE_WINDOW) {
      if (this.time - ts > 0.03) {
        if (this.retroHit(p, ts, params)) return;
      } else if (this.inReach(p, LATE_REACH)) {
        this.doHit(p, params);
        return;
      }
    }
    this.startSwingAnim(p, plan.side);
    this.emit('swing', { player: p.idx, result: 'late' });
  }

  /**
   * Gecikmeli gelen vuruşu, topun o anki (geçmiş) konumundan uygula ve
   * topu bugüne kadar yeniden simüle et. Ağ gecikmesini oyuncuya hissettirmez.
   */
  retroHit(p, at, params) {
    const hist = this.hist || [];
    let snap = null;
    for (let i = hist.length - 1; i >= 0; i--) { if (hist[i].t <= at + 1e-6) { snap = hist[i]; break; } }
    if (!snap) return false;
    const cur = this.ball;
    this.ball = { ...snap.b };
    if (!this.inReach(p, LATE_REACH)) { this.ball = cur; return false; }
    const elapsed = this.time - snap.t;
    this.doHit(p, params, null, { skipPlan: true });
    const n = Math.round(elapsed / STEP);
    for (let i = 0; i < n && this.phase === 'rally'; i++) this.advanceBall(STEP);
    if (this.phase === 'rally') this.planReturn();
    return true;
  }

  inReach(p, reach = REACH) {
    const b = this.ball;
    const side = p.plan ? p.plan.side : 'fh';
    const off = this.contactOffset(p, side);
    const cx = p.x + off.x, cz = p.z + off.z;
    return Math.hypot(b.x - cx, b.z - cz) < reach && b.y < 2.8 && Math.sign(b.z) === teamSign(p.team);
  }

  contactOffset(p, side) {
    const r = rightSign(p.team);
    if (side === 'sm') {
      const hs = p.hand === 'L' ? -1 : 1;
      return { x: hs * r * 0.3, z: -teamSign(p.team) * 0.35 };
    }
    const handSign = p.hand === 'L' ? -1 : 1;
    const lat = (side === 'fh' ? 1 : -1) * handSign * r * 0.78;
    return { x: lat, z: -teamSign(p.team) * 0.4 };
  }

  /* ----------------------------------------------------------- döngü */

  update(dt) {
    this.acc += Math.min(dt, 0.1);
    while (this.acc >= STEP) {
      this.acc -= STEP;
      this.tick(STEP);
    }
  }

  tick(dt) {
    this.time += dt;
    this.phaseT += dt;

    switch (this.phase) {
      case 'intro':
        if (this.phaseT > 2.2) this.setupServe();
        break;
      case 'serve_ready': {
        const s = this.server;
        this.holdBall(s);
        if (this.training && this.phaseT > 1.1) { this.feed(); break; }
        if (!s.human && this.phaseT > 1.3) this.toss();
        break;
      }
      case 'toss': {
        const ev = [];
        stepBall(this.ball, dt, ev);
        const s = this.server;
        if (!s.human && !this.cpuServeDone && this.time - this.tossT >= this.cpuServeAt) {
          this.cpuServeDone = true;
          const dt0 = this.cpuServeAt - TOSS_IDEAL;
          this.hitServe(s, { dt: dt0, power: lerp(0.45, 0.95, Math.random() * (0.5 + this.skill / 2)), spin: 'flat' });
          break;
        }
        if (this.ball.vy < 0 && this.ball.y < 1.15) {
          // Topu yakalayamadı, tekrar
          this.phase = 'serve_ready';
          this.phaseT = 0.6;
          this.emit('call', { text: 'Tekrar at', kind: 'info', short: true });
        }
        break;
      }
      case 'rally':
        this.tickRally(dt);
        break;
      case 'point_over':
        this.tickBallFree(dt);
        if (this.phaseT > this.pointPause) this.afterPoint();
        break;
      case 'match_over':
        this.tickBallFree(dt);
        break;
    }
    this.movePlayers(dt);
  }

  tickBallFree(dt) {
    if (!this.ballVisible) return;
    const ev = [];
    stepBall(this.ball, dt, ev);
    for (const e of ev) {
      if (e.type === 'bounce') this.emit('bounce', { ...e, quiet: e.n > 3 });
      if (e.type === 'net') this.emit('net', e);
    }
  }

  /* ------------------------------------------------------------- servis */

  setupServe() {
    const s = this.server;
    const deuce = this.score.deuceSide();
    const st = s.team, rt = 1 - st;
    const sSign = teamSign(st);
    const sideX = (deuce ? 1 : -1) * rightSign(st);
    const wide = this.mode === '2v2' ? 1.9 : 0.9;

    for (const p of this.players) { p.plan = null; p.pending = null; }

    s.x = s.tx = sideX * wide;
    s.z = s.tz = sSign * (HALF_LEN + 0.35);
    s.homeX = sideX * (this.mode === '2v2' ? 2.7 : 0);
    s.homeZ = sSign * (HALF_LEN - 1.0);

    // Servisi karşılayan taraf: kutu aynı çapraz
    const boxX = (deuce ? 1 : -1) * rightSign(rt);
    const rSign = teamSign(rt);
    const receiver = this.receiver();
    for (const p of this.teams[rt]) {
      if (p === receiver) {
        p.x = p.tx = boxX * (this.mode === '2v2' ? 2.9 : 2.3);
        p.z = p.tz = rSign * (HALF_LEN - 0.2);
        p.homeX = boxX * (this.mode === '2v2' ? 2.7 : 0);
        p.homeZ = rSign * (HALF_LEN - 1.0);
      } else {
        p.x = p.tx = -boxX * 2.8;
        p.z = p.tz = rSign * SERVICE_LINE;
        p.homeX = -boxX * 2.7;
        p.homeZ = rSign * (HALF_LEN - 1.8);
      }
    }
    for (const p of this.teams[st]) {
      if (p === s) continue;
      p.x = p.tx = -sideX * 2.7;
      p.z = p.tz = sSign * 4.0;
      p.homeX = -sideX * 2.7;
      p.homeZ = sSign * 4.3;
    }
    for (const p of this.players) { p.vx = p.vz = 0; }

    this.ballVisible = true;
    this.holdBall(s);
    this.phase = 'serve_ready';
    this.phaseT = 0;
    this.emit('serve_ready', { server: s.idx, second: this.fault, deuce });
  }

  receiver() {
    const s = this.server;
    const rt = 1 - s.team;
    const t = this.teams[rt];
    if (t.length === 1) return t[0];
    return this.score.deuceSide() ? t[0] : t[1];
  }

  holdBall(s) {
    const r = rightSign(s.team);
    const hs = s.hand === 'L' ? -1 : 1;
    Object.assign(this.ball, {
      x: s.x - r * hs * 0.35, y: 1.15, z: s.z - teamSign(s.team) * 0.3,
      vx: 0, vy: 0, vz: 0, spin: 'flat', spinAcc: 0, netHit: false, bounces: 0, rolling: false,
    });
  }

  /** age: telefon sallamasının iPad'e ulaşma gecikmesi — atış o ana göre başlatılır */
  toss(age = 0) {
    if (this.phase !== 'serve_ready') return;
    const s = this.server;
    const r = rightSign(s.team);
    const hs = s.hand === 'L' ? -1 : 1;
    Object.assign(this.ball, {
      x: s.x + r * hs * 0.25, y: 1.5, z: s.z - teamSign(s.team) * 0.45,
      vx: 0, vy: TOSS_VY, vz: 0, bounces: 0, rolling: false, netHit: false, spinAcc: 0,
    });
    this.phase = 'toss';
    this.phaseT = 0;
    this.tossT = this.time - age;
    // top, gecikme kadar zaten havada yol almış olmalı
    for (let t = 0; t < age - 1e-6; t += STEP) stepBall(this.ball, STEP, null);
    this.cpuServeDone = false;
    this.cpuServeAt = TOSS_IDEAL + gauss() * 0.09 * (1 - this.skill);
    s.anim.tossT = this.time;
    this.emit('toss', { server: s.idx });
  }

  hitServe(s, { dt, power, spin }) {
    // Zamanlama (top tepedeyken vurmak) hızı belirler; servis neredeyse her zaman kutuya düşer.
    const quality = clamp(1 - Math.abs(dt) / 0.32, 0, 1);
    const deuce = this.score.deuceSide();
    const rt = 1 - s.team;
    const boxX = (deuce ? 1 : -1) * rightSign(rt);
    const aimT = clamp(dt / 0.2, -1, 1); // erken => orta (T), geç => dışa (geniş)
    const sgn = teamSign(s.team);
    const second = this.fault;
    let ax = lerp(0.6, SINGLES_HALF_W - 0.45, (aimT + 1) / 2) + gauss() * (0.1 + (1 - quality) * 0.3);
    let az = lerp(4.4, SERVICE_LINE - 0.4, power) + gauss() * (0.1 + (1 - quality) * 0.25);
    ax = clamp(ax, 0.35, SINGLES_HALF_W - 0.2);
    az = clamp(az, 3.4, SERVICE_LINE - 0.15);

    // Hata sadece kötü zamanlamada ya da aşırı sert+özensiz vuruşta
    let faultP = quality < 0.15 ? 0.3 : quality < 0.4 ? 0.1 : 0.03;
    if (power > 0.9 && quality < 0.6) faultP += 0.07;
    if (second) faultP *= 0.4;
    let allowNet = false;
    if (Math.random() < faultP) {
      const r = Math.random();
      if (r < 0.45) az = SERVICE_LINE + 0.3 + Math.random() * 0.9;      // uzun
      else if (r < 0.75) ax = SINGLES_HALF_W + 0.25 + Math.random() * 0.6; // geniş
      else { allowNet = true; az = 1.2; }                                   // fileye
    }
    const tx = boxX * ax;
    const tz = -sgn * az;

    let h = 13 + power * 9 + power * quality * 19; // ~ 90–190 km/s
    if (second) h *= 0.82;
    const gEff = G + 2.5;
    const v = this.solveShot(this.ball, tx, tz, h, gEff, NET_H + 0.04, allowNet);

    Object.assign(this.ball, { vx: v.vx, vy: v.vy, vz: v.vz, spin: 'flat', spinAcc: 2.5, netHit: false, bounces: 0, rolling: false });
    this.lastServeKmh = Math.round(Math.hypot(v.vx, v.vy, v.vz) * 3.6);
    this.startSwingAnim(s, 'serve', this.time - 0.15);
    this.rally = { lastTeam: s.team, lastPlayer: s.idx, serve: true, hits: 1, touchedByReceiver: false };
    this.stats.rallyLen = 1;
    this.phase = 'rally';
    this.phaseT = 0;
    this.hist = [];
    this.emit('hit', { player: s.idx, power, serve: true, kmh: this.lastServeKmh, quality });
    this.emit('swing', { player: s.idx, result: 'hit', quality });
    this.planReturn();
  }

  /** Antrenman: top makinesi oyuncuya rahat bir top atar */
  feed() {
    const m = this.server;
    const tgt = this.teams[0][(Math.random() * this.teams[0].length) | 0];
    const b = this.ball;
    Object.assign(b, { x: m.x, y: 1.0, z: m.z - teamSign(m.team) * 0.5, bounces: 0, rolling: false, netHit: false });
    const tx = clamp(tgt.homeX + (Math.random() - 0.5) * 3.5, -this.halfW + 0.8, this.halfW - 0.8);
    const tz = teamSign(0) * (6.5 + Math.random() * 2.5);
    const v = this.solveShot(b, tx, tz, 13 + Math.random() * 4, G + 3, NET_H + 0.5, false);
    Object.assign(b, { vx: v.vx, vy: v.vy, vz: v.vz, spin: 'top', spinAcc: 3 });
    this.startSwingAnim(m, 'fh', this.time - 0.15);
    this.rally = { lastTeam: m.team, lastPlayer: m.idx, serve: false, hits: 1, touchedByReceiver: false };
    this.stats.rallyLen = 0;
    this.hist = [];
    this.phase = 'rally';
    this.phaseT = 0;
    this.emit('hit', { player: m.idx, power: 0.4, quality: 1, kmh: Math.round(Math.hypot(v.vx, v.vy, v.vz) * 3.6) });
    this.planReturn();
  }

  /* ----------------------------------------------------------- vuruş */

  /** Belirli hedefe inecek hız vektörünü bul (gerekirse fileden geçecek şekilde yükselt). */
  solveShot(from, tx, tz, hSpeed, gEff, clearance, allowNet) {
    const dx = tx - from.x, dz = tz - from.z;
    const dist = Math.hypot(dx, dz);
    let T = dist / hSpeed;
    let v;
    for (let i = 0; i < 40; i++) {
      const comp = 1 + 0.02 * T; // sürüklenme telafisi
      const vx = (dx / T) * comp, vz = (dz / T) * comp;
      const vy = (BALL_R - from.y + 0.5 * gEff * T * T) / T;
      v = { vx, vy, vz };
      if (allowNet) break;
      const tn = -from.z / vz;
      if (tn <= 0 || tn >= T) break;
      const yn = from.y + vy * tn - 0.5 * gEff * tn * tn;
      if (yn >= clearance) break;
      T *= 1.06;
    }
    return v;
  }

  doHit(p, { rel, power, spin, lob }, cpuAim = null, opts = {}) {
    const plan = p.plan;
    const side = plan ? plan.side : 'fh';
    const b = this.ball;
    const team = p.team;
    const sgn = teamSign(team);

    let aim, quality;
    if (cpuAim) {
      aim = cpuAim.aim;
      quality = cpuAim.quality;
    } else {
      const tn = clamp(rel / TIMING_SCALE, -1, 1);
      const handSign = p.hand === 'L' ? -1 : 1;
      // Sağ elli forehand'de erken vuruş topu sola (çapraz) çeker, geç vuruş sağa iter
      aim = clamp(tn * (side === 'fh' ? 1 : -1) * handSign + gauss() * 0.08, -1, 1);
      const window = rel < 0 ? EARLY_WINDOW : LATE_WINDOW;
      quality = clamp(1 - Math.abs(rel) / window, 0, 1);
    }

    const r = rightSign(team);
    let ax = aim * (this.halfW - 0.55) + gauss() * (0.1 + (1 - quality) * 0.35);
    let depth = (lob ? 8.8 + power * 1.6 : 5.6 + power * 4.6) + gauss() * (0.15 + (1 - quality) * 0.4);
    ax = clamp(ax, -(this.halfW - 0.25), this.halfW - 0.25);
    depth = clamp(depth, 3.2, HALF_LEN - 0.3);

    // Hata (dışarı / file) sadece kötü zamanlamada ya da aşırı sert+özensiz vuruşta
    let errP = quality < 0.2 ? 0.3 : quality < 0.45 ? 0.1 : 0.02;
    if (this.training && !p.human) errP = 0;
    if (power > 0.92 && quality < 0.6) errP += 0.07;
    let forceNet = false;
    if (Math.random() < errP) {
      const k = Math.random();
      if (k < 0.4) depth = HALF_LEN + 0.4 + Math.random() * 1.2;                                  // uzun
      else if (k < 0.75) ax = Math.sign(ax || (Math.random() - 0.5)) * (this.halfW + 0.3 + Math.random() * 0.9); // geniş
      else forceNet = true;                                                                     // file
    }
    const tx = r * ax;
    const tz = -sgn * (forceNet ? 2.5 : depth);

    let h, spinAcc;
    const smash = side === 'sm';
    if (smash) { h = 25 + power * 13; spinAcc = 1.5; spin = 'flat'; lob = false; }
    else if (lob) { h = 8.5 + power * 3; spinAcc = 1.5; spin = 'top'; }
    else if (spin === 'top') { h = 15 + power * 15; spinAcc = 3 + power * 6; }
    else if (spin === 'slice') { h = 12 + power * 9; spinAcc = -2.5; }
    else { h = 15 + power * 17; spinAcc = 0; }

    const clearance = lob ? NET_H + 2.5 : smash ? NET_H + 0.08 : NET_H + 0.18 + (1 - power) * 0.3;
    if (forceNet) { h *= 1.3; }
    const v = this.solveShot(b, tx, tz, h, G + spinAcc, clearance, forceNet);

    Object.assign(b, { vx: v.vx, vy: v.vy, vz: v.vz, spin, spinAcc, netHit: false, bounces: 0, rolling: false });

    const wasServeReturn = this.rally.serve;
    this.rally.serve = false;
    this.rally.lastTeam = team;
    this.rally.lastPlayer = p.idx;
    this.rally.hits++;
    this.stats.rallyLen++;
    if (wasServeReturn) this.rally.touchedByReceiver = true;

    if (p.anim.swingStart < this.time - 0.3) this.startSwingAnim(p, smash ? 'serve' : side, this.time - 0.14);
    p.pending = null;
    for (const q of this.players) { q.plan = null; q.pending = null; }
    this.hist = [];
    this.emit('hit', { player: p.idx, power, spin, lob, quality, smash, kmh: Math.round(Math.hypot(v.vx, v.vy, v.vz) * 3.6) });
    this.emit('swing', { player: p.idx, result: 'hit', quality, rel: cpuAim ? null : rel, smash });
    if (p.human) { this.streak++; this.bestStreak = Math.max(this.bestStreak, this.streak); }
    if (!opts.skipPlan) this.planReturn();
  }

  startSwingAnim(p, type, at = this.time) {
    p.anim.swingStart = at;
    p.anim.swingType = type;
  }

  /* ----------------------------------------------------------- ralli */

  tickRally(dt) {
    // Planlanan vuruş anı geldi mi?
    for (const p of this.players) {
      if (!p.plan) continue;
      if (this.time >= p.plan.t - 1e-6) {
        if (p.human) {
          if (p.pending) {
            if (this.inReach(p)) this.doHit(p, p.pending);
            else { p.pending = null; this.emit('swing', { player: p.idx, result: 'miss' }); }
            return;
          }
          // insan geç vurabilir; gecikmeli mesajlar için de pay bırak
          if (this.time > p.plan.t + LATE_WINDOW + MAX_AGE + 0.02) {
            p.plan = null;
            this.emit('cue', { player: p.idx, on: false });
          }
        } else if (!p.plan.cpuMiss) {
          if (this.inReach(p)) {
            this.cpuHit(p);
            return;
          }
          p.plan = null;
        } else {
          this.startSwingAnim(p, p.plan.side);
          p.plan = null;
        }
      }
    }

    // Geri sarma için son ~0.6 sn'lik top geçmişi
    (this.hist ||= []).push({ t: this.time, b: { ...this.ball } });
    if (this.hist.length > 75) this.hist.shift();

    this.advanceBall(dt);
  }

  advanceBall(dt) {
    const ev = [];
    stepBall(this.ball, dt, ev);
    for (const e of ev) {
      if (e.type === 'net') {
        this.emit('net', e);
        for (const q of this.players) { q.plan = null; q.pending = null; }
      }
      if (e.type === 'bounce') {
        this.emit('bounce', e);
        if (this.phase === 'rally') this.onBounce(e);
      }
    }

    if (this.phase === 'rally') {
      // Topu kimse vuramıyor ve top durdu / çok uzaklaştı
      const b = this.ball;
      if (b.rolling || Math.abs(b.z) > HALF_LEN + 12 || Math.abs(b.x) > 20) {
        const side = b.z >= 0 ? 0 : 1;
        this.endPoint(side === this.rally.lastTeam ? 1 - side : this.rally.lastTeam, 'winner');
      }
    }
  }

  onBounce(e) {
    const R = this.rally;
    const side = e.z >= 0 ? 0 : 1;
    const hitter = R.lastTeam;
    const inLong = Math.abs(e.z) <= HALF_LEN + 0.02;
    const inWide = Math.abs(e.x) <= this.halfW + 0.02;

    if (R.serve && e.n === 1) {
      const rt = 1 - hitter;
      const deuce = this.score.deuceSide();
      const boxX = (deuce ? 1 : -1) * rightSign(rt);
      const inBox = side === rt && Math.abs(e.z) <= SERVICE_LINE + 0.02 && Math.sign(e.x || 1e-6) === boxX && Math.abs(e.x) <= SINGLES_HALF_W + 0.02;
      if (!inBox) {
        this.serveFault(this.ball.netHit ? 'net' : 'out', e);
        return;
      }
      if (this.ball.netHit) { this.letServe(); return; }
      this.emit('landing', { x: e.x, z: e.z, in: true });
      return;
    }

    if (e.n === 1) {
      if (side === hitter) {
        this.endPoint(1 - hitter, this.ball.netHit ? 'net' : 'own');
        return;
      }
      if (!inLong || !inWide) {
        this.emit('landing', { x: e.x, z: e.z, in: false });
        this.endPoint(1 - hitter, 'out');
        return;
      }
      this.emit('landing', { x: e.x, z: e.z, in: true });
      return;
    }
    if (e.n >= 2) {
      if (side === hitter) { this.endPoint(1 - hitter, 'own'); return; }
      const ace = R.serve && R.hits === 1;
      this.endPoint(hitter, ace ? 'ace' : 'winner');
    }
  }

  serveFault(kind, e) {
    for (const q of this.players) { q.plan = null; q.pending = null; }
    if (e) this.emit('landing', { x: e.x, z: e.z, in: false });
    if (!this.fault) {
      this.fault = true;
      this.phase = 'point_over';
      this.phaseT = 0;
      this.pointPause = 1.6;
      this.pendingResult = null;
      this.emit('call', { text: kind === 'net' ? 'File! Hata' : 'Hata!', kind: 'fault' });
    } else {
      this.endPoint(1 - this.server.team, 'double');
    }
  }

  letServe() {
    for (const q of this.players) { q.plan = null; q.pending = null; }
    this.phase = 'point_over';
    this.phaseT = 0;
    this.pointPause = 1.4;
    this.pendingResult = null;
    this.emit('call', { text: 'Let — tekrar', kind: 'info' });
  }

  endPoint(team, reason) {
    if (this.phase !== 'rally') return;
    for (const q of this.players) {
      if (q.plan) this.emit('cue', { player: q.idx, on: false });
      q.plan = null; q.pending = null;
    }
    if (this.training) {
      const streak = this.streak;
      this.streak = 0;
      this.phase = 'point_over';
      this.phaseT = 0;
      this.pointPause = 1.3;
      this.pendingResult = null;
      this.emit('train_point', { streak, best: this.bestStreak, reason, won: team === 0 });
      return;
    }
    const serverTeam = this.server.team;
    this.fault = false;
    if (reason === 'ace') this.stats.aces[team]++;
    this.stats.longestRally = Math.max(this.stats.longestRally, this.stats.rallyLen);
    const res = this.score.award(team, serverTeam);
    const reasonText = {
      out: 'Dışarı!', net: 'File!', own: 'Hata!', double: 'Çift hata!', ace: 'As!', winner: 'Sayı!',
    }[reason] || '';

    for (const p of this.teams[team]) p.anim.celebrate = this.time;
    for (const p of this.teams[1 - team]) p.anim.sad = this.time;

    this.phase = 'point_over';
    this.phaseT = 0;
    this.pointPause = res.matchWon ? 3.2 : res.gameWon ? 3.0 : 2.3;
    this.pendingResult = res;
    this.emit('point', { team, reason, reasonText, res, rally: this.stats.rallyLen, score: this.snapshot() });
  }

  afterPoint() {
    const res = this.pendingResult;
    if (res && res.matchWon) {
      this.phase = 'match_over';
      this.phaseT = 0;
      for (const p of this.teams[res.team]) p.anim.celebrate = this.time + 0.01;
      this.emit('match_over', { team: res.team, name: this.teamNames[res.team], score: this.snapshot(), stats: this.stats });
      return;
    }
    this.setupServe();
  }

  /* ---------------------------------------------------- planlama / AI */

  planReturn() {
    const rt = 1 - this.rally.lastTeam;
    const rSign = teamSign(rt);
    const pred = predict(this.ball);
    // Top dışarı gidecekse / fileye takılacaksa bırak
    const fb = pred.firstBounce;
    const willBeOut = fb && Math.sign(fb.z) === rSign && (Math.abs(fb.z) > HALF_LEN + 0.02 || Math.abs(fb.x) > this.halfW + 0.02);
    const serveOut = this.rally.serve && fb && (Math.abs(fb.z) > SERVICE_LINE + 0.02 || Math.abs(fb.x) > SINGLES_HALF_W);
    if (fb && !pred.netHit) this.emit('predict', { x: fb.x, z: fb.z, team: this.rally.lastTeam });
    if (pred.netHit || willBeOut || serveOut) {
      for (const p of this.teams[rt]) this.sendHome(p);
      for (const p of this.teams[1 - rt]) this.sendHome(p);
      return;
    }

    let best = null;
    for (const p of this.teams[rt]) {
      const c = this.bestCandidate(p, pred.path, rSign);
      if (!c) continue;
      const score = c.late > 0 ? 100 + c.late : c.t;
      if (!best || score < best.score) best = { p, c, score };
    }
    for (const p of this.players) {
      if (!best || p !== best.p) this.sendHome(p);
    }
    if (!best) return;
    const { p, c } = best;
    let cpuMiss = false;
    if (!p.human) {
      // Zorluk: bazen yetişemez / kaçırır
      const missChance = this.training ? (c.late > 0 ? 1 : 0) : 0.05 + (1 - this.skill) * 0.12 + (c.late > 0 ? 1 : 0);
      cpuMiss = Math.random() < missChance;
    }
    p.plan = { t: this.time + c.t, side: c.side, bx: c.x, by: c.y, bz: c.z, cpuMiss, volley: c.volley, smash: c.side === 'sm' };
    p.tx = c.bodyX;
    p.tz = c.bodyZ;
    if (p.human) this.emit('cue', { player: p.idx, on: true, eta: c.t, side: c.side });
  }

  bestCandidate(p, path, rSign) {
    const atNet = Math.abs(p.z) < 7.5;
    const isServeReturn = this.rally.serve;
    let best = null, bestScore = Infinity;
    let fallback = null, fallbackLate = Infinity;
    const reaction = p.human ? 0.08 : 0.22 - this.skill * 0.1;
    for (let i = 0; i < path.length; i += 2) {
      const s = path[i];
      if (s.netHit) return null;
      if (Math.sign(s.z) !== rSign || Math.abs(s.z) < 0.9) continue;
      if (s.bounces >= 2) break;
      const volley = s.bounces === 0;
      // Yüksek top: kafa üstü smaç (fileye yakın voleyde ya da yüksek sekmede)
      const high = s.y >= 1.85 && s.y <= 2.75 && !isServeReturn && Math.abs(s.z) < 10.5;
      if (volley && !high && (isServeReturn || !atNet || Math.abs(s.z) > 8)) continue;
      if (!high && (s.y < 0.25 || s.y > (volley ? 2.1 : 1.75))) continue;

      for (const side of high ? ['sm'] : ['fh', 'bh']) {
        const off = this.contactOffset(p, side);
        const bodyX = s.x - off.x;
        const bodyZ = s.z - off.z;
        const dist = Math.hypot(bodyX - p.x, bodyZ - p.z);
        const need = dist / p.speed + reaction;
        const late = need - s.t;
        const sideBias = side === 'fh' ? 0 : 0.25;
        if (late <= 0) {
          const score = side === 'sm'
            ? -0.4 + s.t * 0.25
            : Math.abs(s.y - 0.95) + s.t * 0.25 + sideBias + (volley ? -0.6 : 0) + Math.max(0, Math.abs(s.z) - HALF_LEN) * 0.4;
          if (score < bestScore) { bestScore = score; best = { ...s, side, bodyX, bodyZ, late: 0, volley }; }
        } else if (late < fallbackLate) {
          fallbackLate = late;
          fallback = { ...s, side, bodyX, bodyZ, late, volley };
        }
      }
    }
    return best || fallback;
  }

  cpuHit(p) {
    if (this.training) {
      const power = 0.4 + Math.random() * 0.2;
      this.doHit(p, { rel: 0, power, spin: 'top', lob: false }, { aim: (Math.random() - 0.5) * 1.1, quality: 1 });
      return;
    }
    const opp = this.teams[1 - p.team];
    const r = rightSign(p.team);
    // Rakibin olmadığı tarafa nişan al (vuranın sağ ekseninde)
    const oppX = opp.reduce((a, q) => a + q.x, 0) / opp.length;
    let aim = -Math.sign(oppX * r || (Math.random() - 0.5)) * lerp(0.35, 1.0, Math.random());
    if (Math.random() < 0.3) aim = (Math.random() - 0.5) * 0.8;
    const quality = clamp(this.skill + gauss() * 0.2, 0.1, 1);
    const oppAtNet = opp.some((q) => Math.abs(q.z) < 6);
    const lob = oppAtNet && Math.random() < 0.25 + this.skill * 0.2;
    const r1 = Math.random();
    const spin = r1 < 0.5 ? 'top' : r1 < 0.75 ? 'flat' : 'slice';
    const power = clamp(lerp(0.35, 0.8, Math.random()) + this.skill * 0.15, 0.2, 1);
    this.doHit(p, { rel: 0, power, spin, lob }, { aim, quality });
  }

  sendHome(p) {
    p.tx = p.homeX;
    p.tz = p.homeZ;
  }

  movePlayers(dt) {
    for (const p of this.players) {
      if (this.phase === 'serve_ready' || this.phase === 'toss' || this.phase === 'intro') {
        p.vx = p.vz = 0;
        p.anim.moving = Math.max(0, p.anim.moving - dt * 4);
        continue;
      }
      const dx = p.tx - p.x, dz = p.tz - p.z;
      const d = Math.hypot(dx, dz);
      const maxV = p.speed;
      let tvx = 0, tvz = 0;
      if (d > 0.04) {
        const sp = Math.min(maxV, d * 7);
        tvx = (dx / d) * sp; tvz = (dz / d) * sp;
      }
      const a = Math.min(1, dt * 14);
      p.vx += (tvx - p.vx) * a;
      p.vz += (tvz - p.vz) * a;
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      // kendi yarı sahasında kal
      const sg = teamSign(p.team);
      if (p.z * sg < 0.8) p.z = sg * 0.8;
      const sp = Math.hypot(p.vx, p.vz);
      p.anim.moving = sp / maxV;
      p.anim.runPhase += sp * dt * 2.2;
    }
  }

  /* --------------------------------------------------------- görünüm */

  snapshot() {
    const s = this.score;
    return {
      names: this.teamNames,
      games: [...s.games],
      points: [s.pointLabel(0), s.pointLabel(1)],
      tiebreak: s.tiebreak,
      server: s.winner == null ? this.server.idx : null,
      serverTeam: s.winner == null ? this.server.team : null,
      winner: s.winner,
    };
  }
}
