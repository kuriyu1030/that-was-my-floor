// 楽器と物音を、計算だけで作る
export const SR = 44100;
export type Buf = Float32Array;
const TAU = Math.PI * 2;

let seed = 7;
export const reseed = (n: number): void => { seed = n; };
export const rnd = (): number => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
};
export const white = (): number => rnd() * 2 - 1;
export const sec = (s: number): number => Math.max(1, Math.round(s * SR));
const NAMES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** 'Eb4' → 63 */
export const midi = (n: string): number => {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(n);
  if (!m) throw new Error(`音の名前が違う: ${n}`);
  return NAMES[m[1]!]! + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (Number(m[3]) + 1) * 12;
};
export const hz = (m: number): number => 440 * 2 ** ((m - 69) / 12);

// ---------------------------------------------------------------- 濾波
export function biquad(x: Buf, type: 'lp' | 'hp' | 'bp' | 'peak', f: number | ((t: number) => number), q = 0.707, gain = 0): Buf {
  const y = new Float32Array(x.length);
  let [x1, x2, y1, y2] = [0, 0, 0, 0];
  let [b0, b1, b2, a1, a2] = [1, 0, 0, 0, 0];
  const set = (fr: number): void => {
    const w = (TAU * Math.min(SR * 0.45, Math.max(20, fr))) / SR;
    const c = Math.cos(w);
    const al = Math.sin(w) / (2 * q);
    let a0 = 1 + al;
    if (type === 'lp') [b0, b1, b2] = [(1 - c) / 2, 1 - c, (1 - c) / 2];
    else if (type === 'hp') [b0, b1, b2] = [(1 + c) / 2, -(1 + c), (1 + c) / 2];
    else if (type === 'bp') [b0, b1, b2] = [al, 0, -al];
    a1 = -2 * c;
    a2 = 1 - al;
    if (type === 'peak') {
      const A = 10 ** (gain / 40);
      [b0, b1, b2] = [1 + al * A, -2 * c, 1 - al * A];
      a0 = 1 + al / A;
      a2 = 1 - al / A;
    }
    b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0;
  };
  const move = typeof f === 'function';
  if (!move) set(f);
  for (let i = 0; i < x.length; i++) {
    if (move && i % 32 === 0) set((f as (t: number) => number)(i / SR));
    const v = b0 * x[i]! + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x[i]!; y2 = y1; y1 = v;
    y[i] = v;
  }
  return y;
}
/** 終わりをなめらかに消す */
export const fade = (x: Buf, s = 0.01): Buf => {
  const n = Math.min(x.length, sec(s));
  for (let i = 0; i < n; i++) x[x.length - 1 - i]! *= i / n;
  return x;
};
export const shape = (x: Buf, f: (t: number) => number): Buf => {
  for (let i = 0; i < x.length; i++) x[i]! *= f(i / SR);
  return x;
};
export const noise = (s: number): Buf => {
  const x = new Float32Array(sec(s));
  for (let i = 0; i < x.length; i++) x[i] = white();
  return x;
};
export const make = (s: number, f: (t: number, i: number) => number): Buf => {
  const x = new Float32Array(sec(s));
  for (let i = 0; i < x.length; i++) x[i] = f(i / SR, i);
  return x;
};
export const put = (to: Buf, x: Buf, at = 0, gain = 1): Buf => {
  const o = Math.round(at * SR);
  for (let i = 0; i < x.length && o + i < to.length; i++) if (o + i >= 0) to[o + i]! += x[i]! * gain;
  return to;
};
export const mix = (s: number, ...list: [Buf, number, number][]): Buf => {
  const x = new Float32Array(sec(s));
  for (const [b, at, g] of list) put(x, b, at, g);
  return fade(x, 0.02);
};
/** 減っていく音の重ね合わせ。木や金物を叩いた音になる */
export const modes = (s: number, list: [freq: number, amp: number, t60: number][], hit = 0.0015): Buf => {
  const x = new Float32Array(sec(s));
  for (const [f, a, d] of list) {
    if (f > SR * 0.45) continue;
    const k = 6.91 / d;
    const w = (TAU * f) / SR;
    for (let i = 0; i < x.length; i++) {
      const t = i / SR;
      const e = Math.exp(-k * t);
      if (e < 0.0002) break;
      x[i]! += Math.sin(w * i) * a * e * Math.min(1, t / hit);
    }
  }
  return fade(x, 0.01);
};

// ---------------------------------------------------------------- 楽器

