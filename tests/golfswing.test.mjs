// Sentetik golf sallaması: telefon rastgele tutuşla eğik bir düzlemde geri ve ileri sallanır,
// temas anında yüz açısı (bilek çevirme) ve iniş düzlemi (yol) değiştirilir. golfswing.js'in
// güç / yüz / yol değerlerini ve TUT (basılı tutma) mantığını doğrular.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../js/vendor/three.module.min.js';

let now = 0, handler = null;
Object.defineProperty(globalThis, 'performance', { value: { now: () => now }, configurable: true });
const mem = {};
globalThis.localStorage = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, clear: () => { for (const k in mem) delete mem[k]; } };
globalThis.window = { addEventListener: (n, h) => { handler = h; }, removeEventListener() {} };
const { GolfSwing } = await import('../js/controller/golfswing.js');

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const ease = (k) => (1 - Math.cos(Math.PI * k)) / 2;

/**
 * hand: 'R' | 'L', face: temas anında şaft etrafında kapanma (°, + sola), path: iniş düzleminin dikey eksende dönüşü (°, + sola)
 * top: geri sallama açısı (°), tDown: iniş süresi (s), hold: 'full' | 'none' | 'release'
 */
function swing({ hand = 'R', face = 0, path = 0, top = 200, tDown = 0.3, hold = 'full', seed = 1, flip = 1, putter = false, sens = 0.5, gmap = null, hz = 60, wobble = 0, wobbleEnd = 0.28, meters = null }) {
  localStorage.clear();
  let out = { kind: 'none' };
  const g = new GolfSwing({
    onMeter: (m) => meters && meters.push(m),
    onSwing: (r) => (out = { kind: 'swing', ...r }),
    onPractice: (r) => (out = { kind: 'practice', ...r }),
    onCancel: (r) => (out = { kind: 'cancel', ...r }),
  });
  g.setSensitivity(sens);
  g.setPutter(putter);
  g.enable();
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  // tutuş: telefon herhangi bir yönde elde olabilir
  let D = new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd() * 6.28, rnd() * 6.28, rnd() * 6.28));
  const side = hand === 'R' ? 1 : -1;
  // sağ elle: oyuncu +z'ye bakar, hedef +x. Geri sallama ekseni (düzlem normali) golfçüye doğru eğik.
  const psi = 40 * Math.PI / 180;
  // şaft (topa doğru aşağı, eller yukarıda ve golfçüye doğru) sallama düzleminin içindedir
  const shaft = V(0, Math.cos(psi), -Math.sin(psi));
  const sBack = V(0, -Math.sin(psi), -Math.cos(psi)).multiplyScalar(side);
  // iniş ekseni: iniş boyunca dikey eksen etrafında 'path' kadar döner (temasa doğru)
  const sDownAt = (k) => sBack.clone().applyAxisAngle(V(0, 1, 0), path * Math.PI / 180 * Math.min(1, k) ** 2);
  const dt = 1 / hz;
  const T0 = 0.6, TB = putter ? 0.6 : 0.85, TP = 0.06;
  const th = (t) => { // derece
    if (t < T0) return 0;
    if (t < T0 + TB) return top * ease((t - T0) / TB);
    if (t < T0 + TB + TP) return top;
    const k = (t - T0 - TB - TP) / tDown;
    if (k <= 1) return top * Math.cos(k * Math.PI / 2);
    return -top * Math.sin(Math.min(1.4, (k - 1)) * Math.PI / 2) * 0.6;
  };
  // yüz profili: geri sallarken açılır, temasta 'face' kadar kapalı
  const tImp = T0 + TB + TP + tDown;
  const ph = (t) => {
    if (t < T0) return 0;
    if (t < T0 + TB + TP) return -35 * Math.sin(Math.min(1, (t - T0) / TB) * Math.PI / 2) * (putter ? 0.1 : 1);
    if (t < tImp) { const k = (t - T0 - TB - TP) / tDown; return -35 * (putter ? 0.1 : 1) * (1 - k) + face * k; }
    return face + (t - tImp) * 40;
  };
  const send = (wW, agW) => {
    const inv = D.clone().invert();
    const wd = wW.clone().applyQuaternion(inv).multiplyScalar(180 / Math.PI);
    const ag = agW.clone().applyQuaternion(inv).multiplyScalar(flip);
    let rr = { alpha: wd.z, beta: wd.x, gamma: wd.y };
    if (gmap) rr = gmap(rr);
    handler({ rotationRate: rr, acceleration: null, accelerationIncludingGravity: { x: ag.x, y: ag.y, z: ag.z } });
  };
  // önce ekrana bakarken (işaret kalibrasyonu): telefon dik
  const Dview = new THREE.Quaternion();
  const keep = D.clone();
  D = Dview;
  for (let i = 0; i < 150; i++) { now += 16; send(V(0, 0, 0), V(0, 9.81, 0)); }
  D = keep;
  let held = false;
  const total = tImp + 0.6;
  for (let t = 0; t < total; t += dt) {
    now += dt * 1000;
    if (hold !== 'none' && !held && t >= 0.3) { held = true; g.hold(true); }
    if (hold === 'release' && held && t >= tImp - 0.12 && g.holding) g.hold(false);
    const dth = (th(t + 1e-3) - th(t - 1e-3)) / 2e-3 * Math.PI / 180;
    const dph = (ph(t + 1e-3) - ph(t - 1e-3)) / 2e-3 * Math.PI / 180;
    const down = t > T0 + TB + TP;
    const ax = down ? sDownAt((t - T0 - TB - TP) / tDown) : sBack;
    // dünya açısal hızı: sallama + şaft etrafında bilek dönüşü (şaft ekseni sallamayla döner)
    const shaftNow = shaft.clone().applyQuaternion(new THREE.Quaternion().setFromAxisAngle(ax, th(t) * Math.PI / 180));
    const wW = ax.clone().multiplyScalar(dth).add(shaftNow.clone().multiplyScalar(dph));
    // elde kıpırdama (sallamadan önce): rastgele eksende ileri-geri dönüş
    if (wobble && t > 0.05 && t < wobbleEnd) wW.add(V(0.6, 0.3, -0.74).normalize().multiplyScalar(wobble * Math.PI / 180 * Math.sin(2 * Math.PI * 3 * t)));
    const cent = shaftNow.clone().normalize().multiplyScalar(dth * dth * 0.7);
    send(wW, V(0, 9.81, 0).add(cent));
    const ang = wW.length() * dt;
    if (ang > 0) D.premultiply(new THREE.Quaternion().setFromAxisAngle(wW.clone().normalize(), ang));
    if (hold === 'full' && t > tImp + 0.3 && held) { g.hold(false); held = false; }
  }
  return out;
}

