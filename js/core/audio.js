// Prosedürel sesler (harici dosya yok). İlk kullanıcı dokunuşunda unlock() çağırın.
let ctx = null;
let master = null;
let noiseBuf = null;
let rumbleNode = null;

export function unlockAudio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.9;
    master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') ctx.resume();
  // iOS: sessiz bir buffer çalarak kilidi aç
  const b = ctx.createBufferSource();
  b.buffer = ctx.createBuffer(1, 1, 22050);
  b.connect(master);
  b.start(0);
}

function ok() { return ctx && ctx.state === 'running'; }

function noise(dur, { type = 'bandpass', freq = 1000, q = 1, gain = 0.5, attack = 0.002, at = 0 } = {}) {
  const t = ctx.currentTime + at;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f); f.connect(g); g.connect(master);
  src.start(t, Math.random()); src.stop(t + dur + 0.05);
  return { f, g, t };
}

function tone(freq, dur, { type = 'sine', gain = 0.4, endFreq = null, at = 0 } = {}) {
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master);
  o.start(t); o.stop(t + dur + 0.05);
}

export const sfx = {
  hit(power = 0.6) {
    if (!ok()) return;
    tone(520 + power * 260, 0.09, { type: 'triangle', gain: 0.35 + power * 0.3, endFreq: 260 });
    noise(0.07, { freq: 2400, q: 0.8, gain: 0.35 + power * 0.35 });
  },
  bounce(v = 0.5) {
    if (!ok()) return;
    tone(180, 0.07, { gain: 0.15 + v * 0.2, endFreq: 90 });
    noise(0.04, { freq: 900, q: 1.2, gain: 0.08 + v * 0.1 });
  },
  net() {
    if (!ok()) return;
    noise(0.18, { type: 'lowpass', freq: 500, gain: 0.5 });
    tone(110, 0.15, { gain: 0.25, endFreq: 70 });
  },
  whoosh() {
    if (!ok()) return;
    const n = noise(0.22, { freq: 600, q: 0.7, gain: 0.25, attack: 0.08 });
    n.f.frequency.exponentialRampToValueAtTime(2500, n.t + 0.2);
  },
  cheer(intensity = 1) {
    if (!ok()) return;
    const dur = 1.4 + intensity;
    const n = noise(dur, { freq: 1300, q: 0.4, gain: 0.18 * intensity, attack: 0.25 });
    // alkış hissi için kısa çıtırtılar
    for (let i = 0; i < 26 * intensity; i++) {
      noise(0.03, { freq: 1500 + Math.random() * 2500, q: 2, gain: 0.05 + Math.random() * 0.05, at: Math.random() * dur * 0.8 });
    }
    return n;
  },
  groan() {
    if (!ok()) return;
    noise(0.9, { type: 'lowpass', freq: 420, gain: 0.2, attack: 0.15 });
  },
  whistle() {
    if (!ok()) return;
    tone(2100, 0.25, { type: 'sine', gain: 0.2 });
  },
  blip(up = true) {
    if (!ok()) return;
    tone(up ? 660 : 440, 0.08, { type: 'square', gain: 0.08, endFreq: up ? 990 : 330 });
  },
  /** Bowling: topun pistte yuvarlanma uğultusu (0 = sessiz). Sürekli çağrılabilir. */
  rumble(level = 0) {
    if (!ok()) return;
    if (!rumbleNode) {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf; src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 160; f.Q.value = 2;
      const g = ctx.createGain(); g.gain.value = 0;
      src.connect(f); f.connect(g); g.connect(master);
      src.start();
      rumbleNode = { g, f };
    }
    rumbleNode.g.gain.setTargetAtTime(Math.min(0.9, level), ctx.currentTime, 0.05);
    rumbleNode.f.frequency.setTargetAtTime(110 + level * 120, ctx.currentTime, 0.1);
  },
  /** Lobut çarpışması: tahta "tok" sesi + çatırtı */
  pin(v = 0.5) {
    if (!ok()) return;
    const f = 600 + Math.random() * 500;
    tone(f, 0.08 + v * 0.05, { type: 'triangle', gain: 0.06 + v * 0.22, endFreq: f * 0.7 });
    noise(0.05 + v * 0.06, { freq: 1800 + Math.random() * 1600, q: 1.5, gain: 0.05 + v * 0.25 });
  },
  crash(v = 1) {
    if (!ok()) return;
    noise(0.5 + v * 0.4, { type: 'bandpass', freq: 1400, q: 0.6, gain: 0.35 * v, attack: 0.005 });
    for (let i = 0; i < 10 * v; i++) {
      const at = Math.random() * 0.45;
      const f = 500 + Math.random() * 700;
      tone(f, 0.1, { type: 'triangle', gain: 0.08 + Math.random() * 0.12, endFreq: f * 0.7, at });
    }
  },
  thud() {
    if (!ok()) return;
    tone(90, 0.18, { gain: 0.5, endFreq: 50 });
    noise(0.08, { type: 'lowpass', freq: 400, gain: 0.3 });
  },
  /** Golf: sopanın topa vuruşu. kind: 'wood' | 'iron' | 'putt' */
  club(kind = 'iron', v = 0.8) {
    if (!ok()) return;
    if (kind === 'putt') {
      tone(1050, 0.06, { type: 'sine', gain: 0.12 + v * 0.25, endFreq: 800 });
      noise(0.03, { type: 'lowpass', freq: 1800, gain: 0.06 + v * 0.12 });
      return;
    }
    if (kind === 'wood') {
      tone(2300, 0.12, { type: 'triangle', gain: 0.18 + v * 0.22, endFreq: 1500 });
      tone(3600, 0.05, { type: 'sine', gain: 0.08 + v * 0.1 });
      noise(0.08, { freq: 3200, q: 0.9, gain: 0.25 + v * 0.35 });
      return;
    }
    noise(0.05, { freq: 2800, q: 1.4, gain: 0.3 + v * 0.35 });
    tone(1600, 0.05, { type: 'triangle', gain: 0.12 + v * 0.15, endFreq: 1100 });
    noise(0.12, { type: 'lowpass', freq: 700, gain: 0.08 + v * 0.1, at: 0.01 });
  },
  /** Sopanın havayı yarma sesi (prova vuruşu) */
  swish(v = 0.6) {
    if (!ok()) return;
    const n = noise(0.28, { freq: 500, q: 0.9, gain: 0.08 + v * 0.22, attack: 0.1 });
    n.f.frequency.exponentialRampToValueAtTime(1800 + v * 1500, n.t + 0.25);
  },
  land(v = 0.5, soft = false) {
    if (!ok()) return;
    tone(soft ? 140 : 200, 0.08, { gain: 0.05 + v * 0.15, endFreq: 80 });
    noise(0.05, { type: 'lowpass', freq: soft ? 500 : 1000, gain: 0.03 + v * 0.1 });
  },
  sand() {
    if (!ok()) return;
    noise(0.25, { type: 'bandpass', freq: 2200, q: 0.5, gain: 0.2, attack: 0.01 });
  },
  leaves() {
    if (!ok()) return;
    noise(0.4, { type: 'bandpass', freq: 3500, q: 0.4, gain: 0.15, attack: 0.03 });
  },
  splash() {
    if (!ok()) return;
    noise(0.6, { type: 'lowpass', freq: 900, gain: 0.45, attack: 0.01 });
    noise(0.3, { type: 'bandpass', freq: 2600, q: 0.6, gain: 0.2, at: 0.03 });
  },
  /** Top deliğe düştü: çıngırtı */
  cup() {
    if (!ok()) return;
    [0, 0.07, 0.13, 0.18].forEach((at, i) => tone(1400 - i * 180, 0.06, { type: 'triangle', gain: 0.22 - i * 0.03, endFreq: 900, at }));
    tone(220, 0.15, { gain: 0.25, endFreq: 120, at: 0.2 });
  },
  lip() {
    if (!ok()) return;
    tone(1200, 0.05, { type: 'triangle', gain: 0.15, endFreq: 900 });
  },
  tree() {
    if (!ok()) return;
    tone(320, 0.08, { type: 'triangle', gain: 0.25, endFreq: 180 });
    noise(0.06, { type: 'lowpass', freq: 900, gain: 0.2 });
  },
  fanfare() {
    if (!ok()) return;
    [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.35, { type: 'triangle', gain: 0.2, at: i * 0.12 }));
  },
};
