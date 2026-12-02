// Telefonun jiroskop + ivmeölçer verisinden raket vuruşu algılama.
// Ham veri ağdan akıtılmaz: vuruş telefonda algılanır, tek küçük mesaj gönderilir
// (en düşük gecikme). Telefonun nasıl tutulduğundan bağımsız çalışır.

export async function requestMotionPermission() {
  const DME = window.DeviceMotionEvent;
  if (DME && typeof DME.requestPermission === 'function') {
    try {
      const r = await DME.requestPermission();
      return r === 'granted';
    } catch (e) {
      return false;
    }
  }
  return 'DeviceMotionEvent' in window;
}

export class SwingDetector {
  constructor({ onSwing, onLevel } = {}) {
    this.onSwing = onSwing;
    this.onLevel = onLevel;
    this.threshold = 280;      // deg/s — vuruş başlangıcı
    this.fullPower = 1500;     // deg/s — tam güç
    this.cooldown = 380;       // ms
    this.state = 'idle';
    this.cooldownUntil = 0;
    this.peak = 0;
    this.start = 0;
    this.vertVel = 0;
    this.up = [0, 1, 0];
    this.lastT = 0;
    this.hasGyro = null;
    this.samples = 0;
    this._h = (e) => this._onMotion(e);
  }

  setSensitivity(v) {
    // v: 0 (sert vuruş gerekir) .. 1 (çok hassas)
    this.threshold = 420 - v * 260;
  }

  enable() { window.addEventListener('devicemotion', this._h); }
  disable() { window.removeEventListener('devicemotion', this._h); }

  _onMotion(e) {
    const now = performance.now();
    const dt = this.lastT ? Math.min(0.05, (now - this.lastT) / 1000) : 0.016;
    this.lastT = now;
    this.samples++;

    const rr = e.rotationRate;
    const a = e.acceleration;
    const ag = e.accelerationIncludingGravity;
    const hasRR = rr && (rr.alpha != null || rr.beta != null);
    if (this.hasGyro == null && this.samples > 5) this.hasGyro = !!hasRR;

    // Yukarı yönü (yerçekimine zıt) — vuruş dışında yavaşça güncelle
    if (ag && a && ag.x != null && a.x != null) {
      const gx = ag.x - a.x, gy = ag.y - a.y, gz = ag.z - a.z;
      const n = Math.hypot(gx, gy, gz);
      if (n > 5 && this.state === 'idle') {
        const k = 0.15;
        this.up[0] += (gx / n - this.up[0]) * k;
        this.up[1] += (gy / n - this.up[1]) * k;
        this.up[2] += (gz / n - this.up[2]) * k;
        const m = Math.hypot(...this.up) || 1;
        this.up = this.up.map((v) => v / m);
      }
    }

    let mag;
    if (hasRR) {
      mag = Math.hypot(rr.alpha || 0, rr.beta || 0, rr.gamma || 0);
    } else if (a && a.x != null) {
      // Jiroskop yoksa: doğrusal ivmeden kaba tahmin (m/s² -> deg/s ölçeğine)
      mag = Math.hypot(a.x, a.y, a.z) * 55;
    } else {
      return;
    }

    if (this.onLevel) this.onLevel(Math.min(1, mag / this.fullPower));

    const vertAcc = a && a.x != null ? a.x * this.up[0] + a.y * this.up[1] + a.z * this.up[2] : 0;

    if (this.state === 'idle') {
      if (mag > this.threshold && now > this.cooldownUntil) {
        this.state = 'active';
        this.start = now;
        this.peak = mag;
        this.vertVel = vertAcc * dt;
      }
    } else {
      this.vertVel += vertAcc * dt;
      if (mag > this.peak) this.peak = mag;
      const dur = now - this.start;
      // Tepe noktası geçildi (gerçek vuruşta temas anına denk gelir) veya çok uzadı
      if (mag < this.peak * 0.72 || dur > 260) {
        this._emit(now);
      }
    }
  }

  _emit(now) {
    this.state = 'idle';
    this.cooldownUntil = now + this.cooldown;
    const p = Math.max(0, Math.min(1, (this.peak - this.threshold) / (this.fullPower - this.threshold)));
    const power = Math.sqrt(p) * 0.85 + 0.15;
    let spin = 'flat';
    if (this.vertVel > 0.45) spin = 'top';
    else if (this.vertVel < -0.45) spin = 'slice';
    this.onSwing && this.onSwing({ power, spin, peak: Math.round(this.peak) });
  }

  // Sensörsüz test için
  fake(power = 0.7, spin = 'flat') {
    this.onSwing && this.onSwing({ power, spin, peak: 0, fake: true });
  }
}