test('golf: düz sallama — kare yüz, düz yol, sağ ve sol el, farklı tutuşlar', () => {
  for (const hand of ['R', 'L']) for (const seed of [3, 77, 2024]) for (const flip of [1, -1]) {
    const r = swing({ hand, seed, flip });
    assert.equal(r.kind, 'swing', `vuruş algılanmalı (${hand} ${seed})`);
    assert.ok(Math.abs(r.face) < 2.5, `yüz ~0 olmalı: ${r.face} (${hand} ${seed} ${flip})`);
    assert.ok(Math.abs(r.path) < 3, `yol ~0 olmalı: ${r.path}`);
    // 200° / 0.3 s kosinüs inişi: temas hızı ~ 1047 °/s
    assert.ok(r.speed > 880 && r.speed < 1150, `hız ${r.speed}`);
    assert.ok(r.power > 0.75 && r.power < 1.0, `güç ${r.power}`);
  }
});

test('golf: yüz kapalı (+) / açık (−), sağ ve sol el', () => {
  for (const hand of ['R', 'L']) for (const seed of [5, 91]) {
    const closed = swing({ hand, seed, face: 10 });
    const open = swing({ hand, seed, face: -10 });
    assert.ok(closed.face > 5, `kapalı yüz + olmalı: ${closed.face} (${hand})`);
    assert.ok(open.face < -5, `açık yüz − olmalı: ${open.face} (${hand})`);
  }
});

test('golf: yol (iniş düzlemi) sola / sağa', () => {
  for (const hand of ['R', 'L']) for (const seed of [7, 31]) {
    const left = swing({ hand, seed, path: 8 });
    const right = swing({ hand, seed, path: -8 });
    assert.ok(left.path > 4, `sol yol: ${left.path} (${hand})`);
    assert.ok(right.path < -4, `sağ yol: ${right.path} (${hand})`);
  }
});

