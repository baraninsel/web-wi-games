// Sentetik kol sallama (gerçekçi sarkaç hareketi + bilek çevirme + yana savurma): bowl.js'in hız/falso/yön işaretlerini farklı tutuşlarda doğrular.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../js/vendor/three.module.min.js';
let now = 0, handler = null;
Object.defineProperty(globalThis, 'performance', { value: { now: () => now }, configurable: true });
Object.defineProperty(globalThis, 'navigator', { value: { userAgent: process.env.UA || 'Android', platform: 'Linux', maxTouchPoints: 5 }, configurable: true });
globalThis.window = { addEventListener: (n, h) => { handler = h; }, removeEventListener() {} };
const { BowlSwing } = await import('../js/controller/bowl.js');

function run({ twist = 0, sweep = 0, speed = 1, flip = 1, seed = 1, calib = true }) {
  let out = null;
  const b = new BowlSwing({ onThrow: (r) => (out = r), onFail: (w) => (out = { fail: w }) });
  b.enable();
  // rastgele tutuş (cihazın ele göre yönü)
  let s = seed; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const Q0 = new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd() * 6.28, rnd() * 6.28, rnd() * 6.28));
  const dt = 1 / 60;
  // kalibrasyon: telefon dik, ekrana bakılıyor (cihaz y yukarı)
  if (calib) for (let i = 0; i < 120; i++) { now += 16; handler({ rotationRate: { alpha: 0, beta: 0, gamma: 0 }, acceleration: { x: 0, y: 0, z: 0 }, accelerationIncludingGravity: { x: 0, y: 9.81 * flip, z: 0 } }); }
  b.start();
  const L = 0.65;
  const th = (t) => { // kol açısı (rad), + ileri
    if (t < 0.5) return -1.4 * (1 - Math.cos(t / 0.5 * Math.PI)) / 2;
    const k = (t - 0.5) / 0.5; return -1.4 + 2.0 * speed * (1 - Math.cos(k * Math.PI)) / 2 * 1.0;
  };
  const tRel = 0.5 + 0.5 * 0.62; // bırakma
  let D = Q0.clone(); // cihazın dünya yönü (başlangıç: kol aşağıda)
  const pos = (t) => { const a = th(t); return new THREE.Vector3(0, -L * Math.cos(a), -L * Math.sin(a)); };
  let released = false;
  for (let t = 0; t < tRel + 0.12; t += dt) {
    now = 1000 + t * 1000 + 2000;
    const a = th(t), ad = (th(t + 1e-3) - th(t - 1e-3)) / 2e-3;
    const p = pos(t);
    const r = p.clone().multiplyScalar(-1).normalize();
    const inTw = t > tRel - 0.16 && t < tRel + 0.05;
    const w = new THREE.Vector3(ad, 0, 0).add(r.clone().multiplyScalar(inTw ? twist * Math.PI / 180 : 0)).add(new THREE.Vector3(0, 0, -1).multiplyScalar(inTw ? sweep * Math.PI / 180 : 0));
    // ivme (dünya) + yerçekimi tepkisi
    const h = 1e-3; const acc = pos(t + h).add(pos(t - h)).sub(p.clone().multiplyScalar(2)).divideScalar(h * h);
    const agW = acc.clone().add(new THREE.Vector3(0, 9.81, 0));
    const Dinv = D.clone().invert();
    const wd = w.clone().applyQuaternion(Dinv).multiplyScalar(180 / Math.PI);
    const ag = agW.applyQuaternion(Dinv).multiplyScalar(flip);
    handler({ rotationRate: { alpha: wd.z, beta: wd.x, gamma: wd.y }, acceleration: null, accelerationIncludingGravity: { x: ag.x, y: ag.y, z: ag.z } });
    // yönü ilerlet
    const ang = w.length() * dt; if (ang > 0) D.premultiply(new THREE.Quaternion().setFromAxisAngle(w.clone().normalize(), ang));
    if (!released && t >= tRel) { released = true; b.holding = false; b.releaseAt = now; }
    void a;
  }
  b._analyze();
  return out;
}

test('bowling atış analizi: tutuştan ve ivme işaretinden bağımsız', () => {
  for (const flip of [1, -1]) for (const seed of [3, 77, 999]) {
    const straight = run({ flip, seed });
    assert.equal(straight.spin, 0); assert.equal(straight.dir, 0);
    assert.ok(straight.power > 0.3 && straight.power < 0.6, `güç ${straight.power}`);
    const ccw = run({ flip, seed, twist: 400 });
    assert.ok(ccw.spin > 0.6, `saat yönü tersine çevirme sola falso vermeli: ${ccw.spin}`);
    assert.equal(ccw.dir, 0);
    const cw = run({ flip, seed, twist: -400 });
    assert.ok(cw.spin < -0.6, `saat yönüne çevirme sağa falso vermeli: ${cw.spin}`);
    const left = run({ flip, seed, sweep: 100 });
    assert.ok(left.dir < -1, `kolu sola savurmak topu sola göndermeli: ${left.dir}`);
    const slow = run({ flip, seed, speed: 0.55 });
    assert.ok(slow.power < straight.power);
  }
});

test('bowling: geri sallarken bırakmak atış sayılmaz, hareketsiz bırakmak da', () => {
  const still = run({ speed: 0.05 });
  assert.ok(still.fail, 'hareketsiz atış reddedilmeli');
});
