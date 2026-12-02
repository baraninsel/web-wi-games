import * as THREE from '../../vendor/three.module.min.js';

const SKIN = ['#f1c7a3', '#d9a27b', '#b97a56', '#8d5a3b', '#f5d6bd'];
const HAIR = ['#2b1d14', '#5a3a22', '#c9913f', '#1c1c1c', '#7a2f1b', '#d8c9a0'];

function mat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.65, metalness: 0.0, ...opts });
}

function nameTag(name, color) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.font = 'bold 34px system-ui, -apple-system, Segoe UI, sans-serif';
  const w = Math.min(240, g.measureText(name).width + 34);
  g.fillStyle = 'rgba(15,23,42,0.78)';
  const x = (256 - w) / 2;
  g.beginPath();
  g.roundRect(x, 8, w, 48, 24);
  g.fill();
  g.fillStyle = color;
  g.beginPath(); g.arc(x + 20, 32, 8, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(name, 128 + 9, 33, w - 40);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.scale.set(1.6, 0.4, 1);
  s.renderOrder = 10;
  return s;
}

function makeRacket(color) {
  const g = new THREE.Group();
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.24, 8), mat('#222'));
  handle.position.y = -0.1;
  g.add(handle);
  const throat = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.12, 6), mat(color));
  throat.position.y = -0.26;
  g.add(throat);
  const head = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.016, 8, 24), mat(color, { metalness: 0.3, roughness: 0.4 }));
  head.scale.set(0.82, 1.08, 1);
  head.position.y = -0.47;
  head.rotation.y = Math.PI / 2;
  g.add(head);
  const strings = new THREE.Mesh(
    new THREE.CircleGeometry(0.145, 20),
    new THREE.MeshStandardMaterial({ color: '#f8fafc', transparent: true, opacity: 0.35, side: THREE.DoubleSide })
  );
  strings.scale.set(0.82, 1.08, 1);
  strings.position.y = -0.47;
  strings.rotation.y = Math.PI / 2;
  g.add(strings);
  return g;
}

/** Özgün "tombul atlet" karakteri. Model +z yönüne bakar. */
export function createCharacter({ name, color, hand = 'R', seed = 0 }) {
  const root = new THREE.Group();
  const skin = SKIN[seed % SKIN.length];
  const hair = HAIR[(seed * 7 + 3) % HAIR.length];
  const shirt = mat(color);
  const shorts = mat('#f8fafc');
  const skinM = mat(skin, { roughness: 0.8 });

  // zemin halkası
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.42, 0.52, 32),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85 })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.012;
  root.add(ring);

  const body = new THREE.Group(); // aynalama (solak) için
  if (hand === 'L') body.scale.x = -1;
  root.add(body);

  const hips = new THREE.Group();
  hips.position.y = 0.62;
  body.add(hips);

  const legs = [];
  for (const sx of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(sx * 0.11, 0, 0);
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.22, 4, 8), shorts);
    thigh.position.y = -0.14;
    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.2, 4, 8), skinM);
    shin.position.y = -0.38;
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.08, 0.24), mat('#f1f5f9'));
    shoe.position.set(0, -0.56, 0.04);
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.03, 0.25), mat(color));
    sole.position.set(0, -0.6, 0.04);
    leg.add(thigh, shin, shoe, sole);
    hips.add(leg);
    legs.push(leg);
  }

  const torso = new THREE.Group();
  torso.position.y = 0.05;
  hips.add(torso);
  const chest = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.32, 6, 14), shirt);
  chest.position.y = 0.3;
  chest.scale.set(1, 1, 0.8);
  torso.add(chest);
  // forma şeridi
  const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.235, 0.025, 6, 20), mat('#ffffff'));
  stripe.rotation.x = Math.PI / 2;
  stripe.position.y = 0.42;
  stripe.scale.set(1, 0.8, 1);
  torso.add(stripe);

  const headG = new THREE.Group();
  headG.position.y = 0.82;
  torso.add(headG);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 20, 16), skinM);
  headG.add(head);
  const hairM = new THREE.Mesh(new THREE.SphereGeometry(0.228, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), mat(hair, { roughness: 0.9 }));
  hairM.position.y = 0.02;
  hairM.rotation.x = -0.25;
  headG.add(hairM);
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.222, 0.03, 6, 24), mat(color));
  band.rotation.x = Math.PI / 2 - 0.2;
  band.position.y = 0.06;
  headG.add(band);
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 8), mat('#111827', { roughness: 0.3 }));
    eye.position.set(sx * 0.075, 0.0, 0.195);
    eye.scale.set(1, 1.3, 0.6);
    headG.add(eye);
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 8), mat('#f87171', { transparent: true, opacity: 0.5 }));
    cheek.position.set(sx * 0.12, -0.07, 0.17);
    cheek.scale.set(1, 0.6, 0.4);
    headG.add(cheek);
  }
  const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.008, 4, 10, Math.PI), mat('#7f1d1d'));
  mouth.position.set(0, -0.08, 0.2);
  mouth.rotation.z = Math.PI;
  headG.add(mouth);

  const arms = {};
  for (const [key, sx] of [['R', -1], ['L', 1]]) {
    const arm = new THREE.Group();
    arm.rotation.order = 'YXZ';
    arm.position.set(sx * 0.27, 0.5, 0);
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.36, 4, 8), shirt);
    upper.position.y = -0.2;
    const fore = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.12, 4, 8), skinM);
    fore.position.y = -0.4;
    const handM = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), skinM);
    handM.position.y = -0.52;
    arm.add(upper, fore, handM);
    torso.add(arm);
    arms[key] = arm;
  }
  const racket = makeRacket('#0f172a');
  racket.position.y = -0.52;
  arms.R.add(racket);

  const tag = nameTag(name, color);
  tag.position.y = 2.25;
  root.add(tag);

  root.traverse((o) => { if (o.isMesh && o !== ring) { o.castShadow = true; } });

  return { root, body, hips, torso, legs, arms, headG, ring, tag, racket };
}

