// Tarayıcı gerektirmeyen motor testleri: node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Scoring } from '../js/games/tennis/scoring.js';
import { TennisGame } from '../js/games/tennis/game.js';

test('skor: 15-30-40, deuce ve avantaj', () => {
  const s = new Scoring('1game', ['A', 'B'], [0, 1]);
  s.award(0); s.award(0); s.award(0);
  assert.deepEqual([s.pointLabel(0), s.pointLabel(1)], ['40', '0']);
  s.award(1); s.award(1);
  assert.equal(s.award(1).call, 'Deuce');
  assert.equal(s.award(0).call, 'Avantaj A');
  assert.equal(s.award(1).call, 'Deuce');
  s.award(1);
  const r = s.award(1);
  assert.ok(r.gameWon && r.matchWon);
  assert.equal(s.winner, 1);
});

test('skor: set 6-6 sonrası tie-break ve servis sırası', () => {
  const s = new Scoring('set', ['A', 'B'], [10, 11]);
  const winGame = (t) => { for (let i = 0; i < 4; i++) s.award(t); };
  for (let i = 0; i < 6; i++) { winGame(0); winGame(1); }
  assert.equal(s.tiebreak, true);
  const first = s.serverIndex();
  s.award(0);
  assert.notEqual(s.serverIndex(), first, 'tie-break: ilk puandan sonra servis değişir');
  for (let i = 0; i < 5; i++) s.award(0);
  const r = s.award(0);
  assert.ok(r.matchWon);
  assert.deepEqual(s.games, [7, 6]);
});

function cpuPlayers(mode) {
  const n = mode === '2v2' ? 2 : 1;
  const ps = [];
  for (const t of [0, 1]) for (let i = 0; i < n; i++) ps.push({ name: `T${t}${i}`, color: '#fff', hand: i ? 'L' : 'R', human: false, team: t, slot: i });
  return ps;
}

for (const mode of ['1v1', '2v2']) {
  test(`motor: CPU vs CPU ${mode} maçı tamamlanır`, () => {
    const g = new TennisGame({ mode, players: cpuPlayers(mode), format: '3games', difficulty: 'normal' });
    let over = null, hits = 0;
    g.on('match_over', (e) => { over = e; });
    g.on('hit', () => hits++);
    for (let t = 0; t < 1800 && !over; t += 1 / 60) g.update(1 / 60);
    assert.ok(over, 'maç bitmeli');
    assert.ok(hits > 10);
    assert.equal(Math.max(...over.score.games), 2);
  });
}

test('motor: insan oyuncu zamanında sallayınca topa vurur', () => {
  const players = [
    { name: 'İnsan', color: '#fff', hand: 'R', human: true, team: 0, slot: 0 },
    { name: 'CPU', color: '#fff', hand: 'R', human: false, team: 1, slot: 0 },
  ];
  const g = new TennisGame({ mode: '1v1', players, format: '1game', difficulty: 'easy' });
  const queue = [];
  let hits = 0;
  g.on('serve_ready', (e) => { if (e.server === 0) queue.push(g.time + 0.5); });
  g.on('toss', (e) => { if (e.server === 0) queue.push(g.time + 0.58); });
  g.on('cue', (e) => { if (e.on) queue.push(g.time + e.eta - 0.03); });
  g.on('swing', (e) => { if (e.player === 0 && e.result === 'hit') hits++; });
  for (let t = 0; t < 120; t += 1 / 120) {
    for (let i = queue.length - 1; i >= 0; i--) {
      if (g.time >= queue[i]) { queue.splice(i, 1); g.swing(0, { power: 0.7, spin: 'top' }, 0.02); }
    }
    g.update(1 / 120);
  }
  assert.ok(hits >= 10, `en az 10 isabet beklenirdi, ${hits} oldu`);
});

