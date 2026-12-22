// 画面の部品。紙の枠、板、判子の記号。
import { INK, PAPER, Sheet, at, box, boxLine, circ, cut, fade, line, oval, path, poly, ring } from './ink.ts';
import type { G } from './ink.ts';

const K = INK.sumi;

/** 9分割で伸ばす枠。72×72、角は 24 */
export const FRAME = 72;
export const FRAMES: Record<string, (s: Sheet) => void> = {
  paper(s) {
    s.base(PAPER, (g) => box(g, 2, 2, 68, 68, 4), { rough: 0.45 });
    s.ink(K, (g) => { boxLine(g, 5.4, 5.4, 61.2, 61.2, 2.6, 1.5); boxLine(g, 8.4, 8.4, 55.2, 55.2, 1.4, 0.65); }, { rough: 0.3 });
  },
  plain(s) {
    s.base(PAPER, (g) => box(g, 2, 2, 68, 68, 5), { rough: 0.45 });
    s.ink(K, (g) => boxLine(g, 3.4, 3.4, 65.2, 65.2, 4, 1.9), { rough: 0.3 });
  },
  shu: (s) => slab(s, INK.shu, '#8f2a1c'),
  ai: (s) => slab(s, INK.ai, '#123350'),
  yama: (s) => slab(s, INK.yama, '#a87413'),
  kami: (s) => slab(s, '#fbf4e2', '#c9b88e'),
  matsu: (s) => slab(s, INK.matsu, '#24502f'),
  wood(s) {
    s.base('#7d4f2c', (g) => box(g, 2, 2, 68, 68, 5), { rough: 0.5 });
    s.base('#c98f52', (g) => box(g, 2, 2, 68, 63, 5), { rough: 0.5 });
    s.ink(INK.kuri, (g) => { for (let i = 0; i < 9; i++) line(g, `M${7 + (i * 13) % 17} ${9 + i * 6} q${14} ${(i % 3) - 1} ${34 + (i * 7) % 16} 0`, 0.6); }, { tone: 0.55 });
    s.ink(K, (g) => { boxLine(g, 2.8, 2.8, 66.4, 66.4, 5, 2); line(g, 'M3 64 Q4 65.4 8 65.4 L64 65.4 Q68 65.4 69 64', 1.4); for (const [x, y] of [[9, 9], [63, 9], [9, 58], [63, 58]] as const) circ(g, x, y, 1.5); });
  },
  dark(s) {
    s.base('#1f2a33', (g) => box(g, 2, 2, 68, 68, 5), { rough: 0.5 });
    s.base(PAPER, (g) => boxLine(g, 6, 6, 60, 60, 2.6, 0.9), { rough: 0.3, tone: 0.75 });
  },
};
/** 押すと沈む厚みのある札 */
function slab(s: Sheet, face: string, side: string): void {
  s.base(side, (g) => box(g, 2, 6, 68, 64, 6), { rough: 0.4 });
  s.base(face, (g) => box(g, 2, 2, 68, 63, 6), { rough: 0.4, wear: 0.16 });
  s.ink(K, (g) => { boxLine(g, 3, 3, 66, 66, 6, 2); line(g, 'M3 60 Q3.4 65.6 9 65.6 L63 65.6 Q68.6 65.6 69 60', 1.3); }, { rough: 0.3 });
  s.base('#ffffff', (g) => line(g, 'M8 6.4 L64 6.4', 1), { tone: 0.35 });
}

/** 盤の上の目印。108×94 */
export function mark(s: Sheet, color: string): void {
  s.base(PAPER, (g) => boxLine(g, 7, 7, 94, 80, 7, 8), { rough: 0.5 });
  s.base(color, (g) => { boxLine(g, 7, 7, 94, 80, 7, 4.6); cut(g, () => { box(g, 38, 0, 32, 94); box(g, 0, 32, 108, 30); }); }, { rough: 0.5 });
}

// ---------------------------------------------------------------- 記号。1色で描き、画面で好きな色に染める。48×48

