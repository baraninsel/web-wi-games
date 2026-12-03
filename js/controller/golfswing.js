// Golf sallama analizi (Wii'deki gibi): TUT'a basılı tutarken yapılan sallama gerçek vuruştur,
// basmadan yapılan sallama deneme (prova) vuruşudur, sallama sırasında bırakmak vuruşu iptal eder.
//
// Telefonun elde nasıl tutulduğundan bağımsız çalışır:
//  - Adres (hazır duruş): telefon sabitken yön sıfırlanır, yerçekiminden "yukarı" (u) öğrenilir.
//  - Geri sallama: dönüş ekseni s (sallama düzleminin normali) ortalanır, açı θ = s etrafındaki dönüş.
//  - İniş: θ tekrar 0'a (adres açısına) döndüğü an = topa temas.
//      güç  = temas anındaki açısal hız / tam vuruş hızı
//      yüz  = adresten temasa kadar telefonun dikey eksen (u) etrafındaki net dönüşü (sallama hariç)
//             (+ = saat yönünün tersi = yüz sola kapanır)
//      yol  = iniş düzleminin geri sallama düzlemine göre dikey eksende dönüşü (+ = dışarıdan içe / sola)
import {
  MotionCal, DEG, dot, sub, scale, norm, unit, cross, clamp, qstep, qmul, qconj, qrot, twistAngle, removeTwist,
} from './motion.js';

const ID = [1, 0, 0, 0];

export class GolfSwing {
  constructor({ onMeter, onSwing, onPractice, onCancel } = {}) {
    this.onMeter = onMeter;
    this.onSwing = onSwing;
    this.onPractice = onPractice;
    this.onCancel = onCancel;
    this.cal = new MotionCal();
    this.sens = 0.5;
    this.putter = false;
    this.holding = false;
    this.enabled = false;
    this.count = 0;
    this._h = (e) => this._onMotion(e);
    this.reset();
  }

  setSensitivity(v) { this.sens = v; }
  setPutter(on) { this.putter = !!on; }
  enable() { if (!this.enabled) { window.addEventListener('devicemotion', this._h); this.enabled = true; } }
  disable() { window.removeEventListener('devicemotion', this._h); this.enabled = false; }

  reset() {
    this.st = 'idle';
    this.stillT = 0;
    this.q = ID;
    this.u = null;
    this.sAcc = [0, 0, 0];
    this.s = null;
    this.theta = 0;
    this.thMax = 0;
    this.spPeak = 0;
    this.prev = null;
    this.stT = 0;
    this.heldAtStart = false;
    this.released = false;
    this.lastMeter = 0;
    this.meterShown = false;
  }

  /** Çubuğu sıfırla (sallama yarıda kaldıysa / yeniden adres alındıysa) */
  _clearMeter() {
    if (!this.meterShown) return;
    this.meterShown = false;
    this.onMeter && this.onMeter({ a: 0, down: false, hold: false, done: true });
  }

  /** TUT alanı: basınca adres alınır (Wii'de A'ya basılı tutmak gibi) */
  hold(on) {
    this.holding = !!on;
    if (on) {
      // TUT'a basmak her zaman yeni adres demektir (Wii'de A'ya basmak gibi): elde kıpırdamadan
      // yanlışlıkla başlamış bir geri sallama varsa atılır, basılan an sıfır noktası olur.
      this._clearMeter();
      this.reset();
      this._address(this.lastA);
    } else if (this.st === 'back' || this.st === 'down') {
      if (this.heldAtStart) this.released = true;
    }
  }

  get wFull() { return this.putter ? 170 + (1 - this.sens) * 120 : 900 + (1 - this.sens) * 500; }
  get minBack() { return this.putter ? 4 : 22; }
  /** Çubuğun oynamaya başladığı geri sallama açısı (küçük el titremeleri gösterilmez) */
  get meterMin() { return this.putter ? 2 : 12; }
  /** Putter: %100 gücü veren geri çekme açısı (gerçek golfteki gibi mesafe geri çekmeyle ayarlanır) */
  get puttFull() { return 22 + (1 - this.sens) * 16; }
  /** Canlı çubuk için 0..1.15 oran */
  _frac(a) { return Math.max(0, a) / (this.putter ? this.puttFull : 200); }

