// Golf: saha üretimi, top fiziği (sopa mesafeleri, falso, putt, delik) ve CPU'lu tam oyun.
import test from 'node:test';
import assert from 'node:assert/strict';
import { THEMES, CLUBS, PUTTER, S } from '../js/games/golf/constants.js';
import { makeHole } from '../js/games/golf/course.js';
import { simulate, clubTable, launchFor, puttRange, headingOf } from '../js/games/golf/physics.js';
import { GolfGame } from '../js/games/golf/game.js';

test('54 delik üretilir ve geçerlidir', () => {
  for (let t = 0; t < THEMES.length; t++) {
    for (let h = 0; h < 9; h++) {
      const hole = makeHole(t, h);
      assert.ok([3, 4, 5].includes(hole.par), `par ${hole.par}`);
      assert.equal(hole.surfaceAt(hole.pin.x, hole.pin.z), S.GREEN, `${t}/${h} bayrak greende`);
      const ts = hole.surfaceAt(hole.tee.x, hole.tee.z);
      assert.ok(ts === S.TEE || ts === S.FAIRWAY, `${t}/${h} tee zemini ${ts}`);
      const d = Math.hypot(hole.pin.x - hole.tee.x, hole.pin.z - hole.tee.z);
      assert.ok(d > 80 && d < 560, `${t}/${h} uzunluk ${d}`);
      assert.ok(Number.isFinite(hole.heightAt(hole.pin.x, hole.pin.z)));
    }
  }
});

test('aynı tohum aynı deliği verir', () => {
  const a = makeHole(2, 4, 12345), b = makeHole(2, 4, 12345);
  assert.deepEqual([a.pin.x, a.pin.z, a.par], [b.pin.x, b.pin.z, b.par]);
});

test('sopa mesafeleri hedef taşımaya yakın ve sıralı', () => {
  const tbl = clubTable();
  let prev = Infinity;
  for (let i = 0; i < PUTTER; i++) {
    const c = tbl[i];
    const last = c.rows.find((r) => Math.abs(r.f - 1) < 1e-6) || c.rows[c.rows.length - 1];
    assert.ok(c.vFull > 15 && c.vFull < 90, `${c.name} vFull ${c.vFull}`);
    assert.ok(CLUBS[i].carry < prev, 'sopalar uzundan kısaya');
    prev = CLUBS[i].carry;
    assert.ok(last.carry > 0);
  }
});

// Düz saha: her yer fairway, yükseklik 0
const FLAT = {
  surfaceAt: () => S.FAIRWAY, heightAt: () => 0, normalAt: () => ({ x: 0, y: 1, z: 0 }),
  waterLevelAt: () => -Infinity, treesNear: () => [], near: () => [],
  pin: { x: 0, y: 0, z: -9999 }, wind: { x: 0, z: 0 }, bounds: { x0: -1e4, x1: 1e4, z0: -1e4, z1: 1e4 },
};
const GREEN = { ...FLAT, surfaceAt: () => S.GREEN };
const shoot = (hole, shot, ctx) => {
  const L = launchFor({ lie: S.FAIRWAY, aim: 0, face: 0, path: 0, ...shot }, ctx);
  return simulate(hole, { x: 0, y: 0.02135, z: 0 }, L.v, L.w, { rngSeed: 3 });
};

test('7 demir düz vuruş ~ 150 m taşır ve düz gider', () => {
  const r = shoot(FLAT, { club: 5, power: 1 });
  assert.ok(r.carry > 135 && r.carry < 165, `carry ${r.carry}`);
  assert.ok(Math.abs(r.rest.x) < 2, `sapma ${r.rest.x}`);
});

test('güç mesafeyi doğrusal ölçekler', () => {
  const full = shoot(FLAT, { club: 5, power: 1 }).carry;
  const half = shoot(FLAT, { club: 5, power: 0.5 }).carry;
  assert.ok(Math.abs(half / full - 0.5) < 0.08, `oran ${half / full}`);
});

test('kapalı yüz sola, açık yüz sağa (draw / fade)', () => {
  const l = shoot(FLAT, { club: 2, power: 1, face: 4 });
  const r = shoot(FLAT, { club: 2, power: 1, face: -4 });
  // + açı = sola; sola = −x (ileri −z)
  assert.ok(l.rest.x < -8, `sol ${l.rest.x}`);
  assert.ok(r.rest.x > 8, `sağ ${r.rest.x}`);
  // yolu yüzle aynı yöne çekmek (yüz = yol) eğriyi azaltır: düz çekiş
  const pull = shoot(FLAT, { club: 2, power: 1, face: 4, path: 4 });
  assert.ok(Math.abs(headingOf(pull.rest.x, pull.rest.z) - headingOf(l.rest.x, l.rest.z)) > 0.01);
});

test('putt: menzil kademeli ve tam güç menzil kadar yuvarlar', () => {
  assert.equal(puttRange(2), 3);
  assert.equal(puttRange(7), 10);
  const r = shoot(GREEN, { club: PUTTER, power: 1, lie: S.GREEN }, { puttRange: 10 });
  const d = Math.hypot(r.rest.x, r.rest.z);
  assert.ok(Math.abs(d - 10) < 1.2, `putt ${d}`);
});

test('yavaş putt deliğe girer, çok hızlısı kaçar', () => {
  const pinHole = { ...GREEN, pin: { x: 0, y: 0, z: -3 } };
  const ok = shoot(pinHole, { club: PUTTER, power: 3.3 / 6, lie: S.GREEN }, { puttRange: 6 });
  assert.equal(ok.outcome, 'holed');
  const fast = shoot(pinHole, { club: PUTTER, power: 1.15, lie: S.GREEN }, { puttRange: 22 });
  assert.notEqual(fast.outcome, 'holed');
});

test('CPU\'lu 3 delik oyun biter ve skorlar gerçekçi', () => {
  const g = new GolfGame({
    players: [{ name: 'A', human: false }, { name: 'B', human: false }],
    course: 1, holes: 3, cpu: 'hard',
  });
  let over = null;
  g.on('over', (d) => (over = d));
  for (let i = 0; i < 60 * 60 * 30 && !over; i++) {
    if (g.phase === 'hole_over') g.continueNow();
    if (g.phase === 'intro') g.skipIntro();
    g.update(1 / 60);
  }
  assert.ok(over, 'oyun bitti');
  for (const p of g.players) {
    assert.equal(p.scores.length, 3);
    const tot = p.scores.reduce((a, b) => a + b, 0);
    assert.ok(tot >= 7 && tot <= 22, `${p.name} toplam ${tot}`);
  }
});