const O = (g: G, d: string, w = 4.2): void => line(g, d, w);
export const ICONS: Record<string, (g: G) => void> = {
  foot(g) { // 下駄の足あと
    for (const [x, y] of [[14, 28], [33, 18]] as const) at(g, x, y, 8, 1, () => { box(g, -7, -12, 14, 25, 6.4); cut(g, () => { box(g, -9, -4.6, 18, 2.6); box(g, -9, 5, 18, 2.6); }); });
  },
  take(g) { // 箱をのせた手
    boxLine(g, 14, 4, 23, 16, 2, 4); O(g, 'M15 12 L36 12', 2.2);
    path(g, 'M2 31 L11 26.6 C14 25 17 25 20 26.6 L30 26.6 C34.6 26.6 34.6 33 30 33 L23 33 L23 35 L31.6 35 L41 27.6 C45.4 24.6 48.6 30 45 33 L34 42.6 C32.4 44 30.6 44.6 28.4 44.6 L12 44.6 L2 47Z');
  },
  float(g) { boxLine(g, 11, 6, 26, 19, 2, 4); O(g, 'M12 15.6 L36 15.6', 2.4); O(g, 'M4 34 q5 -5 10 0 t10 0 t10 0 t10 0 M4 43 q5 -5 10 0 t10 0 t10 0 t10 0', 3.6); },
  water(g) { path(g, 'M24 4 C32 15 38 22.6 38 30 A14 14 0 0 1 10 30 C10 22.6 16 15 24 4Z'); cut(g, () => O(g, 'M17.4 29 C17.4 33 19.6 36 23 37', 3)); },
  food(g) { at(g, 23.4, 24, 0, 1.12, () => { path(g, 'M-17 0 C-10 -11 5 -12 12 -1.5 L20 -9 C18.5 -2.5 18.5 2.5 20 9 L12 1.5 C5 12 -10 11 -17 0Z'); cut(g, () => { circ(g, -10, -1.6, 1.9); O(g, 'M-4 -6 C-1.8 -2 -1.8 2 -4 6 M3 -4 C4.6 -1.4 4.6 1.4 3 4', 1.9); }); }); },
  deal(g) { O(g, 'M6 16 L36 16 M28 7 L37.6 16 L28 25', 4.4); O(g, 'M42 33 L12 33 M20 24 L10.4 33 L20 42', 4.4); },
  tool(g) { at(g, 24, 24, 45, 1, () => { box(g, -3.4, -6, 6.8, 27, 2.6); path(g, 'M-11 -20 L-4 -20 L-4 -12 L4 -12 L4 -20 L11 -20 L11 -10 C11 -4 6 -1.6 0 -1.6 C-6 -1.6 -11 -4 -11 -10Z'); }); },
  end(g) { O(g, 'M5 24 L32 24 M20 11 L33 24 L20 37', 5); box(g, 39, 8, 5, 32, 2); },
  card(g) { at(g, 24, 24, -8, 1, () => { boxLine(g, -12, -17, 24, 34, 3, 4); path(g, 'M0 -8.6 L2.6 -2.6 L9 -2 L4 2.4 L5.6 8.8 L0 5.4 L-5.6 8.8 L-4 2.4 L-9 -2 L-2.6 -2.6Z'); }); },
  tired(g) { O(g, 'M24 25 C24 21 30 21.6 30 26 C30 32 20 33 18 26 C15.6 16 27 11 34 16 C42 22 40 38 26 40 C14 41 7 32 8 22', 3.8); },
  mail(g) { boxLine(g, 5, 11, 38, 27, 2.4, 4); O(g, 'M7 14 L24 28 L41 14', 3.6); },
  storm(g) { path(g, 'M12 25 C4 25 4 14 12 14 C12 5 26 3 30 10 C38 7 45 14 42 20 C42 24 39 25 36 25Z'); path(g, 'M25 23 L14 36 L22 36 L17 47 L33 32 L25 32 L31 23Z'); cut(g, () => O(g, 'M12.6 38 L23 24.6 M33 24.6 L27.6 31', 0.1)); },
  menu(g) { for (const y of [12, 24, 36]) box(g, 6, y - 2.6, 36, 5.2, 2); },
  close(g) { O(g, 'M10 10 L38 38 M38 10 L10 38', 5.4); },
  back(g) { O(g, 'M41 24 L10 24 M21 11 L8 24 L21 37', 5); },
  next(g) { O(g, 'M7 24 L38 24 M27 11 L40 24 L27 37', 5); },
  skip(g) { O(g, 'M10 11 L23 24 L10 37 M25 11 L38 24 L25 37', 5.4); },
  past(g) { O(g, 'M9.6 24 A15 15 0 1 1 14.6 36 M3.4 16.4 L9.6 24 L17.4 18.2', 4.6); O(g, 'M24.8 15.6 L24.8 25.6 L32 29.6', 4); },
  eye(g) { path(g, 'M3 24 C11 9 37 9 45 24 C37 39 11 39 3 24Z'); cut(g, () => circ(g, 24, 24, 9.4)); circ(g, 24, 24, 5); },
  gear(g) { for (let i = 0; i < 8; i++) at(g, 24, 24, i * 45, 1, () => box(g, -4, -21, 8, 11, 1.6)); circ(g, 24, 24, 15); cut(g, () => circ(g, 24, 24, 6.4)); },
  bubble(g) { path(g, 'M24 5 C38 5 45 12 45 21 C45 30 37 36 26 36 L13 45 L16 34.6 C8 32 3 27 3 21 C3 12 10 5 24 5Z'); cut(g, () => { for (const x of [14, 24, 34]) circ(g, x, 21, 2.9); }); },
  bell(g) { path(g, 'M24 5 C34 5 37 13 37 21 C37 29 40 31 42 34 L6 34 C8 31 11 29 11 21 C11 13 14 5 24 5Z'); circ(g, 24, 40, 4.8); circ(g, 24, 5, 3.2); },
  people(g) { for (const [x, k] of [[15, 1], [34, 0.88]] as const) at(g, x, 44, 0, k, () => { circ(g, 0, -30, 8.6); path(g, 'M-6.6 -20 L6.6 -20 L10 0 L-10 0Z'); }); },
  person(g) { circ(g, 24, 14, 10.4); path(g, 'M16 26 L32 26 L36.4 45 L11.6 45Z'); },
  book(g) { path(g, 'M23 11 C18 6 9 6 4 9 L4 40 C9 37 18 37 23 42Z'); path(g, 'M25 11 C30 6 39 6 44 9 L44 40 C39 37 30 37 25 42Z'); cut(g, () => O(g, 'M9 17 L18 18 M9 25 L18 26 M39 17 L30 18 M39 25 L30 26', 2.4)); },
  whole(g) { O(g, 'M7 17 L7 7 L17 7 M31 7 L41 7 L41 17 M41 31 L41 41 L31 41 M17 41 L7 41 L7 31', 5); box(g, 18, 18, 12, 12, 1.6); },
  sound(g) { path(g, 'M4 17 L13 17 L25 7 L25 41 L13 31 L4 31Z'); O(g, 'M31 17 C35 21 35 27 31 31 M36.6 11 C44 18 44 30 36.6 37', 4); },
  mute(g) { path(g, 'M4 17 L13 17 L25 7 L25 41 L13 31 L4 31Z'); O(g, 'M31 18 L43 30 M43 18 L31 30', 4.4); },
  share(g) { O(g, 'M24 30 L24 7 M15 15 L24 5.6 L33 15', 4.4); O(g, 'M12 22 L8 22 L8 42 L40 42 L40 22 L36 22', 4.4); },
  link(g) { O(g, 'M19 29 L29 19', 4.4); O(g, 'M22 14 L28 8.6 C33 4 44 14 39 20 L34 26 M26 34 L20 39.4 C15 44 4 34 9 28 L14 22', 4.4); },
  split(g) { O(g, 'M22 14 L28 8.6 C33 4 44 14 39 20 L34 26 M26 34 L20 39.4 C15 44 4 34 9 28 L14 22', 4.4); O(g, 'M12 8 L15 14 M6 14 L12 16 M36 40 L33 34 M42 34 L36 32', 3); },
  swap(g) { O(g, 'M15 40 L15 10 M5 19 L15 8.6 L25 19', 4.6); O(g, 'M33 8 L33 38 M23 29 L33 39.4 L43 29', 4.6); },
  flag(g) { box(g, 9, 4, 5, 41, 2); path(g, 'M14 7 C22 2 30 12 42 7 L42 27 C30 32 22 22 14 27Z'); },
  clock(g) { ring(g, 24, 25, 17, 4.4); O(g, 'M24 15 L24 26 L31 30', 4); box(g, 19, 2, 10, 5, 1.6); },
  copy(g) { boxLine(g, 6, 14, 24, 28, 2.6, 4); O(g, 'M17 8 L17 6 L42 6 L42 33 L36 33', 4); },
  sun(g) { circ(g, 24, 24, 9.4); for (let i = 0; i < 8; i++) at(g, 24, 24, i * 45, 1, () => box(g, -2.2, -21, 4.4, 8, 1.6)); },
  noon(g) { g.save(); g.beginPath(); g.rect(0, 0, 48, 31); g.clip(); circ(g, 24, 31, 11); for (let i = -3; i <= 3; i++) at(g, 24, 31, i * 30, 1, () => box(g, -2.2, -25, 4.4, 9, 1.6)); g.restore(); box(g, 4, 34, 40, 4.6, 2); box(g, 12, 41, 24, 4, 2); },
  moon(g) { path(g, 'M30 5 C16 6 7 16 9 28 C11 40 25 46 36 39 C24 38 18 30 19 21 C20 13 24 8 30 5Z'); path(g, 'M36 10 L38 16 L44 18 L38 20 L36 26 L34 20 L28 18 L34 16Z'); },
  check(g) { O(g, 'M7 25 L19 37 L42 10', 6.4); },
  lock(g) { box(g, 9, 21, 30, 23, 3); O(g, 'M15 21 L15 14 C15 3 33 3 33 14 L33 21', 4.4); cut(g, () => { circ(g, 24, 30, 3.4); box(g, 22.4, 31, 3.2, 7); }); },
  crown(g) { path(g, 'M5 14 L15 23 L24 7 L33 23 L43 14 L39 40 L9 40Z'); cut(g, () => box(g, 11, 33, 26, 2.6)); },
  net(g) { ring(g, 24, 24, 19, 3.6); ring(g, 24, 24, 10, 2.4); O(g, 'M24 5 L24 43 M5 24 L43 24 M10.6 10.6 L37.4 37.4 M37.4 10.6 L10.6 37.4', 2.4); },
  scrap(g) { at(g, 24, 24, -10, 1, () => { boxLine(g, -19, -13, 15, 22, 1.6, 3.6); }); at(g, 24, 24, 12, 1, () => { boxLine(g, 5, -11, 15, 22, 1.6, 3.6); }); O(g, 'M24 4 L22 12 L27 17 L21.6 25 L26.6 31 L24 44', 2.8); },
  plus(g) { O(g, 'M24 9 L24 39 M9 24 L39 24', 6); },
  minus(g) { O(g, 'M9 24 L39 24', 6); },
  wish(g) { path(g, 'M9 12 L20 12 L20 4 L28 4 L28 12 L39 12 L39 44 L9 44Z'); cut(g, () => { circ(g, 24, 9, 2.2); O(g, 'M16 22 L32 22 M16 29 L32 29 M16 36 L26 36', 3); }); },
};
export const icon = (s: Sheet, name: string): void => {
  s.ink('#000000', (g) => ICONS[name]!(g), { rough: 0.35, wear: 0.12 });
};