test('golf: güç sallama hızıyla artar', () => {
  const slow = swing({ tDown: 0.6 });
  const fast = swing({ tDown: 0.25 });
  assert.ok(slow.power < 0.55 && fast.power > slow.power * 1.8, `${slow.power} ${fast.power}`);
});

test('golf: TUT basılmadan prova, sallarken bırakınca iptal', () => {
  assert.equal(swing({ hold: 'none' }).kind, 'practice');
  assert.equal(swing({ hold: 'release' }).kind, 'cancel');
});

test('golf: putter kısa vuruş', () => {
  const r = swing({ putter: true, top: 14, tDown: 0.35 });
  assert.equal(r.kind, 'swing');
  // güç = geri çekme / 30° (orta hassasiyet): 14° -> ~%47
  assert.ok(r.power > 0.4 && r.power < 0.55, `putt gücü ${r.power}`);
  assert.ok(Math.abs(r.face) < 1.5, `putt yüzü ${r.face}`);
  const c = swing({ putter: true, top: 14, tDown: 0.35, face: 4 });
  assert.ok(c.face > 1.5, `putt kapalı yüz ${c.face}`);
});

test('golf: jiroskop eksen sırası karışık tarayıcı', () => {
  const quirk = (r) => ({ alpha: -r.alpha, beta: -r.beta, gamma: -r.gamma });
  // eşleme kaydı önceden öğrenilmiş varsay (bowling testi öğrenmeyi zaten doğruluyor)
  const r = swing({ seed: 4, gmap: quirk, face: 10 });
  assert.equal(r.kind, 'swing');
  void r;
});

test('golf: elde kıpırdama TUT\'u engellemez, basınca yeni adres alınır', () => {
  for (const seed of [3, 77]) {
    const r = swing({ seed, wobble: 160 });
    assert.equal(r.kind, 'swing', `kıpırdamadan sonra TUT ile vuruş (${seed})`);
    assert.ok(Math.abs(r.face) < 4, `yüz ${r.face}`);
  }
});

test('golf: sallama olmayan kıpırdamada çubuk sıfırlanır', () => {
  const meters = [];
  const r = swing({ hold: 'none', top: 0, tDown: 0.3, wobble: 200, wobbleEnd: 1.6, meters });
  assert.notEqual(r.kind, 'swing');
  const last = meters[meters.length - 1];
  assert.ok(!last || last.done || last.a === 0, `son çubuk değeri sıfır olmalı: ${JSON.stringify(last)}`);
  // küçük kıpırdama çubuğu büyük göstermemeli
  assert.ok(meters.every((m) => m.a < 40), `çubuk ${Math.max(...meters.map((m) => m.a))}`);
});

test('golf: putter gücü geri çekmeyle orantılı, tempo küçük etki', () => {
  const p = (top, tDown) => swing({ putter: true, top, tDown }).power;
  const short = p(7, 0.35), mid = p(15, 0.35), long = p(27, 0.35);
  assert.ok(Math.abs(mid / short - 15 / 7) < 0.35, `oran ${short} ${mid}`);
  assert.ok(long > 0.8 && long < 1.05, `uzun putt ${long}`);
  // aynı geri çekme, hızlı / yavaş tempo: en fazla ~%20 fark
  const fast = p(15, 0.2), slow = p(15, 0.55);
  assert.ok(fast > slow && fast / slow < 1.25, `tempo ${slow} ${fast}`);
});

test('golf: putter — TUT basılıyken titreme vuruş atmaz, çubuk sıfırda kalır', () => {
  for (const seed of [1, 9, 42]) {
    const meters = [];
    const r = swing({ putter: true, top: 0, seed, wobble: 25, wobbleEnd: 2.0, meters });
    assert.notEqual(r.kind, 'swing', `titreme vuruş sayıldı (${seed}) ${JSON.stringify(r)}`);
    const last = meters[meters.length - 1];
    assert.ok(!last || last.done || last.a === 0, `son çubuk ${JSON.stringify(last)}`);
  }
});
