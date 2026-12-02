import * as THREE from '../../vendor/three.module.min.js';
import { Reflector } from '../../vendor/Reflector.js';
import { createCharacter } from '../tennis/characters.js';
import {
  LANE_HALF, GUTTER_W, HEAD_Z, DECK_END, BALL_R, PIN_SPOTS, AIM_X, AIM_ANG, OIL_LEN,
} from './constants.js';
import { PIN_COM } from './deck.js';

const LANE_LEN = -DECK_END + 0.1;
const LANE_PITCH = 2 * (LANE_HALF + GUTTER_W) + 0.36; // komşu pistlere uzaklık
const APPROACH = 5.2;

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

let softTex = null;
function softCircle() {
  if (softTex) return softTex;
  softTex = canvasTex(64, 64, (g) => {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  });
  return softTex;
}

/** Akçaağaç tahta pist: 39 tahta, ok işaretleri, noktalar, faul çizgisi. */
function laneTexture() {
  const W = 512, H = 4096;
  return canvasTex(W, H, (g) => {
    const boards = 39;
    const bw = W / boards;
    for (let i = 0; i < boards; i++) {
      const l = 70 + ((i * 37) % 11) - 5;
      g.fillStyle = `hsl(${32 + ((i * 13) % 5)}, ${48 + ((i * 7) % 9)}%, ${l}%)`;
      g.fillRect(i * bw, 0, bw + 1, H);
      // damarlar
      for (let k = 0; k < 40; k++) {
        g.fillStyle = `rgba(120,70,20,${0.03 + Math.random() * 0.05})`;
        g.fillRect(i * bw + Math.random() * bw, Math.random() * H, 1, 20 + Math.random() * 120);
      }
      g.fillStyle = 'rgba(70,40,10,0.25)';
      g.fillRect(i * bw, 0, 1, H);
    }
    const zToY = (d) => H - (d / LANE_LEN) * H; // d: faul çizgisinden uzaklık
    // Lobut zemini daha açık
    g.fillStyle = 'rgba(255,240,215,0.35)';
    g.fillRect(0, 0, W, zToY(-HEAD_Z - 0.55));
    // Okçuk işaretleri (4.6 m), V şeklinde
    for (let i = 0; i < 7; i++) {
      const board = 5 + i * 5;
      const x = (board - 0.5) * bw;
      const d = 4.6 + Math.abs(3 - i) * 0.3;
      const y = zToY(d);
      g.fillStyle = '#5b2a0e';
      g.beginPath(); g.moveTo(x, y - 34); g.lineTo(x - bw * 0.45, y + 10); g.lineTo(x + bw * 0.45, y + 10); g.closePath(); g.fill();
    }
    // Noktalar (2.1 m)
    for (const board of [3, 5, 8, 11, 14, 26, 29, 32, 35, 37]) {
      g.fillStyle = '#4a2208';
      g.beginPath(); g.arc((board - 0.5) * bw, zToY(2.1), 3.5, 0, Math.PI * 2); g.fill();
    }
    // Lobut yerleri (küçük daireler)
    for (const s of PIN_SPOTS) {
      const x = W / 2 + (s.x / (2 * LANE_HALF)) * W;
      g.strokeStyle = 'rgba(90,50,20,0.45)';
      g.lineWidth = 2;
      g.beginPath(); g.arc(x, zToY(-s.z), 6, 0, Math.PI * 2); g.stroke();
    }
    // Faul çizgisi
    g.fillStyle = '#111'; g.fillRect(0, H - 10, W, 10);
  });
}

function approachTexture() {
  return canvasTex(512, 512, (g, W, H) => {
    const n = 40;
    for (let i = 0; i < n; i++) {
      g.fillStyle = `hsl(30, 40%, ${58 + ((i * 7) % 6)}%)`;
      g.fillRect((i / n) * W, 0, W / n + 1, H);
      g.fillStyle = 'rgba(60,30,10,0.2)'; g.fillRect((i / n) * W, 0, 1, H);
    }
  });
}