  _address(a) {
    this.st = 'address';
    this.q = ID;
    this.u = a && norm(a) > 6 ? unit(a) : this.u;
    this.stT = 0;
    this.released = false;
  }

  _onMotion(e) {
    this.count++;
    const now = performance.now();
    const m = this.cal.feed(e, now, { learnSigma: this.st === 'idle' && !this.holding });
    if (!m) return;
    this.lastA = m.a;
    this.step(m);
  }

  step(m) {
    const { dt } = m;
    const wd = m.w; // °/s
    const w = scale(wd, DEG); // rad/s
    const wm = norm(wd);
    this.stT += dt;
    switch (this.st) {
      case 'idle':
      case 'follow': {
        if (this.st === 'follow' && this.stT < 0.45) return;
        this.stillT = wm < 45 ? this.stillT + dt : 0;
        if (this.stillT > 0.22 || this.holding) this._address(m.a);
        return;
      }
      case 'address': {
        const still = this.putter ? 10 : 45;
        const ang0 = 2 * Math.acos(clamp(this.q[0], -1, 1)) / DEG;
        this.stillT = wm < (this.putter ? 6 : 20) ? this.stillT + dt : 0; // gerçekten duruyor
        // yavaş başlayan geri sallamada açıyı silme: sadece adres açısına yakınken ya da telefon gerçekten durduysa tazele
        if (this.putter && wm < still && ang0 >= 1 && this.stillT <= 0.3) {
          // putter: jiroskop kaymasını ve el titremesini yavaşça sil (sıfır noktası kaymasın)
          const k = Math.exp(-dt / 0.5);
          const qq = [1 - k + this.q[0] * k, this.q[1] * k, this.q[2] * k, this.q[3] * k];
          const n = Math.hypot(...qq);
          this.q = qq.map((v) => v / n);
        }
        if (wm < still && (ang0 < (this.putter ? 1 : 4) || this.stillT > 0.3)) {
          // hâlâ hazırda: referansı tazele
          this.q = ID;
          if (m.a && norm(m.a) > 6) this.u = this.u ? unit(sub(scale(this.u, 0.8), scale(unit(m.a), -0.2))) : unit(m.a);
          this.stT = 0;
          return;
        }
        this.q = qstep(this.q, w, dt);
        // adresten küçük bir açı kadar dönünce geri sallama başlar
        const ang = 2 * Math.acos(clamp(this.q[0], -1, 1)) / DEG;
        if (ang < (this.putter ? 1.2 : 5)) return;
        if (wm < (this.putter ? 8 : 60) && ang < (this.putter ? 3 : 12)) return;
        this.st = 'back';
        this.stT = 0;
        this.s = unit([this.q[1], this.q[2], this.q[3]]);
        this.sAcc = scale(this.s, ang);
        this.theta = 0; this.thMax = 0; this.spPeak = 0;
        this.heldAtStart = this.holding;
        this.stillT = 0;
        this.released = false;
        this.prev = null;
        this.rec = [];
        this.rec.push({ w: wd, a: m.a, dt, back: true, th: 0, q: this.q });
        return;
      }
      case 'back': {
        this.q = qstep(this.q, w, dt);
        this.rec.push({ w: wd, a: m.a, dt, back: true, th: this.theta, q: this.q });
        // ekseni geri sallamanın ilk bölümünden ortala (θ < 110°)
        const wa = qrot(this.q, wd); // adres çerçevesinde
        if (this.thMax < 110 && dot(wa, this.s) > 0) {
          this.sAcc = [this.sAcc[0] + wa[0] * dt, this.sAcc[1] + wa[1] * dt, this.sAcc[2] + wa[2] * dt];
          this.s = unit(this.sAcc);
        }
        this.theta = twistAngle(this.q, this.s) / DEG;
        if (this.theta > this.thMax) this.thMax = this.theta;
        this._meter(m.t, false);
        const ws = dot(wd, this.s);
        if (this.thMax >= this.minBack && this.theta < this.thMax - (this.putter ? 1.2 : 6) && ws < -(this.putter ? 12 : 60)) {
          this.st = 'down';
          this.stT = 0;
          this.prev = this._snap(m);
          return;
        }
        this.stillT = wm < (this.putter ? 10 : 40) ? this.stillT + dt : 0;
        if (this.stT > 3.5 || this.stillT > (this.putter ? 0.8 : 1.0) || (this.thMax < this.minBack && (this.stT > 1.2 || this.stillT > 0.35)) || (this.theta < -this.minBack && this.thMax < this.minBack)) {
          // sallama değilmiş (elde kıpırdama): çubuğu sıfırla, basılıysa yeniden adres al
          this._clearMeter();
          this.reset();
          if (this.holding) this._address(m.a);
        }
        return;
      }
      case 'down': {
        this.q = qstep(this.q, w, dt);
        this.rec.push({ w: wd, a: m.a, dt, back: false, q: this.q, down: true });
        this.theta = twistAngle(this.q, this.s) / DEG;
        const cur = this._snap(m);
        this.spPeak = Math.max(this.spPeak, cur.sp);
        this._meter(m.t, true);
        const p = this.prev;
        if (p && p.th > 0 && cur.th <= 0) {
          const f = p.th / (p.th - cur.th);
          this._impact({
            sp: p.sp + (cur.sp - p.sp) * f,
            face: p.face + (cur.face - p.face) * f,
            wd: [p.wd[0] + (cur.wd[0] - p.wd[0]) * f, p.wd[1] + (cur.wd[1] - p.wd[1]) * f, p.wd[2] + (cur.wd[2] - p.wd[2]) * f],
          });
          return;
        }
        this.stillT = wm < (this.putter ? 10 : 40) ? this.stillT + dt : 0;
        // durdu ama adrese dönmedi (çok yavaş, kısa vuruş)
        if (this.stT > 1.4 || this.stillT > 0.5 || (this.spPeak > 30 && cur.sp < this.spPeak * 0.25 && cur.th < 30)) {
          // gerçek bir iniş hızı yoksa vuruş değil (titreme): iptal et, çubuğu sıfırla
          if (this.spPeak < (this.putter ? 15 : 150)) {
            this._clearMeter();
            this.reset();
            if (this.holding) this._address(m.a);
            return;
          }
          this._impact({ sp: this.spPeak * 0.8, face: cur.face, wd: cur.wd, weak: true });
          return;
        }
        this.prev = cur;
        return;
      }
    }
  }

