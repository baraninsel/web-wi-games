import * as THREE from '../../vendor/three.module.min.js';
import { HALF_LEN, SINGLES_HALF_W, DOUBLES_HALF_W, SERVICE_LINE, NET_H, teamSign } from './constants.js';
import { createCharacter, animateCharacter } from './characters.js';

const BALL_VIS_R = 0.09; // görünürlük için gerçeğinden büyük
const CHAR_SCALE = 1.5;  // karakterler ekranda rahat görünsün diye büyük

const SURF_COLORS = {
  hard: { court: '#2f7bb5', apron: '#2e6b57', stripes: null },
  grass: { court: '#4f9a3c', apron: '#3d7f30', stripes: 'rgba(255,255,255,0.06)' },
  clay: { court: '#c8653a', apron: '#b4552f', stripes: null },
};

let softTex = null;
function softCircle() {
  if (softTex) return softTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  softTex = new THREE.CanvasTexture(c);
  return softTex;
}

function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  t.anisotropy = 4;
  return t;
}

function noiseFill(g, w, h, base, amt, n = 4000) {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) {
    const v = Math.random() * amt;
    g.fillStyle = Math.random() < 0.5 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${v})`;
    g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
  }
}

export class TennisRenderer {
  constructor(canvas, game) {
    this.game = game;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
    this.camX = 0;
    this.shake = 0;
    this.time = 0;
    this.effects = [];

    this.buildWorld();
    this.buildBall();
    this.chars = game.players.map((p, i) => {
      const c = createCharacter({ name: p.name, color: p.color, hand: p.hand, seed: i * 3 + (p.name.length || 0) });
      c.root.scale.setScalar(CHAR_SCALE);
      // Vurma sırası gelen oyuncunun etrafında parlayan halka
      const halo = new THREE.Mesh(
        new THREE.RingGeometry(0.55, 0.72, 40),
        new THREE.MeshBasicMaterial({ color: '#d9f99d', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })
      );
      halo.rotation.x = -Math.PI / 2;
      halo.position.y = 0.02;
      c.root.add(halo);
      c.halo = halo;
      c.dustT = 0;
      this.scene.add(c.root);
      return c;
    });

    // Topun düşeceği yeri gösteren halka
    this.target = new THREE.Mesh(
      new THREE.RingGeometry(0.34, 0.5, 40),
      new THREE.MeshBasicMaterial({ color: '#ecfccb', transparent: true, opacity: 0, depthWrite: false })
    );
    this.target.rotation.x = -Math.PI / 2;
    this.target.position.y = 0.02;
    this.scene.add(this.target);
    this.targetOn = false;
    game.on('predict', (e) => { this.target.position.set(e.x, 0.02, e.z); this.targetOn = true; this.targetT = 0; });
    game.on('bounce', () => { this.targetOn = false; });
    game.on('net', () => { this.targetOn = false; });

    game.on('hit', (e) => this.onHit(e));
    game.on('landing', (e) => this.marker(e.x, e.z, e.in ? '#4ade80' : '#f87171'));
    game.on('point', () => this.crowdCheer(1));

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
    const aspect = w / h;
    this.camera.aspect = aspect;
    // Uzak taraftaki çiftler kortunun tamamı görünsün
    // Yüksek yayın kamerası: kortun tamamı ekranı doldursun
    this.camera.fov = aspect < 0.9 ? 62 : aspect < 1.45 ? 46 : 40;
    this.camBack = 10;
    this.camUp = 15.5;
    this.camLook = 2.2;
    this.portrait = aspect < 0.9;
    this.camera.updateProjectionMatrix();
  }

  buildWorld() {
    const s = this.scene;

    // Gökyüzü
    const skyGeo = new THREE.SphereGeometry(200, 32, 16);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: { top: { value: new THREE.Color('#5ba4e6') }, bottom: { value: new THREE.Color('#e8f3ff') } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
      fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying vec3 vP; void main(){ float h = clamp(vP.y*1.6+0.1,0.0,1.0); gl_FragColor = vec4(mix(bottom, top, h),1.0);}',
    });
    s.add(new THREE.Mesh(skyGeo, skyMat));
    s.fog = new THREE.Fog('#dcecfb', 60, 160);

    // Işık
    s.add(new THREE.HemisphereLight('#dbeafe', '#3f6b3a', 1.1));
    const sun = new THREE.DirectionalLight('#fff7e6', 2.4);
    sun.position.set(9, 22, 8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -16; sc.right = 16; sc.top = 20; sc.bottom = -20; sc.near = 1; sc.far = 60;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;
    s.add(sun);

    // Çim zemin
    const grassTex = canvasTex(256, 256, (g, w, h) => noiseFill(g, w, h, '#4d8f45', 0.08, 5000), [30, 30]);
    const grass = new THREE.Mesh(new THREE.PlaneGeometry(220, 220), new THREE.MeshStandardMaterial({ map: grassTex, roughness: 1 }));
    grass.rotation.x = -Math.PI / 2;
    grass.position.y = -0.02;
    grass.receiveShadow = true;
    s.add(grass);

    // Kort çevresi (apron) ve oyun alanı
    const surf = SURF_COLORS[this.game.surface] || SURF_COLORS.hard;
    const apronTex = canvasTex(256, 256, (g, w, h) => noiseFill(g, w, h, surf.apron, 0.05), [8, 12]);
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(DOUBLES_HALF_W * 2 + 8, HALF_LEN * 2 + 13), new THREE.MeshStandardMaterial({ map: apronTex, roughness: 0.9 }));
    apron.rotation.x = -Math.PI / 2;
    apron.position.y = -0.005;
    apron.receiveShadow = true;
    s.add(apron);

    const courtTex = canvasTex(256, 256, (g, w, h) => {
      noiseFill(g, w, h, surf.court, 0.05);
      if (surf.stripes) { g.fillStyle = surf.stripes; g.fillRect(0, 0, w, h / 2); }
    }, [6, 12]);
    const court = new THREE.Mesh(new THREE.PlaneGeometry(DOUBLES_HALF_W * 2, HALF_LEN * 2), new THREE.MeshStandardMaterial({ map: courtTex, roughness: 0.85 }));
    court.rotation.x = -Math.PI / 2;
    court.receiveShadow = true;
    s.add(court);

    // Çizgiler
    const lineMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6 });
    const LW = 0.06;
    const line = (x, z, w, d) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.006, d), lineMat);
      m.position.set(x, 0.003, z);
      m.receiveShadow = true;
      s.add(m);
    };
    for (const sz of [-1, 1]) {
      line(0, sz * HALF_LEN, DOUBLES_HALF_W * 2 + LW, LW);             // dip çizgi
      line(0, sz * SERVICE_LINE, SINGLES_HALF_W * 2, LW);              // servis çizgisi
      line(0, sz * (HALF_LEN - 0.1), LW, 0.2);                         // orta işaret
      line(0, sz * SERVICE_LINE / 2, LW, SERVICE_LINE);                // orta servis çizgisi
    }
    for (const sx of [-1, 1]) {
      line(sx * SINGLES_HALF_W, 0, LW, HALF_LEN * 2);
      line(sx * DOUBLES_HALF_W, 0, LW, HALF_LEN * 2);
    }

    // File
    const postX = DOUBLES_HALF_W + 0.9;
    const netTex = canvasTex(256, 64, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.strokeStyle = 'rgba(20,20,20,0.85)';
      g.lineWidth = 1.2;
      for (let x = 0; x <= w; x += 6) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
      for (let y = 0; y <= h; y += 6) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    }, [8, 1]);
    const net = new THREE.Mesh(
      new THREE.PlaneGeometry(postX * 2, NET_H - 0.05),
      new THREE.MeshStandardMaterial({ map: netTex, transparent: true, side: THREE.DoubleSide, alphaTest: 0.1 })
    );
    net.position.set(0, (NET_H - 0.05) / 2, 0);
    net.castShadow = true;
    s.add(net);
    const tape = new THREE.Mesh(new THREE.BoxGeometry(postX * 2, 0.06, 0.03), new THREE.MeshStandardMaterial({ color: '#f8fafc' }));
    tape.position.set(0, NET_H - 0.03, 0);
    tape.castShadow = true;
    s.add(tape);
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.05, NET_H, 0.035), new THREE.MeshStandardMaterial({ color: '#f8fafc' }));
    strap.position.set(0, NET_H / 2, 0);
    s.add(strap);
    for (const sx of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.07, 10), new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.5, roughness: 0.4 }));
      post.position.set(sx * postX, 0.535, 0);
      post.castShadow = true;
      s.add(post);
    }

    // Arka rüzgârlıklar (logo ile)
    const wallTex = canvasTex(1024, 128, (g, w, h) => {
      g.fillStyle = '#14532d'; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(255,255,255,0.9)';
      g.font = 'bold 64px system-ui, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      for (let i = 0; i < 3; i++) g.fillText('SALLA SPOR', w * (i + 0.5) / 3, h / 2 + 4);
    });
    for (const sz of [-1, 1]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(DOUBLES_HALF_W * 2 + 8, 1.6, 0.2), new THREE.MeshStandardMaterial({ map: wallTex }));
      wall.position.set(0, 0.8, sz * (HALF_LEN + 6.4));
      wall.receiveShadow = true;
      s.add(wall);
    }

    // Tribünler + seyirciler (iki yan + uzak dip)
    this.crowd = [];
    const palette = ['#ef4444', '#f59e0b', '#22c55e', '#3b82f6', '#a855f7', '#ec4899', '#f8fafc', '#0ea5e9', '#facc15', '#64748b'];
    const standMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.9 });
    const seats = [];
    const rows = 7;
    for (const sx of [-1, 1]) {
      for (let r = 0; r < rows; r++) {
        const step = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.55 * (r + 1), HALF_LEN * 2 + 6), standMat);
        const x = sx * (DOUBLES_HALF_W + 5.5 + r * 1.0);
        step.position.set(x, 0.275 * (r + 1), 0);
        step.receiveShadow = true;
        s.add(step);
        for (let i = 0; i < 30; i++) {
          const z = -HALF_LEN - 2 + (i + 0.5) * ((HALF_LEN * 2 + 4) / 30) + (Math.random() - 0.5) * 0.3;
          seats.push([x, 0.55 * (r + 1) + 0.4, z]);
        }
      }
    }
    const backW = DOUBLES_HALF_W * 2 + 10;
    for (let r = 0; r < rows; r++) {
      const z = -(HALF_LEN + 7.3 + r * 1.0);
      const step = new THREE.Mesh(new THREE.BoxGeometry(backW, 0.55 * (r + 1), 1.0), standMat);
      step.position.set(0, 0.275 * (r + 1), z);
      step.receiveShadow = true;
      s.add(step);
      for (let i = 0; i < 26; i++) seats.push([-backW / 2 + (i + 0.5) * (backW / 26) + (Math.random() - 0.5) * 0.3, 0.55 * (r + 1) + 0.4, z]);
    }
    const crowdGeo = new THREE.CapsuleGeometry(0.22, 0.35, 3, 6);
    const inst = new THREE.InstancedMesh(crowdGeo, new THREE.MeshStandardMaterial({ roughness: 0.8 }), seats.length);
    const m4 = new THREE.Matrix4();
    let k = 0;
    for (const [x, y, z] of seats) {
      if (Math.random() < 0.12) continue;
      m4.makeTranslation(x, y, z);
      inst.setMatrixAt(k, m4);
      inst.setColorAt(k, new THREE.Color(palette[(Math.random() * palette.length) | 0]));
      this.crowd.push({ x, y, z, ph: Math.random() * 6.28, k });
      k++;
    }
    inst.count = k;
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    s.add(inst);
    this.crowdMesh = inst;
    this.cheer = 0;

    // Hakem sandalyesi
    const chairX = DOUBLES_HALF_W + 1.5;
    const wood = new THREE.MeshStandardMaterial({ color: '#7c4a2a', roughness: 0.8 });
    for (const [dx, dz] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.8, 6), wood);
      leg.position.set(chairX + dx, 0.9, dz);
      leg.castShadow = true;
      s.add(leg);
    }
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.1, 0.8), wood);
    seat.position.set(chairX, 1.8, 0);
    s.add(seat);
    const umbrella = new THREE.Mesh(new THREE.ConeGeometry(0.9, 0.45, 16), new THREE.MeshStandardMaterial({ color: '#16a34a' }));
    umbrella.position.set(chairX, 3.35, 0);
    umbrella.castShadow = true;
    s.add(umbrella);
    const ump = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.4, 4, 8), new THREE.MeshStandardMaterial({ color: '#1e3a8a' }));
    ump.position.set(chairX, 2.25, 0);
    ump.castShadow = true;
    s.add(ump);
    const umpHead = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), new THREE.MeshStandardMaterial({ color: '#e0b48f' }));
    umpHead.position.set(chairX, 2.75, 0);
    s.add(umpHead);

    // Ağaçlar
    const trunkM = new THREE.MeshStandardMaterial({ color: '#6b4423' });
    const leafM = new THREE.MeshStandardMaterial({ color: '#2f7d32', roughness: 1 });
    for (let i = 0; i < 26; i++) {
      const ang = (i / 26) * Math.PI * 2;
      const rad = 34 + Math.random() * 10;
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.4, 2, 6), trunkM);
      trunk.position.y = 1;
      const leaves = new THREE.Mesh(new THREE.IcosahedronGeometry(2.2 + Math.random(), 0), leafM);
      leaves.position.y = 3.4;
      tree.add(trunk, leaves);
      tree.position.set(Math.cos(ang) * rad, 0, Math.sin(ang) * rad * 1.2);
      s.add(tree);
    }
  }

  buildBall() {
    const s = this.scene;
    this.ball = new THREE.Mesh(
      new THREE.SphereGeometry(BALL_VIS_R, 16, 12),
      new THREE.MeshStandardMaterial({ color: '#d9f99d', emissive: '#a3e635', emissiveIntensity: 0.35, roughness: 0.6 })
    );
    this.ball.castShadow = true;
    s.add(this.ball);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softCircle(), color: '#d9f99d', transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.scale.set(0.55, 0.55, 1);
    this.ball.add(glow);

    const shTex = canvasTex(64, 64, (g) => {
      const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    });
    this.ballShadow = new THREE.Mesh(new THREE.PlaneGeometry(0.35, 0.35), new THREE.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false }));
    this.ballShadow.rotation.x = -Math.PI / 2;
    this.ballShadow.position.y = 0.01;
    s.add(this.ballShadow);

    // İz: kalınlığı azalan parlak noktalar
    this.trailN = 22;
    this.trailPos = new Float32Array(this.trailN * 3);
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(this.trailPos, 3));
    const alphas = new Float32Array(this.trailN);
    for (let i = 0; i < this.trailN; i++) alphas[i] = 1 - i / this.trailN;
    tg.setAttribute('alpha', new THREE.BufferAttribute(alphas, 1));
    this.trail = new THREE.Points(tg, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { color: { value: new THREE.Color('#ecfccb') }, scale: { value: 600 } },
      vertexShader: 'attribute float alpha; varying float vA; uniform float scale; void main(){ vA = alpha; vec4 mv = modelViewMatrix*vec4(position,1.0); gl_PointSize = scale * (0.05 + 0.1*alpha) / -mv.z; gl_Position = projectionMatrix*mv;}',
      fragmentShader: 'uniform vec3 color; varying float vA; void main(){ vec2 c = gl_PointCoord-0.5; float d = length(c); if(d>0.5) discard; gl_FragColor = vec4(color, vA*0.55*(1.0-d*2.0));}',
    }));
    this.trail.frustumCulled = false;
    s.add(this.trail);
    this.trailInit = false;
  }

  onHit(e) {
    const b = this.game.ball;
    this.spark(b.x, b.y, b.z, e.power);
    if (e.power > 0.8) this.shake = 0.12 * e.power;
  }

  spark(x, y, z, power = 0.6) {
    const m = new THREE.Mesh(
      new THREE.RingGeometry(0.05, 0.12, 24),
      new THREE.MeshBasicMaterial({ color: '#fef9c3', transparent: true, opacity: 1, side: THREE.DoubleSide, depthWrite: false })
    );
    m.position.set(x, y, z);
    m.lookAt(this.camera.position);
    this.scene.add(m);
    this.effects.push({ m, t: 0, dur: 0.3, grow: 4 + power * 6 });
  }

  /** Oyuncunun üstünde yükselip kaybolan yazı (SMAÇ!, MÜKEMMEL! ...) */
  popup(text, color, x, y, z, size = 1) {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 128;
    const g = c.getContext('2d');
    g.font = '900 78px system-ui, -apple-system, Segoe UI, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 14; g.strokeStyle = 'rgba(15,23,42,0.85)';
    g.strokeText(text, 256, 66);
    g.fillStyle = color; g.fillText(text, 256, 66);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
    sp.renderOrder = 20;
    sp.position.set(x, y, z);
    this.scene.add(sp);
    this.effects.push({ m: sp, t: 0, dur: 1.1, popup: true, base: 2.6 * size, y0: y });
  }

  dust(x, z) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: softCircle(), color: '#e2e8f0', transparent: true, opacity: 0.5, depthWrite: false }));
    sp.position.set(x + (Math.random() - 0.5) * 0.3, 0.12, z + (Math.random() - 0.5) * 0.3);
    sp.scale.setScalar(0.25);
    this.scene.add(sp);
    this.effects.push({ m: sp, t: 0, dur: 0.5, puff: true });
  }

  marker(x, z, color) {
    const m = new THREE.Mesh(
      new THREE.RingGeometry(0.12, 0.2, 24),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1, depthWrite: false })
    );
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.015, z);
    this.scene.add(m);
    this.effects.push({ m, t: 0, dur: 1.2, grow: 1.6 });
  }

  crowdCheer(v) { this.cheer = Math.max(this.cheer, v); }

  /** Yavaş cihazlarda çözünürlüğü otomatik düşür */
  adaptQuality(dt) {
    if (!dt) return;
    this.ft = this.ft ? this.ft * 0.95 + dt * 0.05 : dt;
    this.ftN = (this.ftN || 0) + 1;
    if (this.ftN > 90 && this.ft > 0.028) {
      const pr = this.renderer.getPixelRatio();
      if (pr > 1) {
        this.renderer.setPixelRatio(Math.max(1, pr - 0.5));
        this.resize();
      } else if (this.renderer.shadowMap.enabled && this.ft > 0.04) {
        this.renderer.shadowMap.enabled = false;
        this.scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
      }
      this.ftN = 0;
    }
  }

  render(dt) {
    this.adaptQuality(dt);
    this.time += dt;
    const g = this.game;
    const b = g.ball;

    // oyuncular
    g.players.forEach((p, i) => {
      const c = this.chars[i];
      c.root.position.set(p.x, 0, p.z);
      c.root.rotation.y = teamSign(p.team) > 0 ? Math.PI : 0;
      animateCharacter(c, p, g.time);
      const isServer = (g.phase === 'serve_ready' || g.phase === 'toss') && g.server === p;
      const planned = !!p.plan;
      c.ring.material.opacity = planned || isServer ? 0.95 : 0.55;
      const pulse = planned ? 1 + Math.sin(this.time * 14) * 0.12 : 1;
      c.ring.scale.setScalar(pulse);
      const glowOn = (planned && p.human) || (isServer && p.human);
      c.halo.material.opacity += ((glowOn ? 0.9 : 0) - c.halo.material.opacity) * Math.min(1, dt * 10);
      c.halo.scale.setScalar(1 + Math.sin(this.time * 9) * 0.08);
      // koşarken toz
      const sp = Math.hypot(p.vx, p.vz);
      c.dustT -= dt;
      if (sp > 3.2 && c.dustT <= 0) { c.dustT = 0.07; this.dust(p.x, p.z); }
    });

    // hedef halkası
    this.targetT = (this.targetT || 0) + dt;
    const tOp = this.targetOn && g.phase === 'rally' ? Math.min(0.9, this.targetT * 4) : 0;
    this.target.material.opacity += (tOp - this.target.material.opacity) * Math.min(1, dt * 12);
    this.target.scale.setScalar(1 + Math.sin(this.time * 10) * 0.1);

    // top
    this.ball.visible = g.ballVisible;
    this.ballShadow.visible = g.ballVisible;
    this.trail.visible = g.ballVisible && (g.phase === 'rally' || g.phase === 'point_over');
    if (g.ballVisible) {
      this.ball.position.set(b.x, Math.max(b.y, BALL_VIS_R * 0.6), b.z);
      this.ballShadow.position.set(b.x, 0.012, b.z);
      const sh = Math.max(0.35, 1.2 - b.y * 0.2);
      this.ballShadow.scale.setScalar(sh);
      this.ballShadow.material.opacity = Math.max(0.25, 1 - b.y * 0.15);
      // İz oyun zamanına göre örneklenir (kare hızından bağımsız)
      if (!this.trailInit || !this.trail.visible) {
        for (let i = 0; i < this.trailN; i++) this.trailPos.set([b.x, b.y, b.z], i * 3);
        this.trailInit = true;
        this.trailT = g.time;
      } else {
        let n = Math.min(this.trailN - 1, Math.max(0, Math.floor((g.time - this.trailT) / (1 / 60))));
        if (n > 0) {
          this.trailT += n / 60;
          if (n > 3) n = this.trailN - 1; // büyük atlama: izi sıfırla
          this.trailPos.copyWithin(n * 3, 0, (this.trailN - n) * 3);
          for (let i = 0; i < n; i++) this.trailPos.set([b.x, b.y, b.z], i * 3);
        }
        this.trailPos.set([b.x, b.y, b.z], 0);
      }
      this.trail.geometry.attributes.position.needsUpdate = true;
    }

    // efektler
    this.effects = this.effects.filter((e) => {
      e.t += dt;
      const k = e.t / e.dur;
      if (e.popup) {
        const pop = Math.min(1, e.t / 0.12);
        e.m.scale.set(e.base * pop, e.base * 0.25 * pop, 1);
        e.m.position.y = e.y0 + k * 0.9;
        e.m.material.opacity = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
      } else if (e.puff) {
        e.m.scale.setScalar(0.25 + k * 0.6);
        e.m.material.opacity = 0.45 * (1 - k);
      } else {
        e.m.scale.setScalar(1 + k * e.grow);
        e.m.material.opacity = 1 - k;
      }
      if (k >= 1 && e.m.material.map && e.popup) e.m.material.map.dispose();
      if (k >= 1) { this.scene.remove(e.m); if (!e.m.isSprite) e.m.geometry.dispose(); e.m.material.dispose(); return false; }
      return true;
    });

    // seyirci
    this.cheer = Math.max(0, this.cheer - dt * 0.5);
    const m4 = this.m4 || (this.m4 = new THREE.Matrix4());
    const amp = 0.04 + this.cheer * 0.35;
    for (const c of this.crowd) {
      const yy = c.y + Math.max(0, Math.sin(this.time * (this.cheer > 0.05 ? 11 : 2) + c.ph)) * amp;
      m4.makeTranslation(c.x, yy, c.z);
      this.crowdMesh.setMatrixAt(c.k, m4);
    }
    this.crowdMesh.instanceMatrix.needsUpdate = true;

    // kamera: yakın takımın arkasından, topu hafifçe takip
    const followX = g.ballVisible ? b.x * 0.3 : 0;
    this.camX += (followX - this.camX) * Math.min(1, dt * 2);
    const camZ = this.portrait ? HALF_LEN + 11 : HALF_LEN + this.camBack;
    const camY = this.portrait ? 15 : this.camUp;
    this.shake = Math.max(0, this.shake - dt * 0.6);
    const sx = (Math.random() - 0.5) * this.shake, sy = (Math.random() - 0.5) * this.shake;
    this.camera.position.set(this.camX + sx, camY + sy, camZ);
    this.camera.lookAt(this.camX * 0.6, 0, this.portrait ? -1.2 : this.camLook);

    this.renderer.render(this.scene, this.camera);
  }
}
