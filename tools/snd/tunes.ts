// 曲。どれも「ソレ、ミミファミレシド」の節をもとにしている
import { Tape, bass, block, brass, hz, knock, make, marimba, midi, noise, biquad, reed, ring, rnd, shaker, slap, thump, uke, reseed, shape } from './synth.ts';
import type { Buf } from './synth.ts';

export interface Tune { ch: [Buf, Buf]; loop: number }

/** 'G4 1, D5 3, - 4' を、八分音符いくつ分かで読む */
type Note = [at: number, len: number, m: number];
const read = (s: string): Note[] => {
  let at = 0;
  const out: Note[] = [];
  for (const bar of s.trim().split(/\s*[|\n]\s*/)) {
    const from = at;
    for (const w of bar.split(/\s*,\s*/)) {
      const [n, l] = w.trim().split(/\s+/);
      const len = Number(l);
      if (n !== '-') out.push([at, len, midi(n!)]);
      at += len;
    }
    if (at - from !== 8) throw new Error(`1小節が8つにならない: ${bar} (${at - from})`);
  }
  return out;
};
/** 和音: 低い音と、弦で鳴らす4つの音 */
const CH: Record<string, [string, string]> = {
  C: ['C2', 'G3 C4 E4 C5'], C6: ['C2', 'G3 C4 E4 A4'], Cmaj: ['C2', 'G3 B3 E4 G4'], C7: ['C2', 'G3 Bb3 E4 C5'], 'C/G': ['G1', 'G3 C4 E4 C5'], 'C/E': ['E2', 'G3 C4 E4 G4'],
  Am: ['A1', 'A3 C4 E4 A4'], Am7: ['A1', 'G3 C4 E4 A4'], F: ['F2', 'A3 C4 F4 A4'], F6: ['F2', 'A3 C4 D4 F4'], Fmaj: ['F2', 'A3 C4 E4 A4'], Fm6: ['F2', 'Ab3 C4 D4 F4'], Fm: ['F2', 'Ab3 C4 F4 Ab4'],
  Dm7: ['D2', 'A3 C4 F4 A4'], D7: ['D2', 'A3 C4 F#4 A4'], G7: ['G1', 'G3 B3 D4 F4'], G: ['G1', 'G3 B3 D4 G4'], Gsus: ['G1', 'G3 C4 D4 F4'], 'G/B': ['B1', 'G3 B3 D4 G4'],
  Em7: ['E2', 'G3 B3 D4 G4'], Em: ['E2', 'G3 B3 E4 G4'], E7: ['E2', 'G#3 B3 D4 E4'], A7: ['A1', 'G3 A3 C#4 E4'], 'F#o': ['F#2', 'A3 C4 D#4 F#4'],
  Cm: ['C2', 'G3 C4 Eb4 G4'], Ab: ['Ab1', 'Ab3 C4 Eb4 Ab4'], Bb: ['Bb1', 'Bb3 D4 F4 Bb4'], Eb: ['Eb2', 'G3 Bb3 Eb4 G4'], Do: ['D2', 'Ab3 C4 D4 F4'],
};
/** 'C6 | Am7 G7 | F6' を、半小節ごとの並びにする */
const chords = (s: string): string[] => s.trim().split(/\s*[|\n]\s*/).flatMap((b) => { const a = b.split(/\s+/); return a.length === 1 ? [a[0]!, a[0]!] : a; });

const cache = new Map<string, Buf>();
const get = (k: string, f: () => Buf): Buf => {
  let b = cache.get(k);
  if (!b) cache.set(k, (b = f()));
  return b;
};
const human = (n = 0.006): number => (rnd() - 0.5) * 2 * n;

