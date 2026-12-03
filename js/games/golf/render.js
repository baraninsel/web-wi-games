// Golf görüntüsü: arazi (alan dokusundan gölgelendirilen çim / green / kum), su, ağaçlar, bayrak,
// golfçü (telefonla canlı sallanan), top, nişan çizgileri, eğim okları, kameralar ve efektler.
import * as THREE from '../../vendor/three.module.min.js';
import { createCharacter } from '../tennis/characters.js';
import { BALL_R, CUP_R, CLUBS, PUTTER, S } from './constants.js';
import { FRINGE_W } from './course.js';
import { dirOf } from './physics.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => t * t * (3 - 2 * t);
const sstep = (a, b, x) => ease(clamp((x - a) / (b - a), 0, 1));
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const tmpV = new THREE.Vector3();
const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpS = new THREE.Vector3();
const UP = V3(0, 1, 0);

const BALL_VIS = 2.2; // topu görünür kılmak için büyütme

/* ================================================================ yardımcılar */

function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function mergeGeos(list) {
  const geos = list.map((g) => (g.index ? g.toNonIndexed() : g));
  let n = 0;
  for (const g of geos) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
  const hasCol = geos.some((g) => g.attributes.color);
  const col = hasCol ? new Float32Array(n * 3).fill(1) : null;
  let o = 0;
  for (const g of geos) {
    pos.set(g.attributes.position.array, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    if (col && g.attributes.color) col.set(g.attributes.color.array, o * 3);
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  if (col) out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return out;
}
function colorGeo(g, hex) {
  const c = new THREE.Color(hex);
  const n = g.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

const NOISE_GLSL = `
float gH21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float gNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = gH21(i), b = gH21(i + vec2(1.0, 0.0)), c = gH21(i + vec2(0.0, 1.0)), d = gH21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }
`;

/* ================================================================ ağaç geometrileri */

function treeGeos(kind) {
  if (kind === 'pine' || kind === 'snowpine') {
    const tiers = [];
    for (let i = 0; i < 3; i++) {
      const c = new THREE.ConeGeometry(1 - i * 0.22, 0.42, 8);
      c.translate(0, 0.22 + i * 0.24, 0);
      colorGeo(c, i === 2 && kind === 'snowpine' ? '#e8f0f7' : '#ffffff');
      tiers.push(c);
    }
    const crown = mergeGeos(tiers); // 0..~0.94 yükseklik (ölçek: h)
    if (kind === 'snowpine') {
      const snow = [];
      for (let i = 0; i < 3; i++) {
        const c = new THREE.ConeGeometry(0.55 - i * 0.12, 0.14, 8);
        c.translate(0, 0.37 + i * 0.24, 0);
        colorGeo(c, '#f4f8fb');
        snow.push(c);
      }
      return { crown: mergeGeos([crown, ...snow]), crownY: 0.18, trunkH: 0.3 };
    }
    return { crown, crownY: 0.18, trunkH: 0.3 };
  }
  if (kind === 'palm') {
    const fr = [];
    for (let i = 0; i < 8; i++) {
      const f = new THREE.SphereGeometry(1, 8, 4);
      f.scale(0.55, 0.05, 0.16);
      f.translate(0.5, -0.12, 0);
      f.rotateZ(-0.35);
      f.rotateY((i / 8) * Math.PI * 2);
      colorGeo(f, '#ffffff');
      fr.push(f);
    }
    return { crown: mergeGeos(fr), crownY: 0.92, trunkH: 0.95, palm: true };
  }
  const blob = [];
  const a = new THREE.IcosahedronGeometry(1, 1);
  colorGeo(a, '#ffffff');
  blob.push(a);
  if (kind !== 'willow') {
    const b = new THREE.IcosahedronGeometry(0.7, 1); b.translate(0.45, 0.25, 0.2); colorGeo(b, '#f2f2f2'); blob.push(b);
    const c = new THREE.IcosahedronGeometry(0.65, 1); c.translate(-0.4, 0.15, -0.3); colorGeo(c, '#e6e6e6'); blob.push(c);
  }
  return { crown: mergeGeos(blob), crownY: 0.66, trunkH: 0.5, blob: true, willow: kind === 'willow' };
}

/* ================================================================ sopa */

function makeClub(i) {
  const c = CLUBS[i];
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.85, roughness: 0.25 });
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.014, 0.26, 8), new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.8 }));
  grip.position.y = -0.13;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.005, 1, 6), metal);
  g.add(grip, shaft);
  let head;
  if (i <= 1) {
    head = new THREE.Mesh(new THREE.SphereGeometry(0.06, 14, 10), new THREE.MeshStandardMaterial({ color: '#1f2937', metalness: 0.5, roughness: 0.35 }));
    head.scale.set(1.25, 0.6, 0.9);
  } else if (c.putter) {
    head = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.028, 0.03), metal);
  } else {
    head = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.05, 0.012), metal);
    head.rotation.x = -0.15 - (i - 2) * 0.06;
  }
  g.add(head);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  g.userData = { shaft, head };
  return g;
}

/* ================================================================ render */

export class GolfRenderer {
  constructor(canvas, game) {
    this.game = game;
    const R = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    R.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    R.shadowMap.enabled = true;
    R.shadowMap.type = THREE.PCFSoftShadowMap;
    R.toneMapping = THREE.ACESFilmicToneMapping;
    R.toneMappingExposure = 1.05;
    R.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.08, 4000);
    this.camPos = V3(0, 30, 40);
    this.camLook = V3(0, 0, -50);
    this.time = 0;
    this.effects = [];
    this.fpsAcc = 0; this.fpsN = 0; this.quality = 2;
    this.view = false;
    this.ready = false;
    this.hole = null;
    this.holeGroup = null;
    this.swingAnim = { a: 0, target: 0, mode: 'address', t: 0 };
    this.trail = [];
    this.onReady = null;

    this.buildSky();
    this.buildBall();
    this.buildMarkers();
    this.buildChars();

    game.on('hole', (e) => this.onHole(e));
    game.on('turn', (e) => this.onTurn(e));
    game.on('club', (e) => this.setClub(e.club));
    game.on('preview', (e) => this.onPreview(e));
    game.on('meter', (e) => this.onMeter(e));
    game.on('practice', () => this.playSwing(0.6, true));
    game.on('cpu_swing', () => { this.swingAnim.mode = 'cpu'; this.swingAnim.t = 0; });
    game.on('shot', (e) => this.onShot(e));
    game.on('fx', (e) => this.onFx(e));
    game.on('result', (e) => this.onResult(e));