test('motor: 200 ms gecikmeli (sunucu üzerinden) vuruşlar geri sarılarak işlenir', () => {
  const players = [
    { name: 'İnsan', color: '#fff', hand: 'R', human: true, team: 0, slot: 0 },
    { name: 'CPU', color: '#fff', hand: 'R', human: false, team: 1, slot: 0 },
  ];
  const g = new TennisGame({ mode: '1v1', players, format: '1game', difficulty: 'easy' });
  const LAT = 0.2;
  const queue = []; // {at: gerçek sallama zamanı}
  const res = { hit: 0, other: 0 };
  g.on('serve_ready', (e) => { if (e.server === 0) queue.push(g.time + 0.5); });
  g.on('toss', (e) => { if (e.server === 0) queue.push(g.time + 0.58); });
  g.on('cue', (e) => { if (e.on) queue.push(g.time + e.eta + 0.02); });
  g.on('swing', (e) => { if (e.player === 0) res[e.result === 'hit' ? 'hit' : 'other']++; });
  for (let t = 0; t < 120; t += 1 / 120) {
    for (let i = queue.length - 1; i >= 0; i--) {
      // mesaj iPad'e LAT saniye sonra ulaşır; iPad gecikmeyi LAT olarak tahmin eder
      if (g.time >= queue[i] + LAT) { queue.splice(i, 1); g.swing(0, { power: 0.7, spin: 'top' }, LAT); }
    }
    g.update(1 / 120);
  }
  assert.ok(res.hit >= 10, `isabet: ${res.hit}, kaçan: ${res.other}`);
  assert.ok(res.hit > res.other * 4, `isabet: ${res.hit}, kaçan: ${res.other}`);
});

test('motor: rastgele/sürekli sallayarak sayı kazanılamaz', () => {
  const players = [
    { name: 'Sallayan', color: '#fff', hand: 'R', human: true, team: 0, slot: 0 },
    { name: 'CPU', color: '#fff', hand: 'R', human: false, team: 1, slot: 0 },
  ];
  const g = new TennisGame({ mode: '1v1', players, format: '3games', difficulty: 'normal' });
  let won = 0, lost = 0, next = 0;
  g.on('point', (e) => { if (e.team === 0) won++; else lost++; });
  for (let t = 0; t < 400; t += 1 / 120) {
    if (g.time >= next) { g.swing(0, { power: 0.8, spin: 'top' }, 0.03); next = g.time + 0.38 + Math.random() * 0.35; }
    g.update(1 / 120);
  }
  assert.ok(lost > won * 3, `kazandı ${won}, kaybetti ${lost}`);
});

test('motor: iyi zamanlanmış servisler nadiren hata olur', () => {
  const players = [
    { name: 'Servisçi', color: '#fff', hand: 'R', human: true, team: 0, slot: 0 },
    { name: 'CPU', color: '#fff', hand: 'R', human: false, team: 1, slot: 0 },
  ];
  let serves = 0, faults = 0;
  for (let k = 0; k < 60; k++) {
    const g = new TennisGame({ mode: '1v1', players, format: '1game', difficulty: 'normal' });
    g.on('call', (e) => { if (/Hata/.test(e.text)) faults++; });
    g.on('point', (e) => { if (e.reason === 'double') faults++; });
    g.on('hit', (e) => { if (e.serve) serves++; });
    let toss = null, swung = false;
    g.on('serve_ready', () => { toss = g.time + 0.3; swung = false; });
    g.on('toss', () => { toss = null; setSwing = g.time + 0.58 + (Math.random() - 0.5) * 0.12; });
    let setSwing = null;
    for (let t = 0; t < 6 && serves < k + 1; t += 1 / 120) {
      if (toss != null && g.time >= toss) { g.swing(0, { power: 0.9 }, 0); toss = null; }
      if (setSwing != null && g.time >= setSwing && !swung) { swung = true; g.swing(0, { power: 0.9 }, 0); setSwing = null; }
      g.update(1 / 120);
    }
  }
  assert.ok(serves >= 50, `servis: ${serves}`);
  assert.ok(faults / serves < 0.12, `hata oranı ${faults}/${serves}`);
});