class Band {
  t: Tape;
  private e: number;
  private sw: number;
  constructor(bpm: number, bars: number, swing: number, loop = true, tail = 0) {
    this.e = 30 / bpm;
    this.sw = swing;
    this.t = new Tape(bars * 8 * this.e + tail, loop);
  }
  /** 八分音符の位置を秒に。裏拍は少し遅らせる */
  at(n: number): number {
    const b = Math.floor(n / 2) * 2;
    const f = n - b;
    return (b + (f < 1 ? f * 2 * this.sw : 2 * this.sw + (f - 1) * 2 * (1 - this.sw))) * this.e;
  }
  mar(s: string | Note[], from: number, g = 1, pan = 0.12, oct = 0, send = 0.22): void {
    for (const [a, l, m] of typeof s === 'string' ? read(s) : s) {
      const v = (a % 8 === 0 ? 0.86 : a % 2 ? 0.7 : 0.78) + (rnd() - 0.5) * 0.08;
      this.t.add(get(`m${m + oct}-${v.toFixed(1)}`, () => marimba(m + oct, v)), this.at(from * 8 + a) + human(), g, pan, send);
      // 長い音は、転がして伸ばす
      if (l >= 6) for (let i = 1; i < l * 2 - 2; i++) this.t.add(get(`m${m + oct}-0.4`, () => marimba(m + oct, 0.4)), this.at(from * 8 + a) + (i * this.e) / 2 + human(), g * 0.42, pan, send);
    }
  }
  wind(s: string, from: number, g = 1, pan = -0.18, bright = 0.45, oct = 0): void {
    for (const [a, l, m] of read(s)) {
      const len = this.at(from * 8 + a + l) - this.at(from * 8 + a);
      this.t.add(reed(m + oct, len * (l > 1 ? 0.92 : 0.8), 0.62 + rnd() * 0.06, bright, l > 2 ? -0.4 : 0), this.at(from * 8 + a) + human(0.008), g, pan, 0.34);
    }
  }
  /** かき鳴らし。x=強く o=弱く .=休む */
  strum(c: string[], from: number, pat: string, g = 1, pan = 0.42): void {
    c.forEach((name, h) => {
      const notes = CH[name]![1].split(' ').map(midi);
      for (let i = 0; i < 4; i++) {
        const p = pat[(h % 2) * 4 + i];
        if (p === '.' || p === undefined) continue;
        const up = i % 2 === 1;
        const v = p === 'x' ? 0.78 : 0.5;
        const loud = g * 1.5;
        (up ? [...notes].reverse().slice(0, 3) : notes).forEach((m, k) => this.t.add(get(`u${m}-${v}-${up}-${h % 3}`, () => uke(m, v, p === 'x' ? 0.75 : 0.42)), this.at(from * 8 + h * 4 + i) + k * 0.011 + human(0.004), loud, pan, 0.14));
      }
    });
  }
  /** 分散和音 */
  roll(c: string[], from: number, order: number[], g = 1, pan = 0.38, inst: 'uke' | 'mar' = 'uke', oct = 0): void {
    c.forEach((name, h) => {
      const notes = CH[name]![1].split(' ').map(midi);
      for (let i = 0; i < 4; i++) {
        const k = order[(h % 2) * 4 + i];
        if (k === undefined || k < 0) continue;
        const m = notes[k]! + oct;
        const v = i === 0 ? 0.66 : 0.5;
        this.t.add(inst === 'uke' ? get(`r${m}-${v}`, () => uke(m, v, 1.3)) : get(`q${m}-${v}`, () => marimba(m, v)), this.at(from * 8 + h * 4 + i) + human(), inst === 'uke' ? g * 1.5 : g, pan, 0.2);
      }
    });
  }
  /** 低音。r=根 f=五度 o=上の根 n=次の根へ半音で寄る */
  low(c: string[], from: number, pat: string, g = 1): void {
    c.forEach((name, h) => {
      const root = midi(CH[name]![0]);
      const next = midi(CH[c[(h + 1) % c.length]!]![0]);
      const third = CH[name]![1].includes('b') && /m|o|Ab|Bb|Eb/.test(name) ? 7 : 7;
      for (let i = 0; i < 4; i++) {
        const p = pat[(h % 2) * 4 + i];
        if (!p || p === '.') continue;
        const m = p === 'r' ? root : p === 'f' ? (root + third > midi('E2') + 7 ? root - 5 : root + third) : p === 'o' ? root + 12 : next + (next > root ? -1 : 1);
        this.t.add(get(`b${m}`, () => bass(m, 0.85, 0.8)), this.at(from * 8 + h * 4 + i) + human(0.004), g, -0.04, 0.05);
      }
    });
  }
  /** 打楽器。1文字が八分音符（16なら十六分） */
  beat(kind: 'thump' | 'slap' | 'shaker' | 'block' | 'ring' | 'low', from: number, bars: number, pat: string, g = 1, pan = 0): void {
    const n = pat.length;
    for (let b = 0; b < bars; b++) for (let i = 0; i < n; i++) {
      const p = pat[i];
      if (p === '.') continue;
      const v = p === 'x' ? 0.85 : 0.5;
      const k = `${kind}-${v}-${Math.floor(rnd() * 3)}`;
      const x = get(k, () => (kind === 'thump' ? thump(v) : kind === 'slap' ? slap(v) : kind === 'shaker' ? shaker(v) : kind === 'block' ? block(790 + 40 * rnd(), v) : kind === 'ring' ? ring(v) : knock(96, v, 0.4)));
      this.t.add(x, this.at((from + b) * 8 + (i * 8) / n) + human(0.004), g, pan, kind === 'shaker' ? 0.04 : 0.16);
    }
  }
}

