// Bowling oyun motoru (render'dan bağımsız). Sıra tabanlı, 1-4 oyuncu.
import { STEP, HANDOFF_Z, AIM_X, AIM_ANG, LANE_HALF, PIN_SPOTS, CPU_SKILL, BALL_R } from './constants.js';
import { launch, stepLane, solveAngle } from './lane.js';
import { Deck } from './deck.js';
import { BowlingCard, isSplit } from './scoring.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const gauss = () => {
  let u = 0, v = 0;
  while (!u) u = Math.random();
  while (!v) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
};

/** Telefondan gelen normalize güç (0..1) -> m/s */
export const speedFromPower = (p) => 4.4 + clamp(p, 0, 1) * 5.6;
export const kmh = (v) => Math.round(v * 3.6);

const RESULT_T = 2.3;
const SWEEP_T = 1.5;

export class BowlingGame {
  /**
   * players: [{ name, color, hand, human, cid }]
   * frames: 3 | 5 | 10
   */
  constructor({ players, frames = 10, difficulty = 'normal' }) {
    this.listeners = {};
    this.frames = frames;
    this.skill = CPU_SKILL[difficulty] || CPU_SKILL.normal;
    this.players = players.map((p, i) => ({
      ...p, idx: i,
      card: new BowlingCard(frames),
      pos: p.hand === 'L' ? -0.45 : 0.45, ang: 0, // nişan (−1..1)
      arm: 0, holding: false,
      stats: { strikes: 0, spares: 0, gutters: 0, bestSpeed: 0 },
      streak: 0,
    }));
    this.deck = new Deck();
    this.deck.setPins();
    this.standing = PIN_SPOTS.map((s) => s.n);
    this.cur = 0;
    this.phase = 'intro';
    this.phaseT = 0;
    this.time = 0;
    this.acc = 0;
    this.ball = null;      // pistteki top (lane state)
    this.ballInDeck = false;
    this.lastThrow = null;
    this.cpuPlan = null;
    this.after(1.6, () => this.beginTurn());
  }

  on(ev, fn) { (this.listeners[ev] ||= []).push(fn); }
  emit(ev, data) { for (const fn of this.listeners[ev] || []) fn(data); }

  after(t, fn) { this.timer = { at: this.time + t, fn }; }

  get current() { return this.players[this.cur]; }

  /* ------------------------------------------------------------ sıra */

  beginTurn() {
    const p = this.current;
    this.phase = 'aim';
    this.phaseT = 0;
    this.ball = null;
    this.ballInDeck = false;
    p.holding = false;
    p.arm = 0;
    const card = p.card;
    this.emit('turn', { player: p.idx, frame: card.frame, roll: card.rollIndex, fresh: card.freshRack(), standing: this.standing.slice() });
    if (!p.human) this.planCpu();
  }

  /** İnsan: nişan ayarı (pos, ang: −1..1). */
  aim(idx, { pos, ang }) {
    const p = this.players[idx];
    if (!p || idx !== this.cur || (this.phase !== 'aim' && this.phase !== 'windup')) return;
    if (Number.isFinite(pos)) p.pos = clamp(pos, -1, 1);
    if (Number.isFinite(ang)) p.ang = clamp(ang, -1, 1);
    this.emit('aim', { player: idx, pos: p.pos, ang: p.ang });
  }

  hold(idx, on) {
    const p = this.players[idx];
    if (!p || idx !== this.cur) return;
    if (on && this.phase === 'aim') { this.phase = 'windup'; this.phaseT = 0; p.holding = true; this.emit('windup', { player: idx }); }
    else if (!on && this.phase === 'windup') { p.holding = false; }
  }

  /** Kolun açısı (derece, + geri). Sadece animasyon için. */
  armAngle(idx, deg) {
    const p = this.players[idx];
    if (!p || idx !== this.cur) return;
    p.arm = clamp(deg, -100, 120);
  }

  /** Atış iptal (telefonda vuruş algılanmadı). */
  cancel(idx) {
    const p = this.players[idx];
    if (!p || idx !== this.cur || this.phase !== 'windup') return;
    p.holding = false; p.arm = 0;
    this.phase = 'aim';
    this.emit('cancel', { player: idx });
  }

