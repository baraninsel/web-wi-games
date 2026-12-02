// Bowling skoru: strike (X) sonraki 2 atışı, spare (/) sonraki 1 atışı bonus alır.
// Son frame'de strike/spare yapan ekstra atış hakkı kazanır.

export class BowlingCard {
  constructor(frames = 10) {
    this.frames = frames;
    this.rolls = []; // her frame: [r1, r2, (r3)]
    for (let i = 0; i < frames; i++) this.rolls.push([]);
  }

  /** Aktif frame indeksi (bitti ise frames). */
  get frame() {
    for (let i = 0; i < this.frames; i++) if (!this.frameDone(i)) return i;
    return this.frames;
  }

  get done() { return this.frame >= this.frames; }

  isLast(i) { return i === this.frames - 1; }

  frameDone(i) {
    const r = this.rolls[i];
    if (!this.isLast(i)) return r[0] === 10 || r.length >= 2;
    if (r.length < 2) return false;
    if (r[0] === 10 || r[0] + r[1] === 10) return r.length >= 3;
    return true;
  }

  /** Bu atışta lobutlar yeniden dizilecek mi (tam set mi)? */
  freshRack() {
    const i = this.frame;
    const r = this.rolls[i] || [];
    if (r.length === 0) return true;
    if (!this.isLast(i)) return false;
    if (r.length === 1) return r[0] === 10;
    // 3. atış: önceki strike ya da spare ile bitmişse yeni set
    return r[1] === 10 && r[0] === 10 ? true : r[0] === 10 ? r[1] === 10 : r[0] + r[1] === 10;
  }

  /** Bu frame içindeki atış numarası (0,1,2). */
  get rollIndex() { const i = this.frame; return i < this.frames ? this.rolls[i].length : 0; }

  add(pins) {
    const i = this.frame;
    if (i >= this.frames) return;
    this.rolls[i].push(pins);
  }

  /** Frame başına kümülatif skor (hesaplanamayanlar null). */
  totals() {
    const flat = [];
    const startIdx = [];
    this.rolls.forEach((r) => { startIdx.push(flat.length); flat.push(...r); });
    const out = [];
    let sum = 0;
    for (let i = 0; i < this.frames; i++) {
      const r = this.rolls[i];
      const s = startIdx[i];
      let v = null;
      if (this.isLast(i)) {
        if (this.frameDone(i)) v = r.reduce((a, b) => a + b, 0);
      } else if (r[0] === 10) {
        if (flat.length >= s + 3) v = 10 + flat[s + 1] + flat[s + 2];
      } else if (r.length === 2 && r[0] + r[1] === 10) {
        if (flat.length >= s + 3) v = 10 + flat[s + 2];
      } else if (r.length === 2) {
        v = r[0] + r[1];
      }
      if (v == null) { out.push(null); for (let j = i + 1; j < this.frames; j++) out.push(null); break; }
      sum += v;
      out.push(sum);
    }
    return out;
  }

  /** Şu ana kadar kesinleşmiş toplam + bonusu bekleyenlerin ham değeri. */
  get score() {
    const t = this.totals();
    let last = 0;
    for (const v of t) if (v != null) last = v;
    return last;
  }

  /** Ekranda gösterilecek işaretler: frame başına ['X','/','-','7', ...] */
  marks() {
    return this.rolls.map((r, i) => {
      const m = [];
      for (let k = 0; k < r.length; k++) {
        const v = r[k];
        const prev = k > 0 ? r[k - 1] : null;
        const prevMark = m[k - 1];
        const fresh = k === 0 || (this.isLast(i) && (prevMark === 'X' || prevMark === '/'));
        if (v === 10 && fresh) m.push('X');
        else if (!fresh && prev + v === 10) m.push('/');
        else m.push(v === 0 ? '-' : String(v));
      }
      return m;
    });
  }

  /** Kalan ideal en yüksek skor (tümü strike giderse). */
  maxPossible() {
    const c = new BowlingCard(this.frames);
    c.rolls = this.rolls.map((r) => r.slice());
    let guard = 0;
    while (!c.done && guard++ < 40) {
      const r = c.rolls[c.frame];
      const fresh = c.freshRack();
      const prev = r.length ? r[r.length - 1] : 0;
      c.add(fresh ? 10 : 10 - prev);
    }
    return c.score;
  }
}

/** Kalan lobutlar split mi? (baş lobut düşmüş ve ayakta kalanlar ayrık gruplar) */
export function isSplit(standing) {
  if (standing.includes(1) || standing.length < 2) return false;
  const row = (n) => (n === 1 ? 0 : n <= 3 ? 1 : n <= 6 ? 2 : 3);
  const col = (n) => { const r = row(n); const first = [1, 2, 4, 7][r]; return (n - first) * 2 - r; }; // -3..3
  const adj = (a, b) => {
    const dr = Math.abs(row(a) - row(b)), dc = Math.abs(col(a) - col(b));
    return (dr === 0 && dc === 2) || (dr === 1 && dc === 1) || (dr === 2 && dc === 0);
  };
  const seen = new Set([standing[0]]);
  const stack = [standing[0]];
  while (stack.length) {
    const a = stack.pop();
    for (const b of standing) if (!seen.has(b) && adj(a, b)) { seen.add(b); stack.push(b); }
  }
  return seen.size !== standing.length;
}