/** 紙のざらつき。並べて敷く 128×128 */
export function grain(size: number): OffscreenCanvas {
  // 端と端がつながる模様。粗い目と細かい目を重ねる
  const c = new OffscreenCanvas(size, size);
  const g = c.getContext('2d')!;
  const im = g.createImageData(size, size);
  const hash = (x: number, y: number, n: number): number => {
    let h = Math.imul(x * 374761393 + y * 668265263 + n * 1274126177, 1);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const soft = (t: number): number => t * t * (3 - 2 * t);
  const noise = (x: number, y: number, n: number, seed: number): number => {
    const [fx, fy] = [(x / size) * n, (y / size) * n];
    const [ix, iy] = [Math.floor(fx), Math.floor(fy)];
    const [u, v] = [soft(fx - ix), soft(fy - iy)];
    const h = (a: number, b: number): number => hash((ix + a) % n, (iy + b) % n, seed);
    return (h(0, 0) * (1 - u) + h(1, 0) * u) * (1 - v) + (h(0, 1) * (1 - u) + h(1, 1) * u) * v;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const v = (noise(x, y, 6, 1) - 0.5) * 5 + (noise(x, y, 34, 2) - 0.5) * 5 + (noise(x, y, 96, 3) - 0.5) * 7 + (hash(x, y, 4) - 0.5) * 7 + (hash(x, y, 5) > 0.9985 ? -20 : 0);
      const i = (y * size + x) * 4;
      im.data[i] = 243 + v;
      im.data[i + 1] = 231 + v;
      im.data[i + 2] = 203 + v * 1.2;
      im.data[i + 3] = 255;
    }
  }
  g.putImageData(im, 0, 0);
  return c;
}