/** マリンバ。木の板の倍音は、ほぼ1・4・10倍 */
export function marimba(m: number, v = 0.8): Buf {
  const f = hz(m);
  const d = Math.min(2.4, 1.5 * (261 / f) ** 0.62);
  const x = modes(Math.min(2.2, d * 1.05), [
    [f, 1, d], [f * 3.98, 0.44 * v, d * 0.34], [f * 9.7, 0.24 * v * v, d * 0.13], [f * 16.5, 0.1 * v * v, 0.05], [f * 1.003, 0.16, d * 0.9],
  ], 0.0012);
  const k = biquad(noise(0.03), 'bp', 900 + 900 * v, 0.8);
  put(x, shape(k, (t) => Math.exp(-t * 260)), 0, 0.5 * v);
  for (let i = 0; i < x.length; i++) x[i]! *= 0.42 * v;
  return x;
}
/** 弦をはじく。長さの決まった輪の中を、少しずつ丸くなりながら回る */
export function pluck(m: number, v = 0.7, s = 1.5, damp = 0.5, pos = 0.17, keep = 0.9965): Buf {
  const f = hz(m);
  const loop = SR / f - 0.5 - 0.001;
  const n = Math.floor(loop);
  const fr = loop - n;
  const ap = (1 - fr) / (1 + fr);
  const line = new Float32Array(n);
  let lp = 0;
  const soft = 0.25 + 0.6 * v;
  const raw = new Float32Array(n);
  for (let i = 0; i < n; i++) raw[i] = lp += (white() - lp) * soft;
  const c = Math.max(1, Math.floor(n * pos));
  for (let i = 0; i < n; i++) line[i] = raw[i]! - raw[(i + n - c) % n]!;
  const x = new Float32Array(sec(s));
  let [p, last, a1, a2] = [0, 0, 0, 0];
  const g = keep ** (220 / f);
  for (let i = 0; i < x.length; i++) {
    const o = line[p]!;
    x[i] = o;
    const w = (o * (1 - damp) + last * damp) * g;
    last = o;
    const y = ap * w + a1 - ap * a2;
    a1 = w;
    a2 = y;
    line[p] = y;
    p = (p + 1) % n;
  }
  return fade(x, 0.08);
}
/** 小さな弦楽器。胴の響きを足す */
export function uke(m: number, v = 0.7, s = 1.1): Buf {
  let x = pluck(m, v, s, 0.5, 0.21, 0.9945);
  x = biquad(x, 'peak', 410, 1.4, 5);
  x = biquad(x, 'peak', 900, 1.2, 2);
  x = biquad(x, 'hp', 150, 0.7);
  x = biquad(x, 'lp', 5200, 0.7);
  for (let i = 0; i < x.length; i++) x[i]! *= 0.3 * v;
  return x;
}
/** 胴の大きな低い弦 */
export function bass(m: number, v = 0.8, s = 0.9): Buf {
  const f = hz(m);
  let ph = 0;
  const x = make(s, (t) => {
    ph += (TAU * f * (1 + 0.012 * Math.exp(-t * 45))) / SR;
    return (Math.sin(ph) * Math.exp(-t * 2.6) + 0.85 * Math.sin(ph * 2) * Math.exp(-t * 4) + 0.55 * Math.sin(ph * 3) * Math.exp(-t * 6.5) + 0.3 * Math.sin(ph * 4) * Math.exp(-t * 9) + 0.16 * Math.sin(ph * 6) * Math.exp(-t * 14)) * Math.min(1, t / 0.006);
  });
  put(x, shape(biquad(noise(0.02), 'bp', 700, 0.9), (t) => Math.exp(-t * 320)), 0, 0.5);
  for (let i = 0; i < x.length; i++) x[i]! *= 0.25 * v;
  return fade(x, 0.09);
}
/** 息で鳴らす笛。木管と鍵盤ハーモニカの間 */
export function reed(m: number, s: number, v = 0.6, bright = 0.5, slide = 0): Buf {
  const f = hz(m);
  const hs: number[] = [];
  for (let k = 1; k * f < 9000 && k < 22; k++) hs.push((k % 2 ? 1 : 0.34 + 0.3 * bright) / k ** (1.75 - 0.6 * bright));
  let ph = 0;
  const br = biquad(noise(s + 0.12), 'bp', f * 2, 1.2);
  const x = make(s + 0.12, (t, i) => {
    const vib = Math.sin(TAU * 5.1 * t) * 0.0042 * Math.min(1, Math.max(0, (t - 0.18) / 0.3));
    ph += (TAU * f * (1 + vib) * 2 ** ((slide * Math.max(0, 1 - t / 0.09)) / 12)) / SR;
    const e = Math.min(1, t / 0.035) * (t > s ? Math.max(0, 1 - (t - s) / 0.11) : 1) * (0.86 + 0.14 * Math.exp(-t * 5));
    let y = 0;
    for (let k = 0; k < hs.length; k++) y += hs[k]! * Math.sin(ph * (k + 1)) * (k > 2 ? Math.min(1, t / 0.06) : 1);
    return (y + br[i]! * 0.09) * e;
  });
  const y = biquad(x, 'lp', 1700 + 3400 * bright, 0.8);
  for (let i = 0; i < y.length; i++) y[i]! *= 0.2 * v;
  return y;
}
/** とぼけた金管。音のあいだをすべる */
export function brass(path: [t: number, m: number][], s: number, v = 0.7, wah = 1): Buf {
  let ph = 0;
  const at = (t: number): number => {
    let i = 0;
    while (i + 1 < path.length && path[i + 1]![0] <= t) i++;
    const [t0, a] = path[i]!;
    const nx = path[i + 1];
    if (!nx) return a;
    return a + (nx[1] - a) * ((t - t0) / (nx[0] - t0)) ** 3;
  };
  const x = make(s, (t) => {
    ph += (TAU * hz(at(t) + Math.sin(TAU * 5.4 * t) * 0.12 * Math.min(1, t / 0.4))) / SR;
    let y = 0;
    for (let k = 1; k < 16; k++) y += Math.sin(ph * k) / k ** 1.05;
    return y * Math.min(1, t / 0.045) * Math.min(1, Math.max(0, (s - t) / 0.09));
  });
  const y = biquad(biquad(x, 'lp', (t) => 420 + 1300 * wah * (0.5 - 0.5 * Math.cos(TAU * Math.min(1, t / s))), 2.2), 'hp', 120);
  for (let i = 0; i < y.length; i++) y[i]! *= 0.2 * v;
  return y;
}