  _snap(m) {
    // sallama bileşenini çıkar, kalan dönüşün dikey eksen etrafındaki kısmı = yüz açısı
    const r = removeTwist(this.q, this.s);
    const face = this.u ? twistAngle(r, this.u) / DEG : 0;
    return { th: this.theta, sp: -dot(m.w, this.s), face, wd: m.w };
  }

  _meter(t, down) {
    if (t - this.lastMeter < 40) return;
    // küçük açılar (el titremesi) çubuğu oynatmaz
    if (!down && this.thMax < this.meterMin) return;
    this.lastMeter = t;
    this.meterShown = true;
    this.onMeter && this.onMeter({ a: Math.max(0, Math.round(this.theta)), f: +this._frac(this.theta).toFixed(3), down, hold: this.holding && this.heldAtStart });
  }

  /**
   * Şaft ekseni (telefona göre): hızlı inişte merkezcil ivme ellere (şaft boyunca) bakar.
   * Bilek çevirmesi bu eksen etrafındadır; sallama eksenini bulurken bu bileşen çıkarılır.
   */
  _refine() {
    const R = this.rec || [];
    let acc = [0, 0, 0], k = 0;
    for (const r of R) {
      if (!r.a || !r.q || norm(r.w) < 250) continue;
      // yerçekimini çıkar (adres 'yukarı' yönü telefonun şimdiki çerçevesine döndürülür)
      const gb = this.u ? qrot(qconj(r.q), scale(this.u, 9.81)) : [0, 0, 0];
      const lin = sub(r.a, gb);
      if (norm(lin) < 10) continue;
      const v = unit(lin);
      acc = [acc[0] + v[0], acc[1] + v[1], acc[2] + v[2]]; k++;
    }
    const shaft = k >= 2 && norm(acc) / k > 0.8 ? unit(acc) : null;
    const strip = (v) => (shaft ? sub(v, scale(shaft, dot(v, shaft))) : v);
    // gövde çerçevesindeki ω'yu şaft bileşeninden arındırıp adres çerçevesine taşı
    const toAddr = (r) => qrot(r.q, strip(r.w));
    let sb = [0, 0, 0];
    for (const r of R) {
      if (!r.back || (r.th != null && r.th > 120)) continue;
      const v = toAddr(r);
      if (dot(v, this.s) <= 0) continue;
      sb = [sb[0] + v[0] * r.dt, sb[1] + v[1] * r.dt, sb[2] + v[2] * r.dt];
    }
    return { shaft, s: norm(sb) > 1 ? unit(sb) : this.s, strip };
  }