/** アプリの絵柄 512。safe なら縁を広くとる */
export function appIcon(s: Sheet, safe: boolean): void {
  const k = safe ? 0.8 : 1;
  s.base('#2b8a88', (g) => box(g, 0, 0, 128, 128), { rough: 0, wear: 0 });
  s.ink('#1c6466', (g) => { fade(g, 0, 60, 0, 128, 0, 1); box(g, 0, 0, 128, 128); }, { dots: { cell: 4.4, angle: 45 }, wear: 0 });
  const T = (d: (g: G) => void) => (g: G): void => at(g, 64, 64, 0, k, () => { g.translate(-64, -64); d(g); });
  s.base('#fbf6e6', T((g) => { for (const [r, w] of [[8, 3.4], [16, 2.6]] as const) boxLine(g, 22 - r, 22 - r, 84 + r * 2, 92 + r * 2, 10 + r, w); }), { rough: 0.5 });
  s.base('#a8713f', T((g) => box(g, 20, 88, 88, 26, 3)));
  s.base('#dcaa6b', T((g) => box(g, 20, 18, 88, 74, 3)));
  s.ink(INK.kuri, T((g) => { for (let i = 0; i < 12; i++) line(g, `M${26 + ((i * 31) % 34)} ${23 + i * 5.8} q16 ${(i % 3) - 1} ${26 + ((i * 17) % 14)} 0`, 0.6); }), { tone: 0.5 });
  s.ink(K, T((g) => {
    for (let i = 1; i < 4; i++) line(g, `M21 ${18 + i * 18.5} L107 ${18 + i * 18.5}`, 1.2);
    line(g, 'M21 102.6 L107 102.6', 1.2);
    boxLine(g, 20, 18, 88, 74, 3, 2.8); boxLine(g, 20, 92, 88, 22, 3, 2.8);
    for (let i = 0; i < 4; i++) for (const x of [25.4, 102.6]) circ(g, x, 27.4 + i * 18.5, 1.3);
  }));
  s.base(INK.shu, T((g) => {
    line(g, 'M64 25 L64 33', 9);
    line(g, 'M36 36 L93 36', 8.4);
    line(g, 'M39 36 L39 60 C39 71 37 78 32 85', 8.4);
    line(g, 'M51 54 L95 54', 7.8);
    line(g, 'M73 46 L73 86', 8.4);
    line(g, 'M71 57 C66 67 60 74 52 79', 7.4);
    line(g, 'M75 57 C80 67 86 74 94 79', 7.4);
  }), { rough: 0.3, wear: 0.25 });
}
export { oval, poly };
