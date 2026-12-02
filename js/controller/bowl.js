// Bowling atışı: ekrandaki TUT alanına basılı tutarken kol sallanır, bırakınca atış yapılır.
// Telefonun nasıl tutulduğundan bağımsız olsun diye eksenler hareketin kendisinden bulunur:
//   s = kolun sallanma ekseni (en güçlü dönüş),  r = omuza doğru,  l = r × s (ileri).
//   r: sallamanın alt noktasında hem merkezcil ivme hem yerçekimi tepkisi omuza (yukarı) bakar,
//   bu yüzden accelerationIncludingGravity'nin s'ye dik bileşeni r'yi verir.
//   Bazı tarayıcılar (eski iOS) ivmeyi ters işaretle verir: telefon dik tutulup ekrana bakılırken
//   ölçülen yerçekimi yönünden bu işaret (sigma) kendiliğinden öğrenilir.
//   ω·s -> topun hızı,  ω·r (bilek çevirme) + ω·l (kolu sola/sağa çekme) -> falso.
//
// Tarayıcılar jiroskop eksenlerini farklı sırayla/işaretle verebiliyor. Bu yüzden telefon her
// hareket ettiğinde yerçekimi vektörünün dönüşü (dg/dt = −ω × g) ile 48 olası eksen eşlemesi
// karşılaştırılır ve veriye en iyi uyan seçilir (telefona kaydedilir).

