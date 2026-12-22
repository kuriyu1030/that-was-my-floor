// 効果音。木箱、水、紙、ロープ、船の音
import { biquad, block, brass, fade, knock, make, marimba, midi, mix, modes, noise, put, reed, reseed, ring, rnd, sec, shape, slap, thump, uke, SR } from './synth.ts';
import type { Buf } from './synth.ts';

const TAU = Math.PI * 2;
const M = (n: string, v = 0.8): Buf => marimba(midi(n), v);
/** 水の泡。小さくなるほど高くなる */
const bubble = (f = 500, s = 0.12, up = 1.6): Buf => {
  let ph = 0;
  return make(s, (t) => { ph += (TAU * f * up ** (t / s)) / SR; return Math.sin(ph) * Math.exp(-t * (5 / s)) * Math.min(1, t / 0.004) * 0.4; });
};
/** しぶき */
const splash = (s = 0.6, size = 1): Buf => {
  const x = new Float32Array(sec(s + 0.15));
  put(x, shape(biquad(biquad(noise(s), 'lp', (t) => 700 + 5200 * Math.exp(-t * 9), 0.6), 'hp', 260), (t) => Math.min(1, t / 0.008) * Math.exp(-t * (6.5 / s))), 0, 0.6 * size);
  put(x, shape(biquad(noise(0.16), 'lp', 240, 0.9), (t) => Math.exp(-t * 22)), 0, 1.7 * size);
  for (let i = 0; i < 7 * size; i++) put(x, bubble(380 + rnd() * 900, 0.05 + rnd() * 0.07), 0.05 + rnd() * s * 0.75, 0.22 + rnd() * 0.25);
  return fade(x, 0.05);
};
/** 木のきしみ。ひっかかっては、すべる */
const creak = (s = 0.35, f0 = 46, f1 = 88, v = 0.6): Buf => {
  const x = new Float32Array(sec(s + 0.05));
  let t = 0;
  while (t < s) {
    const u = t / s;
    put(x, modes(0.05, [[430 + 130 * u, 1, 0.03], [910 + 200 * u, 0.7, 0.022], [1750, 0.34, 0.014], [2900, 0.16, 0.01]], 0.0004), t, (0.5 + rnd() * 0.5) * Math.sin(Math.PI * Math.min(1, u * 1.1 + 0.05)) * v * 0.5);
    t += (1 / (f0 + (f1 - f0) * u)) * (0.8 + rnd() * 0.4);
  }
  return x;
};
/** 風を切る音 */
const whoosh = (s = 0.35, a = 500, b = 2200, v = 0.5): Buf => shape(biquad(noise(s), 'bp', (t) => a + (b - a) * Math.sin((Math.PI * t) / s), 1.3), (t) => Math.sin((Math.PI * t) / s) ** 1.5 * v * 1.7);
/** 紙をはじく */
const paper = (v = 0.6): Buf => mix(0.12, [shape(biquad(noise(0.05), 'bp', 3400, 0.8), (t) => Math.exp(-t * 90)), 0, v], [shape(biquad(noise(0.05), 'bp', 5200, 0.9), (t) => Math.exp(-t * 110)), 0.028, v * 0.7], [block(1900, 0.3), 0, 0.3]);
/** ブリキ */
const tin = (v = 0.6): Buf => mix(0.35, [modes(0.3, [[1180, 1, 0.16], [2270, 0.8, 0.12], [3390, 0.6, 0.1], [4870, 0.4, 0.07], [6900, 0.2, 0.04]], 0.0005), 0, 0.2 * v], [knock(420, 0.5, 0.1), 0, 0.5 * v]);
/** 縄がすべる */
const rope = (s = 0.3): Buf => shape(biquad(noise(s), 'bp', (t) => 1300 + 1800 * (t / s), 2), (t) => (0.6 + 0.4 * Math.sin(t * 210)) * Math.min(1, t / 0.02) * Math.min(1, (s - t) / 0.05) * 0.7);
const gull = (): Buf => {
  const cry = (s: number, f: number): Buf => {
    let ph = 0;
    return make(s, (t) => {
      const u = t / s;
      ph += (TAU * (f * (1 + 0.42 * Math.sin(Math.PI * Math.min(1, u * 1.5)) - 0.28 * u) + 28 * Math.sin(t * 190))) / SR;
      return (Math.sin(ph) + 0.5 * Math.sin(2 * ph) + 0.28 * Math.sin(3 * ph)) * Math.sin(Math.PI * u) ** 0.7 * 0.12;
    });
  };
  return mix(1.3, [cry(0.34, 1350), 0, 0.8], [cry(0.24, 1450), 0.4, 0.62], [cry(0.2, 1400), 0.68, 0.45], [cry(0.17, 1330), 0.92, 0.28]);
};
const bell = (f = 1050, s = 1.5): Buf => modes(s, [[f, 0.5, 1.5], [f * 2.02, 0.4, 0.9], [f * 2.98, 0.3, 0.7], [f * 4.2, 0.22, 0.45], [f * 5.4, 0.16, 0.3], [f * 0.5, 0.2, 1.3]], 0.0008).map((v) => v * 0.33) as Buf;
const rain = (s: number, n: number): Buf => {
  const x = new Float32Array(sec(s));
  for (let i = 0; i < n; i++) put(x, bubble(900 + rnd() * 2100, 0.03 + rnd() * 0.03, 1.3), rnd() * (s - 0.1), 0.15 + rnd() * 0.45);
  return x;
};
const horn = (s: number): Buf => {
  const x = new Float32Array(sec(s + 0.2));
  for (const [m, g] of [[midi('F2'), 1], [midi('C3'), 0.8], [midi('F2') + 0.06, 0.7]] as const) put(x, reed(m, s, 1, 0.95, -1.2), 0, g * 1.5);
  return x;
};
/** 節を、早口で */
const motif = (step: number, v = 0.85): Buf => {
  const x = new Float32Array(sec(step * 13 + 1.1));
  for (const [i, n] of [[0, 'G4'], [1, 'D5'], [4, 'E5'], [5, 'E5'], [6, 'F5'], [7, 'E5'], [8, 'D5'], [9, 'B4'], [10, 'C5']] as [number, string][]) {
    put(x, M(n, v), i * step, 1);
    put(x, marimba(midi(n) - 12, v * 0.7), i * step, 0.5);
  }
  put(x, slap(0.8), 10 * step, 0.7);
  put(x, thump(0.8), 10 * step, 0.7);
  return fade(x, 0.1);
};