  /**
   * Atış: power 0..1, spin −1..1 (+ sola kıvrılır), dir derece (+ sağa sapma).
   */
  throwBall(idx, { power, spin, dir = 0 }) {
    const p = this.players[idx];
    if (!p || idx !== this.cur || (this.phase !== 'aim' && this.phase !== 'windup')) return false;
    const speed = speedFromPower(power);
    const ang = p.ang * AIM_ANG + clamp(dir, -5, 5) * Math.PI / 180;
    this.release(p, { x: p.pos * AIM_X, speed, ang, spin: clamp(spin, -1, 1) });
    return true;
  }

  release(p, params) {
    this.ball = launch(params);
    this.lastThrow = { ...params, kmh: kmh(params.speed) };
    p.stats.bestSpeed = Math.max(p.stats.bestSpeed, this.lastThrow.kmh);
    p.holding = false;
    this.phase = 'roll';
    this.phaseT = 0;
    this.emit('release', { player: p.idx, ...this.lastThrow });
  }

  /* ------------------------------------------------------------ CPU */

  planCpu() {
    const p = this.current;
    const sk = this.skill;
    const fresh = this.standing.length === 10;
    let x, spin, speed, target;
    const hook = p.hand === 'L' ? -1 : 1;
    if (fresh) {
      x = hook * (0.2 + Math.random() * 0.12);
      spin = hook * (0.45 + Math.random() * 0.3);
      speed = 7.6 + Math.random() * 1.0;
      target = hook * 0.065;
    } else {
      // yedek atış: kalan lobutların ortasına, daha düz
      const sp = PIN_SPOTS.filter((s) => this.standing.includes(s.n));
      const front = Math.min(...sp.map((s) => s.row));
      const fr = sp.filter((s) => s.row === front);
      target = sp.reduce((a, s) => a + s.x, 0) / sp.length * 0.5 + fr.reduce((a, s) => a + s.x, 0) / fr.length * 0.5;
      x = clamp(-target * 0.8, -0.35, 0.35);
      spin = hook * 0.15;
      speed = 8.2;
    }
    // Hatalar: seviye arttıkça küçülür
    const err = 1 - sk;
    const ang = solveAngle({ x, speed, spin }, target) + gauss() * (0.0008 + err * 0.007);
    speed = clamp(speed + gauss() * err * 0.8, 5, 9.8);
    spin = clamp(spin + gauss() * err * 0.15, -1, 1);
    p.pos = clamp(x / AIM_X, -1, 1);
    p.ang = clamp(ang / AIM_ANG, -1, 1);
    this.cpuPlan = { x, speed, ang, spin, t: 1.3 + Math.random() * 0.6 };
  }

  /* ------------------------------------------------------------ döngü */

  update(dt) {
    this.acc += dt;
    while (this.acc >= STEP) {
      this.acc -= STEP;
      this.tick(STEP);
    }
  }

  tick(dt) {
    this.time += dt;
    this.phaseT += dt;
    if (this.timer && this.time >= this.timer.at) { const f = this.timer.fn; this.timer = null; f(); }
    const p = this.current;

    if (this.phase === 'aim' && !p.human && this.cpuPlan) {
      // CPU: önce nişan al, sonra salla
      if (this.phaseT > this.cpuPlan.t) { this.phase = 'windup'; this.phaseT = 0; p.holding = true; this.emit('windup', { player: p.idx }); }
    } else if (this.phase === 'windup' && !p.human && this.cpuPlan) {
      const t = this.phaseT;
      p.arm = t < 0.7 ? Math.sin(t / 0.7 * Math.PI / 2) * 95 : 95 - (t - 0.7) / 0.35 * 140;
      if (t > 1.05) { const c = this.cpuPlan; this.cpuPlan = null; this.release(p, c); }
    } else if (this.phase === 'roll') {
      stepLane(this.ball, dt);
      if (this.ball.gutter && !this.gutterSaid) { this.gutterSaid = true; this.emit('gutter', {}); }
      if (this.ball.z <= HANDOFF_Z || this.ball.t > 7) {
        this.deck.takeBall(this.ball);
        this.phase = 'deck';
        this.phaseT = 0;
        this.ballInDeck = true;
      }
    } else if (this.phase === 'deck') {
      this.deck.step(dt);
      for (const e of this.deck.events) this.emit('impact', e);
      this.deck.events.length = 0;
      if ((this.phaseT > 1.4 && this.deck.settled()) || this.phaseT > 4.5) this.finishRoll();
    }
  }