const PERMS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
const MAPS = [];
for (const p of PERMS) for (const a of [1, -1]) for (const b of [1, -1]) for (const c of [1, -1]) MAPS.push({ p, s: [a, b, c] });
const mapW = (m, w) => [m.s[0] * w[m.p[0]], m.s[1] * w[m.p[1]], m.s[2] * w[m.p[2]]];
const store = {
  get(k, d) { try { const v = localStorage.getItem('salla.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('salla.' + k, JSON.stringify(v)); } catch (e) { /* yok say */ } },
};

const DEG = Math.PI / 180;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const norm = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => { const n = norm(a) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class BowlSwing {
  constructor({ onArm, onThrow, onFail } = {}) {
    this.onArm = onArm;
    this.onThrow = onThrow;
    this.onFail = onFail;
    this.sens = 0.5;
    this.samples = [];
    this.holding = false;
    this.releaseAt = 0;
    this.lastT = 0;
    this.arm = 0;
    this.axis = null;
    this.lastArmSent = 0;
    this._h = (e) => this._onMotion(e);
    this.enabled = false;
    this.count = 0;
    this.sigma = store.get('sigma', 1); // spesifikasyona göre; ekrana bakarken doğrulanır
    this.upEma = 0;
    this.calibrated = false;
    this.flip = store.get('spinFlip', false);
    // jiroskop eksen eşlemesi (0 = spesifikasyon)
    this.mapIdx = store.get('gmap', 0);
    this.mapErr = new Float64Array(MAPS.length);
    this.mapN = 0;
    this.prevCal = null;
  }

  setSensitivity(v) { this.sens = v; }
  setFlip(on) { this.flip = !!on; store.set('spinFlip', this.flip); }

  /** Yerçekimi dönüşünden jiroskop eşlemesini öğren. g: yerçekimi (işaret önemsiz), w: ham ω. */
  _calibrate(t, wRaw, g) {
    const prev = this.prevCal;
    this.prevCal = { t, w: wRaw, g };
    if (!prev || !g || !prev.g) return;
    const dt = (t - prev.t) / 1000;
    if (dt <= 0.004 || dt > 0.06) return;
    const wm = [(wRaw[0] + prev.w[0]) / 2 * DEG, (wRaw[1] + prev.w[1]) / 2 * DEG, (wRaw[2] + prev.w[2]) / 2 * DEG];
    if (norm(wm) < 25 * DEG || norm(wm) > 1500 * DEG) return;
    const gm = scale([g[0] + prev.g[0], g[1] + prev.g[1], g[2] + prev.g[2]], 0.5);
    const act = scale(sub(g, prev.g), 1 / dt);
    const an = dot(act, act);
    if (an < 1) return;
    for (let i = 0; i < MAPS.length; i++) {
      const pred = scale(cross(mapW(MAPS[i], wm), gm), -1);
      const d = sub(act, pred);
      this.mapErr[i] = this.mapErr[i] * 0.995 + dot(d, d) / (an + dot(pred, pred));
    }
    this.mapN++;
    if (this.mapN % 20 === 0 && this.mapN >= 40) {
      let best = 0, second = -1;
      for (let i = 1; i < MAPS.length; i++) if (this.mapErr[i] < this.mapErr[best]) best = i;
      for (let i = 0; i < MAPS.length; i++) if (i !== best && (second < 0 || this.mapErr[i] < this.mapErr[second])) second = i;
      if (best !== this.mapIdx && this.mapErr[best] < 0.4 * this.mapErr[second]) {
        this.mapIdx = best;
        store.set('gmap', best);
      }
    }
  }
  enable() { if (!this.enabled) { window.addEventListener('devicemotion', this._h); this.enabled = true; } }
  disable() { window.removeEventListener('devicemotion', this._h); this.enabled = false; }

  start() {
    this.samples = [];
    this.holding = true;
    this.arm = 0;
    this.axis = null;
    this.releaseAt = 0;
  }

  /** Parmak kalktı: biraz daha veri topla (temas anının hemen sonrası), sonra analiz et. */
  release() {
    if (!this.holding) return;
    this.holding = false;
    this.releaseAt = performance.now();
    setTimeout(() => this._analyze(), 70);
  }

  abort() { this.holding = false; this.releaseAt = 0; }

  _onMotion(e) {
    this.count++;
    const now = performance.now();
    const dt = this.lastT ? Math.min(0.05, (now - this.lastT) / 1000) : 0.016;
    this.lastT = now;
    const ag = e.accelerationIncludingGravity;
    const la = e.acceleration;
    const n = ag && ag.y != null ? Math.hypot(ag.x, ag.y, ag.z) : 0;
    if (!this.holding && n > 8.3 && n < 11.3) {
      // Ekrana bakarken telefon dik ya da yukarı bakar: yerçekimi tepkisi +y/+z yönünde olmalı.
      const up = (ag.y * 0.6 + ag.z * 0.8) / n;
      this.upEma = this.upEma * 0.97 + up * 0.03;
      if (Math.abs(this.upEma) > 0.55) {
        const sg = this.upEma > 0 ? 1 : -1;
        if (sg !== this.sigma) store.set('sigma', sg);
        this.sigma = sg; this.calibrated = true;
      }
    }
    const rr = e.rotationRate;
    if (!rr) return;
    // ham ω (derece/sn), spesifikasyon sırasıyla: x=beta, y=gamma, z=alpha
    const wRaw = [rr.beta || 0, rr.gamma || 0, rr.alpha || 0];
    // eksen eşlemesi kalibrasyonu: yerçekimi = ivme(yerçekimli) − doğrusal ivme
    let g = null;
    if (n) {
      if (la && la.x != null) g = [ag.x - la.x, ag.y - la.y, ag.z - la.z];
      else if (n > 8.6 && n < 11) g = [ag.x, ag.y, ag.z];
    }
    this._calibrate(now, wRaw, g);
    if (!this.holding && !(this.releaseAt && now - this.releaseAt < 120)) return;
    const w = mapW(MAPS[this.mapIdx], wRaw);
    const a = n ? [ag.x * this.sigma, ag.y * this.sigma, ag.z * this.sigma] : null;
    this.samples.push({ t: now, w, wRaw, a, dt });
    if (this.samples.length > 600) this.samples.shift();

    // Ekrandaki karakterin kolu için kaba açı (sadece görüntü)
    const m = norm(w);
    if (m > 60) {
      const u = scale(w, 1 / m);
      if (!this.axis) this.axis = u;
      else {
        const sgn = dot(u, this.axis) >= 0 ? 1 : -1;
        this.axis = unit([this.axis[0] * 0.9 + sgn * u[0] * 0.1, this.axis[1] * 0.9 + sgn * u[1] * 0.1, this.axis[2] * 0.9 + sgn * u[2] * 0.1]);
      }
    }
    if (this.axis && this.holding) {
      this.arm = clamp(this.arm + dot(w, this.axis) * dt, -110, 130);
      if (now - this.lastArmSent > 40) { this.lastArmSent = now; this.onArm && this.onArm(Math.round(this.arm)); }
    }
  }

  _analyze() {
    const S = this.samples;
    const tr = this.releaseAt;
    if (S.length < 6) return this.onFail && this.onFail('nodata');
    // atış sırasında eşleme güncellenmiş olabilir: hepsini güncel eşlemeyle yeniden hesapla
    for (const s of S) s.w = mapW(MAPS[this.mapIdx], s.wRaw);
    const win = (a, b) => S.filter((s) => s.t >= tr + a && s.t <= tr + b);

    // 1) Bırakma anına yakın en güçlü dönüş = ileri sallama
    const near = win(-260, 60);
    if (!near.length) return this.onFail && this.onFail('nodata');
    let pk = near[0];
    for (const s of near) if (norm(s.w) > norm(pk.w)) pk = s;
    const peak = norm(pk.w);
    const minSwing = 150 - this.sens * 70;
    if (peak < minSwing) return this.onFail && this.onFail('slow');
    // Sallama ekseni: ileri sallamanın ilk bölümünün ortalaması (bırakma anındaki bilek çevirmesi
    // ekseni bozmasın diye son ~150 ms dışarıda bırakılır).
    // İleri sallamanın başlangıcı: geri sallamadan ileriye dönüş anı (yoksa ~460 ms önce).
    let zc = tr - 460;
    for (let i = S.indexOf(pk); i > 0; i--) {
      if (dot(S[i].w, pk.w) > 0 && dot(S[i - 1].w, pk.w) <= 0) { zc = S[i].t; break; }
    }
    const fwd = S.filter((s) => s.t >= zc && s.t <= zc + 0.45 * (tr - zc) && norm(s.w) > 60 && dot(s.w, pk.w) > 0);
    const avg = (arr) => { let a = [0, 0, 0]; for (const s of arr) a = [a[0] + s.w[0], a[1] + s.w[1], a[2] + s.w[2]]; return a; };
    let sAx = norm(avg(fwd)) > 150 ? unit(avg(fwd)) : unit(pk.w);
    // ikinci geçiş: eksenden 30°'den fazla sapan örnekleri (bilek çevirme başlamış) at
    const fwd2 = fwd.filter((s) => dot(unit(s.w), sAx) > 0.87);
    if (norm(avg(fwd2)) > 150) sAx = unit(avg(fwd2));

    // 2) Geri sallarken mi bırakıldı? İlk büyük hareket (geri sallama) aynı yöndeyse evet.
    const first = S.find((s) => s.t < pk.t - 120 && Math.abs(dot(s.w, sAx)) > 120);
    if (first && dot(first.w, sAx) > 0) {
      const hadReverse = S.some((s) => s.t < pk.t && dot(s.w, sAx) < -120);
      if (hadReverse) return this.onFail && this.onFail('backswing');
    }

    // 3) Sallamanın en hızlı anı = kolun en alt noktası. Burada merkezcil ivme ve yerçekimi
    //    tepkisi ikisi de omuza (yukarı) bakar: r bu ivmenin s'ye dik bileşeni.
    let bottom = near[0];
    for (const s of win(-320, 60)) if (dot(s.w, sAx) > dot(bottom.w, sAx)) bottom = s;
    let r = null;
    const accS = win(bottom.t - tr - 35, bottom.t - tr + 35).filter((s) => s.a);
    if (accS.length) {
      let acc = [0, 0, 0];
      for (const s of accS) acc = [acc[0] + s.a[0], acc[1] + s.a[1], acc[2] + s.a[2]];
      acc = scale(acc, 1 / accS.length);
      const perp = sub(acc, scale(sAx, dot(acc, sAx)));
      if (norm(perp) > 4) r = unit(perp);
    }
    if (!r) {
      const y = [0, -1, 0];
      r = unit(sub(y, scale(sAx, dot(y, sAx))));
    }
    sAx = unit(sub(sAx, scale(r, dot(sAx, r))));
    const l = cross(r, sAx);

    // 4) Bilek çevrildikçe telefon r ekseni etrafında döner; sabit s ve l eksenleri telefona göre
    //    ters yönde döner. Dönüş açısını (φ) biriktirip eksenleri her örnekte düzeltiriz.
    const t0 = zc + 0.45 * (tr - zc);
    let phi = 0;
    const frames = new Map();
    for (const s of S) {
      if (s.t > t0) phi += dot(s.w, r) * DEG * s.dt;
      const c = Math.cos(phi), sn = Math.sin(phi);
      frames.set(s, {
        s: [sAx[0] * c - l[0] * sn, sAx[1] * c - l[1] * sn, sAx[2] * c - l[2] * sn],
        l: [l[0] * c + sAx[0] * sn, l[1] * c + sAx[1] * sn, l[2] * c + sAx[2] * sn],
      });
    }
    let ws = 0, wr = 0, wl = 0, n = 0;
    for (const s of win(-320, 60)) ws = Math.max(ws, dot(s.w, frames.get(s).s));
    for (const s of win(-140, 50)) { wr += dot(s.w, r); wl += dot(s.w, frames.get(s).l); n++; }
    wr /= n || 1; wl /= n || 1;

    // Güç: 160..760 derece/sn arası (hassasiyetle kayar)
    const lo = 170 - this.sens * 70, hi = 760 - this.sens * 200;
    const power = clamp((ws - lo) / (hi - lo), 0, 1);
    // Falso iki kaynaktan gelir (ikisi de + = sola kıvrılır):
    //  1) bilek çevirme (saat yönünün tersine = sola)
    const dead = 55;
    const tw = Math.abs(wr) < dead ? 0 : (Math.abs(wr) - dead) * Math.sign(wr);
    const spinWrist = tw / (420 - this.sens * 120);
    //  2) kolu bırakırken sola/sağa çekmek (elin yana hızı / ileri hızı)
    const lat = wl / Math.max(ws, 1); // + = el sola gidiyor
    const spinPull = Math.abs(lat) < 0.06 ? 0 : (Math.abs(lat) - 0.06) * Math.sign(lat) * (2.6 + this.sens);
    let spin = clamp(spinWrist + spinPull, -1, 1);
    if (this.flip) spin = -spin;
    // Yön: çekişin küçük bir kısmı topu da o yöne saptırır
    let dir = Math.atan(-lat) / DEG * 0.08;
    dir = Math.abs(dir) < 0.4 ? 0 : dir - Math.sign(dir) * 0.4;
    dir = clamp(dir, -1.5, 1.5);

    this.onThrow && this.onThrow({
      power: +power.toFixed(3), spin: +spin.toFixed(3), dir: +dir.toFixed(2),
      parts: { wrist: +clamp(spinWrist, -1, 1).toFixed(2), pull: +clamp(spinPull, -1, 1).toFixed(2) },
      raw: { ws: Math.round(ws), wr: Math.round(wr), wl: Math.round(wl), acc: !!accS.length, sg: this.sigma, cal: this.calibrated, map: this.mapIdx },
    });
  }

  /** Sensörsüz test atışı */
  fake(power = 0.6, spin = 0.4, dir = 0) { this.onThrow && this.onThrow({ power, spin, dir, fake: true }); }
}
