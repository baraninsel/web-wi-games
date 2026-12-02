import * as THREE from '../../vendor/three.module.min.js';
import { HALF_LEN, SINGLES_HALF_W, DOUBLES_HALF_W, SERVICE_LINE, NET_H, teamSign } from './constants.js';
import { createCharacter, animateCharacter } from './characters.js';

const BALL_VIS_R = 0.065; // görünürlük için gerçeğinden biraz büyük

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
      this.scene.add(c.root);
      return c;
    });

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
    this.camera.fov = aspect < 0.9 ? 66 : aspect < 1.45 ? 50 : 42;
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
    const apronTex = canvasTex(256, 256, (g, w, h) => noiseFill(g, w, h, '#2e6b57', 0.05), [8, 12]);
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(DOUBLES_HALF_W * 2 + 8, HALF_LEN * 2 + 13), new THREE.MeshStandardMaterial({ map: apronTex, roughness: 0.9 }));
    apron.rotation.x = -Math.PI / 2;
    apron.position.y = -0.005;
    apron.receiveShadow = true;
    s.add(apron);

    const courtTex = canvasTex(256, 256, (g, w, h) => noiseFill(g, w, h, '#2f7bb5', 0.05), [6, 12]);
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

    // Tribünler + seyirciler
    this.crowd = [];
    const crowdGeo = new THREE.CapsuleGeometry(0.22, 0.35, 3, 6);
    const crowdMat = new THREE.MeshStandardMaterial({ roughness: 0.8 });
    const rows = 7, perRow = 30;
    const count = rows * perRow * 2;
    const inst = new THREE.InstancedMesh(crowdGeo, crowdMat, count);
    const palette = ['#ef4444', '#f59e0b', '#22c55e', '#3b82f6', '#a855f7', '#ec4899', '#f8fafc', '#0ea5e9', '#facc15', '#64748b'];
    const standMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.9 });
    let k = 0;
    const m4 = new THREE.Matrix4();
    for (const sx of [-1, 1]) {
      for (let r = 0; r < rows; r++) {
        const step = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.55 * (r + 1), HALF_LEN * 2 + 6), standMat);
        const x = sx * (DOUBLES_HALF_W + 5.5 + r * 1.0);
        step.position.set(x, 0.275 * (r + 1), 0);
        step.receiveShadow = true;
        s.add(step);
        for (let i = 0; i < perRow; i++) {
          const z = -HALF_LEN - 2 + (i + 0.5) * ((HALF_LEN * 2 + 4) / perRow) + (Math.random() - 0.5) * 0.3;
          const y = 0.55 * (r + 1) + 0.4;
          if (Math.random() < 0.12) continue;
          m4.makeTranslation(x, y, z);
          inst.setMatrixAt(k, m4);
          inst.setColorAt(k, new THREE.Color(palette[(Math.random() * palette.length) | 0]));
          this.crowd.push({ x, y, z, ph: Math.random() * 6.28, k });
          k++;
        }
      }
    }
    inst.count = k;
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    s.add(inst);
    this.crowdMesh = inst;
    this.cheer = 0;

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

    const shTex = canvasTex(64, 64, (g) => {
      const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    });
    this.ballShadow = new THREE.Mesh(new THREE.PlaneGeometry(0.35, 0.35), new THREE.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false }));
    this.ballShadow.rotation.x = -Math.PI / 2;
    this.ballShadow.position.y = 0.01;
    s.add(this.ballShadow);

    // İz
    this.trailN = 18;
    this.trailPos = new Float32Array(this.trailN * 3);
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(this.trailPos, 3));
    const alphas = new Float32Array(this.trailN);
    for (let i = 0; i < this.trailN; i++) alphas[i] = 1 - i / this.trailN;
    tg.setAttribute('alpha', new THREE.BufferAttribute(alphas, 1));
    this.trail = new THREE.Line(tg, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { color: { value: new THREE.Color('#f7fee7') } },
      vertexShader: 'attribute float alpha; varying float vA; void main(){ vA = alpha; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
      fragmentShader: 'uniform vec3 color; varying float vA; void main(){ gl_FragColor = vec4(color, vA*0.7);}',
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
    });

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
      e.m.scale.setScalar(1 + k * e.grow);
      e.m.material.opacity = 1 - k;
      if (k >= 1) { this.scene.remove(e.m); e.m.geometry.dispose(); e.m.material.dispose(); return false; }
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
    const camZ = this.portrait ? HALF_LEN + 13 : HALF_LEN + 9.8;
    const camY = this.portrait ? 9.5 : 7.2;
    this.shake = Math.max(0, this.shake - dt * 0.6);
    const sx = (Math.random() - 0.5) * this.shake, sy = (Math.random() - 0.5) * this.shake;
    this.camera.position.set(this.camX + sx, camY + sy, camZ);
    this.camera.lookAt(this.camX * 0.6, 0.2, this.portrait ? -2 : -3.2);

    this.renderer.render(this.scene, this.camera);
  }
}
