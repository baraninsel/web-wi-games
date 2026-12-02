// Lobut bölgesi: cannon-es ile gerçek katı cisim çarpışmaları.
import * as CANNON from '../../vendor/cannon-es.min.js';
import {
  BALL_R, BALL_M, PIN_M, PIN_SPOTS, LANE_HALF, GUTTER_W, DECK_END, HEAD_Z, G, STEP,
} from './constants.js';
import { friction } from './lane.js';

const K = 0.4;
// Lobut gövdesinin ağırlık merkezi tabandan bu yükseklikte
export const PIN_COM = 0.145;

function pinShapes(body) {
  // Taban (düz silindir) + karın + boyun + baş küreleri: dengeli durur, gerçekçi devrilir
  const base = new CANNON.Cylinder(0.04, 0.031, 0.07, 10);
  body.addShape(base, new CANNON.Vec3(0, 0.035 - PIN_COM, 0));
  body.addShape(new CANNON.Sphere(0.06), new CANNON.Vec3(0, 0.125 - PIN_COM, 0));
  body.addShape(new CANNON.Sphere(0.047), new CANNON.Vec3(0, 0.2 - PIN_COM, 0));
  body.addShape(new CANNON.Sphere(0.026), new CANNON.Vec3(0, 0.27 - PIN_COM, 0));
  body.addShape(new CANNON.Sphere(0.033), new CANNON.Vec3(0, 0.335 - PIN_COM, 0));
}

export class Deck {
  constructor(tune = {}) {
    // Sürtünme ve esneklik değerleri simülasyonla ayarlandı: cepten giren kancalı top çoğunlukla strike,
    // tam kafadan düz top sık sık split bırakır (gerçek bowlingteki gibi).
    const T = { bp: [0.05, 0.75], pp: [0.08, 0.8], pf: [0.08, 0.2], pw: [0.05, 0.7], ...tune };
    const w = new CANNON.World({ gravity: new CANNON.Vec3(0, -G, 0) });
    w.allowSleep = true;
    w.broadphase = new CANNON.NaiveBroadphase();
    w.solver.iterations = 14;
    w.defaultContactMaterial.contactEquationStiffness = 1e7;
    this.world = w;

    const mBall = new CANNON.Material('ball');
    const mPin = new CANNON.Material('pin');
    const mFloor = new CANNON.Material('floor');
    const mWall = new CANNON.Material('wall');
    const mPit = new CANNON.Material('pit');
    const cm = (a, b, friction, restitution) => w.addContactMaterial(new CANNON.ContactMaterial(a, b, { friction, restitution }));
    cm(mBall, mFloor, 0.0, 0.0);   // topun zemin sürtünmesini kendimiz uyguluyoruz
    cm(mBall, mPin, ...T.bp);
    cm(mPin, mPin, ...T.pp);
    cm(mPin, mFloor, ...T.pf);
    cm(mPin, mWall, ...T.pw);
    cm(mBall, mWall, 0.1, 0.2);
    cm(mPin, mPit, 0.6, 0.02);
    cm(mBall, mPit, 0.6, 0.02);

    const box = (hx, hy, hz, x, y, z, mat) => {
      const b = new CANNON.Body({ mass: 0, material: mat });
      b.addShape(new CANNON.Box(new CANNON.Vec3(hx, hy, hz)));
      b.position.set(x, y, z);
      w.addBody(b);
      return b;
    };
    const z0 = HEAD_Z + 1.6;
    const zc = (z0 + DECK_END) / 2, hz = (z0 - DECK_END) / 2;
    box(LANE_HALF, 0.1, hz, 0, -0.1, zc, mFloor);                       // lobut zemini
    for (const s of [-1, 1]) {
      box(GUTTER_W / 2, 0.1, hz + 0.6, s * (LANE_HALF + GUTTER_W / 2), -0.17, zc - 0.6, mFloor); // oluklar
      box(0.03, 0.45, 1.6, s * (LANE_HALF + GUTTER_W + 0.03), 0.3, HEAD_Z - 0.6, mWall);       // yan duvarlar (kickback)
    }
    box(1.2, 0.1, 0.8, 0, -0.55, DECK_END - 0.8, mPit);                // çukur
    box(1.2, 0.8, 0.05, 0, 0.3, DECK_END - 0.95, mPit);                // arka perde

    this.ball = new CANNON.Body({ mass: BALL_M, material: mBall, linearDamping: 0.0, angularDamping: 0.0 });
    this.ball.addShape(new CANNON.Sphere(BALL_R));
    this.ball.allowSleep = false;
    this.ball.collisionResponse = true;

    this.pins = PIN_SPOTS.map((s) => {
      const b = new CANNON.Body({ mass: PIN_M, material: mPin, linearDamping: 0.05, angularDamping: 0.08 });
      pinShapes(b);
      b.sleepSpeedLimit = 0.03;
      b.sleepTimeLimit = 0.6;
      b.spot = s;
      b.down = false;
      b.removed = false;
      return b;
    });
    this.ballActive = false;
    this.t = 0;
    this.lastHitT = -1;
    this.firstHit = null;
    this.pins.forEach((p) => p.addEventListener('collide', (e) => this._onCollide(p, e)));
    this.events = [];
  }