/** Lobut profili (dönel yüzey) + kırmızı boyun şeritleri (köşe renkleri). */
function pinGeometry() {
  const prof = [
    [0, 0], [0.026, 0], [0.031, 0.01], [0.045, 0.05], [0.057, 0.1], [0.0605, 0.13], [0.058, 0.16], [0.05, 0.2],
    [0.038, 0.235], [0.03, 0.25], [0.026, 0.254], [0.025, 0.256], [0.024, 0.268], [0.023, 0.27], [0.0225, 0.281],
    [0.0225, 0.283], [0.023, 0.294], [0.024, 0.296], [0.027, 0.31], [0.031, 0.33], [0.032, 0.35], [0.027, 0.37], [0.016, 0.379], [0, 0.381],
  ].map(([r, y]) => new THREE.Vector2(r, y - PIN_COM));
  const geo = new THREE.LatheGeometry(prof, 24);
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const red = new THREE.Color('#d61f1f'), white = new THREE.Color('#fbfbf8');
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) + PIN_COM;
    const c = (y > 0.2545 && y < 0.2685) || (y > 0.2815 && y < 0.2945) ? red : white;
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}

function ballTexture(color) {
  return canvasTex(512, 256, (g, W, H) => {
    const base = new THREE.Color(color);
    const hsl = {}; base.getHSL(hsl);
    g.fillStyle = color; g.fillRect(0, 0, W, H);
    // mermer desen
    for (let i = 0; i < 70; i++) {
      const l = 0.25 + Math.random() * 0.6;
      g.strokeStyle = `hsla(${(hsl.h * 360 + (Math.random() - 0.5) * 40).toFixed(0)}, ${(hsl.s * 100).toFixed(0)}%, ${(l * 100).toFixed(0)}%, ${0.15 + Math.random() * 0.25})`;
      g.lineWidth = 3 + Math.random() * 12;
      g.beginPath();
      let x = Math.random() * W, y = Math.random() * H;
      g.moveTo(x, y);
      for (let k = 0; k < 4; k++) { x += (Math.random() - 0.5) * 160; y += (Math.random() - 0.5) * 90; g.quadraticCurveTo(x + 40, y - 30, x, y); }
      g.stroke();
    }
    // parmak delikleri
    g.fillStyle = '#0b0b0b';
    const hole = (x, y, r) => { g.beginPath(); g.ellipse(x, y, r, r * 1.05, 0, 0, Math.PI * 2); g.fill(); };
    hole(W * 0.25 - 14, H * 0.34, 9); hole(W * 0.25 + 14, H * 0.34, 9); hole(W * 0.25, H * 0.5, 11);
  });
}

function neonPanel(text) {
  return canvasTex(1024, 256, (g, W, H) => {
    g.fillStyle = '#0a0a1a'; g.fillRect(0, 0, W, H);
    const gr = g.createLinearGradient(0, 0, W, 0);
    gr.addColorStop(0, '#7c3aed'); gr.addColorStop(0.5, '#ec4899'); gr.addColorStop(1, '#06b6d4');
    g.fillStyle = gr; g.globalAlpha = 0.25; g.fillRect(0, 0, W, H); g.globalAlpha = 1;
    for (let i = 0; i < 70; i++) {
      g.fillStyle = `rgba(255,255,255,${Math.random() * 0.6})`;
      g.beginPath(); g.arc(Math.random() * W, Math.random() * H, Math.random() * 2.2, 0, Math.PI * 2); g.fill();
    }
    g.font = '900 120px system-ui, -apple-system, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = '#f0abfc'; g.shadowBlur = 30;
    g.fillStyle = '#fdf4ff';
    g.fillText(text, W / 2, H / 2 + 6);
  });
}

const tmpV = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => t * t * (3 - 2 * t);

export class BowlingRenderer {
  constructor(canvas, game) {
    this.game = game;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#07060f');
    this.scene.fog = new THREE.Fog('#07060f', 26, 48);
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.05, 120);
    this.camPos = new THREE.Vector3(0, 2, 6);
    this.camLook = new THREE.Vector3(0, 0.3, -12);
    this.time = 0;
    this.effects = [];
    this.fpsAcc = 0; this.fpsN = 0; this.quality = 2;
    this.dropT = -10;