const A = `G4 1, D5 3, - 4 | E5 1, E5 1, F5 1, E5 1, D5 1, B4 1, C5 2 | G4 1, D5 3, - 4 | E5 1, E5 1, F5 1, E5 1, A5 1, G5 1, E5 2
A5 2, G5 1, F5 2, E5 1, F5 2 | G5 2, E5 1, C#5 3, E5 2 | D5 1, F5 1, A5 1, C6 2, B5 1, A5 2 | G5 3, - 1, B4 1, D5 1, F5 1, D5 1`;
const A2 = `G4 1, D5 3, - 4 | E5 1, E5 1, F5 1, E5 1, D5 1, B4 1, C5 2 | G4 1, D5 3, - 4 | E5 1, E5 1, F5 1, E5 1, A5 1, G5 1, C6 2
A5 2, C6 1, A5 2, G5 1, F5 2 | D#5 1, F#5 1, A5 1, C6 2, A5 1, F#5 2 | G5 2, E5 1, C5 2, E5 1, C#5 2 | D5 1, D5 1, E5 1, D5 1, G4 1, B4 1, C5 2`;

export const TUNES: Record<string, () => Tune> = {
  /** 題字。のんきな行進 */
  title() {
    reseed(11);
    const b = new Band(112, 24, 0.6);
    const ca = chords('C6 | Am7 G7 | F6 | Dm7 G7 | Fmaj | Em7 A7 | Dm7 | G7');
    const cb = chords('C6 | Am7 G7 | F6 | Dm7 G7 | F | F#o | C/G A7 | Dm7 G7');
    const cc = chords('Am | E7 | Am C7 | D7 | F | Fm6 | C/G Am7 | Dm7 G7');
    b.mar(A, 0, 1);
    b.mar(A2, 8, 1);
    b.mar(A2, 8, 0.4, 0.3, -12);
    b.wind(`E5 3, D5 1, C5 2, A4 2 | B4 3, G#4 1, E4 2, - 2 | A4 1, C5 1, E5 2, G5 3, E5 1 | F#5 3, E5 1, D5 2, A4 2
C5 1, D5 1, F5 2, A5 3, G5 1 | G#5 3, F5 1, D5 2, C5 2 | E5 2, G5 2, C5 2, A4 2 | D5 2, F5 1, E5 1, D5 1, B4 1, G4 2`, 16, 1.05);
    b.roll(cc, 16, [0, 2, 3, 2, 1, 2, 3, 2], 0.42, 0.3, 'mar', 12);
    [ca, cb, cc].forEach((c, i) => {
      b.strum(c, i * 8, i === 2 ? 'x.o.xoo.' : 'x.xo.xxo', 0.72);
      b.low(c, i * 8, 'r..f.r.n', 1);
    });
    b.beat('thump', 0, 24, 'x..o....', 0.75);
    b.beat('slap', 0, 24, '..o...x.', 0.5, -0.1);
    b.beat('shaker', 0, 24, 'oxoxoxox', 0.62, -0.4);
    for (const k of [3, 7, 11, 15, 19]) b.beat('block', k, 1, '.....xox', 0.5, 0.5);
    b.beat('ring', 0, 1, 'x.......', 0.7, -0.5);
    b.beat('ring', 16, 1, 'x.......', 0.7, -0.5);
    return { ch: b.t.done(0.115), loop: (24 * 8 * 30) / 112 };
  },
  /** 昼。考えごとの邪魔をしない、波まかせの曲 */
  day() {
    reseed(23);
    const b = new Band(88, 28, 0.55);
    const c0 = chords('Cmaj | Fmaj | Cmaj | Fmaj');
    const c1 = chords('Cmaj | Fmaj | Em7 | Am7 | Dm7 | Gsus | Cmaj | Gsus');
    const c2 = chords('Fmaj | Em7 | Dm7 | Cmaj | Fmaj | Fm6 | Em7 A7 | Dm7 G7');
    const c3 = chords('Am7 | Fmaj | C | G | Am7 | Fmaj | Dm7 | Gsus');
    b.mar('- 2, G4 1, D5 3, - 2 | - 2, E5 1, C5 3, - 2 | - 2, G4 1, B4 3, - 2 | - 1, E5 1, E5 1, G5 1, E5 1, D5 1, C5 2 | - 2, A4 1, F5 3, - 2 | - 2, D5 1, C5 3, - 2 | E5 1, E5 1, F5 1, E5 1, D5 1, B4 1, C5 2 | - 8', 4, 0.9, 0.15, 0, 0.32);
    b.wind('A4 4, C5 2, E5 2 | D5 6, B4 2 | A4 2, F4 2, A4 2, D5 2 | C5 5, G4 1, A4 1, B4 1 | C5 3, D5 1, E5 2, A5 2 | G#5 4, F5 2, D5 2 | E5 3, G4 1, C#5 4 | D5 3, E5 1, D5 4', 12, 0.72, -0.25, 0.25);
    b.roll(c3, 20, [0, 2, 1, 3, 2, 1, 3, 2], 0.62, 0.1, 'mar', 0);
    b.mar('- 8 | - 8 | - 4, G4 1, D5 3 | - 8 | - 8 | - 8 | - 2, G4 1, D5 3, - 2 | E5 1, E5 1, F5 1, E5 1, D5 1, B4 1, C5 2', 20, 0.7, 0.25, 0, 0.4);
    b.roll(c0, 0, [0, 1, 2, 3, 2, 1, 2, -1], 0.85);
    b.roll(c1, 4, [0, 1, 2, 3, -1, 2, 3, 1], 0.85);
    b.roll(c2, 12, [0, 1, 2, 3, 2, 1, 2, 1], 0.85);
    b.strum(c3, 20, 'x...o.o.', 0.5);
    [c0, c1, c2, c3].forEach((c, i) => b.low(c, [0, 4, 12, 20][i]!, i % 2 ? 'r...f..n' : 'r.....f.', 0.85));
    b.beat('shaker', 4, 24, 'o.o.oxo.', 0.5, -0.4);
    b.beat('thump', 4, 24, 'x.....o.', 0.42);
    b.beat('block', 11, 1, '....o.ox', 0.36, 0.5);
    b.beat('block', 19, 1, '....o.ox', 0.36, 0.5);
    b.beat('slap', 12, 16, '....o...', 0.3, -0.12);
    b.beat('ring', 12, 1, 'x.......', 0.5, -0.5);
    return { ch: b.t.done(0.085, 0.82), loop: (28 * 8 * 30) / 88 };
  },
  /** 嵐の夜 */
  storm() {
    reseed(37);
    const b = new Band(104, 12, 0.5);
    const c = chords('Cm | Cm | Ab | G7 | Cm | Fm | Do | G7 | Cm | Ab | Fm G7 | Cm G7');
    b.roll(c, 0, [0, 2, 1, 2, 3, 2, 1, 2], 0.85, 0.2, 'mar', -12);
    b.mar('- 8 | - 8 | - 8 | - 8 | G4 1, D5 3, - 4 | Eb5 1, Eb5 1, F5 1, Eb5 1, D5 1, B4 1, C5 2 | - 8 | - 8 | G4 1, D5 3, - 4 | Eb5 1, Eb5 1, F5 1, Eb5 1, G5 1, F5 1, Eb5 2 | - 8 | - 8', 0, 0.85, 0.2, 0, 0.42);
    b.wind('C4 8 | - 8 | C4 6, Eb4 2 | D4 8 | - 8 | - 8 | F4 4, Ab4 4 | G4 8 | - 8 | - 8 | Ab4 4, G4 4 | Eb4 4, D4 4', 0, 0.7, -0.3, 0.2);
    b.low(c, 0, 'r.r.r.rn', 0.8);
    b.beat('low', 0, 12, 'x..o..x.', 0.6);
    b.beat('thump', 0, 12, 'x..x..x.', 0.6);
    b.beat('shaker', 0, 12, 'oooooooooooooooo', 0.5, 0.4);
    b.beat('slap', 3, 1, '....o.xx', 0.45);
    b.beat('slap', 7, 1, '....o.xx', 0.45);
    b.beat('slap', 11, 1, 'o.o.oxxx', 0.45);
    return { ch: b.t.done(0.1, 0.84), loop: (12 * 8 * 30) / 104 };
  },
  /** 帰る日。急ぐ */
  last() {
    reseed(41);
    const b = new Band(132, 24, 0.52);
    const c1 = chords('Cm | Cm | Ab | Bb | Cm | Cm | Ab | G7 | Fm | Bb | Eb | Ab | Do | G7 | Cm | G7');
    const c2 = chords('C | G/B | Am | Em | F | C/E | Dm7 | G7');
    b.mar(`G4 1, D5 3, - 4 | Eb5 1, Eb5 1, F5 1, Eb5 1, D5 1, B4 1, C5 2 | C5 1, Eb5 1, Ab5 2, G5 2, Eb5 2 | F5 3, D5 1, Bb4 4
G4 1, D5 3, - 4 | Eb5 1, Eb5 1, F5 1, Eb5 1, G5 1, F5 1, Eb5 2 | Ab5 2, G5 1, F5 1, Eb5 2, C5 2 | B4 2, D5 2, G5 4`, 0, 0.95);
    b.wind('Ab5 3, G5 1, F5 2, C5 2 | D5 3, F5 1, Bb5 4 | G5 3, F5 1, Eb5 2, Bb4 2 | C5 3, Eb5 1, Ab5 4 | F5 2, D5 2, Ab4 2, D5 2 | B4 2, D5 2, F5 2, G5 2 | Eb5 4, D5 2, C5 2 | D5 2, G4 2, B4 2, D5 2', 8, 0.82);
    b.mar('E5 3, D5 1, C5 2, G4 2 | D5 3, C5 1, B4 2, G4 2 | C5 3, D5 1, E5 2, A5 2 | G5 4, E5 4 | F5 3, E5 1, F5 2, A5 2 | G5 3, E5 1, C5 4 | D5 2, E5 2, F5 2, A5 2 | G5 2, F5 2, D5 2, B4 2', 16, 1);
    b.wind('- 8 | - 8 | - 8 | B4 4, G4 4 | A4 8 | - 8 | A4 4, C5 4 | B4 8', 16, 0.5, -0.3, 0.3);
    b.roll(c1.slice(16), 8, [0, 2, 3, 2, 1, 2, 3, 2], 0.45, 0.3, 'mar', 0);
    b.strum(c1, 0, 'x.xox.xo', 0.62);
    b.strum(c2, 16, 'x.xoxoxo', 0.66);
    b.low([...c1, ...c2], 0, 'rr.rrrfn', 0.95);
    b.beat('thump', 0, 24, 'x...x...', 0.8);
    b.beat('slap', 0, 24, '..x...x.', 0.5, -0.1);
    b.beat('shaker', 0, 24, 'xoxoxoxoxoxoxoxo', 0.45, -0.4);
    for (const k of [3, 7, 15, 23]) b.beat('slap', k, 1, '....oxxx', 0.5, 0.2);
    b.beat('ring', 16, 1, 'x.......', 0.8, -0.5);
    return { ch: b.t.done(0.11), loop: (24 * 8 * 30) / 132 };
  },
  /** いちばんで帰れた */
  win() {
    reseed(53);
    const b = new Band(126, 3, 0.58, false, 1.6);
    b.mar('G4 1, D5 3, - 4 | E5 1, E5 1, F5 1, E5 1, D5 1, B4 1, C5 2 | - 1, G5 1, C6 6', 0, 1);
    b.mar('- 8 | C5 1, C5 1, D5 1, C5 1, G4 1, G4 1, E4 2 | - 1, E5 1, E5 6', 0, 0.6, -0.2);
    b.strum(chords('C6 | Am7 G7 | C6'), 0, 'x...xxxx', 0.8);
    b.low(chords('C6 | Am7 G7 | C6'), 0, 'r...r.r.', 1);
    b.beat('thump', 0, 1, 'x.......', 0.9);
    b.beat('slap', 0, 1, '....x.xx', 0.5);
    b.beat('thump', 1, 2, 'x...x...', 0.8);
    b.beat('ring', 2, 1, 'xxooxooo', 0.8, 0.4);
    return { ch: b.t.done(0.12), loop: 0 };
  },
  /** 船が行ってしまった */
  lose() {
    reseed(59);
    const b = new Band(92, 3, 0.56, false, 1.2);
    const m = (n: string): number => midi(n);
    const at = (n: number): number => b.at(n);
    b.t.add(brass([[0, m('G3')], [at(1), m('G3')], [at(1) + 0.05, m('D4')], [at(3), m('D4')], [at(4), m('C#4')]], at(4), 0.85, 1.2), 0, 1, -0.1, 0.25);
    const line: [number, number, string][] = [[8, 1, 'Eb4'], [9, 1, 'Eb4'], [10, 1, 'F4'], [11, 1, 'Eb4'], [12, 1, 'D4'], [13, 2, 'B3']];
    for (const [a, l, n] of line) b.t.add(brass([[0, m(n) + 0.35], [0.05, m(n)]], at(a + l) - at(a) - 0.03, 0.8, 0.9), at(a), 1, -0.1, 0.25);
    b.t.add(brass([[0, m('C3')], [0.5, m('C3')], [1.5, m('C3') - 3]], 1.5, 0.95, 0.5), at(16), 1, -0.1, 0.3);
    b.t.add(bass(m('C2'), 1, 1.4), at(16), 1, 0, 0.1);
    b.t.add(knock(110, 0.9, 0.4), at(16), 0.9, 0, 0.3);
    b.t.add(marimba(m('C6'), 0.5), at(21), 0.9, 0.4, 0.5);
    return { ch: b.t.done(0.1), loop: 0 };
  },
  /** 波の音 */
  sea() {
    reseed(61);
    const S = 18;
    const t = new Tape(S, true);
    for (let i = 0; i < 9; i++) {
      const w = 3.4 + rnd() * 1.6;
      const f0 = 420 + rnd() * 500;
      const n = biquad(biquad(noise(w), 'lp', (x) => 260 + f0 * Math.sin((Math.PI * x) / w) ** 2, 0.6), 'hp', 90);
      t.add(shape(n, (x) => Math.sin((Math.PI * x) / w) ** 2), i * 2, 0.8 + rnd() * 0.4, (rnd() - 0.5) * 1.3, 0.1);
    }
    return { ch: t.done(0.05, 0.6), loop: S };
  },
  /** 雨と風 */
  rain() {
    reseed(67);
    const S = 12;
    const t = new Tape(S, true);
    const n = 24;
    for (let i = 0; i < n; i++) for (const p of [-0.8, 0.8]) {
      const x = biquad(biquad(noise(1), 'hp', 900), 'lp', 7200, 0.5);
      t.add(shape(x, (u) => Math.sin(Math.PI * u) ** 2), i * 0.5, 0.4, p, 0.05);
    }
    for (let i = 0; i < 6; i++) {
      const w = biquad(noise(4), 'bp', (u) => 240 + 170 * Math.sin((Math.PI * u) / 4) + 40 * Math.sin(u * 5), 3.2);
      t.add(shape(w, (u) => Math.sin((Math.PI * u) / 4) ** 2), i * 2, 2, i % 2 ? 0.4 : -0.4, 0.2);
    }
    for (let i = 0; i < 130; i++) t.add(shape(make(0.03, (u) => Math.sin(2 * Math.PI * (1500 + 2500 * rnd()) * u)), (u) => Math.exp(-u * 190)), rnd() * S, 0.05 + 0.07 * rnd(), rnd() * 2 - 1, 0.2);
    return { ch: t.done(0.06, 0.6), loop: S };
  },
};
export { hz };