export const THINGS: Record<string, () => Buf> = {
  tap: () => mix(0.09, [block(1050, 0.6), 0, 0.8], [knock(520, 0.4, 0.06), 0, 0.4]),
  coin: () => mix(0.3, [M('C6', 0.6), 0, 0.8]),
  ok: () => mix(0.7, [M('G5', 0.6), 0, 0.8], [M('C6', 0.7), 0.08, 0.9]),
  poke: () => mix(0.5, [knock(260, 0.9), 0, 1], [knock(260, 0.9), 0.16, 1]),
  card: () => paper(0.75),
  peek: () => mix(0.45, [creak(0.32, 38, 70, 0.6), 0, 1], [knock(300, 0.3), 0.3, 0.4]),
  hop: () => mix(0.24, [knock(205, 0.72, 0.16), 0, 0.9], [creak(0.08, 60, 90, 0.4), 0.03, 0.5]),
  take: () => mix(0.8, [creak(0.16, 50, 110, 0.7), 0, 1], [knock(170, 0.9), 0.1, 0.9], [splash(0.42, 0.7), 0.12, 0.62]),
  reveal: () => mix(0.8, [M('E5', 0.6), 0, 0.7], [M('G5', 0.65), 0.06, 0.7], [M('B5', 0.7), 0.12, 0.8]),
  gold: () => mix(1.4, [ring(0.9, 1.2), 0, 1], [M('C6', 0.7), 0, 0.7], [M('E6', 0.7), 0.07, 0.7], [M('G6', 0.75), 0.14, 0.7], [M('C7', 0.8), 0.21, 0.7], [ring(0.7, 1), 0.24, 0.8]),
  splash: () => splash(0.62, 1),
  drift: () => mix(1.3, [shape(biquad(noise(1.1), 'lp', (t) => 300 + 900 * Math.sin((Math.PI * t) / 1.1), 0.6), (t) => Math.sin((Math.PI * t) / 1.1) ** 2 * 0.55), 0, 1], [knock(180, 0.7), 0.78, 0.9], [bubble(420), 0.86, 0.5]),
  water: () => mix(0.36, [bubble(520, 0.13, 1.9), 0, 1.1], [bubble(760, 0.11, 1.8), 0.1, 0.9]),
  food: () => tin(0.9),
  turn: () => mix(1.3, [M('G4', 0.8), 0, 1], [M('D5', 0.9), 0.13, 1.1], [M('D4', 0.6), 0.13, 0.5], [block(820, 0.6), 0.13, 0.4]),
  yuka: () => motif(0.088, 0.9),
  talk: () => mix(0.24, [reed(midi('A4'), 0.05, 0.8, 0.5, 1), 0, 1], [reed(midi('E5'), 0.07, 0.8, 0.5, 1), 0.08, 1]),
  no: () => mix(0.5, [M('D4', 0.7), 0, 0.9], [M('G#3', 0.75), 0.1, 1.1], [block(520, 0.6), 0.1, 0.4]),
  deal: () => mix(1, [slap(0.8), 0, 0.8], [uke(midi('C4'), 0.8), 0.1, 1], [uke(midi('E4'), 0.8), 0.115, 1], [uke(midi('G4'), 0.8), 0.13, 1], [uke(midi('C5'), 0.8), 0.145, 1], [M('E5', 0.7), 0.1, 0.6]),
  stamp: () => mix(0.4, [thump(0.9), 0, 1], [paper(0.6), 0.01, 0.7], [knock(240, 0.6), 0, 0.5]),
  net: () => mix(0.6, [rope(0.26), 0, 0.45], [knock(420, 0.4), 0.06, 0.3], [knock(380, 0.4), 0.15, 0.3], [knock(460, 0.35), 0.21, 0.25]),
  throw: () => whoosh(0.36, 420, 1900, 0.6),
  harpoon: () => mix(0.7, [thump(0.9), 0, 0.8], [whoosh(0.24, 900, 3600, 0.6), 0.01, 0.8], [rope(0.34), 0.06, 0.4], [knock(330, 0.9), 0.27, 0.8]),
  cannon: () => mix(1.1, [thump(1), 0, 1.4], [shape(biquad(noise(0.9), 'lp', (t) => 260 + 3800 * Math.exp(-t * 26), 0.7), (t) => Math.exp(-t * 6.5)), 0, 1.1], [whoosh(0.5, 1800, 700, 0.3), 0.14, 0.7]),
  boom: () => mix(1.2, [thump(1), 0, 1.3], [shape(biquad(noise(0.7), 'lp', (t) => 400 + 3400 * Math.exp(-t * 14), 0.7), (t) => Math.exp(-t * 8)), 0, 0.9],
    ...Array.from({ length: 11 }, (_, i): [Buf, number, number] => [knock(260 + rnd() * 620, 0.7, 0.12), 0.04 + i * 0.035 + rnd() * 0.05, 0.6 - i * 0.04]), [splash(0.5, 0.8), 0.24, 0.5]),
  scrap: () => mix(0.8, [creak(0.14, 90, 140, 0.9), 0, 1], ...[0.1, 0.17, 0.22, 0.34].map((t): [Buf, number, number] => [knock(240 + rnd() * 320, 0.9, 0.14), t, 0.9]), [slap(0.9), 0.1, 0.7]),
  boat: () => mix(1.2, [creak(0.22, 34, 48, 0.5), 0, 0.8], [splash(0.4, 0.5), 0.1, 0.5], [creak(0.22, 34, 48, 0.5), 0.5, 0.7], [splash(0.4, 0.5), 0.6, 0.5]),
  crane: () => mix(1.1, ...Array.from({ length: 9 }, (_, i): [Buf, number, number] => [tin(0.4), i * 0.075, 0.55]), [creak(0.7, 26, 52, 0.6), 0, 0.8], [splash(0.45, 0.8), 0.56, 0.6]),
  day: () => mix(2, [gull(), 0.1, 0.9], [M('C5', 0.6), 0, 0.6], [M('E5', 0.6), 0.09, 0.6], [M('G5', 0.65), 0.18, 0.6], [M('D6', 0.6), 0.32, 0.6]),
  sky: () => mix(1.3, [M('G5', 0.55), 0, 0.7], [M('A5', 0.55), 0.09, 0.7], [M('D6', 0.6), 0.18, 0.8], [ring(0.5, 1), 0.18, 0.7]),
  rainy: () => mix(1.4, [rain(1.3, 42), 0, 1], [M('A5', 0.5), 0.05, 0.6], [M('E5', 0.5), 0.16, 0.6]),
  fog: () => mix(1.7, [reed(midi('Bb2'), 1.25, 1, 0.55, -1.5), 0, 2], [reed(midi('F2'), 1.25, 1, 0.55, -1.5), 0, 1.6]),
  dusk: () => mix(2, [M('A5', 0.55), 0, 0.6], [M('E5', 0.55), 0.16, 0.6], [M('C5', 0.55), 0.32, 0.6], [M('F4', 0.6), 0.5, 0.8], [M('A4', 0.5), 0.5, 0.6]),
  work: () => mix(0.7, [tin(0.5), 0, 0.6], [tin(0.5), 0.09, 0.6], [M('G4', 0.6), 0.12, 0.7], [M('C5', 0.65), 0.2, 0.7]),
  eat: () => mix(0.5, ...[0, 0.13, 0.25].map((t): [Buf, number, number] => [shape(biquad(noise(0.08), 'bp', 1500 + rnd() * 900, 0.8), (u) => Math.exp(-u * 46) * (0.5 + 0.5 * Math.sin(u * 330))), t, 0.6])),
  tired: () => mix(0.9, [brass([[0, midi('E4')], [0.7, midi('A3')]], 0.7, 0.55, 0.6), 0, 1]),
  heal: () => mix(1, [M('E5', 0.6), 0, 0.7], [M('A5', 0.65), 0.1, 0.8], [bubble(700, 0.12, 1.8), 0.05, 0.5]),
  thunder: () => mix(2.6, [shape(biquad(noise(0.35), 'hp', 700), (t) => Math.exp(-t * 17) * (0.6 + 0.4 * Math.sin(t * 160))), 0, 0.7],
    [shape(biquad(noise(2.5), 'lp', (t) => 110 + 520 * Math.exp(-t * 3.2), 0.8), (t) => Math.exp(-t * 1.7) * (0.65 + 0.35 * Math.sin(t * 17) * Math.sin(t * 7.3))), 0.03, 3]),
  dice: () => mix(1.35, ...Array.from({ length: 12 }, (_, i): [Buf, number, number] => [knock(640 + rnd() * 460, 0.55, 0.06), i * 0.055 + rnd() * 0.02 + (i > 8 ? (i - 8) * 0.075 : 0), 0.62])),
  wash: () => mix(1.7, [shape(biquad(noise(1.5), 'lp', (t) => 380 + 3900 * Math.sin((Math.PI * Math.min(1, t / 0.9)) / 1.2) ** 2 * Math.exp(-t * 1.4), 0.6), (t) => Math.min(1, t / 0.16) * Math.exp(-Math.max(0, t - 0.2) * 3.3)), 0, 1.4], [creak(0.3, 40, 100, 0.8), 0.04, 0.9], [knock(130, 0.9, 0.3), 0.3, 0.9]),
  split: () => mix(1, [uke(midi('G3'), 1, 0.5), 0, 1], [creak(0.12, 100, 150, 0.8), 0.02, 0.9], [M('F#4', 0.6), 0.14, 0.7], [M('C4', 0.65), 0.24, 0.8]),
  join: () => mix(0.9, [knock(190, 0.9), 0, 0.9], [M('C5', 0.6), 0.07, 0.8], [M('G5', 0.65), 0.17, 0.8]),
  bell: () => mix(2, [bell(), 0, 1], [bell(), 0.28, 0.9]),
  horn: () => horn(1.7),
};
export const thing = (name: string): Buf => {
  let n = 17;
  for (const c of name) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  reseed(n);
  return THINGS[name]!();
};