    this.resize();
    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
  }

  dispose() {
    window.removeEventListener('resize', this._onResize);
    this.renderer.dispose();
  }

  resize() {
    const w = this.renderer.domElement.clientWidth || window.innerWidth;
    const h = this.renderer.domElement.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = this.camera.aspect < 0.9 ? 66 : this.camera.aspect < 1.45 ? 52 : 46;
    this.camera.updateProjectionMatrix();
  }

  /* ------------------------------------------------------------ gökyüzü */

  buildSky() {
    const s = this.scene;
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color('#5fa8e8') }, bot: { value: new THREE.Color('#cfe8ff') }, sun: { value: V3(0.4, 0.6, 0.5).normalize() } },
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 top; uniform vec3 bot; uniform vec3 sun; varying vec3 vD;
        void main(){ float h = clamp(vD.y * 1.6 + 0.05, 0.0, 1.0); vec3 c = mix(bot, top, pow(h, 0.7));
        float sd = max(dot(normalize(vD), sun), 0.0); c += vec3(1.0, 0.92, 0.75) * (pow(sd, 400.0) * 3.0 + pow(sd, 12.0) * 0.18);
        if (vD.y < 0.0) c = bot; gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
        }`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(3000, 32, 16), this.skyMat);
    this.sky.frustumCulled = false;
    s.add(this.sky);
    // bulutlar
    const cloudTex = canvasTex(256, 128, (g, W, H) => {
      for (let i = 0; i < 14; i++) {
        const x = 40 + Math.random() * (W - 80), y = 50 + Math.random() * 40, r = 18 + Math.random() * 26;
        const gr = g.createRadialGradient(x, y, 0, x, y, r);
        gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      }
    });
    this.clouds = new THREE.Group();
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex, transparent: true, opacity: 0.85, fog: false, depthWrite: false }));
      const a = Math.random() * Math.PI * 2, d = 900 + Math.random() * 900;
      m.position.set(Math.cos(a) * d, 180 + Math.random() * 220, Math.sin(a) * d);
      m.scale.set(500 + Math.random() * 400, 160 + Math.random() * 100, 1);
      this.clouds.add(m);
    }
    s.add(this.clouds);

    this.hemi = new THREE.HemisphereLight('#dbeafe', '#4d6b2f', 0.75);
    s.add(this.hemi);
    const sun = this.sun = new THREE.DirectionalLight('#fff4e0', 2.2);
    this.sunDir = V3(0.45, 0.75, 0.35).normalize();
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -45; sc.right = 45; sc.top = 45; sc.bottom = -45; sc.near = 10; sc.far = 400;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.04;
    s.add(sun, sun.target);
    this.skyMat.uniforms.sun.value.copy(this.sunDir);
  }

  /** Gökyüzünden çevre haritası (su ve top yansımaları için) */
  makeEnv() {
    const pm = new THREE.PMREMGenerator(this.renderer);
    const sc = new THREE.Scene();
    const sky = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), this.skyMat);
    sc.add(sky);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(100, 16), new THREE.MeshBasicMaterial({ color: this.theme.grass }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -2;
    sc.add(ground);
    if (this.env) this.env.dispose();
    this.env = pm.fromScene(sc, 0.02).texture;
    pm.dispose();
    this.scene.environment = this.env;
  }

  /* ------------------------------------------------------------ top, işaretler */

  buildBall() {
    const tex = canvasTex(128, 64, (g, W, H) => {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H);
      for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(0,0,0,${0.05 + Math.random() * 0.05})`; g.beginPath(); g.arc(Math.random() * W, Math.random() * H, 1.4, 0, 7); g.fill(); }
    });
    this.ballMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.32, metalness: 0 });
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 20, 14), this.ballMat);
    this.ball.castShadow = true;
    this.scene.add(this.ball);
    // uçuşta topun yerdeki gölgesi
    const soft = canvasTex(64, 64, (g) => {
      const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    });
    this.softTex = soft;
    this.ballShadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: soft, transparent: true, depthWrite: false }));
    this.ballShadow.rotation.x = -Math.PI / 2;
    this.ballShadow.renderOrder = 2;
    this.scene.add(this.ballShadow);
    // iz
    const N = 90;
    this.trailGeo = new THREE.BufferGeometry();
    this.trailGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    this.trailGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    this.trailLine = new THREE.Line(this.trailGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false }));
    this.trailLine.frustumCulled = false;
    this.scene.add(this.trailLine);
    // diğer oyuncuların topları
    this.otherBalls = [];
  }

  buildMarkers() {
    // iniş halkası
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 48), new THREE.MeshBasicMaterial({ color: '#fde047', transparent: true, opacity: 0.9, depthTest: false, side: THREE.DoubleSide }));
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.renderOrder = 20;
    this.scene.add(this.ring);
    this.ringDot = new THREE.Mesh(new THREE.CircleGeometry(0.18, 20), new THREE.MeshBasicMaterial({ color: '#fde047', transparent: true, opacity: 0.9, depthTest: false }));
    this.ringDot.rotation.x = -Math.PI / 2;
    this.ringDot.renderOrder = 20;
    this.scene.add(this.ringDot);
    // uçuş önizleme çizgisi
    this.arcGeo = new THREE.BufferGeometry();
    this.arcGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(600 * 3), 3));
    this.arc = new THREE.Line(this.arcGeo, new THREE.LineDashedMaterial({ color: '#ffffff', dashSize: 2.2, gapSize: 1.6, transparent: true, opacity: 0.75, depthTest: false }));
    this.arc.frustumCulled = false;
    this.arc.renderOrder = 19;
    this.scene.add(this.arc);
    // yer oku (topun önünde nişan)
    const sh = new THREE.Shape();
    sh.moveTo(-0.06, 0); sh.lineTo(0.06, 0); sh.lineTo(0.06, 1.6); sh.lineTo(0.18, 1.6); sh.lineTo(0, 2.0); sh.lineTo(-0.18, 1.6); sh.lineTo(-0.06, 1.6); sh.closePath();
    const ag = new THREE.ShapeGeometry(sh);
    ag.rotateX(-Math.PI / 2);
    this.arrow = new THREE.Mesh(ag, new THREE.MeshBasicMaterial({ color: '#fde047', transparent: true, opacity: 0.85, depthWrite: false }));
    this.arrow.renderOrder = 18;
    this.scene.add(this.arrow);
    // eğim okları (green)
    const ch = new THREE.Shape();
    ch.moveTo(-0.14, -0.1); ch.lineTo(0, 0.06); ch.lineTo(0.14, -0.1); ch.lineTo(0.14, -0.02); ch.lineTo(0, 0.14); ch.lineTo(-0.14, -0.02); ch.closePath();
    const cg = new THREE.ShapeGeometry(ch);
    cg.rotateX(-Math.PI / 2);
    this.chevGeo = cg;
  }

  buildChars() {
    this.chars = this.game.players.map((p, i) => {
      const c = createCharacter({ name: p.name, color: p.color, hand: p.hand, seed: i * 3 + (p.name.length || 0) });
      c.racket.visible = false;
      c.ring.visible = false;
      c.tag.position.y = 2.15;
      c.root.visible = false;
      this.scene.add(c.root);
      c.clubs = [];
      c.clubIdx = -1;
      return c;
    });
  }

  /* ------------------------------------------------------------ delik kurulumu */

  onHole(e) {
    this.game.loading = true;
    this.ready = false;
    this.hole = e.hole;
    this.introT = 0;
    setTimeout(() => {
      this.build(e.hole);
      this.ready = true;
      this.introT = 0;
      this.game.loading = false;
      this.onReady && this.onReady();
    }, 60);
  }

  build(h) {
    const th = this.theme = h.theme;
    if (this.holeGroup) {
      this.scene.remove(this.holeGroup);
      this.holeGroup.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach((m) => { if (m.map && m.map !== this.softTex) m.map.dispose(); m.dispose(); }); } });
    }
    const G = this.holeGroup = new THREE.Group();
    this.scene.add(G);
    this.skyMat.uniforms.top.value.set(th.sky[0]);
    this.skyMat.uniforms.bot.value.set(th.sky[1]);
    this.scene.fog = new THREE.Fog(th.fog, 260, 1500);
    this.hemi.groundColor.set(th.ground);
    this.makeEnv();

    this.buildFields(h);
    this.buildTerrain(h, G);
    this.buildWater(h, G);
    this.buildTrees(h, G);
    this.buildTeeAndFlag(h, G);
    this.buildStakes(h, G);
    this.buildSlope(h, G);
    this.buildMinimap(h);
    for (const b of this.otherBalls) this.scene.remove(b);
    this.otherBalls = this.game.players.map((p) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(BALL_R * BALL_VIS, 14, 10), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4, emissive: p.color, emissiveIntensity: 0.25 }));
      m.castShadow = true;
      m.visible = false;
      this.scene.add(m);
      return m;
    });
    this.trailN = 0;
    this.shot = null;
    this.previewPts = null;
  }

  /** Alan dokusu: R fairway, G green, B bunker, A su kenar uzaklıkları (0.5 m/teksel) */
  buildFields(h) {
    const b = h.bounds;
    const res = 0.5;
    let W = Math.ceil((b.x1 - b.x0) / res), H = Math.ceil((b.z1 - b.z0) / res);
    const k = Math.max(1, Math.max(W, H) / 1600);
    W = Math.ceil(W / k); H = Math.ceil(H / k);
    const data = new Uint8Array(W * H * 4);
    const sx = (b.x1 - b.x0) / W, sz = (b.z1 - b.z0) / H;
    const enc = (v, r, m) => clamp(Math.round((v + r) * m), 0, 255);
    for (let j = 0; j < H; j++) {
      const z = b.z0 + (j + 0.5) * sz;
      for (let i = 0; i < W; i++) {
        const x = b.x0 + (i + 0.5) * sx;
        const f = h.fields(x, z);
        const o = (j * W + i) * 4;
        data[o] = enc(f[0], 64, 2);
        data[o + 1] = enc(f[1], 32, 4);
        data[o + 2] = enc(f[2], 32, 4);
        data[o + 3] = enc(f[3], 32, 4);
      }
    }
    const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    this.fieldTex = tex;
    this.fieldData = { data, W, H, b };
  }

  buildTerrain(h, G) {
    const th = this.theme;
    const b = h.bounds;
    // tensör ızgara: oyun alanında 1.5 m, dışarıda giderek seyrek (ufka kadar)
    const axis = (a0, a1) => {
      const out = [];
      const step = 1.5;
      const outer = [6, 10, 16, 25, 40, 60, 90, 130, 180, 240];
      let v = a0 - outer.reduce((s, x) => s + x, 0);
      for (let i = outer.length - 1; i >= 0; i--) { out.push(v); v += outer[i]; }
      for (v = a0; v < a1; v += step) out.push(v);
      out.push(a1);
      v = a1;
      for (const o of outer) { v += o; out.push(v); }
      return out;
    };
    const xs = axis(b.x0, b.x1), zs = axis(b.z0, b.z1);
    const nx = xs.length, nz = zs.length;
    const pos = new Float32Array(nx * nz * 3);
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    const hw = (b.x1 - b.x0) / 2, hd = (b.z1 - b.z0) / 2;
    const mtn = th.id === 'snow' ? 220 : th.id === 'links' ? 25 : th.id === 'desert' ? 70 : th.id === 'lake' ? 60 : 110;
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const x = xs[i], z = zs[j];
        let y = h.heightAt(x, z);
        // oyun alanı dışı: uzak tepeler / dağlar (sadece görüntü)
        const ox = Math.max(0, Math.abs(x - cx) - hw), oz = Math.max(0, Math.abs(z - cz) - hd);
        const o = Math.hypot(ox, oz);
        if (o > 0) {
          const nn = Math.sin(x * 0.004 + 1.3) * Math.cos(z * 0.005 - 0.7) + 0.5 * Math.sin(x * 0.011 + z * 0.007);
          y += sstep(60, 700, o) * mtn * (0.55 + 0.45 * nn);
          if (h.sea) y = Math.min(y, h.seaLevel - 3 + sstep(0, 900, o) * 0) ;
        }
        const k = (j * nx + i) * 3;
        pos[k] = x; pos[k + 1] = y; pos[k + 2] = z;
      }
    }
    if (h.sea) {
      // deniz tarafı dışarıda deniz kalsın: deniz alanının devamı
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const k = (j * nx + i) * 3;
        const x = pos[k], z = pos[k + 2];
        const inside = x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1;
        if (!inside) {
          const cxm = clamp(x, b.x0, b.x1), czm = clamp(z, b.z0, b.z1);
          if (h.waterLevelAt(cxm, czm) > -1e8) pos[k + 1] = h.seaLevel - 3;
          else pos[k + 1] = Math.max(pos[k + 1], h.heightAt(cxm, czm));
        }
      }
    }
    const idx = [];
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, bq = a + 1, c = a + nx, d = c + 1;
      idx.push(a, c, bq, bq, c, d);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(nx * nz > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
    geo.computeVertexNormals();
    this.terrainGrid = { xs, zs, nx, nz, pos };

    const col = (c) => new THREE.Color(c);
    const uni = {
      uField: { value: this.fieldTex },
      uB0: { value: new THREE.Vector2(b.x0, b.z0) },
      uBS: { value: new THREE.Vector2(b.x1 - b.x0, b.z1 - b.z0) },
      uFair: { value: col(th.fair) }, uGreen: { value: col(th.green) }, uRough: { value: col(th.rough) },
      uDeep: { value: col(th.deep) }, uSand: { value: col(th.sand) }, uOob: { value: col(th.ground) }, uBed: { value: col('#5b6b4a') },
      uWr: { value: h.wr }, uOobD: { value: h.oob }, uFr: { value: FRINGE_W },
      uStripe: { value: new THREE.Vector2(h.tee.dir.x, h.tee.dir.z) },
      uGrid: { value: 0 }, uPin: { value: new THREE.Vector2(h.pin.x, h.pin.z) },
    };
    this.terrainUni = uni;
    const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.92, metalness: 0 });
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uni);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
varying vec3 vWPos;
uniform sampler2D uField; uniform vec2 uB0; uniform vec2 uBS;
uniform vec3 uFair; uniform vec3 uGreen; uniform vec3 uRough; uniform vec3 uDeep; uniform vec3 uSand; uniform vec3 uOob; uniform vec3 uBed;
uniform float uWr; uniform float uOobD; uniform float uFr; uniform vec2 uStripe; uniform float uGrid; uniform vec2 uPin;
${NOISE_GLSL}`)
        .replace('#include <map_fragment>', `
  vec2 fuv = (vWPos.xz - uB0) / uBS;
  vec4 F = texture2D(uField, fuv);
  float fw = F.r * 127.5 - 64.0;
  float gr = F.g * 63.75 - 32.0;
  float bk = F.b * 63.75 - 32.0;
  float wt = F.a * 63.75 - 32.0;
  vec2 P = vWPos.xz;
  float n1 = gNoise(P * 0.22), n2 = gNoise(P * 1.7), n3 = gNoise(P * 0.035), n4 = gNoise(P * 6.0);
  vec3 col = uOob * (0.86 + 0.2 * n1 + 0.1 * n3);
  vec3 deep = uDeep * (0.88 + 0.16 * n1 + 0.08 * n2);
  col = mix(col, deep, 1.0 - smoothstep(uOobD - 1.5, uOobD + 1.5, fw));
  vec3 rough = uRough * (0.86 + 0.14 * n2 + 0.1 * n1 + 0.04 * n4);
  col = mix(col, rough, 1.0 - smoothstep(uWr - 0.7, uWr + 0.7, fw));
  float along = dot(P, uStripe);
  float st = smoothstep(0.42, 0.58, abs(fract(along / 14.0) - 0.5) * 2.0);
  vec3 fair = uFair * (0.93 + 0.09 * st + 0.05 * n1 + 0.02 * n4);
  col = mix(col, fair, 1.0 - smoothstep(-0.3, 0.3, fw));
  vec3 fringe = mix(uFair, uGreen, 0.45) * (0.95 + 0.05 * n2);
  col = mix(col, fringe, 1.0 - smoothstep(uFr - 0.15, uFr + 0.15, gr));
  vec2 gp = vec2(dot(P, uStripe), dot(P, vec2(-uStripe.y, uStripe.x)));
  float gs = smoothstep(0.4, 0.6, abs(fract(gp.x / 4.0) - 0.5) * 2.0) * 0.6 + smoothstep(0.4, 0.6, abs(fract(gp.y / 4.0) - 0.5) * 2.0) * 0.4;
  vec3 green = uGreen * (0.95 + 0.07 * gs + 0.03 * n2);
  col = mix(col, green, 1.0 - smoothstep(-0.12, 0.12, gr));
  // bunker kenarı (koyu dudak) ve kum
  float lip = (1.0 - smoothstep(0.0, 0.7, bk)) * smoothstep(-0.2, 0.05, bk);
  col *= 1.0 - 0.22 * lip;
  vec3 sand = uSand * (0.9 + 0.08 * n2 + 0.06 * n4);
  col = mix(col, sand, 1.0 - smoothstep(-0.12, 0.12, bk));
  col = mix(col, uBed * (0.8 + 0.3 * n1), 1.0 - smoothstep(-0.4, 0.4, wt));
  // green ızgarası (putt sırasında)
  if (uGrid > 0.001) {
    float gm = 1.0 - smoothstep(uFr, uFr + 0.6, gr);
    vec2 gg = abs(fract((P - uPin) + 0.5) - 0.5);
    float ln = 1.0 - smoothstep(0.0, 0.03, min(gg.x, gg.y));
    col = mix(col, vec3(0.92, 0.97, 1.0), ln * gm * 0.45 * uGrid);
  }
  diffuseColor.rgb = col;