  _onCollide(pin, e) {
    const other = e.body;
    const v = Math.abs(e.contact.getImpactVelocityAlongNormal());
    if (v < 0.25) return;
    if (other === this.ball) {
      if (!this.firstHit) this.firstHit = { n: pin.spot.n, t: this.t };
      this.events.push({ type: 'ballpin', v, n: pin.spot.n });
    } else if (other.spot) {
      this.events.push({ type: 'pinpin', v });
    } else {
      this.events.push({ type: 'pinwall', v });
    }
  }

  /** Lobutları yerleştirir. standing: ayakta kalanların numaraları (yoksa hepsi). keep: konumlarını koru. */
  setPins(standing = null) {
    const w = this.world;
    for (const p of this.pins) {
      const up = !standing || standing.includes(p.spot.n);
      if (w.bodies.includes(p)) w.removeBody(p);
      p.removed = !up;
      p.down = false;
      if (!up) continue;
      const keep = standing && p.keepPos;
      const x = keep ? p.keepPos.x : p.spot.x;
      const z = keep ? p.keepPos.z : p.spot.z;
      p.position.set(x, PIN_COM + 0.0005, z);
      p.quaternion.set(0, 0, 0, 1);
      p.velocity.setZero();
      p.angularVelocity.setZero();
      w.addBody(p);
      p.sleep();
    }
    this.firstHit = null;
  }

  /** Pistten gelen topu çarpışma dünyasına aktarır. */
  takeBall(b) {
    const w = this.world;
    if (!w.bodies.includes(this.ball)) w.addBody(this.ball);
    this.ball.position.set(b.x, b.gutter ? b.y : BALL_R, b.z);
    this.ball.velocity.set(b.vx, 0, b.vz);
    this.ball.angularVelocity.set(b.wx, b.wy, b.wz);
    this.ball.wakeUp();
    this.ballActive = true;
    this.t = 0;
  }

  removeBall() {
    if (this.world.bodies.includes(this.ball)) this.world.removeBody(this.ball);
    this.ballActive = false;
  }

  step(dt = STEP) {
    this.t += dt;
    const bb = this.ball;
    if (this.ballActive) {
      // Topun lobut zeminiyle sürtünmesi (kayıyorsa kanca devam eder)
      const onFloor = Math.abs(bb.position.x) < LANE_HALF && bb.position.z > DECK_END && bb.position.y < BALL_R + 0.01;
      if (onFloor) {
        const ux = bb.velocity.x + BALL_R * bb.angularVelocity.z;
        const uz = bb.velocity.z - BALL_R * bb.angularVelocity.x;
        const u = Math.hypot(ux, uz);
        if (u > 0.003) {
          const mu = friction(bb.position.x, bb.position.z);
          let ax = -mu * G * ux / u, az = -mu * G * uz / u;
          const maxDu = (1 + 1 / K) * mu * G * dt;
          if (u <= maxDu) { ax = -ux / (1 + 1 / K) / dt; az = -uz / (1 + 1 / K) / dt; }
          bb.velocity.x += ax * dt; bb.velocity.z += az * dt;
          bb.angularVelocity.z += ax / (K * BALL_R) * dt;
          bb.angularVelocity.x += -az / (K * BALL_R) * dt;
        }
      }
    }
    this.world.step(dt);
  }

  /** Her lobutun durumunu günceller; devrilen/düşen lobutlar down=true. */
  judge() {
    const out = [];
    const up = new CANNON.Vec3();
    for (const p of this.pins) {
      if (p.removed) continue;
      p.quaternion.vmult(new CANNON.Vec3(0, 1, 0), up);
      const fallen = up.y < 0.82 || p.position.y < PIN_COM - 0.05 || Math.abs(p.position.x) > LANE_HALF + 0.03 || p.position.z < DECK_END;
      p.down = fallen;
      if (!fallen) out.push(p.spot.n);
    }
    return out;
  }

  /** Lobutlar ve top durdu mu? */
  settled() {
    for (const p of this.pins) {
      if (p.removed || !this.world.bodies.includes(p)) continue;
      if (p.velocity.length() > 0.06 || p.angularVelocity.length() > 0.3) return false;
    }
    const b = this.ball;
    if (this.ballActive && b.position.z > DECK_END - 0.2 && b.position.y > -0.3 && b.velocity.length() > 0.3) return false;
    return true;
  }

  /** Ayakta kalanların konumlarını sakla (ikinci atışta aynı yerde dursunlar). */
  rememberStanding() {
    for (const p of this.pins) {
      if (!p.removed && !p.down) p.keepPos = { x: p.position.x, z: p.position.z };
      else p.keepPos = null;
    }
  }
}

export { CANNON };
