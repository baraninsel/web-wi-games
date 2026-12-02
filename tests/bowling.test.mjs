import test from 'node:test';
import assert from 'node:assert/strict';
import { BowlingCard, isSplit } from '../js/games/bowling/scoring.js';
import { launch, simulateLane, solveAngle, stepLane } from '../js/games/bowling/lane.js';
import { Deck } from '../js/games/bowling/deck.js';
import { BowlingGame } from '../js/games/bowling/game.js';
import { HANDOFF_Z, STEP } from '../js/games/bowling/constants.js';

test('skor: mükemmel oyun 300, karışık oyun doğru', () => {
  const c = new BowlingCard(10);
  for (let i = 0; i < 12; i++) c.add(10);
  assert.equal(c.score, 300);
  assert.ok(c.done);
  const d = new BowlingCard(10);
  [9, 1, 10, 7, 2, 0, 0, 10, 10, 10, 3, 7, 10, 10, 9, 1].forEach((x) => d.add(x));
  assert.deepEqual(d.totals(), [20, 39, 48, 48, 78, 101, 121, 141, 170, 190]);
  assert.equal(d.marks()[9].join(''), 'X9/');
});

test('split tespiti', () => {
  assert.ok(isSplit([7, 10]));
  assert.ok(isSplit([4, 6]));
  assert.ok(!isSplit([2, 8]));
  assert.ok(!isSplit([1, 7]));
  assert.ok(!isSplit([3, 6, 10]));
});

test('falso: düz top düz gider, falsolu top kıvrılır, hızlı top daha az kıvrılır', () => {
  const straight = simulateLane(launch({ x: 0.2, speed: 8, ang: 0, spin: 0 })).ball;
  assert.ok(Math.abs(straight.x - 0.2) < 0.01);
  const hookL = simulateLane(launch({ x: 0.2, speed: 8, ang: 0, spin: 0.6 })).ball;
  const hookR = simulateLane(launch({ x: -0.2, speed: 8, ang: 0, spin: -0.6 })).ball;
  assert.ok(hookL.x < 0.0, 'sola kıvrılmalı');
  assert.ok(hookR.x > 0.0, 'sağa kıvrılmalı');
  const fast = simulateLane(launch({ x: 0.2, speed: 9.5, ang: 0, spin: 0.6 })).ball;
  assert.ok(fast.x > hookL.x, 'hızlı top daha az kıvrılır');
  assert.ok(hookL.rolling, 'top sonunda yuvarlanmaya geçer');
});

test('lobutlar kendiliğinden devrilmez, cepten giren top çok lobut düşürür', () => {
  const deck = new Deck();
  deck.setPins();
  for (let i = 0; i < 240 * 2; i++) deck.step();
  assert.equal(deck.judge().length, 10);
  let total = 0, strikes = 0;
  const N = 6;
  for (let i = 0; i < N; i++) {
    const c = { x: 0.25, speed: 8, spin: 0.7 };
    const ang = solveAngle(c, 0.065);
    deck.setPins();
    const b = launch({ ...c, ang });
    while (b.z > HANDOFF_Z) stepLane(b);
    deck.takeBall(b);
    let t = 0;
    while (t < 1.2 || (!deck.settled() && t < 5)) { deck.step(STEP); t += STEP; }
    deck.removeBall();
    const down = 10 - deck.judge().length;
    total += down;
    if (down === 10) strikes++;
  }
  assert.ok(total / N >= 8.5, `ortalama ${total / N}`);
  assert.ok(strikes >= 2, `strike ${strikes}/${N}`);
});

test('oluk topu lobut düşürmez', () => {
  const g = new BowlingGame({ players: [{ name: 'A', hand: 'R', human: true }], frames: 3 });
  let res = null;
  g.on('result', (e) => { if (!res) res = e; });
  for (let i = 0; i < 60; i++) g.update(1 / 30);
  g.aim(0, { pos: 1, ang: 1 });
  assert.ok(g.throwBall(0, { power: 0.6, spin: -0.3, dir: 3 }));
  for (let i = 0; i < 30 * 12 && !res; i++) g.update(1 / 30);
  assert.equal(res.kind, 'gutter');
  assert.equal(res.knocked, 0);
});

test('CPU oyunu bitirir', () => {
  const g = new BowlingGame({ players: [{ name: 'A', hand: 'R', human: false }, { name: 'B', hand: 'L', human: false }], frames: 3, difficulty: 'hard' });
  let over = null;
  g.on('over', (e) => (over = e));
  for (let i = 0; i < 30 * 200 && !over; i++) g.update(1 / 30);
  assert.ok(over, 'oyun bitmeli');
  for (const p of g.players) { assert.ok(p.card.done); assert.ok(p.card.score >= 20, `${p.name} ${p.card.score}`); }
});