`);
    };
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    G.add(mesh);
    this.terrain = mesh;
  }

  /** Görsel arazi yüksekliği (ızgara ara değerleme) — top yerdeyken mesh'e otursun */
  meshHeight(x, z) {
    const g = this.terrainGrid;
    if (!g) return 0;
    const find = (arr, v) => { let lo = 0, hi = arr.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (arr[m] <= v) lo = m; else hi = m; } return lo; };
    const i = find(g.xs, x), j = find(g.zs, z);
    const fx = clamp((x - g.xs[i]) / (g.xs[i + 1] - g.xs[i]), 0, 1), fz = clamp((z - g.zs[j]) / (g.zs[j + 1] - g.zs[j]), 0, 1);
    const Y = (a, c) => g.pos[(c * g.nx + a) * 3 + 1];
    // üçgen bölmeye uygun ara değerleme (a, c, b | b, c, d)
    const a = Y(i, j), bq = Y(i + 1, j), c = Y(i, j + 1), d = Y(i + 1, j + 1);
    if (fx + fz <= 1) return a + (bq - a) * fx + (c - a) * fz;
    return d + (c - d) * (1 - fx) + (bq - d) * (1 - fz);
  }

  buildWater(h, G) {
    const th = this.theme;
    const ntex = canvasTex(256, 256, (g, W, H) => {
      const img = g.createImageData(W, H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const a = Math.sin(x / W * Math.PI * 8 + Math.sin(y / H * Math.PI * 4) * 1.5) * 0.5 + Math.sin(y / H * Math.PI * 10 + x / W * 6) * 0.5;
        const b = Math.cos(y / H * Math.PI * 6 + Math.sin(x / W * Math.PI * 6)) * 0.5;
        const o = (y * W + x) * 4;
        img.data[o] = 128 + a * 40; img.data[o + 1] = 128 + b * 40; img.data[o + 2] = 255; img.data[o + 3] = 255;
      }
      g.putImageData(img, 0, 0);
    }, false);
    ntex.wrapS = ntex.wrapT = THREE.RepeatWrapping;
    ntex.repeat.set(40, 40);
    this.waterNormal = ntex;
    const b = h.bounds;
    const uni = { uField: { value: this.fieldTex }, uB0: { value: new THREE.Vector2(b.x0, b.z0) }, uBS: { value: new THREE.Vector2(b.x1 - b.x0, b.z1 - b.z0) }, uTime: { value: 0 } };
    this.waterUni = uni;
    const mk = (sea) => {
      const m = new THREE.MeshStandardMaterial({ color: th.water_c, roughness: 0.08, metalness: 0.05, transparent: true, normalMap: ntex, normalScale: new THREE.Vector2(0.35, 0.35), envMapIntensity: 1.2 });
      m.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, uni);
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWPos; uniform sampler2D uField; uniform vec2 uB0; uniform vec2 uBS; uniform float uTime;\n${NOISE_GLSL}`)
          .replace('#include <map_fragment>', `
  vec2 fuv = (vWPos.xz - uB0) / uBS;
  float wt = texture2D(uField, fuv).a * 63.75 - 32.0;
  bool inside = fuv.x > 0.0 && fuv.x < 1.0 && fuv.y > 0.0 && fuv.y < 1.0;
  float al = ${sea ? '(inside ? 1.0 - smoothstep(-0.5, 0.4, wt) : 1.0)' : '1.0 - smoothstep(-0.5, 0.4, wt)'};
  float foam = smoothstep(-1.6, -0.2, wt) * (0.55 + 0.45 * sin(uTime * 2.0 + gNoise(vWPos.xz * 0.8) * 6.0));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92), foam * 0.45 * (inside ? 1.0 : 0.0));
  diffuseColor.a = al * 0.9;
  if (diffuseColor.a < 0.01) discard;
`);
      };
      return m;
    };
    this.waters = [];
    for (const p of h.ponds) {
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (const c of p.circles) { x0 = Math.min(x0, c.x - c.r); x1 = Math.max(x1, c.x + c.r); z0 = Math.min(z0, c.z - c.r); z1 = Math.max(z1, c.z + c.r); }
      const pad = 6;
      const geo = new THREE.PlaneGeometry(x1 - x0 + pad * 2, z1 - z0 + pad * 2);
      geo.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(geo, mk(false));
      m.position.set((x0 + x1) / 2, p.level, (z0 + z1) / 2);
      m.receiveShadow = true;
      m.renderOrder = 1;
      G.add(m);
      this.waters.push(m);
    }
    if (h.sea) {
      const geo = new THREE.PlaneGeometry(5000, 5000);
      geo.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(geo, mk(true));
      m.position.set((b.x0 + b.x1) / 2, h.seaLevel, (b.z0 + b.z1) / 2);
      m.renderOrder = 1;
      G.add(m);
      this.waters.push(m);
    }
  }

  buildTrees(h, G) {
    const kinds = {};
    for (const t of h.trees) (kinds[t.kind] ||= []).push(t);
    const th = this.theme;
    for (const [kind, list] of Object.entries(kinds)) {
      const tg = treeGeos(kind);
      const trunkGeo = new THREE.CylinderGeometry(kind === 'palm' ? 0.12 : 0.16, kind === 'palm' ? 0.2 : 0.3, 1, 7);
      trunkGeo.translate(0, 0.5, 0);
      const trunkMat = new THREE.MeshStandardMaterial({ color: kind === 'palm' ? '#a07a4a' : '#5b3a22', roughness: 0.9 });
      const leafCol = { oak: '#3f7d2c', willow: '#7fae3e', pine: '#2c5a2a', snowpine: '#2f5a3a', palm: '#4f9a3a' }[kind] || '#3f7d2c';
      const crownMat = new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.85, flatShading: kind !== 'palm' });
      const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, list.length);
      const crowns = new THREE.InstancedMesh(tg.crown, crownMat, list.length);
      const base = new THREE.Color(leafCol);
      list.forEach((t, i) => {
        const tilt = kind === 'palm' ? 0.12 : 0;
        tmpQ.setFromEuler(new THREE.Euler(tilt * Math.cos(t.rot), t.rot, tilt * Math.sin(t.rot)));
        tmpM.compose(V3(t.x, t.y - 0.2, t.z), tmpQ, V3(1 + t.h * 0.03, t.h * tg.trunkH + 0.2, 1 + t.h * 0.03));
        trunks.setMatrixAt(i, tmpM);
        let cy, sc;
        if (tg.palm) { cy = t.y + t.h * 0.92; sc = V3(t.r, t.r, t.r); }
        else if (tg.blob) { cy = t.y + t.h * (tg.willow ? 0.55 : 0.66); sc = V3(t.r, t.h * (tg.willow ? 0.45 : 0.36), t.r); }
        else { cy = t.y + t.h * tg.crownY; sc = V3(t.r, t.h * 0.86, t.r); }
        tmpQ.setFromAxisAngle(UP, t.rot);
        tmpM.compose(V3(t.x + (tg.palm ? Math.cos(t.rot) * t.h * 0.1 : 0), cy, t.z + (tg.palm ? Math.sin(t.rot) * t.h * 0.1 : 0)), tmpQ, sc);
        crowns.setMatrixAt(i, tmpM);
        const c = base.clone().offsetHSL(t.tint * 0.025, t.tint * 0.05, t.tint * 0.05);
        crowns.setColorAt(i, c);
      });
      trunks.castShadow = crowns.castShadow = true;
      trunks.receiveShadow = crowns.receiveShadow = true;
      G.add(trunks, crowns);
      void th;
    }
  }

  buildTeeAndFlag(h, G) {
    const t = h.tee;
    // tee alanı: düz, açık yeşil
    const teeTex = canvasTex(64, 128, (g, W, H) => {
      for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#8fd16a' : '#82c75e'; g.fillRect(0, (i / 8) * H, W, H / 8 + 1); }
    });
    const box = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.5, 11.2), [
      new THREE.MeshStandardMaterial({ color: '#6aa84f' }), new THREE.MeshStandardMaterial({ color: '#6aa84f' }),
      new THREE.MeshStandardMaterial({ map: teeTex, roughness: 0.9 }), new THREE.MeshStandardMaterial({ color: '#6aa84f' }),
      new THREE.MeshStandardMaterial({ color: '#6aa84f' }), new THREE.MeshStandardMaterial({ color: '#6aa84f' }),
    ]);
    const ang = Math.atan2(t.dir.x, t.dir.z);
    box.rotation.y = ang;
    box.position.set(-t.dir.x * 2, t.y - 0.25 + 0.005, -t.dir.z * 2);
    box.receiveShadow = true;
    G.add(box);
    // tee işaretleri
    const rx = -t.dir.z, rz = t.dir.x; // ileriye göre sağ
    for (const sgn of [-1, 1]) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8), new THREE.MeshStandardMaterial({ color: '#2563eb', roughness: 0.4 }));
      m.position.set(rx * 2.6 * sgn + t.dir.x * 0.8, t.y + 0.09, rz * 2.6 * sgn + t.dir.z * 0.8);
      m.castShadow = true;
      G.add(m);
    }
    // delik + bayrak
    const p = h.pin;
    const cup = new THREE.Mesh(new THREE.CircleGeometry(CUP_R, 28), new THREE.MeshBasicMaterial({ color: '#0b0f0a' }));
    cup.rotation.x = -Math.PI / 2;
    const n = h.normalAt(p.x, p.z);
    cup.position.set(p.x, this.meshHeight(p.x, p.z) + 0.012, p.z);
    cup.quaternion.setFromUnitVectors(V3(0, 0, 1), V3(n.x, n.y, n.z));
    cup.renderOrder = 3;
    G.add(cup);
    const rim = new THREE.Mesh(new THREE.RingGeometry(CUP_R, CUP_R + 0.012, 28), new THREE.MeshBasicMaterial({ color: '#f8fafc' }));
    rim.position.copy(cup.position); rim.position.y += 0.001;
    rim.quaternion.copy(cup.quaternion);
    rim.renderOrder = 3;
    G.add(rim);
    this.cupPos = cup.position.clone();
    const flag = new THREE.Group();
    flag.position.set(p.x, cup.position.y, p.z);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 2.3, 8), new THREE.MeshStandardMaterial({ color: '#fbbf24', metalness: 0.3, roughness: 0.4 }));
    pole.position.y = 1.15;
    pole.castShadow = true;
    flag.add(pole);
    const fgeo = new THREE.PlaneGeometry(0.62, 0.4, 12, 4);
    fgeo.translate(0.31, 0, 0);
    const cloth = new THREE.Mesh(fgeo, new THREE.MeshStandardMaterial({ color: '#ef4444', side: THREE.DoubleSide, roughness: 0.7 }));
    cloth.position.y = 2.06;
    cloth.castShadow = true;
    flag.add(cloth);
    this.flagBase = Float32Array.from(fgeo.attributes.position.array);
    this.flag = flag;
    this.cloth = cloth;
    flag.rotation.y = Math.atan2(-h.wind.z, h.wind.x) + Math.PI * 0; // rüzgâr yönüne
    G.add(flag);
    // uzaktan görünsün diye bayrak üstünde nokta (büyük mesafede)
    this.flagBeacon = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.softTex, color: '#ff4d4d', transparent: true, depthTest: false, opacity: 0 }));
    this.flagBeacon.position.set(p.x, cup.position.y + 2.6, p.z);
    this.flagBeacon.renderOrder = 15;
    G.add(this.flagBeacon);
  }

  buildStakes(h, G) {
    // saha dışı (OB) sınırında beyaz kazıklar
    const pts = [];
    for (let s = -20; s < h.length + 40; s += 14) {
      const p = h.pointAt(clamp(s, 0, h.length));
      for (const side of [-1, 1]) {
        let lo = 5, hi = 200;
        const at = (d) => { const x = p.x - p.dz * d * side, z = p.z + p.dx * d * side; return { x, z, s: h.surfaceAt(x, z) }; };
        if (at(hi).s !== S.OOB) continue;
        for (let k = 0; k < 14; k++) { const m = (lo + hi) / 2; if (at(m).s === S.OOB) hi = m; else lo = m; }
        const q = at(hi);
        if (h.waterLevelAt(q.x, q.z) > -1e8) continue;
        pts.push(q);
      }
    }
    if (!pts.length) return;
    const geo = new THREE.CylinderGeometry(0.04, 0.04, 1, 6);
    geo.translate(0, 0.5, 0);
    const im = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.6 }), pts.length);
    pts.forEach((q, i) => { tmpM.makeTranslation(q.x, h.heightAt(q.x, q.z) - 0.05, q.z); im.setMatrixAt(i, tmpM); });
    im.castShadow = true;
    G.add(im);
  }

  buildSlope(h, G) {
    // green üzerinde eğim okları: yokuş aşağı yönü, dikliğe göre renk; akış animasyonu
    const pts = [];
    const gr = h.green;
    const R = Math.max(gr.a, gr.b) + 4;
    for (let x = gr.x - R; x <= gr.x + R; x += 1.25) {
      for (let z = gr.z - R; z <= gr.z + R; z += 1.25) {
        const f = h.fields(x, z);
        if (f[1] > FRINGE_W + 0.3) continue;
        const n = h.normalAt(x, z);
        const sl = Math.hypot(n.x, n.z) / n.y;
        pts.push({ x, z, dx: n.x, dz: n.z, sl, ph: Math.random() });
      }
    }
    const im = new THREE.InstancedMesh(this.chevGeo, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, depthWrite: false }), Math.max(1, pts.length));
    im.renderOrder = 4;
    im.visible = false;
    const c = new THREE.Color();
    pts.forEach((p, i) => {
      const t = clamp(p.sl / 0.035, 0, 1);
      c.setHSL(0.6 - t * 0.6, 0.85, 0.6);
      im.setColorAt(i, c);
    });
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    this.slope = { im, pts };
    G.add(im);
  }

  updateSlope(on) {
    const S2 = this.slope;
    if (!S2) return;
    S2.im.visible = on;
    this.terrainUni.uGrid.value = lerp(this.terrainUni.uGrid.value, on ? 1 : 0, 0.1);
    if (!on) return;
    const h = this.hole;
    S2.pts.forEach((p, i) => {
      const len = Math.hypot(p.dx, p.dz) || 1;
      const ux = p.dx / len, uz = p.dz / len;
      const k = (this.time * (0.25 + p.sl * 12) + p.ph) % 1;
      const x = p.x + ux * (k - 0.5) * 0.9, z = p.z + uz * (k - 0.5) * 0.9;
      tmpQ.setFromAxisAngle(UP, Math.atan2(ux, uz) + Math.PI);
      const sc = 0.6 + clamp(p.sl / 0.03, 0, 1) * 0.7;
      tmpM.compose(V3(x, this.meshHeight(x, z) + 0.03, z), tmpQ, V3(sc, 1, sc * (1 - Math.abs(k - 0.5))));
      S2.im.setMatrixAt(i, tmpM);
    });
    S2.im.instanceMatrix.needsUpdate = true;
    void h;
  }

  buildMinimap(h) {
    const { data, W, H, b } = this.fieldData;
    const th = this.theme;
    const mw = 150;
    const mh = Math.round(mw * (b.z1 - b.z0) / (b.x1 - b.x0));
    const c = document.createElement('canvas');
    c.width = mw; c.height = mh;
    const g = c.getContext('2d');
    const img = g.createImageData(mw, mh);
    const hex = (s) => { const v = parseInt(s.slice(1), 16); return [v >> 16, (v >> 8) & 255, v & 255]; };
    const C = { fair: hex(th.fair), green: hex(th.green), rough: hex(th.rough), deep: hex(th.deep), sand: hex(th.sand), water: hex(th.water_c), oob: hex(th.ground) };
    for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) {
      const i = Math.min(W - 1, Math.floor(x / mw * W)), j = Math.min(H - 1, Math.floor(y / mh * H));
      const o = (j * W + i) * 4;
      const fw = data[o] / 2 - 64, gr = data[o + 1] / 4 - 32, bk = data[o + 2] / 4 - 32, wt = data[o + 3] / 4 - 32;
      let col = fw > h.oob ? C.oob : fw > h.wr ? C.deep : fw > 0 ? C.rough : C.fair;
      if (gr < FRINGE_W) col = C.green;
      if (bk < 0) col = C.sand;
      if (wt < 0) col = C.water;
      const q = (y * mw + x) * 4;
      img.data[q] = col[0]; img.data[q + 1] = col[1]; img.data[q + 2] = col[2]; img.data[q + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    for (const t of h.trees) {
      g.fillStyle = 'rgba(20,50,20,0.7)';
      g.beginPath(); g.arc((t.x - b.x0) / (b.x1 - b.x0) * mw, (t.z - b.z0) / (b.z1 - b.z0) * mh, 1.3, 0, 7); g.fill();
    }
    this.minimap = { canvas: c, toMap: (x, z) => [(x - b.x0) / (b.x1 - b.x0) * mw, (z - b.z0) / (b.z1 - b.z0) * mh] };
  }

  /* ------------------------------------------------------------ olaylar */

  onTurn(e) {
    const p = this.game.players[e.player];
    this.chars.forEach((c, i) => { c.root.visible = i === e.player; });
    this.setClub(e.club);
    this.shot = null;
    this.trailN = 0;
    this.view = false;
    this.swingAnim = { a: 0, target: 0, mode: 'address', t: 0 };
    this.turnT = this.time;
    this.lastResult = null;
    void p;
  }

  setClub(i) {
    const c = this.chars[this.game.cur];
    if (!c) return;
    if (!c.clubs[i]) { c.clubs[i] = makeClub(i); c.body.add(c.clubs[i]); }
    c.clubs.forEach((m, k) => { if (m) m.visible = k === i; });
    c.clubIdx = i;
  }

  onPreview(e) { this.preview = e; }

  onMeter(e) {
    const A = this.swingAnim;
    if (e.done) return;
    A.mode = 'live';
    A.target = clamp(e.a, -40, 260) * Math.PI / 180;
    A.liveT = this.time;
  }

  playSwing(power, practice) {
    const A = this.swingAnim;
    A.mode = practice ? 'practice' : 'strike';
    A.t = 0;
    A.from = A.mode === 'practice' ? Math.max(A.a, 1.6) : Math.max(A.a, 0.3);
    A.power = power;
  }

  onShot(e) {
    const g = this.game;
    this.shot = { e, t0: this.time, sim: e.sim, putt: e.putt, from: e.from };
    this.trailN = 0;
    this.view = false;
    this.playSwing(e.power, false);
    // ilk iniş noktası (kamera için)
    const land = e.sim.events.find((x) => x.type === 'land' || x.type === 'splash');
    this.shot.land = land || null;
    this.shot.dur = e.sim.duration;
    void g;
  }

  onFx(e) {
    const h = this.hole;
    if (e.type === 'splash') this.burst(e.x, e.y + 0.05, e.z, '#cfe8ff', 40, 3.5, 0.06);
    else if (e.type === 'land' || e.type === 'bounce') {
      const sf = e.surf;
      if (sf === S.SAND) this.burst(e.x, e.y + 0.05, e.z, this.theme.sand, 26, 2.2, 0.05);
      else if (e.v > 4 && (sf === S.ROUGH || sf === S.DEEP)) this.burst(e.x, e.y + 0.05, e.z, this.theme.rough, 10, 1.5, 0.04);
    } else if (e.type === 'leaves') this.burst(e.x, e.y, e.z, '#4d7c2f', 16, 2.5, 0.07);
    void h;
  }

  onResult(e) {
    this.lastResult = { e, t: this.time };
    if (e.kind === 'holed' && e.diff <= -1) this.confetti(this.hole.pin);
  }

  burst(x, y, z, color, n, sp, size) {
    const geo = new THREE.SphereGeometry(size, 5, 4);
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true });
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      this.scene.add(m);
      const a = Math.random() * Math.PI * 2, r = Math.random() * sp;
      this.effects.push({ m, t: 0, life: 0.9 + Math.random() * 0.5, v: V3(Math.cos(a) * r, 1.5 + Math.random() * sp * 1.2, Math.sin(a) * r), g: 9, shared: true });
    }
  }

  confetti(p) {
    const cols = ['#fde047', '#f472b6', '#22d3ee', '#a3e635', '#fb923c', '#ffffff'];
    for (let i = 0; i < 80; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.08, 0.12), new THREE.MeshBasicMaterial({ color: cols[i % cols.length], side: THREE.DoubleSide, transparent: true }));
      m.position.set(p.x + (Math.random() - 0.5) * 2, p.y + 2 + Math.random() * 1.5, p.z + (Math.random() - 0.5) * 2);
      this.scene.add(m);
      this.effects.push({ m, t: 0, life: 3, v: V3((Math.random() - 0.5) * 4, 2 + Math.random() * 4, (Math.random() - 0.5) * 4), g: 3, spin: V3(Math.random() * 8, Math.random() * 8, 0) });
    }
  }

  /* ------------------------------------------------------------ golfçü */

  /** Topa göre golfçü yerleşimi ve sallama pozu (a: radyan, + geri sallama) */
  poseGolfer(c, p, ball, aim, a) {
    const club = CLUBS[c.clubIdx >= 0 ? c.clubIdx : 0];
    const d = dirOf(aim);
    // sağ elli: hedef sol tarafta, yüz yönü f = d × yukarı
    const f = V3(-d.z, 0, d.x); // d × yukarı
    const sd = club.ball;
    const side = p.hand === 'L' ? -1 : 1;
    const face = f.clone().multiplyScalar(side);
    const gy = this.meshHeight(ball.x - face.x * sd, ball.z - face.z * sd);
    c.root.position.set(ball.x - face.x * sd, Math.min(gy, ball.y - BALL_R + 0.02), ball.z - face.z * sd);
    c.root.rotation.y = Math.atan2(face.x, face.z);
    // duruş
    const putt = !!club.putter;
    c.hips.position.y = 0.6;
    c.torso.rotation.x = putt ? 0.55 : 0.42;
    c.legs[0].rotation.x = -0.12; c.legs[1].rotation.x = -0.12;
    c.legs[0].position.x = -0.16; c.legs[1].position.x = 0.16;
    c.headG.rotation.x = 0.35;
    // sallama düzlemi (gövde uzayında: yüz +z, hedef +x)
    const ballB = V3(0, BALL_R, sd);
    const P = V3(0, 1.12, 0.06);
    const toBall = ballB.clone().sub(P);
    const s = V3(1, 0, 0).cross(toBall).normalize(); // geri sallama ekseni
    const armA = a * (putt ? 1 : 0.8);
    const hinge = putt ? 0 : 1.25 * sstep(0.35, 1.7, Math.abs(a));
    const H0 = P.clone().add(toBall.clone().normalize().multiplyScalar(putt ? 0.42 : 0.5));
    const q = new THREE.Quaternion().setFromAxisAngle(s, armA);
    const hands = H0.clone().sub(P).applyQuaternion(q).add(P);
    const c0 = ballB.clone().sub(H0);
    const len = c0.length();
    const qc = new THREE.Quaternion().setFromAxisAngle(s, armA + hinge * Math.sign(a || 1));
    const cdir = c0.clone().normalize().applyQuaternion(qc);
    // omuz dönüşü
    c.torso.rotation.y = clamp(-a * 0.42, -1.1, 1.1) * (putt ? 0.2 : 1);
    c.hips.rotation.y = clamp(-a * 0.15, -0.5, 0.5) * (putt ? 0 : 1);
    // sopa
    const cl = c.clubs[c.clubIdx];
    if (cl) {
      cl.position.copy(hands);
      cl.quaternion.setFromUnitVectors(V3(0, -1, 0), cdir);
      const { shaft, head } = cl.userData;
      shaft.scale.y = len - 0.05;
      shaft.position.y = -(len - 0.05) / 2;
      head.position.set(club.putter ? 0.0 : 0.02, -len + 0.02, 0.02);
    }
    // kollar: omuzdan ellere uzan
    c.root.updateMatrixWorld(true);
    const hw = c.body.localToWorld(hands.clone());
    for (const key of ['R', 'L']) {
      const arm = c.arms[key];
      const target = c.torso.worldToLocal(hw.clone());
      const dir = target.sub(arm.position);
      const dl = dir.length();
      arm.quaternion.setFromUnitVectors(V3(0, -1, 0), dir.normalize());
      arm.scale.set(1, clamp(dl / 0.55, 0.7, 1.3), 1);
    }
  }

  /* ------------------------------------------------------------ kare */

  adaptQuality(dt) {
    this.fpsAcc += dt; this.fpsN++;
    if (this.fpsAcc < 2) return;
    const fps = this.fpsN / this.fpsAcc;
    this.fpsAcc = 0; this.fpsN = 0;
    if (fps < 38 && this.quality > 0) {
      this.quality--;
      if (this.quality === 1) this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.25));
      if (this.quality === 0) { this.renderer.shadowMap.enabled = false; this.renderer.setPixelRatio(1); }
      this.resize();
    }
  }

  render(dt) {
    this.adaptQuality(dt);
    this.time += dt;
    const g = this.game;
    if (!this.ready || !this.hole) {
      this.renderer.render(this.scene, this.camera);
      return;
    }
    const h = this.hole;
    this.introT += dt;
    const p = g.current;
    const c = this.chars[p.idx];
    if (this.waterUni) this.waterUni.uTime.value = this.time;
    if (this.waterNormal) this.waterNormal.offset.set(this.time * 0.01, this.time * 0.006);

    // top
    let ball = null, inFlight = false;
    if (g.phase === 'flight' && g.shot) {
      ball = g.ballAt(g.phaseT);
      inFlight = true;
    } else {
      const b = p.ball;
      ball = { x: b.x, y: b.y, z: b.z };
    }
    // yerdeyken görsel ağa oturt
    const gh = h.heightAt(ball.x, ball.z);
    const onGround = ball.y - BALL_R < gh + 0.03;
    const vy = onGround ? this.meshHeight(ball.x, ball.z) + BALL_R * BALL_VIS * 0.85 + (g.phase === 'aim' && p.lie === S.TEE ? 0.03 : 0) : ball.y + (this.meshHeight(ball.x, ball.z) - gh) * sstep(3, 0, ball.y - gh);
    const holed = g.phase === 'holed' || (inFlight && g.shot.sim.outcome === 'holed' && g.phaseT > g.shot.sim.duration - 0.13);
    this.ball.visible = !holed && !(g.phase === 'hole_over' || g.phase === 'intro' || g.phase === 'over');
    this.ball.position.set(ball.x, vy, ball.z);
    const camD = this.camera.position.distanceTo(this.ball.position);
    const vis = Math.max(BALL_VIS, camD * 0.0045 / BALL_R);
    this.ball.scale.setScalar(vis);
    // gölge
    this.ballShadow.visible = this.ball.visible && !onGround;
    if (this.ballShadow.visible) {
      const mh = this.meshHeight(ball.x, ball.z);
      this.ballShadow.position.set(ball.x, mh + 0.05, ball.z);
      const s = BALL_R * vis * 3 * (1 + clamp((ball.y - gh) / 30, 0, 1));
      this.ballShadow.scale.set(s, s, 1);
    }
    this.updateTrail(inFlight, ball);
    // diğer toplar
    g.players.forEach((q, i) => {
      const m = this.otherBalls[i];
      if (!m) return;
      m.visible = q !== p && !q.done && q.strokes > 0 && g.phase !== 'intro' && g.phase !== 'hole_over';
      if (m.visible) {
        m.position.set(q.ball.x, this.meshHeight(q.ball.x, q.ball.z) + BALL_R * BALL_VIS, q.ball.z);
        m.scale.setScalar(Math.max(1, this.camera.position.distanceTo(m.position) * 0.004 / (BALL_R * BALL_VIS)));
      }
    });

    // golfçü
    const showGolfer = g.phase === 'aim' || g.phase === 'flight' || g.phase === 'result';
    this.chars.forEach((ch, i) => { ch.root.visible = showGolfer && i === p.idx; ch.tag.visible = false; });
    if (showGolfer) {
      const aim = g.phase === 'aim' ? g.aimOf(p) : (g.shot ? g.shot.aim : g.aimOf(p));
      const from = g.phase === 'aim' ? p.ball : (g.shot ? g.shot.from : p.ball);
      this.poseGolfer(c, p, from, aim, this.animSwing(dt));
    }

    // nişan göstergeleri
    const aiming = g.phase === 'aim';
    const pv = this.preview;
    const showAim = aiming && pv && pv.player === p.idx;
    this.arrow.visible = showAim;
    if (showAim) {
      const d = dirOf(pv.aim);
      this.arrow.position.set(p.ball.x + d.x * 0.6, this.meshHeight(p.ball.x, p.ball.z) + 0.04, p.ball.z + d.z * 0.6);
      this.arrow.rotation.y = Math.atan2(d.x, d.z) + Math.PI;
      this.arrow.rotation.order = 'YXZ';
      this.arrow.material.opacity = 0.55 + 0.3 * Math.sin(this.time * 4);
    }
    this.ring.visible = this.ringDot.visible = showAim && !pv.putt;
    this.arc.visible = showAim;
    if (showAim) this.updateAimLines(pv, p);
    const putting = aiming && p.club === PUTTER;
    this.updateSlope(putting || (this.view && aiming && p.lie === S.GREEN));

    // bayrak dalgalanması
    this.waveFlag();
    const pinD = this.camera.position.distanceTo(this.flag.position);
    this.flagBeacon.material.opacity = sstep(90, 200, pinD) * 0.9;
    this.flagBeacon.scale.setScalar(pinD * 0.02);

    this.updateCamera(dt, ball, inFlight);
    this.updateEffects(dt);
    // gölge kamerası odağı
    const focus = inFlight ? this.ball.position : (g.phase === 'aim' ? V3(p.ball.x, p.ball.y, p.ball.z) : this.camLook);
    this.sun.target.position.copy(focus);
    this.sun.position.copy(focus).addScaledVector(this.sunDir, 150);
    this.clouds.position.set(this.camera.position.x, 0, this.camera.position.z);
    this.sky.position.copy(this.camera.position);
    this.renderer.render(this.scene, this.camera);
  }

  animSwing(dt) {
    const A = this.swingAnim;
    const g = this.game;
    A.t += dt;
    if (A.mode === 'live') {
      A.a = lerp(A.a, A.target, 1 - Math.exp(-dt * 30));
      if (this.time - A.liveT > 0.6) { A.mode = 'address'; }
    } else if (A.mode === 'strike' || A.mode === 'practice') {
      // iniş + takip (0.45 s)
      const T = 0.45;
      const k = clamp(A.t / T, 0, 1);
      const down = 0.32;
      if (k < down) A.a = lerp(A.from, 0, ease(k / down) ** 1.5);
      else A.a = -lerp(0, 2.6 * (0.5 + 0.5 * Math.min(1, A.power || 0.6)), ease((k - down) / (1 - down)));
      if (A.t > (A.mode === 'practice' ? 1.3 : 2.4)) { A.mode = A.mode === 'practice' ? 'address' : 'finish'; }
    } else if (A.mode === 'cpu') {
      // CPU: geri sallama, sonra vuruş (game.cpuPending zamanına göre)
      const pend = g.cpuPending;
      const club = CLUBS[this.chars[g.cur].clubIdx] || CLUBS[0];
      const top = club.putter ? 0.25 + (pend ? pend.power : 0.5) * 0.35 : 1.4 + (pend ? pend.power : 0.8) * 1.2;
      A.a = lerp(A.a, top, 1 - Math.exp(-dt * 3.5));
    } else if (A.mode === 'finish') {
      // takipte kal
    } else {
      A.a = lerp(A.a, 0, 1 - Math.exp(-dt * 6));
    }
    return A.a;
  }

  updateAimLines(pv, p) {
    const arr = this.arcGeo.attributes.position.array;
    let n = 0;
    if (pv.putt) {
      const d = dirOf(pv.aim);
      const L = pv.range;
      for (let s = 0.3; s <= L && n < 590; s += 0.3) {
        const x = p.ball.x + d.x * s, z = p.ball.z + d.z * s;
        arr[n * 3] = x; arr[n * 3 + 1] = this.meshHeight(x, z) + 0.03; arr[n * 3 + 2] = z; n++;
      }
      this.arc.material.dashSize = 0.25; this.arc.material.gapSize = 0.2;
    } else {
      // uçuş yolunun yere izdüşümü (Wii'deki gibi yerde nişan çizgisi)
      const P = pv.pts;
      for (let i = 0; i < P.length && n < 590; i += 3) {
        const x = P[i], z = P[i + 2];
        arr[n * 3] = x; arr[n * 3 + 1] = this.meshHeight(x, z) + 0.12; arr[n * 3 + 2] = z; n++;
      }
      this.arc.material.dashSize = 1.6; this.arc.material.gapSize = 1.4;
      const L = pv.land;
      const y = this.meshHeight(L.x, L.z) + 0.15;
      const dist = Math.hypot(L.x - p.ball.x, L.z - p.ball.z);
      const sc = clamp(dist * 0.025, 1.2, 6);
      this.ring.position.set(L.x, y, L.z);
      this.ring.scale.setScalar(sc * (1 + 0.06 * Math.sin(this.time * 5)));
      this.ringDot.position.set(L.x, y, L.z);
      this.ringDot.scale.setScalar(sc);
    }
    this.arcGeo.setDrawRange(0, n);
    this.arcGeo.attributes.position.needsUpdate = true;
    this.arc.computeLineDistances();
  }

  updateTrail(on, ball) {
    const pos = this.trailGeo.attributes.position.array;
    const col = this.trailGeo.attributes.color.array;
    const N = pos.length / 3;
    if (on && !(this.shot && this.shot.putt)) {
      const last = this.trailN > 0 ? V3(pos[(this.trailN - 1) * 3], pos[(this.trailN - 1) * 3 + 1], pos[(this.trailN - 1) * 3 + 2]) : null;
      if (!last || last.distanceTo(V3(ball.x, ball.y, ball.z)) > 1.2) {
        if (this.trailN >= N) { pos.copyWithin(0, 3); this.trailN = N - 1; }
        pos[this.trailN * 3] = ball.x; pos[this.trailN * 3 + 1] = ball.y; pos[this.trailN * 3 + 2] = ball.z;
        this.trailN++;
      }
    } else if (!on) this.trailN = Math.max(0, this.trailN - 2);
    for (let i = 0; i < this.trailN; i++) {
      const k = i / Math.max(1, this.trailN - 1);
      col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = 0.3 + 0.7 * k;
    }
    this.trailGeo.setDrawRange(0, this.trailN);
    this.trailGeo.attributes.position.needsUpdate = true;
    this.trailGeo.attributes.color.needsUpdate = true;
  }

  waveFlag() {
    const h = this.hole;
    const w = h.wind;
    const pos = this.cloth.geometry.attributes.position;
    const base = this.flagBase;
    const amp = 0.02 + Math.min(1, w.speed / 8) * 0.07;
    const sp = 4 + w.speed * 1.2;
    for (let i = 0; i < pos.count; i++) {
      const x = Math.max(0, base[i * 3]);
      pos.array[i * 3 + 2] = Math.sin(x * 9 - this.time * sp) * amp * (x / 0.62);
      pos.array[i * 3 + 1] = base[i * 3 + 1] - (1 - Math.min(1, w.speed / 5)) * 0.18 * (x / 0.62) ** 1.5;
    }
    pos.needsUpdate = true;
    this.flag.rotation.y = Math.atan2(-w.z, w.x);
  }

  updateCamera(dt, ball, inFlight) {
    const g = this.game;
    const h = this.hole;
    const p = g.current;
    let pos, look, rate = 3;
    const B = V3(ball.x, ball.y, ball.z);
    if (g.phase === 'intro' || g.phase === 'loading') {
      // tanıtım: tee'nin üstünden yeşile doğru süzülüş
      const k = ease(clamp(this.introT / 3.6, 0, 1));
      const s = lerp(0, h.length, k);
      const q = h.pointAt(Math.max(0, s - 40));
      const q2 = h.pointAt(Math.min(h.length, s + 60));
      pos = V3(q.x, h.heightAt(q.x, q.z) + lerp(45, 30, k), q.z);
      look = V3(q2.x, h.heightAt(q2.x, q2.z), q2.z);
      if (this.introT < 0.05) { this.camPos.copy(pos); this.camLook.copy(look); }
      rate = 6;
    } else if (g.phase === 'aim') {
      const aim = g.aimOf(p);
      const d = dirOf(aim);
      const putt = p.club === PUTTER;
      if (this.view && this.preview) {
        const pv = this.preview;
        const T = pv.putt ? V3(h.pin.x, h.pin.y, h.pin.z) : V3(pv.land.x, h.heightAt(pv.land.x, pv.land.z), pv.land.z);
        const dist = Math.hypot(T.x - p.ball.x, T.z - p.ball.z);
        const back = pv.putt ? 4 : clamp(dist * 0.25, 18, 40);
        pos = V3(T.x - d.x * back, T.y + (pv.putt ? 6 : back * 0.9), T.z - d.z * back);
        look = T;
        rate = 2.5;
      } else {
        const back = putt ? 3.4 : 5.6;
        const up = putt ? 1.6 : 2.2;
        pos = V3(p.ball.x - d.x * back, p.ball.y + up, p.ball.z - d.z * back);
        const lookD = putt ? Math.min(8, g.distToPin(p)) : 30;
        look = V3(p.ball.x + d.x * lookD, p.ball.y + (putt ? -0.4 : 1.2), p.ball.z + d.z * lookD);
        // yükselen / alçalan araziye bak
        if (!putt) look.y = lerp(look.y, h.heightAt(look.x, look.z) + 1, 0.5);
        rate = this.time - this.turnT < 0.1 ? 50 : 4;
      }
    } else if (g.phase === 'flight' && this.shot) {
      const sh = this.shot;
      const t = g.phaseT;
      const from = V3(sh.from.x, sh.from.y, sh.from.z);
      const land = sh.land;
      const putt = sh.putt;
      const dist = land ? Math.hypot(land.x - from.x, land.z - from.z) : 0;
      if (putt || dist < 35) {
        // kısa vuruş: arkadan yavaşça takip
        const d = V3(B.x - from.x, 0, B.z - from.z);
        const dl = d.length();
        if (dl > 0.01) d.divideScalar(dl); else d.set(0, 0, -1);
        pos = V3(B.x - d.x * (putt ? 3 : 7), B.y + (putt ? 1.4 : 3.5), B.z - d.z * (putt ? 3 : 7));
        look = B.clone();
        rate = 2.2;
      } else if (land && t > land.t * 0.62) {
        // iniş kamerası: iniş noktasının yanında, topa bakar
        if (!sh.landCam) {
          const dx = land.x - from.x, dz = land.z - from.z;
          const L = Math.hypot(dx, dz);
          const ux = dx / L, uz = dz / L;
          // ağaçların görüşü kapatmadığı bir yer seç (iki yan, farklı uzaklıklar)
          const first = Math.random() < 0.5 ? -1 : 1;
          let best = null, bestS = Infinity;
          for (const sgn of [first, -first]) {
            for (const [sd, fw] of [[14, 12], [10, 16], [18, 6], [6, 20], [0, 22]]) {
              const side = sgn * sd;
              const cx = land.x + uz * side + ux * fw, cz = land.z - ux * side + uz * fw;
              const cy = Math.max(h.heightAt(cx, cz), land.y) + 5;
              let s = 0;
              for (let k = 0; k <= 8; k++) {
                const f = k / 8;
                const px = cx + (land.x - cx) * f, pz = cz + (land.z - cz) * f, py = cy + (land.y - cy) * f;
                for (const tr of h.treesNear(px, pz)) {
                  const dd = Math.hypot(tr.x - px, tr.z - pz);
                  if (dd < tr.r + 1.2 && py < tr.y + tr.h + 1) s += k === 0 ? 4 : 1;
                }
              }
              s += sd === 14 ? 0 : 0.3; // tercih edilen açı
              if (h.surfaceAt(cx, cz) === 6) s += 0.5; // su üstü
              if (s < bestS) { bestS = s; best = V3(cx, cy, cz); }
              if (s === 0) break;
            }
            if (bestS === 0) break;
          }
          sh.landCam = best;
          this.camPos.copy(sh.landCam);
        }
        pos = sh.landCam;
        look = B.clone();
        rate = 8;
      } else {
        // takip: topun arkasından yukarıdan
        const d = V3(B.x - from.x, 0, B.z - from.z);
        const dl = d.length();
        if (dl > 0.5) d.divideScalar(dl); else { const a = dirOf(sh.e.sim ? g.shot.aim : 0); d.set(a.x, 0, a.z); }
        const k = clamp(t / 0.8, 0, 1);
        pos = V3(B.x - d.x * lerp(6, 16, k), Math.max(B.y + lerp(2.4, 4, k), from.y + 2), B.z - d.z * lerp(6, 16, k));
        look = B.clone().add(V3(d.x * 10, 0, d.z * 10));
        rate = t < 0.3 ? 2 : 5;
      }
    } else if (g.phase === 'result' || g.phase === 'holed') {
      pos = this.camPos.clone();
      look = B.clone();
      if (g.phase === 'holed') {
        const pin = V3(h.pin.x, h.pin.y, h.pin.z);
        look = pin;
        pos = this.camPos.clone().lerp(pin.clone().add(V3(2.5, 1.6, 2.5)), 0.02);
      }
      rate = 3;
    } else {
      // skor kartı / bitiş: yeşilin üstünden genel görünüm
      const gr = h.green;
      pos = V3(gr.x + 30, h.pin.y + 22, gr.z + 30);
      look = V3(h.pin.x, h.pin.y, h.pin.z);
      rate = 0.6;
    }
    const k = 1 - Math.exp(-dt * rate);
    this.camPos.lerp(pos, k);
    this.camLook.lerp(look, k);
    // kamera araziye girmesin
    const minY = this.meshHeight(this.camPos.x, this.camPos.z) + 0.8;
    if (this.camPos.y < minY) this.camPos.y = minY;
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  updateEffects(dt) {
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const e = this.effects[i];
      e.t += dt;
      e.v.y -= (e.g ?? 9) * dt;
      e.m.position.addScaledVector(e.v, dt);
      if (e.spin) { e.m.rotation.x += e.spin.x * dt; e.m.rotation.y += e.spin.y * dt; e.v.multiplyScalar(0.985); }
      if (!e.shared) e.m.material.opacity = 1 - e.t / e.life;
      if (e.t > e.life) {
        this.scene.remove(e.m);
        if (!e.shared) { e.m.geometry.dispose(); e.m.material.dispose(); }
        this.effects.splice(i, 1);
      }
    }
  }

  /** Telefon "Hedefe bak" */
  setView(on) { this.view = !!on; }
}

export { tmpV, tmpS };