// ---------------------------------------------------------------- 打つもの（木箱を太鼓にする）

/** 木箱を叩く。大きいほど低い */
export const knock = (f: number, v = 0.8, s = 0.22): Buf => {
  const x = modes(s, [[f, 1, 0.13], [f * 1.62, 0.55, 0.09], [f * 2.74, 0.34, 0.06], [f * 4.1, 0.2 * v, 0.035], [f * 6.3, 0.1 * v, 0.02]], 0.0008);
  put(x, shape(biquad(noise(0.03), 'lp', 1500 + 2500 * v), (t) => Math.exp(-t * 210)), 0, 0.4 * v);
  for (let i = 0; i < x.length; i++) x[i]! *= 0.5 * v;
  return x;
};
export const thump = (v = 0.8): Buf => {
  let ph = 0;
  const x = make(0.3, (t) => { ph += (TAU * (54 + 85 * Math.exp(-t * 34))) / SR; return Math.sin(ph) * Math.exp(-t * 13) * Math.min(1, t / 0.002); });
  put(x, knock(150, 0.5, 0.12), 0, 0.5);
  for (let i = 0; i < x.length; i++) x[i]! *= 0.4 * v;
  return x;
};
export const slap = (v = 0.7): Buf => {
  const x = shape(biquad(biquad(noise(0.16), 'bp', 1900, 0.7), 'hp', 500), (t) => Math.exp(-t * 42) * Math.min(1, t / 0.0008));
  put(x, knock(310, v, 0.14), 0, 0.7);
  for (let i = 0; i < x.length; i++) x[i]! *= 0.55 * v;
  return x;
};
export const shaker = (v = 0.5): Buf => {
  const x = shape(biquad(noise(0.09), 'hp', 5200, 0.8), (t) => Math.min(1, t / 0.012) * Math.exp(-Math.max(0, t - 0.012) * 58));
  for (let i = 0; i < x.length; i++) x[i]! *= 0.22 * v;
  return x;
};
export const block = (f = 830, v = 0.6): Buf => {
  const x = modes(0.14, [[f, 1, 0.07], [f * 1.51, 0.5, 0.05], [f * 2.9, 0.2, 0.025]], 0.0006);
  for (let i = 0; i < x.length; i++) x[i]! *= 0.34 * v;
  return x;
};
export const ring = (v = 0.5, s = 1.4): Buf => {
  const x = modes(s, [[2490, 0.5, 1.3], [4030, 0.8, 1.5], [5770, 0.55, 1.1], [7880, 0.4, 0.8], [9620, 0.25, 0.5]], 0.0008);
  for (let i = 0; i < x.length; i++) x[i]! *= 0.09 * v;
  return x;
};

// ---------------------------------------------------------------- 仕上げ