  _impact({ sp, face, wd, weak }) {
    let power = clamp(sp / this.wFull, 0, 1.15);
    if (this.putter) {
      // putter: güç = geri çekme miktarı (çubukta görünen), tempo küçük düzeltme yapar:
      // doğal tempoda iniş tepe hızı ≈ 4.5 × geri çekme açısı (°/s). Hızlı vurmak biraz fazla, frenlemek biraz az gönderir.
      const back = Math.max(this.thMax, 0.5);
      const tempo = clamp(sp / (4.5 * back), 0.7, 1.4) ** 0.25;
      power = clamp((back / this.puttFull) * tempo, 0, 1.15);
    }
    const ref = this._refine();
    if (ref.shaft) {
      // rafine eksenle yüz açısını yeniden hesapla (temas anına en yakın iki örnek arasında)
      const qs = (this.rec || []).filter((r) => r.down);
      const facesAt = (q) => (this.u ? twistAngle(removeTwist(q, ref.s), this.u) / DEG : 0);
      let bestI = -1, bestTh = Infinity;
      for (let i = 0; i < qs.length; i++) { const th = Math.abs(twistAngle(qs[i].q, ref.s)); if (th < bestTh) { bestTh = th; bestI = i; } }
      if (bestI >= 0) {
        const a = qs[Math.max(0, bestI - 1)], b = qs[bestI], c = qs[Math.min(qs.length - 1, bestI + 1)];
        const tb = twistAngle(b.q, ref.s);
        const other = tb > 0 ? c : a;
        const to = twistAngle(other.q, ref.s);
        const f = Math.abs(tb - to) > 1e-6 ? clamp(tb / (tb - to), 0, 1) : 0;
        face = facesAt(b.q) + (facesAt(other.q) - facesAt(b.q)) * f;
      }
      this.s = ref.s;
      wd = ref.strip(wd);
    }
    const qImp = this.q;
    // yol: iniş düzlemi (temas anı) ile geri sallama düzleminin yatay yönleri arasındaki açı
    let path = 0;
    if (this.u && norm(wd) > 30) {
      const sd = qrot(qImp, scale(unit(wd), -1));
      const hz = (v) => sub(v, scale(this.u, dot(v, this.u)));
      const hb = hz(this.s), hd = hz(sd);
      if (norm(hb) > 0.25 && norm(hd) > 0.25) {
        path = Math.atan2(dot(cross(hb, hd), this.u), dot(hb, hd)) / DEG;
        path = clamp(path, -25, 25);
      }
    }
    const res = {
      power: +power.toFixed(3), face: +clamp(face, -45, 45).toFixed(1), path: +path.toFixed(1),
      speed: Math.round(sp), back: Math.round(this.thMax), weak: !!weak,
    };
    const real = this.heldAtStart && this.holding && !this.released;
    const cancelled = this.heldAtStart && (!this.holding || this.released);
    this.st = 'follow';
    this.stT = 0;
    this.stillT = 0;
    this.meterShown = false;
    this.onMeter && this.onMeter({ a: 0, down: true, hold: false, done: true });
    if (real) this.onSwing && this.onSwing(res);
    else if (cancelled) this.onCancel && this.onCancel(res);
    else if (!weak && this.thMax >= (this.putter ? 4 : 40)) this.onPractice && this.onPractice(res); // yarım kalan kıpırdama deneme sayılmaz
  }

  /** Sensörsüz test vuruşu */
  fake(power = 0.8, face = 0, path = 0) { this.onSwing && this.onSwing({ power, face, path, speed: 0, back: 0, fake: true }); }
}

export { qmul, qconj, cross };