const ease = (t) => t * t * (3 - 2 * t);

/** Karakter animasyonu (her karede). */
export function animateCharacter(c, p, time) {
  const a = p.anim;
  const run = a.moving || 0;
  const ph = a.runPhase || 0;

  // koşu
  c.legs[0].rotation.x = Math.sin(ph * 2.4) * 0.9 * run;
  c.legs[1].rotation.x = -Math.sin(ph * 2.4) * 0.9 * run;
  c.hips.position.y = 0.62 + Math.abs(Math.sin(ph * 2.4)) * 0.06 * run;
  c.torso.rotation.x = 0.12 * run;
  c.arms.L.rotation.set(Math.sin(ph * 2.4) * 0.7 * run, 0, 0.25);

  // varsayılan raket duruşu: önde, hazır
  let armY = 0.9, armZ = -0.55, armX = 0, torsoY = 0;
  let jump = 0;

  const st = time - a.swingStart;
  const DUR = 0.42;
  if (st >= 0 && st < DUR) {
    const t = st / DUR;
    if (a.swingType === 'fh') {
      // geriye al -> temas (t≈0.33) -> takip
      const k = t < 0.33 ? ease(t / 0.33) : 1 + ease((t - 0.33) / 0.67);
      armY = k <= 1 ? -1.3 + k * 1.6 : 0.3 + (k - 1) * 2.1;
      armZ = -1.25;
      torsoY = armY * 0.4;
    } else if (a.swingType === 'bh') {
      const k = t < 0.33 ? ease(t / 0.33) : 1 + ease((t - 0.33) / 0.67);
      armY = k <= 1 ? Math.PI + 1.0 - k * 1.3 : Math.PI - 0.3 - (k - 1) * 2.0;
      armZ = -1.2;
      torsoY = (armY - Math.PI) * 0.45;
    } else {
      // servis: tepeden aşağı
      const k = ease(t);
      armZ = -2.9 + k * 2.3;
      armY = -0.3 + k * 1.6;
      armX = -0.4 + k * 0.4;
      torsoY = -0.3 + k * 0.6;
    }
  } else if (a.tossT != null && time - a.tossT >= 0 && time - a.tossT < 0.8 && st >= DUR) {
    // atış hazırlığı: raket arkada
    armZ = -2.4; armY = -0.6;
    c.arms.L.rotation.set(0, 0, 2.6);
  } else if (time - a.celebrate < 1.6) {
    const t = time - a.celebrate;
    jump = Math.abs(Math.sin(t * 7)) * 0.25 * (1 - t / 1.6);
    armZ = -2.8; armY = 0.2;
    c.arms.L.rotation.set(0, 0, 2.8);
  } else if (time - a.sad < 1.6) {
    c.torso.rotation.x = 0.35;
    armZ = -0.2; armY = 0.2;
  } else {
    armY = 0.9 + Math.sin(time * 2 + p.idx) * 0.05;
  }

  c.arms.R.rotation.set(armX, armY, armZ);
  c.torso.rotation.y = torsoY;
  c.headG.rotation.y = -torsoY * 0.6;
  c.body.position.y = jump;
}