/** 左右2本の線。loop なら端がつながる */
export class Tape {
  L: Buf;
  R: Buf;
  private sl: Buf;
  private sr: Buf;
  private n: number;
  private loop: boolean;
  constructor(s: number, loop: boolean) {
    this.n = Math.round(s * SR);
    this.loop = loop;
    [this.L, this.R, this.sl, this.sr] = [0, 0, 0, 0].map(() => new Float32Array(this.n)) as [Buf, Buf, Buf, Buf];
  }
  add(x: Buf, at: number, gain = 1, pan = 0, send = 0.2): void {
    const o = Math.round(at * SR);
    const a = Math.cos(((pan + 1) * Math.PI) / 4) * gain * 1.2;
    const b = Math.sin(((pan + 1) * Math.PI) / 4) * gain * 1.2;
    for (let i = 0; i < x.length; i++) {
      let j = o + i;
      if (this.loop) j = ((j % this.n) + this.n) % this.n;
      else if (j >= this.n || j < 0) continue;
      const v = x[i]!;
      this.L[j]! += v * a;
      this.R[j]! += v * b;
      this.sl[j]! += v * a * send;
      this.sr[j]! += v * b * send;
    }
  }
  /** 端がつながったまま濾す。1周ぶん空回しして、落ち着いた所を使う */
  private seam(x: Buf, f: (y: Buf) => Buf): Buf {
    if (!this.loop) return f(x);
    const run = Math.min(x.length, SR);
    const y = new Float32Array(x.length + run);
    y.set(x.subarray(x.length - run), 0);
    y.set(x, run);
    return f(y).slice(run);
  }
  /** 響きを足し、音量をそろえて仕上げる */
  done(rms: number, size = 0.78): [Buf, Buf] {
    const wet = [hall(this.sl, 0, this.loop, size), hall(this.sr, 23, this.loop, size)];
    const out = [this.L, this.R].map((x, c) => x.map((v, i) => v + wet[c]![i]!)) as [Buf, Buf];
    // 低すぎる所を切り、小さなスピーカーで聴こえる所を持ち上げる
    const tone = (x: Buf): Buf => this.seam(x, (y) => biquad(biquad(biquad(y, 'hp', 48, 0.7), 'peak', 1500, 0.6, 2.5), 'peak', 4200, 0.6, 5));
    return level([tone(out[0]), tone(out[1])], rms);
  }
}
function hall(x: Buf, off: number, loop: boolean, size: number): Buf {
  const n = x.length;
  const y = new Float32Array(n);
  // 端がつながるように、1周目は空回しにする
  for (let c = 0; c < 8; c++) {
    const d = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617][c]! + off;
    const b = new Float32Array(d);
    let [p, lp] = [0, 0];
    for (let r = loop ? 0 : 1; r < 2; r++) {
      for (let i = 0; i < n; i++) {
        const o = b[p]!;
        lp = o * 0.72 + lp * 0.28;
        b[p] = x[i]! + lp * size;
        p = (p + 1) % d;
        if (r) y[i]! += o * 0.12;
      }
    }
  }
  let z = y;
  for (const d0 of [556, 441, 341, 225]) {
    const d = d0 + off;
    const b = new Float32Array(d);
    const w = new Float32Array(n);
    let p = 0;
    for (let r = loop ? 0 : 1; r < 2; r++) {
      for (let i = 0; i < n; i++) {
        const o = b[p]!;
        const v = z[i]! + o * 0.5;
        b[p] = v;
        p = (p + 1) % d;
        if (r) w[i] = o - v * 0.5;
      }
    }
    z = w;
  }
  return z;
}
/** 平均の大きさをそろえ、とがった所をなだらかに抑える */
export function level(ch: [Buf, Buf], rms: number, peak = 0.89): [Buf, Buf] {
  let sum = 0;
  let n = 0;
  for (const x of ch) for (const v of x) { sum += v * v; n++; }
  const g = rms / Math.sqrt(sum / n + 1e-12);
  const knee = peak * 0.7;
  for (const x of ch) {
    for (let i = 0; i < x.length; i++) {
      const v = x[i]! * g;
      const a = Math.abs(v);
      x[i] = a < knee ? v : Math.sign(v) * (knee + (peak - knee) * Math.tanh((a - knee) / (peak - knee)));
    }
  }
  return ch;
}
export function wav(ch: Buf[]): Buffer {
  const n = ch[0]!.length;
  const b = Buffer.alloc(44 + n * ch.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * ch.length * 2, 4); b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(ch.length, 22); b.writeUInt32LE(SR, 24);
  b.writeUInt32LE(SR * ch.length * 2, 28); b.writeUInt16LE(ch.length * 2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(n * ch.length * 2, 40);
  let o = 44;
  for (let i = 0; i < n; i++) for (const x of ch) {
    b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(x[i]! * 32767 + (rnd() - rnd()) * 0.5))), o);
    o += 2;
  }
  return b;
}