    this.buildHall();
    this.buildPins();
    this.buildBall();
    this.buildBowlers();
    this.buildAim();

    game.on('release', (e) => this.onRelease(e));
    game.on('result', (e) => this.onResult(e));
    game.on('sweep', (e) => this.onSweep(e));
    game.on('turn', (e) => this.onTurn(e));
    game.on('impact', (e) => { if (e.type === 'ballpin' && e.v > 2) this.shake = Math.max(this.shake || 0, Math.min(0.06, e.v * 0.008)); });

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
    this.camera.fov = this.camera.aspect < 0.9 ? 64 : this.camera.aspect < 1.45 ? 50 : 44;
    this.camera.updateProjectionMatrix();
  }

  /* ---------------------------------------------------------- salon */

  buildHall() {
    const s = this.scene;
    s.add(new THREE.HemisphereLight('#c7d2fe', '#3b1d0e', 0.55));
    const key = new THREE.DirectionalLight('#fff7ed', 1.4);
    key.position.set(2.5, 9, 4);
    key.target.position.set(0, 0, -8);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    const sc = key.shadow.camera;
    sc.left = -3; sc.right = 3; sc.top = 14; sc.bottom = -12; sc.near = 1; sc.far = 40;
    key.shadow.bias = -0.0004;
    s.add(key, key.target);
    this.key = key;
    // Lobutların üstünde spot ışık
    const spot = new THREE.SpotLight('#ffffff', 40, 9, 0.55, 0.5, 1.6);
    spot.position.set(0, 3.2, HEAD_Z + 1.4);
    spot.target.position.set(0, 0, HEAD_Z - 0.4);
    s.add(spot, spot.target);

    const laneTex = laneTexture();
    const woodMat = new THREE.MeshStandardMaterial({ map: laneTex, roughness: 0.32, metalness: 0 });
    const appTex = approachTexture();
    appTex.wrapS = appTex.wrapT = THREE.RepeatWrapping;
    appTex.repeat.set(6, 2);
    const appMat = new THREE.MeshStandardMaterial({ map: appTex, roughness: 0.45 });
    const gutterMat = new THREE.MeshStandardMaterial({ color: '#2b2f3a', roughness: 0.35, metalness: 0.6, side: THREE.DoubleSide });
    const capMat = new THREE.MeshStandardMaterial({ color: '#1a1530', roughness: 0.5 });
    const darkMat = new THREE.MeshStandardMaterial({ color: '#0c0a18', roughness: 0.9 });

    const neonCols = ['#22d3ee', '#e879f9', '#a3e635', '#f472b6', '#60a5fa'];
    for (let k = -2; k <= 2; k++) {
      const ox = k * LANE_PITCH;
      const main = k === 0;
      const lane = new THREE.Mesh(new THREE.PlaneGeometry(LANE_HALF * 2, LANE_LEN), main ? woodMat : woodMat.clone());
      lane.rotation.x = -Math.PI / 2;
      lane.position.set(ox, 0, -LANE_LEN / 2);
      lane.receiveShadow = true;
      s.add(lane);
      for (const sd of [-1, 1]) {
        const gut = new THREE.Mesh(new THREE.CylinderGeometry(GUTTER_W / 2, GUTTER_W / 2, LANE_LEN + 0.6, 16, 1, true, Math.PI / 2, Math.PI), gutterMat);
        gut.rotation.x = Math.PI / 2;
        gut.rotation.y = 0;
        gut.rotation.z = 0;
        gut.position.set(ox + sd * (LANE_HALF + GUTTER_W / 2), 0.0, -LANE_LEN / 2 - 0.3);
        gut.rotation.set(Math.PI / 2, 0, Math.PI);
        gut.receiveShadow = true;
        s.add(gut);
        // kapak (pistler arası)
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.09, LANE_LEN + 0.6), capMat);
        cap.position.set(ox + sd * (LANE_HALF + GUTTER_W + 0.09), 0.045, -LANE_LEN / 2 - 0.3);
        cap.receiveShadow = true;
        s.add(cap);
        // neon şerit
        const neon = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.02, LANE_LEN + 0.6),
          new THREE.MeshBasicMaterial({ color: neonCols[(k + 2 + (sd > 0 ? 1 : 0)) % neonCols.length] }));
        neon.position.set(ox + sd * (LANE_HALF + GUTTER_W + 0.09), 0.1, -LANE_LEN / 2 - 0.3);
        s.add(neon);
      }
      // Lobut makinesi maskesi (üst panel)
      const mask = new THREE.Mesh(new THREE.PlaneGeometry(LANE_PITCH - 0.1, 1.3),
        new THREE.MeshBasicMaterial({ map: neonPanel(main ? 'SALLA SPOR' : String(5 + k)), toneMapped: false }));
      mask.position.set(ox, 1.6, HEAD_Z + 0.95);
      s.add(mask);
      // Arka karanlık boşluk ve yan perdeler
      const pit = new THREE.Mesh(new THREE.BoxGeometry(LANE_PITCH, 0.9, 1.4), darkMat);
      pit.position.set(ox, 0.45 - 0.5, DECK_END - 0.95);
      s.add(pit);
      const back = new THREE.Mesh(new THREE.PlaneGeometry(LANE_PITCH, 1.0), new THREE.MeshStandardMaterial({ color: '#110d22', roughness: 1 }));
      back.position.set(ox, 0.4, DECK_END - 1.0);
      s.add(back);
      for (const sd of [-1, 1]) {
        const kick = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.9, 2.2), new THREE.MeshStandardMaterial({ color: '#1e1b3a', roughness: 0.6 }));
        kick.position.set(ox + sd * (LANE_HALF + GUTTER_W + 0.03), 0.45, HEAD_Z - 0.6);
        s.add(kick);
      }
      if (!main) this.decoPins(ox);
    }
    // Lobut makinesinin sabit üst gövdesi
    const hood = new THREE.Mesh(new THREE.BoxGeometry(LANE_PITCH * 5, 0.9, 1.6), darkMat);
    hood.position.set(0, 2.7, HEAD_Z + 0.3);
    s.add(hood);
    // Tavan ve ışık şeritleri
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(LANE_PITCH * 6, 42), new THREE.MeshStandardMaterial({ color: '#0d0b1d', roughness: 1 }));
    ceil.rotation.x = Math.PI / 2; ceil.position.set(0, 4.2, -6);
    s.add(ceil);
    for (let i = 0; i < 6; i++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(LANE_PITCH * 5, 0.05, 0.18), new THREE.MeshBasicMaterial({ color: i % 2 ? '#c084fc' : '#67e8f9' }));
      bar.position.set(0, 4.15, 2 - i * 4);
      s.add(bar);
    }
    // Yaklaşma alanı (ahşap) ve faul çizgisi ışıkları
    const app = new THREE.Mesh(new THREE.PlaneGeometry(LANE_PITCH * 5, APPROACH), appMat);
    app.rotation.x = -Math.PI / 2; app.position.set(0, -0.001, APPROACH / 2);
    app.receiveShadow = true;
    s.add(app);
    // Arka duvar (kamera tarafı görünmez ama yansıma için)
    const wallL = new THREE.Mesh(new THREE.PlaneGeometry(30, 5), new THREE.MeshStandardMaterial({ color: '#120f24' }));
    wallL.position.set(-LANE_PITCH * 2.6, 2, -10); wallL.rotation.y = Math.PI / 2; s.add(wallL);
    const wallR = wallL.clone(); wallR.position.x = LANE_PITCH * 2.6; wallR.rotation.y = -Math.PI / 2; s.add(wallR);

    // Parlak pist: üstte yarı saydam yansıma katmanı
    const refl = new Reflector(new THREE.PlaneGeometry(LANE_HALF * 2, LANE_LEN), {
      textureWidth: 512, textureHeight: 1024, multisample: 0,
      shader: {
        name: 'LaneGloss',
        uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, opacity: { value: 0.32 } },
        vertexShader: Reflector.ReflectorShader.vertexShader,
        fragmentShader: `
          uniform sampler2D tDiffuse; uniform float opacity; varying vec4 vUv;
          void main() {
            vec4 base = texture2DProj(tDiffuse, vUv);
            float lum = dot(base.rgb, vec3(0.3, 0.59, 0.11));
            gl_FragColor = vec4(base.rgb, opacity * clamp(lum * 1.6 + 0.15, 0.0, 1.0));
            #include <colorspace_fragment>
          }`,
      },
    });
    refl.material.transparent = true;
    refl.material.depthWrite = false;
    refl.rotation.x = -Math.PI / 2;
    refl.position.set(0, 0.0015, -LANE_LEN / 2);
    s.add(refl);
    this.reflector = refl;
  }

  decoPins(ox) {
    if (!this.pinGeo) this.pinGeo = pinGeometry();
    if (!this.pinMat) this.pinMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0.0 });
    for (const sp of PIN_SPOTS) {
      const m = new THREE.Mesh(this.pinGeo, this.pinMat);
      m.position.set(ox + sp.x, PIN_COM, sp.z);
      this.scene.add(m);
    }
  }

  buildPins() {
    if (!this.pinGeo) this.pinGeo = pinGeometry();
    if (!this.pinMat) this.pinMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0.0 });
    this.pinMeshes = this.game.deck.pins.map(() => {
      const m = new THREE.Mesh(this.pinGeo, this.pinMat);
      m.castShadow = true;
      this.scene.add(m);
      return m;
    });
    // Süpürme çubuğu
    this.sweepBar = new THREE.Mesh(new THREE.BoxGeometry(LANE_HALF * 2 + 0.5, 0.32, 0.05),
      new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.5, roughness: 0.4 }));
    this.sweepBar.position.set(0, 1.4, HEAD_Z + 0.6);
    this.sweepBar.castShadow = true;
    this.scene.add(this.sweepBar);
    this.sweep = null;
  }

  buildBall() {
    this.ballTex = {};
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 32, 24),
      new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.12, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.08 }));
    this.ball.castShadow = true;
    this.scene.add(this.ball);
    this.ballQ = new THREE.Quaternion();
    // Topun arkasındaki iz (falsonun yolunu gösterir)
    const N = 60;
    this.trailN = N;
    this.trailPts = [];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    g.setAttribute('alpha', new THREE.BufferAttribute(new Float32Array(N), 1));
    this.trail = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { color: { value: new THREE.Color('#ffffff') }, map: { value: softCircle() } },
      vertexShader: 'attribute float alpha; varying float vA; void main(){ vA = alpha; vec4 mv = modelViewMatrix*vec4(position,1.0); gl_PointSize = (90.0*alpha+20.0) / -mv.z; gl_Position = projectionMatrix*mv; }',
      fragmentShader: 'uniform vec3 color; uniform sampler2D map; varying float vA; void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(color, t.a*vA*0.55); }',
    }));
    this.trail.frustumCulled = false;
    this.scene.add(this.trail);
  }

  ballMaterialFor(p) {
    if (!this.ballTex[p.idx]) this.ballTex[p.idx] = ballTexture(p.color);
    this.ball.material.map = this.ballTex[p.idx];
    this.ball.material.needsUpdate = true;
    this.trail.material.uniforms.color.value.set(p.color);
  }

  buildBowlers() {
    this.chars = this.game.players.map((p, i) => {
      const c = createCharacter({ name: p.name, color: p.color, hand: p.hand, seed: i * 3 + (p.name.length || 0) });
      c.racket.visible = false;
      c.ring.visible = false;
      c.root.rotation.y = Math.PI;
      c.root.visible = false;
      // elin dünya konumu için tutamak
      const grip = new THREE.Object3D();
      grip.position.set(0, -0.6, 0.02);
      c.arms.R.add(grip);
      c.grip = grip;
      c.tag.visible = false;
      this.scene.add(c.root);
      return c;
    });
  }

  buildAim() {
    // Nişan oku: topun çıkış noktasından yön gösterir
    const shape = new THREE.Shape();
    shape.moveTo(-0.035, 0); shape.lineTo(0.035, 0); shape.lineTo(0.035, 2.6); shape.lineTo(0.09, 2.6); shape.lineTo(0, 2.95); shape.lineTo(-0.09, 2.6); shape.lineTo(-0.035, 2.6); shape.closePath();
    const geo = new THREE.ShapeGeometry(shape);
    geo.rotateX(-Math.PI / 2);
    geo.scale(1, 1, 1);
    this.arrow = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#fde047', transparent: true, opacity: 0.0, depthWrite: false }));
    this.arrow.position.y = 0.006;
    this.arrow.renderOrder = 3;
    this.scene.add(this.arrow);
    // Çıkış noktası halkası
    this.spot = new THREE.Mesh(new THREE.RingGeometry(0.11, 0.15, 32), new THREE.MeshBasicMaterial({ color: '#fde047', transparent: true, opacity: 0, depthWrite: false }));
    this.spot.rotation.x = -Math.PI / 2;
    this.spot.position.y = 0.007;
    this.scene.add(this.spot);
  }

  /* ---------------------------------------------------------- olaylar */

  onTurn(e) {
    const p = this.game.players[e.player];
    this.chars.forEach((c, i) => { c.root.visible = i === e.player; });
    this.ballMaterialFor(p);
    this.released = false;
    this.releaseT = -10;
    this.reactT = -10;
    this.trailPts = [];
    this.ballQ.identity();
    this.dropT = this.time;
    this.sweep = null;
  }

  onRelease() {
    this.released = true;
    this.releaseT = this.time;
    this.trailPts = [];
  }

  onResult(e) {
    this.reactT = this.time;
    this.react = e.kind;
    if (e.kind === 'strike') this.confetti();
  }

  onSweep(e) {
    this.sweep = { t0: this.time, fresh: e.fresh };
  }

  confetti() {
    const cols = ['#fde047', '#f472b6', '#22d3ee', '#a3e635', '#fb923c', '#ffffff'];
    for (let i = 0; i < 90; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 0.08), new THREE.MeshBasicMaterial({ color: cols[i % cols.length], side: THREE.DoubleSide, transparent: true }));
      m.position.set((Math.random() - 0.5) * 1.4, 1.4 + Math.random() * 0.8, HEAD_Z + 0.5 + (Math.random() - 0.5) * 1.2);
      this.scene.add(m);
      this.effects.push({ m, t: 0, life: 2.6, v: new THREE.Vector3((Math.random() - 0.5) * 2.4, 1.5 + Math.random() * 2.5, 1 + Math.random() * 2), r: new THREE.Vector3(Math.random() * 9, Math.random() * 9, 0) });
    }
  }

  /* ---------------------------------------------------------- kare */

  adaptQuality(dt) {
    this.fpsAcc += dt; this.fpsN++;
    if (this.fpsAcc < 2) return;
    const fps = this.fpsN / this.fpsAcc;
    this.fpsAcc = 0; this.fpsN = 0;
    if (fps < 40 && this.quality > 0) {
      this.quality--;
      if (this.quality === 1) this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.25));
      if (this.quality === 0) { this.reflector.visible = false; this.renderer.shadowMap.enabled = false; this.renderer.setPixelRatio(1); }
      this.resize();
    }
  }

  render(dt) {
    this.adaptQuality(dt);
    this.time += dt;
    const g = this.game;
    const p = g.current;
    const c = this.chars[p.idx];

    // Lobutlar (süpürme sırasında ayakta kalanlar kaldırılır, devrilenler çukura gider)
    const sw = this.sweep;
    const st = sw ? this.time - sw.t0 : 0;
    const lift = sw ? (st < 0.25 ? ease(st / 0.25) : 1) * 0.45 : (1 - ease(Math.min(1, (this.time - this.dropT) / 0.45))) * 0.45;
    g.deck.pins.forEach((b, i) => {
      const m = this.pinMeshes[i];
      let vis = !b.removed;
      if (sw && (b.down || sw.fresh) && st > 0.6) vis = false;
      m.visible = vis;
      if (!vis) return;
      const up = sw ? (b.down ? 0 : lift) : lift;
      m.position.set(b.position.x, b.position.y + up, b.position.z);
      m.quaternion.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
    });
    this.updateSweep();

    // Oyuncu
    const handX = p.hand === 'L' ? -0.2 : 0.2;
    const aimX = p.pos * AIM_X;
    const aimA = p.ang * AIM_ANG;
    const phase = g.phase;
    const bt = g.ballState();
    const startZ = 3.3;
    let bz = startZ, slide = 0, lean = 0, armX = -1.25, armL = -1.0, walk = 0;
    if (phase === 'windup') {
      const t = g.phaseT;
      const k = Math.min(1, t / 1.5);
      bz = lerp(startZ, 0.75, ease(k));
      walk = k < 1 ? t * 9 : 0;
      armX = (p.arm || 0) * Math.PI / 180;
      armL = -0.4;
      lean = 0.15 + 0.2 * k;
    } else if (this.released && this.time - this.releaseT < 2.6 && (phase === 'roll' || phase === 'deck' || phase === 'result')) {
      const t = this.time - this.releaseT;
      bz = 0.45;
      slide = Math.min(1, t / 0.25);
      lean = 0.5 * slide;
      armX = lerp(-0.6, -2.4, Math.min(1, t / 0.35));
      armL = 1.2;
    } else if (this.released) {
      bz = 0.45;
    }
    // Sonuca tepki
    let jump = 0;
    const rt = this.time - this.reactT;
    if (rt >= 0 && rt < 2.2 && this.react) {
      if (this.react === 'strike' || this.react === 'spare') {
        jump = Math.abs(Math.sin(rt * 8)) * 0.22 * (1 - rt / 2.2);
        armX = -2.9; armL = -2.9; lean = 0; slide = 0;
      } else if (this.react === 'gutter' || this.react === 'miss') {
        lean = 0.55; armX = 0.1; armL = 0.1; slide = 0;
      }
    }
    c.root.position.set(aimX - handX, jump, bz);
    c.root.rotation.y = Math.PI - aimA * 0.8;
    c.legs[0].rotation.x = Math.sin(walk) * 0.7 - slide * 0.9;
    c.legs[1].rotation.x = -Math.sin(walk) * 0.7 + slide * 1.1;
    c.hips.position.y = 0.62 - slide * 0.18 + Math.abs(Math.sin(walk)) * 0.03;
    c.torso.rotation.x = lean;
    c.torso.rotation.y = 0;
    c.arms.R.rotation.set(armX, 0, -0.08);
    c.arms.L.rotation.set(armL * 0.3, 0, 0.5 + Math.max(0, -armL) * 0.6);
    c.body.position.y = 0;

    // Top
    if (bt) {
      this.ball.position.set(bt.x, bt.y, bt.z);
      if (bt.wx != null) {
        const w = tmpV.set(bt.wx, bt.wy, bt.wz);
        const ang = w.length() * dt;
        if (ang > 0) { tmpQ.setFromAxisAngle(w.normalize(), ang); this.ballQ.premultiply(tmpQ); }
      } else if (bt.q) {
        this.ballQ.set(bt.q.x, bt.q.y, bt.q.z, bt.q.w);
      }
      this.ball.quaternion.copy(this.ballQ);
      this.ball.visible = true;
      if (bt.z > DECK_END - 0.3 && phase === 'roll') {
        this.trailPts.push(bt.x, Math.max(0.02, bt.y - BALL_R + 0.02), bt.z);
        if (this.trailPts.length > this.trailN * 3) this.trailPts.splice(0, 3);
      }
    } else if (phase === 'aim' || phase === 'windup' || phase === 'intro') {
      c.root.updateMatrixWorld(true);
      c.grip.getWorldPosition(tmpV);
      this.ball.position.copy(tmpV);
      if (phase !== 'windup') this.ball.position.set(c.root.position.x + handX * 1.2, 0.95, bz - 0.12);
      this.ball.visible = c.root.visible;
    } else {
      this.ball.visible = false;
    }
    this.updateTrail(phase === 'roll' || phase === 'deck');

    // Nişan oku
    const showAim = (phase === 'aim' || phase === 'windup') && c.root.visible;
    const op = this.arrow.material.opacity + ((showAim ? 0.55 : 0) - this.arrow.material.opacity) * Math.min(1, dt * 8);
    this.arrow.material.opacity = op;
    this.spot.material.opacity = op;
    this.arrow.position.set(aimX, 0.006, -0.3);
    this.arrow.rotation.y = -aimA;
    this.spot.position.set(aimX, 0.007, -0.3);
    this.arrow.material.color.set(p.color).lerp(new THREE.Color('#ffffff'), 0.35);

    this.updateCamera(dt, bt, aimX);
    this.updateEffects(dt);
    this.renderer.render(this.scene, this.camera);
  }

  updateSweep() {
    const sw = this.sweep;
    const bar = this.sweepBar;
    if (!sw) { bar.position.set(0, 1.45, HEAD_Z + 0.6); return; }
    const t = this.time - sw.t0;
    if (t < 0.3) bar.position.set(0, lerp(1.45, 0.16, ease(t / 0.3)), HEAD_Z + 0.6);
    else if (t < 0.95) bar.position.set(0, 0.16, lerp(HEAD_Z + 0.6, DECK_END - 0.2, ease((t - 0.3) / 0.65)));
    else if (t < 1.45) {
      const k = ease((t - 0.95) / 0.5);
      bar.position.set(0, lerp(0.16, 1.45, k), lerp(DECK_END - 0.2, HEAD_Z + 0.6, k));
    } else this.sweep = null;
  }

  updateTrail(on) {
    const pos = this.trail.geometry.attributes.position;
    const al = this.trail.geometry.attributes.alpha;
    const n = this.trailPts.length / 3;
    for (let i = 0; i < this.trailN; i++) {
      if (i < n && on) {
        pos.setXYZ(i, this.trailPts[i * 3], this.trailPts[i * 3 + 1], this.trailPts[i * 3 + 2]);
        al.setX(i, (i / n) * 0.9);
      } else { al.setX(i, 0); }
    }
    // Seyrek örnekleme: her karede değil, belirli aralıklarla ekle
    pos.needsUpdate = true; al.needsUpdate = true;
  }

  updateCamera(dt, bt, aimX) {
    const g = this.game;
    const ph = g.phase;
    const pos = tmpV.set(0, 0, 0);
    const look = new THREE.Vector3();
    const portrait = this.camera.aspect < 0.9;
    if ((ph === 'roll' || ph === 'deck') && bt) {
      const z = Math.max(bt.z + 3.4, HEAD_Z + 4.6);
      pos.set(bt.x * 0.4, 0.95 + Math.max(0, z - (HEAD_Z + 4.6)) * 0.03, z);
      look.set(bt.x * 0.3, 0.15, Math.max(bt.z - 5, HEAD_Z - 0.3));
    } else if (ph === 'result' || ph === 'sweep') {
      pos.set(0, 1.0, HEAD_Z + 4.4);
      look.set(0, 0.2, HEAD_Z - 0.3);
    } else {
      pos.set(aimX * 0.5 + 0.25, portrait ? 3.6 : 3.2, portrait ? 8.8 : 7.6);
      look.set(aimX * 0.2, 0.0, -18);
    }
    const k = Math.min(1, dt * (ph === 'roll' ? 6 : 3));
    this.camPos.lerp(pos, k);
    this.camLook.lerp(look, k);
    this.camera.position.copy(this.camPos);
    if (this.shake > 0.001) {
      this.camera.position.x += (Math.random() - 0.5) * this.shake;
      this.camera.position.y += (Math.random() - 0.5) * this.shake;
      this.shake *= 0.9;
    }
    this.camera.lookAt(this.camLook);
  }

  updateEffects(dt) {
    this.effects = this.effects.filter((e) => {
      e.t += dt;
      const k = e.t / e.life;
      e.v.y -= 4.5 * dt;
      e.m.position.addScaledVector(e.v, dt);
      e.m.rotation.x += e.r.x * dt; e.m.rotation.y += e.r.y * dt;
      e.m.material.opacity = 1 - Math.max(0, (k - 0.7) / 0.3);
      if (k >= 1) { this.scene.remove(e.m); e.m.geometry.dispose(); e.m.material.dispose(); return false; }
      return true;
    });
  }
}