  finishRoll() {
    const p = this.current;
    const before = this.standing.length;
    const fresh = before === 10;
    const standing = this.deck.judge();
    const knocked = before - standing.length;
    const card = p.card;
    const frameIdx = card.frame;
    const rollIdx = card.rollIndex;
    card.add(knocked);
    this.deck.removeBall();
    const gutter = !!this.ball?.gutter;
    this.gutterSaid = false;

    let call = String(knocked);
    let kind = 'count';
    if (fresh && knocked === 10) {
      p.streak++;
      p.stats.strikes++;
      kind = 'strike';
      call = p.streak >= 3 ? 'TURKEY!' : p.streak === 2 ? 'DOUBLE!' : 'STRIKE!';
      if (p.streak >= 4) call = `${p.streak} STRIKE ÜST ÜSTE!`;
    } else {
      p.streak = 0;
      if (!fresh && standing.length === 0) { kind = 'spare'; call = 'SPARE!'; p.stats.spares++; }
      else if (gutter && knocked === 0) { kind = 'gutter'; call = 'Oluk!'; p.stats.gutters++; }
      else if (knocked === 0) { kind = 'miss'; call = 'Iska'; }
      else if (fresh && isSplit(standing)) { kind = 'split'; call = 'SPLIT'; }
      else call = `${knocked} lobut`;
    }
    this.standing = standing;
    this.phase = 'result';
    this.phaseT = 0;
    this.emit('result', {
      player: p.idx, knocked, standing: standing.slice(), kind, call, frame: frameIdx, roll: rollIdx,
      score: card.score, kmh: this.lastThrow?.kmh, firstHit: this.deck.firstHit?.n ?? null,
    });
    this.after(RESULT_T, () => this.sweep());
  }

  sweep() {
    const p = this.current;
    const card = p.card;
    this.phase = 'sweep';
    this.phaseT = 0;
    const turnOver = card.frameDone(card.frame === card.frames ? card.frames - 1 : card.frame) || card.done
      || (card.rollIndex === 0); // frame tamamlandıysa yeni frame başlamıştır
    // Bir sonraki atış aynı oyuncuda mı?
    const sameFrameContinues = !card.done && card.rollIndex > 0;
    let fresh;
    if (sameFrameContinues) {
      fresh = card.freshRack();
    } else {
      fresh = true;
    }
    this.emit('sweep', { fresh, standing: this.standing.slice() });
    this.after(SWEEP_T, () => {
      if (fresh) { this.deck.setPins(); this.standing = PIN_SPOTS.map((s) => s.n); }
      else { this.deck.rememberStanding(); this.deck.setPins(this.standing); }
      if (!sameFrameContinues) {
        // sıradaki oyuncu
        if (this.players.every((q) => q.card.done)) return this.finishGame();
        let n = this.cur;
        for (let k = 0; k < this.players.length; k++) {
          n = (n + 1) % this.players.length;
          if (!this.players[n].card.done) break;
        }
        this.cur = n;
      }
      this.beginTurn();
    });
    void turnOver;
  }

  finishGame() {
    this.phase = 'over';
    const ranking = this.players.slice().sort((a, b) => b.card.score - a.card.score);
    this.emit('over', { ranking: ranking.map((p) => ({ idx: p.idx, name: p.name, score: p.card.score, stats: p.stats })) });
  }

  /** Render için topun anlık durumu. */
  ballState() {
    if (this.phase === 'roll' && this.ball) {
      const b = this.ball;
      return { x: b.x, y: b.y, z: b.z, wx: b.wx, wy: b.wy, wz: b.wz, vx: b.vx, vz: b.vz };
    }
    if (this.phase === 'deck' || (this.phase === 'result' && this.deck.ballActive)) {
      const bb = this.deck.ball;
      return { x: bb.position.x, y: bb.position.y, z: bb.position.z, q: bb.quaternion, vx: bb.velocity.x, vz: bb.velocity.z };
    }
    return null;
  }
}

export { BALL_R, LANE_HALF };
