// 天気の札、道具の札、船、サイコロ、小物、題字
import type { Tool, Weather } from '../src/rules/cards.ts';
import { INK, PAPER, Sheet, at, box, boxLine, circ, cut, fade, line, oval, ovalLine, path, poly, rays, ring, wave } from './ink.ts';
import type { G, Plate } from './ink.ts';
import { flag } from './things.ts';

const K = INK.sumi;
const SHADE: Plate = { dots: { cell: 2.2, angle: 45 }, wear: 0.05, rough: 0.05, tone: 0.5 };
const off = (x: number, y: number, o: Plate = {}): Plate => ({ off: [x, y], ...o });

// ---------------------------------------------------------------- 天気 160×100

export const SKY = { w: 160, h: 100 };
const sky = (s: Sheet, color: string, extra?: (g: G) => void): void => {
  s.base(PAPER, (g) => box(g, 0.8, 0.8, 158.4, 98.4, 3.5), { rough: 0.3 });
  s.ink(color, (g) => { box(g, 6.5, 6.5, 147, 87, 1.5); if (extra) cut(g, extra); }, off(0.35, -0.25, { wear: 0.4 }));
};
const rim = (s: Sheet): void => void s.ink(K, (g) => { boxLine(g, 4, 4, 152, 92, 2.6, 1.3); boxLine(g, 7, 7, 146, 86, 1.4, 0.6); });
const win = (g: G, draw: () => void): void => { g.save(); g.beginPath(); g.rect(6.5, 6.5, 147, 87); g.clip(); draw(); g.restore(); };
const FISH = 'M-17 0 C-10 -9 5 -10 12 -1.5 L20 -8 C18.5 -2.5 18.5 2.5 20 8 L12 1.5 C5 10 -10 9 -17 0Z';
const FIN = 'M-5.4 -5.4 C-3.4 -2 -3.4 2 -5.4 5.4 M1 -3 C2.4 -1 2.4 1 1 3 M5.5 -2.4 C6.6 -0.8 6.6 0.8 5.5 2.4';
const DROP = 'M0 -11 C5 -4 8.6 1 8.6 5.4 A8.6 8.6 0 0 1 -8.6 5.4 C-8.6 1 -5 -4 0 -11Z';
const sea = (y: number, step: number, d: number): string => {
  let p = `M-4 ${y}`;
  for (let x = -4; x < 168; x += step) p += ` q${step / 4} ${-d} ${step / 2} 0 t${step / 2} 0`;
  return `${p} L168 104 L-4 104Z`;
};
const smallCrate = (s: Sheet, x: number, y: number, k: number, deg = 0): void => {
  s.base('#d9a566', (g) => at(g, x, y, deg, k, () => box(g, -12, -11, 24, 15, 1)), { rough: 0.12 });
  s.base('#a8713f', (g) => at(g, x, y, deg, k, () => box(g, -12, 4, 24, 8, 1)), { rough: 0.12 });
  s.ink(K, (g) => at(g, x, y, deg, k, () => { boxLine(g, -12, -11, 24, 15, 1, 1.7); boxLine(g, -12, 4, 24, 8, 1, 1.7); line(g, 'M-12 -6 L12 -6 M-12 -1 L12 -1', 0.9); }));
};

export const SKIES: Record<Weather, (s: Sheet) => void> = {
  rain(s) {
    sky(s, INK.mizu, (g) => win(g, () => rays(g, 80, 30, 24, 120, 26, 0.5, 0.4)));
    s.ink(INK.ai, (g) => win(g, () => path(g, sea(80, 20, 4))), { tone: 0.95 });
    const cloud = 'M34 44 C20 44 18 28 32 26 C32 12 54 8 62 18 C70 6 96 6 100 19 C112 12 128 20 125 31 C138 33 136 46 124 46Z';
    s.base(PAPER, (g) => path(g, cloud), { rough: 0.15 });
    s.ink(INK.ai, (g) => { fade(g, 0, 22, 0, 48, 0, 0.9); path(g, cloud); }, SHADE);
    s.ink(K, (g) => { line(g, cloud, 2.3); line(g, 'M46 33 C48 26 58 25 62 31 M86 29 C90 21 102 23 103 30', 1.7); });
    const drops: [number, number, number][] = [[42, 60, 0.72], [60, 66, 1], [80, 60, 0.82], [99, 67, 1.05], [117, 60, 0.75], [70, 80, 0.5], [109, 81, 0.5], [50, 80, 0.45]];
    s.base(PAPER, (g) => { for (const [x, y, k] of drops) at(g, x, y, 0, k * 1.22, () => path(g, DROP)); });
    s.ink(INK.nami, (g) => { for (const [x, y, k] of drops) at(g, x, y, 0, k, () => path(g, DROP)); }, off(0.4, 0.3));
    s.ink(K, (g) => { for (const [x, y, k] of drops) at(g, x, y, 0, k, () => line(g, DROP, 1.8 / k)); });
    s.base(PAPER, (g) => { for (const [x, y, k] of drops) at(g, x, y, 0, k, () => line(g, 'M-4 3 C-4.4 6 -3 8.6 -0.6 9.6', 1.7)); });
    rim(s);
  },
  shoal(s) {
    sky(s, INK.ai, (g) => win(g, () => { for (const [x, y] of [[20, 24], [140, 20], [132, 84], [30, 82], [84, 14], [90, 88]] as const) { ring(g, x, y, 2.6, 1); ring(g, x + 6, y - 5, 1.5, 0.9); } }));
    s.ink(INK.nami, (g) => win(g, () => { fade(g, 0, 10, 0, 90, 0.9, 0); box(g, 6, 6, 148, 88); }), { dots: { cell: 3, angle: 30 }, tone: 0.7, wear: 0 });
    const school: [number, number, number, number, boolean][] = [];
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) school.push([29 + c * 34 + (r % 2) * 16 - 4, 24 + r * 17.4, -4 + ((r * 5 + c * 3) % 5) * 2, 0.76, r === 2 && c === 1]);
    for (const [x, y, a, k, odd] of school) {
      if (x > 150) continue;
      s.base(PAPER, (g) => win(g, () => at(g, x, y, odd ? 180 + a : a, k * 1.1, () => path(g, FISH))));
      s.ink(odd ? INK.shu : INK.yama, (g) => win(g, () => at(g, x, y, odd ? 180 + a : a, k, () => path(g, FISH))), off(0.4, 0.3));
      s.ink(K, (g) => win(g, () => at(g, x, y, odd ? 180 + a : a, k, () => { line(g, FISH, 1.7); line(g, FIN, 1.3); circ(g, -10.5, odd ? 1.4 : -1.4, 1.7); })));
    }
    rim(s);
  },
  wreck(s) {
    sky(s, INK.momo, (g) => win(g, () => circ(g, 122, 30, 14)));
    s.ink(INK.shu, (g) => circ(g, 122, 30, 12), { tone: 0.95 });
    s.ink(INK.murasaki, (g) => win(g, () => path(g, 'M0 26 q20 -8 40 0 t40 0 l0 -30 l-80 0Z')), { tone: 0.35, dots: { cell: 2.6, angle: 20 } });
    const hull = 'M22 63 L34 88 L112 98 L124 50 C112 58 90 64 70 65 L44 66Z';
    s.base(PAPER, (g) => win(g, () => { path(g, hull); line(g, 'M70 66 L56 14', 5); }));
    s.ink(INK.cha, (g) => win(g, () => path(g, hull)), off(0.4, 0.3));
    s.base(INK.cha, (g) => { line(g, 'M70 66 L57 16', 3.6); line(g, 'M58 26 L78 21 M62 40 L88 33', 2.6); });
    s.base(PAPER, (g) => path(g, 'M60 28 L77 23.4 C80 30 80 33 86 35 L64 41 C66 36 60 34 60 28Z'), { rough: 0.2 });
    s.ink(K, (g) => win(g, () => {
      line(g, hull, 2.3);
      line(g, 'M71.8 66 L58.6 16 M68.2 66 L55.4 17 M57 14.8 L58.6 16', 1.3);
      line(g, 'M60 28 L77 23.4 C80 30 80 33 86 35 L64 41 C66 36 60 34 60 28Z', 1.5);
      line(g, 'M28 72 C54 74 92 72 121 60 M31 80 C56 83 92 82 118 72', 1.3);
      path(g, 'M84 71 L93 69 L95 78 L90 80 L88 85 L82 80Z');
      line(g, 'M57 17 L30 63 M57 17 L112 56', 0.8);
    }));
    s.ink(K, (g) => win(g, () => { fade(g, 60, 0, 124, 0, 0, 0.9); path(g, hull); }), SHADE);
    s.base(INK.nami, (g) => win(g, () => path(g, sea(82, 22, 4.4))), { rough: 0.2 });
    smallCrate(s, 137, 76, 0.86, -9);
    s.base(INK.ai, (g) => win(g, () => path(g, sea(89, 18, 3.4))), { rough: 0.2 });
    s.base(PAPER, (g) => win(g, () => { wave(g, 6, 154, 85.4, 1.3, 17, 1.3, 3); }), { rough: 0.2 });
    rim(s);
  },
  fog(s) {
    sky(s, '#a9b5ae');
    s.ink(K, (g) => win(g, () => {
      for (const [x, y, k] of [[48, 64, 1.2], [77, 66, 1.2], [106, 60, 1.2]] as const) at(g, x, y, 0, k, () => { box(g, -12, -11, 24, 23, 1); });
      at(g, 77, 40, 0, 1, () => { circ(g, 0, 0, 9); path(g, 'M-6 6 L6 6 L9 20 L-9 20Z'); box(g, -11, -12, 22, 6, 2); });
      box(g, 105, 26, 2.4, 24); path(g, 'M107 26 L122 31 L107 36Z');
    }), { tone: 0.62, wear: 0.4 });
    s.base('#e9e3cd', (g) => win(g, () => {
      for (const [x, y, w] of [[2, 22, 70], [64, 32, 96], [18, 47, 74], [84, 55, 80], [-6, 66, 92], [60, 78, 110], [4, 84, 60]] as const) box(g, x, y, w, 7.4, 3.7);
    }), { tone: 0.94, rough: 0.5 });
    s.ink(K, (g) => win(g, () => {
      for (const [x, y, w] of [[2, 22, 70], [64, 32, 96], [18, 47, 74], [84, 55, 80], [-6, 66, 92], [60, 78, 110], [4, 84, 60]] as const) line(g, `M${x + 9} ${y + 7.4} L${x + w - 14} ${y + 7.4}`, 1);
    }), { tone: 0.7 });
    rim(s);
  },
  trader(s) {
    sky(s, INK.yama, (g) => win(g, () => rays(g, 80, 74, 30, 130, 30, 0.5, 0.36)));
    s.ink(INK.nami, (g) => win(g, () => path(g, sea(80, 22, 4))));
    s.base('#d9a566', (g) => { box(g, 24, 70, 112, 9, 3); }, { rough: 0.2 });
    s.base('#a8713f', (g) => { for (let i = 0; i < 8; i++) circ(g, 31 + i * 14, 80, 5); });
    s.ink(K, (g) => { boxLine(g, 24, 70, 112, 9, 3, 2); for (let i = 0; i < 8; i++) { ring(g, 31 + i * 14, 80, 5, 1.7); ring(g, 31 + i * 14, 80, 1.8, 0.9); } });
    // 日よけ
    const awn = 'M30 27 L38 14 L104 14 L112 27Z';
    s.base('#8a5a35', (g) => { box(g, 35, 26, 3.4, 45); box(g, 104, 26, 3.4, 45); });
    s.base(PAPER, (g) => { path(g, awn); for (let i = 0; i < 6; i++) circ(g, 36.8 + i * 13.7, 27, 6.8); });
    s.ink(INK.shu, (g) => { for (let i = 0; i < 6; i += 2) { path(g, `M${30 + i * 13.67} 27 L${38 + i * 11} 14 L${49 + i * 11} 14 L${43.67 + i * 13.67} 27Z`); circ(g, 36.8 + i * 13.7, 27, 6.8); } }, off(0.4, 0.2));
    s.ink(K, (g) => { line(g, awn, 2); for (let i = 0; i < 6; i++) { g.lineWidth = 2; g.beginPath(); g.arc(36.8 + i * 13.7, 27, 6.8, 0, Math.PI); g.stroke(); } boxLine(g, 35, 34, 3.4, 37, 0, 1.3); boxLine(g, 104, 34, 3.4, 37, 0, 1.3); });
    // 商人
    s.base('#2f6f6a', (g) => path(g, 'M58 72 C58 56 63 53 71 53 C79 53 84 56 84 72Z'));
    s.base('#f1cf9d', (g) => circ(g, 71, 46, 9.4));
    s.base('#d9a566', (g) => path(g, 'M55 42 C62 38 68 31 71 31 C74 31 80 38 87 42Z'));
    s.ink(K, (g) => {
      line(g, 'M58 72 C58 56 63 53 71 53 C79 53 84 56 84 72', 2);
      ring(g, 71, 46, 9.4, 1.9); line(g, 'M55 42 C62 38 68 31 71 31 C74 31 80 38 87 42Z', 2);
      line(g, 'M65.6 46.6 l4 0.6 M72.8 47.2 l4 -0.6 M67 52 q4 2.6 8 -0.6', 1.5);
      line(g, 'M66 50 q5 -2.4 10 0', 1.5);
    });
    smallCrate(s, 49, 61, 0.72);
    smallCrate(s, 95, 61, 0.72);
    s.base(PAPER, (g) => box(g, 116, 22, 17, 40, 1));
    s.base('#8a5a35', (g) => box(g, 133, 16, 2.8, 56));
    s.ink(INK.shu, (g) => { g.font = '15px Kanban'; g.textAlign = 'center'; g.fillText('何', 124.5, 38); g.fillText('でも', 124.5, 55); }, { rough: 0.1 });
    s.ink(K, (g) => { boxLine(g, 116, 22, 17, 40, 1, 1.6); boxLine(g, 133, 16, 2.8, 56, 0, 1.2); });
    s.base(PAPER, (g) => win(g, () => wave(g, 6, 154, 89, 1.4, 18, 1.5, 3)), { rough: 0.2 });
    rim(s);
  },
  clear(s) {
    sky(s, '#7fcabf', (g) => win(g, () => { for (const [a, b] of [[16, 26], [44, 62], [86, 96], [118, 140]] as const) poly(g, [a, 22, b, 22, b - 22, 96, a - 30, 96]); }));
    s.ink(INK.nami, (g) => win(g, () => { fade(g, 0, 26, 0, 94, 0, 0.95); box(g, 6, 24, 148, 72); }), { dots: { cell: 2.6, angle: 35 }, tone: 0.8, wear: 0 });
    s.base('#e7cf95', (g) => win(g, () => path(g, 'M0 84 C30 76 50 86 80 82 C110 78 130 86 166 80 L166 104 L0 104Z')), { rough: 0.2 });
    s.ink(K, (g) => win(g, () => line(g, 'M0 84 C30 76 50 86 80 82 C110 78 130 86 166 80', 1.8)));
    smallCrate(s, 52, 72, 1.12, -10);
    smallCrate(s, 108, 73, 1.12, 8);
    s.base(PAPER, (g) => { g.font = '17px Kanban'; g.textAlign = 'center'; at(g, 52, 72, -10, 1.12, () => g.fillText('？', 0, 2)); at(g, 108, 73, 8, 1.12, () => g.fillText('？', 0, 2)); }, { rough: 0.05 });
    for (const [x, y, a, c] of [[80, 50, 4, INK.shu], [124, 44, 176, INK.yama], [30, 46, -6, INK.yama]] as const) {
      s.base(PAPER, (g) => at(g, x, y, a, 0.78, () => path(g, FISH)));
      s.ink(c, (g) => at(g, x, y, a, 0.7, () => path(g, FISH)), off(0.4, 0.2));
      s.ink(K, (g) => at(g, x, y, a, 0.7, () => { line(g, FISH, 1.9); line(g, FIN, 1.4); circ(g, -10.5, a > 90 ? 1.4 : -1.4, 1.8); }));
    }
    s.base(PAPER, (g) => win(g, () => path(g, 'M0 0 L166 0 L166 21 q-7 6 -14 0 t-14 0 t-14 0 t-14 0 t-14 0 t-14 0 t-14 0 t-14 0 t-14 0 t-14 0 t-14 0 t-14 0Z')), { rough: 0.2 });
    s.ink(INK.mizu, (g) => win(g, () => path(g, 'M0 0 L166 0 L166 17 q-7 6 -14 0 t-14 0 t-14 0 t-14 0 t-14 0 t-14 0 t-14 0 t-14 0 t-14 0 t-14 0 t-14 0 t-14 0Z')), { tone: 0.55 });
    rim(s);
  },
};

// ---------------------------------------------------------------- 道具 100×100

const plate = (s: Sheet, color: string, extra?: (g: G) => void): void => {
  s.base(PAPER, (g) => box(g, 0.8, 0.8, 98.4, 98.4, 3.5), { rough: 0.3 });
  s.ink(color, (g) => { circ(g, 50, 50, 42.5); if (extra) cut(g, () => { g.save(); g.beginPath(); g.arc(50, 50, 42.5, 0, 7); g.clip(); extra(g); g.restore(); }); for (const [x, y] of [[13, 13], [87, 13], [13, 87], [87, 87]] as const) circ(g, x, y, 3.4); }, off(0.35, -0.25, { wear: 0.4 }));
};
const plateRim = (s: Sheet): void => void s.ink(K, (g) => { boxLine(g, 4, 4, 92, 92, 2.6, 1.3); ring(g, 50, 50, 43.4, 1.5); });

export const TOOLS_ART: Record<Tool, (s: Sheet) => void> = {
  crane(s) {
    plate(s, INK.matsu, (g) => circ(g, 50, 36, 20));
    s.base(INK.yama, (g) => { circ(g, 50, 36, 17.6); });
    s.base('#8a5a35', (g) => { poly(g, [17, 78, 24, 78, 33, 24, 27, 24]); poly(g, [83, 78, 76, 78, 67, 24, 73, 24]); box(g, 20, 19, 60, 7, 1.4); }, { rough: 0.15 });
    s.ink(K, (g) => {
      line(g, 'M17 78 L27 26 M24 78 L33 26 M17 78 L24 78 M83 78 L73 26 M76 78 L67 26 M83 78 L76 78', 1.9);
      boxLine(g, 20, 19, 60, 7, 1.4, 2);
      line(g, 'M50 26 L50 46 M50 46 L39 55 M50 46 L61 55', 1.8);
      line(g, 'M46 26 L27 58 M54 26 L73 58', 1.3);
    });
    smallCrate(s, 50, 66, 1.05);
    s.base(INK.shu, (g) => { circ(g, 25, 58, 7); circ(g, 75, 58, 7); });
    s.ink(K, (g) => { for (const x of [25, 75]) { ring(g, x, 58, 7, 1.9); circ(g, x, 58, 2); } line(g, 'M25 58 L15 64 L15 69 M75 58 L85 64 L85 69', 2.6); circ(g, 50, 26, 3.6); });
    plateRim(s);
  },
  dive(s) {
    plate(s, INK.nami, (g) => { for (const [x, y, r] of [[21, 30, 3.4], [28, 20, 2.2], [80, 26, 3], [75, 17, 1.9], [84, 40, 1.8]] as const) ring(g, x, y, r, 1.4); });
    s.base('#d29a3a', (g) => { circ(g, 50, 47, 26); box(g, 45, 15, 10, 8, 2); box(g, 18, 41, 9, 13, 2); box(g, 73, 41, 9, 13, 2); path(g, 'M27 70 C34 63 66 63 73 70 L77 82 C66 88 34 88 23 82Z'); }, { rough: 0.15 });
    s.ink(K, (g) => { fade(g, 46, 30, 78, 70, 0, 1); circ(g, 50, 47, 26); path(g, 'M27 70 C34 63 66 63 73 70 L77 82 C66 88 34 88 23 82Z'); }, SHADE);
    s.base('#17384d', (g) => circ(g, 50, 47, 15.4));
    s.ink(K, (g) => {
      ring(g, 50, 47, 26, 2.2); ring(g, 50, 47, 19.4, 1.7); ring(g, 50, 47, 15.4, 1.7);
      boxLine(g, 45, 15, 10, 8, 2, 1.8); boxLine(g, 18, 41, 9, 13, 2, 1.8); boxLine(g, 73, 41, 9, 13, 2, 1.8);
      line(g, 'M27 70 C34 63 66 63 73 70 L77 82 C66 88 34 88 23 82Z', 2.2);
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + 0.39; circ(g, 50 + Math.cos(a) * 17.4, 47 + Math.sin(a) * 17.4, 1); }
      for (const x of [31, 41, 59, 69]) circ(g, x, 77.6, 1.7);
    });
    s.base('#ffffff', (g) => { line(g, 'M39 44 C40 39 43.6 35.6 48 35', 2.4); }, { tone: 0.8 });
    s.base('#f0c878', (g) => line(g, 'M30 37 C33 30 38 26 44 24.4', 2));
    plateRim(s);
  },
  harpoon(s) {
    plate(s, INK.ai, (g) => { for (const y of [70, 78]) wave(g, 4, 96, y, 1.6, 15, 1.5, y); });
    const rope = 'M24 77 C10 60 30 46 40 60 C48 72 28 84 36 66';
    s.base(PAPER, (g) => line(g, rope, 6.4));
    s.ink(INK.yama, (g) => line(g, rope, 4.6));
    s.ink(K, (g) => { g.setLineDash([1.2, 2.6]); g.lineCap = 'butt'; line(g, rope, 4.6); g.setLineDash([]); });
    s.base('#8a5a35', (g) => at(g, 50, 50, -45, 1, () => box(g, -39, -2.8, 58, 5.6, 1.6)), { rough: 0.12 });
    s.base('#d5dcd4', (g) => at(g, 50, 50, -45, 1, () => { path(g, 'M17 -3.4 L26 -3.4 L22 -11 L44 0 L22 11 L26 3.4 L17 3.4Z'); }), { rough: 0.12 });
    s.base(INK.shu, (g) => at(g, 50, 50, -45, 1, () => { box(g, 10, -4.2, 8, 8.4, 1.4); box(g, -40, -4, 6, 8, 1.4); }), { rough: 0.12 });
    s.ink(K, (g) => at(g, 50, 50, -45, 1, () => { boxLine(g, -39, -2.8, 58, 5.6, 1.6, 1.9); line(g, 'M17 -3.4 L26 -3.4 L22 -11 L44 0 L22 11 L26 3.4 L17 3.4Z', 2); boxLine(g, 10, -4.2, 8, 8.4, 1.4, 1.7); boxLine(g, -40, -4, 6, 8, 1.4, 1.7); line(g, 'M27 0 L39 0', 1.1); }));
    plateRim(s);
  },
};

// ---------------------------------------------------------------- 船・小物

/** 救助船 330×200。船首は左 */
export function ship(s: Sheet): void {
  const hull = 'M8 112 L44 112 L50 104 L300 104 C312 104 320 110 322 118 L312 176 L44 176 C24 170 14 146 8 112Z';
  const decks: [number, number, number, number][] = [[86, 78, 196, 27], [104, 54, 150, 25], [112, 32, 54, 23]];
  s.base(PAPER, (g) => { path(g, hull); line(g, hull, 4); for (const d of decks) box(g, d[0] - 2, d[1] - 2, d[2] + 4, d[3] + 4, 2); });
  for (const [x, c] of [[176, INK.shu], [220, INK.shu]] as const) {
    s.base(c, (g) => poly(g, [x, 56, x + 3, 12, x + 27, 12, x + 30, 56]), { rough: 0.15 });
    s.base('#fbf4e2', (g) => poly(g, [x + 1.4, 34, x + 2, 25, x + 28, 25, x + 28.6, 34]));
    s.base(K, (g) => poly(g, [x + 2.6, 18, x + 3, 11, x + 27, 11, x + 27.4, 18]));
    s.ink(K, (g) => line(g, `M${x} 56 L${x + 3} 12 L${x + 27} 12 L${x + 30} 56`, 2.2));
  }
  s.base('#fbf4e2', (g) => { for (const d of decks) box(g, ...d, 2); });
  s.ink(K, (g) => { fade(g, 0, 50, 0, 106, 0, 0.7); for (const d of decks) box(g, ...d, 2); }, SHADE);
  s.base('#24507f', (g) => path(g, hull), { rough: 0.2 });
  s.base(INK.shu, (g) => path(g, 'M25 152 L317 152 L312 176 L44 176 C35 173 29 165 25 152Z'), { rough: 0.2 });
  s.base('#fbf4e2', (g) => path(g, 'M22.6 146 L318 146 L317 152 L25 152Z'));
  s.ink(K, (g) => { fade(g, 0, 110, 0, 178, 0, 0.9); path(g, hull); }, SHADE);
  s.ink(K, (g) => {
    line(g, hull, 2.8);
    for (const d of decks) boxLine(g, ...d, 2, 2.2);
    for (let i = 0; i < 9; i++) boxLine(g, 95 + i * 21, 86, 11, 9, 1.4, 1.7);
    for (let i = 0; i < 6; i++) boxLine(g, 112 + i * 23.5, 62, 13, 8.4, 1.4, 1.7);
    line(g, 'M116 46 L162 46 M127 46 L127 36 M139 46 L139 36 M151 46 L151 36 M116 36.4 L162 36.4', 1.6);
    line(g, 'M60 104 L60 30 M60 40 L20 111 M60 40 L112 60', 1.6);
    line(g, 'M296 104 L296 68', 2);
    line(g, 'M50 98 L86 98 M50 104 L50 96 M62 104 L62 96 M74 104 L74 96 M282 98 L306 98 M306 105 L306 96', 1.3);
  });
  s.base('#cfe3e2', (g) => { for (let i = 0; i < 11; i++) circ(g, 62 + i * 22, 128, 5.4); });
  s.ink(K, (g) => { for (let i = 0; i < 11; i++) ring(g, 62 + i * 22, 128, 5.4, 2); line(g, 'M27 126 q6 0 7 6 M33 118 l0 14 M28.6 128 q4.4 7 8.8 0', 1.9); });
  s.base(INK.shu, (g) => { path(g, 'M296 68 L324 74 L296 84Z'); path(g, 'M60 30 L36 35 L60 42Z'); });
  s.base('#fbf4e2', (g) => circ(g, 304, 76, 3));
  s.ink(K, (g) => { line(g, 'M296 68 L324 74 L296 84Z', 1.7); line(g, 'M60 30 L36 35 L60 42Z', 1.7); });
}

/** 中間便の小船 130×110 */
export function boat(s: Sheet): void {
  const hull = 'M8 70 C30 77 100 77 122 66 C119 86 108 100 96 102 L36 102 C20 100 10 86 8 70Z';
  s.base(PAPER, (g) => { path(g, hull); line(g, hull, 4); path(g, 'M62 8 L62 64 L18 60 C30 44 44 22 62 8Z'); path(g, 'M69 18 L104 60 L69 64Z'); });
  s.base('#8a5a35', (g) => box(g, 63.4, 5, 4.4, 66, 1));
  s.base('#fbf4e2', (g) => { path(g, 'M61 10 L61 62 L20 58 C31 44 44 24 61 10Z'); });
  s.base(INK.yama, (g) => path(g, 'M70 20 L102 58 L70 62Z'));
  s.ink(INK.shu, (g) => { boxLine(g, 33.6, 40.6, 22, 15, 1, 2); line(g, 'M34 42 L44.6 50 L55 42', 1.8); }, { rough: 0.12 });
  s.base(INK.shu, (g) => path(g, hull), { rough: 0.15 });
  s.base('#fbf4e2', (g) => path(g, 'M8 70 C30 77 100 77 122 66 L120.6 73.6 C100 84 30 84 9.6 78Z'), { rough: 0.12 });
  s.ink(K, (g) => { fade(g, 0, 78, 0, 104, 0, 0.9); path(g, hull); }, SHADE);
  s.ink(K, (g) => { line(g, hull, 2.5); line(g, 'M9.6 78 C30 84 100 84 120.6 73.6', 1.7); line(g, 'M61 10 L61 62 L20 58 C31 44 44 24 61 10Z M70 20 L102 58 L70 62Z', 2.1); boxLine(g, 63.4, 5, 4.4, 66, 1, 1.5); });
  s.base(INK.shu, (g) => path(g, 'M66 4 L82 8 L66 13Z'));
  s.ink(K, (g) => line(g, 'M66 4 L82 8 L66 13Z', 1.4));
}

/** サイコロ 90×98 */
export function die(s: Sheet, n: number): void {
  s.base('#cdbf9c', (g) => box(g, 5, 14, 80, 78, 13), { rough: 0.12 });
  s.ink(K, (g) => box(g, 5, 14, 80, 78, 13), { ...SHADE, tone: 0.35 });
  s.base('#fdf8ea', (g) => box(g, 5, 5, 80, 76, 13), { rough: 0.12 });
  const P: Record<number, [number, number][]> = {
    1: [[45, 43]], 2: [[29, 27], [61, 59]], 3: [[27, 25], [45, 43], [63, 61]], 4: [[28, 26], [62, 26], [28, 60], [62, 60]],
    5: [[27, 25], [63, 25], [45, 43], [27, 61], [63, 61]], 6: [[29, 23], [61, 23], [29, 43], [61, 43], [29, 63], [61, 63]],
  };
  s.base(n === 1 ? INK.shu : K, (g) => { for (const [x, y] of P[n]!) circ(g, x, y, n === 1 ? 15 : 7.4); }, { rough: 0.15 });
  s.ink(K, (g) => { boxLine(g, 5, 5, 80, 76, 13, 2.6); line(g, 'M5 68 L5 79 Q5 92 18 92 L72 92 Q85 92 85 79 L85 68', 2.6); });
}

/** 飛び散る物や増える物。1つ 48×48 */
export const BITS: Record<string, (s: Sheet) => void> = {
  drop(s) {
    s.base(PAPER, (g) => at(g, 24, 25, 0, 1.75, () => path(g, DROP)));
    s.base('#2f8f9b', (g) => at(g, 24, 25, 0, 1.45, () => path(g, DROP)));
    s.ink(K, (g) => at(g, 24, 25, 0, 1.45, () => line(g, DROP, 1.6)));
    s.base(PAPER, (g) => at(g, 24, 25, 0, 1.45, () => line(g, 'M-4 3 C-4.4 6 -3 8.6 -0.6 9.6', 1.9)));
  },
  tin(s) {
    const b = 'M9 15 L9 34 C9 38 16 41 24 41 C32 41 39 38 39 34 L39 15Z';
    s.base(PAPER, (g) => { path(g, b); line(g, b, 5); oval(g, 24, 14, 17.4, 7.6); });
    s.base(INK.yama, (g) => path(g, b));
    s.base(PAPER, (g) => at(g, 24, 28, 0, 0.66, () => path(g, FISH)));
    s.base('#c9d2cb', (g) => oval(g, 24, 14.6, 15, 5.6));
    s.ink(K, (g) => { line(g, b, 2); ovalLine(g, 24, 14.6, 15, 5.6, 2); at(g, 24, 28, 0, 0.66, () => { circ(g, -10.5, -1.4, 1.9); line(g, FISH, 1.6); }); });
  },
  spray(s) {
    s.base('#fbf6e8', (g) => at(g, 24, 25, 0, 1.3, () => path(g, DROP)));
    s.ink(INK.ai, (g) => at(g, 24, 25, 0, 1.3, () => line(g, DROP, 1.7)));
  },
  puff(s) {
    const p = 'M10 32 C2 30 4 19 12 19 C12 8 28 7 30 15 C40 12 46 24 39 30 C38 38 26 40 23 36 C18 41 10 38 10 32Z';
    s.base('#fbf6e8', (g) => path(g, p));
    s.ink(K, (g) => { line(g, p, 2); line(g, 'M18 24 q4 -5 9 -1', 1.6); });
  },
  spark(s) {
    const p = 'M24 3 C25.8 18 30 22.2 45 24 C30 25.8 25.8 30 24 45 C22.2 30 18 25.8 3 24 C18 22.2 22.2 18 24 3Z';
    s.base('#fdf3cf', (g) => path(g, p));
    s.ink(K, (g) => line(g, p, 1.6));
  },
  splint(s) {
    const p = 'M6 28 L18 16 L22 20 L34 9 L42 14 L31 26 L27 24 L14 38Z';
    s.base('#d9a566', (g) => path(g, p));
    s.ink(K, (g) => { line(g, p, 2); line(g, 'M14 30 L34 14', 1.1); });
  },
  ball(s) {
    s.base('#33444f', (g) => circ(g, 24, 24, 15));
    s.ink(K, (g) => ring(g, 24, 24, 15, 2.4));
    s.base(PAPER, (g) => line(g, 'M14.6 21 C16 16.6 19.6 13.6 24 13', 2.6));
  },
  bang(s) {
    const p = 'M24 2 L28 14 L40 7 L35 19 L47 22 L35 28 L42 41 L29 34 L23 46 L18 34 L6 40 L13 28 L1 24 L13 19 L8 7 L19 14Z';
    s.base(INK.yama, (g) => path(g, p));
    s.base(PAPER, (g) => at(g, 24, 24, 10, 0.5, () => { g.translate(-24, -24); path(g, p); }));
    s.ink(K, (g) => line(g, p, 1.9));
  },
  dot(s) { s.base('#ffffff', (g) => circ(g, 24, 24, 21), { rough: 0, wear: 0 }); },
  note(s) {
    s.base(PAPER, (g) => box(g, 5, 11, 38, 27, 2));
    s.ink(INK.shu, (g) => { boxLine(g, 5, 11, 38, 27, 2, 2.4); line(g, 'M6.4 13 L24 27 L41.6 13', 2.2); });
  },
};
export const BIT = 48;

/** 番の人の頭の上に出す印 40×36。先が (20, 34) */
export function now(s: Sheet): void {
  const f = 'M5 5 C14 2.6 26 2.6 35 5 L36 15 L20 33 L4 15Z';
  s.base(PAPER, (g) => { path(g, f); line(g, f, 6.5); }, { rough: 0.2 });
  s.base(INK.shu, (g) => path(g, f), { rough: 0.2 });
  s.ink(K, (g) => { fade(g, 0, 8, 0, 36, 0, 0.8); path(g, f); }, SHADE);
  s.ink(K, (g) => line(g, f, 2.6));
  s.base('#fbf4e2', (g) => line(g, 'M10 9.4 C16 8 24 8 30 9.4', 2.2));
}

/** 投げた網 140×140 */
export function net(s: Sheet): void {
  const N = 12;
  s.base(PAPER, (g) => {
    for (let i = 0; i < N; i++) { const a = (i / N) * Math.PI * 2; line(g, `M70 70 L${70 + Math.cos(a) * 58} ${70 + Math.sin(a) * 58}`, 2); }
    for (const r of [12, 24, 36, 47, 58]) { g.lineWidth = r === 58 ? 3.4 : 2; g.beginPath(); for (let i = 0; i <= N; i++) { const a = (i / N) * Math.PI * 2; const b = ((i - 0.5) / N) * Math.PI * 2; if (!i) g.moveTo(70 + r, 70); else g.quadraticCurveTo(70 + Math.cos(b) * r * 0.9, 70 + Math.sin(b) * r * 0.9, 70 + Math.cos(a) * r, 70 + Math.sin(a) * r); } g.stroke(); }
  }, { rough: 0.2 });
  s.base(INK.yama, (g) => { for (let i = 0; i < N; i++) { const a = (i / N) * Math.PI * 2; circ(g, 70 + Math.cos(a) * 58, 70 + Math.sin(a) * 58, 5.4); } });
  s.ink(K, (g) => { for (let i = 0; i < N; i++) { const a = (i / N) * Math.PI * 2; ring(g, 70 + Math.cos(a) * 58, 70 + Math.sin(a) * 58, 5.4, 1.9); } });
}

/** 港に立てる席の旗 60×70。竿の根元が (8, 68) */
export function pennant(s: Sheet, seat: number, color: string): void {
  s.base('#8a5a35', (g) => box(g, 6, 4, 4, 64, 1.4));
  const f = 'M10 8 C22 3 34 13 54 8 L54 36 C34 41 22 31 10 36Z';
  s.base(PAPER, (g) => path(g, f), { rough: 0.12 });
  s.ink(color, (g) => { path(g, f); cut(g, () => { g.save(); g.clip(new Path2D(f)); flag(g, seat, 10, 8, 44, 28); g.restore(); }); }, { wear: 0.2 });
  s.ink(K, (g) => { line(g, f, 2); boxLine(g, 6, 4, 4, 64, 1.4, 1.5); circ(g, 8, 4, 3); });
}

// ---------------------------------------------------------------- 題字

const word = (g: G, t: string, x: number, y: number, size: number, k: number, how: 'fill' | number): void => {
  g.save();
  g.translate(x, y);
  g.scale(k, 1);
  g.font = `${size}px Kanban`;
  g.textBaseline = 'middle';
  if (how === 'fill') g.fillText(t, 0, 0);
  else { g.lineWidth = how; g.lineJoin = 'round'; g.strokeText(t, 0, 0); }
  g.restore();
};
/** 1文字ずつ、少しずつ踊らせる */
type Glyph = [string, number, number, number, number];
const glyphs = (g: G, list: Glyph[], how: 'fill' | number, fat = 0): void => {
  for (const [t, x, y, size, deg] of list) {
    at(g, x, y, deg, 1, () => {
      g.textAlign = 'center';
      word(g, t, 0, 0, size, 1.16, how);
      if (how === 'fill' && fat) word(g, t, 0, 0, size, 1.16, fat);
    });
  }
};

/** 題字 420×316。「床」の箱だけが引き抜かれて、下へずれている */
export function title(s: Sheet): void {
  const row1: Glyph[] = [['そ', 74, 68, 104, -5], ['れ', 168, 62, 104, 3], ['、', 244, 80, 100, 0]];
  const row2: Glyph[] = [['な', 200, 174, 84, -3], ['ん', 272, 169, 84, 3], ['だ', 348, 175, 84, -2], ['け', 236, 258, 84, 3], ['ど', 312, 254, 84, -3], ['。', 380, 266, 84, 0]];
  const all = [...row1, ...row2];
  // 影
  s.base(K, (g) => { for (let i = 0; i < 9; i++) { g.save(); g.translate(i, i); glyphs(g, all, 15); g.restore(); } }, { rough: 0.3 });
  s.base(PAPER, (g) => glyphs(g, all, 13), { rough: 0.25 });
  s.base(INK.shu, (g) => glyphs(g, all, 'fill', 4.6), { rough: 0.25, wear: 0.35 });
  s.ink(INK.ume, (g) => { fade(g, 0, 0, 0, 1, 0, 0); for (const [t, x, y, size, deg] of all) at(g, x, y, deg, 1, () => { g.textAlign = 'center'; const q = g.createLinearGradient(0, -size * 0.1, 0, size * 0.46); q.addColorStop(0, 'rgba(0,0,0,0)'); q.addColorStop(1, 'rgba(0,0,0,.95)'); g.fillStyle = q; g.strokeStyle = q; word(g, t, 0, 0, size, 1.16, 'fill'); word(g, t, 0, 0, size, 1.16, 4.6); }); }, { dots: { cell: 3.1, angle: 45 }, tone: 0.62, wear: 0 });
}
/** 題字の「床」の箱 170×190 */
export function titleCrate(s: Sheet): void {
  const topR = (g: G): void => box(g, 9, 9, 150, 128, 5);
  s.base(K, (g) => { box(g, 13, 14, 154, 172, 7); }, { rough: 0.3 });
  s.base('#a8713f', (g) => box(g, 9, 132, 150, 44, 4));
  s.base('#dcaa6b', topR);
  s.ink(INK.kuri, (g) => { fade(g, 0, 130, 0, 178, 0.1, 0.7); box(g, 9, 132, 150, 44, 4); for (let i = 0; i < 16; i++) line(g, `M${16 + ((i * 47) % 70)} ${16 + i * 7.4} q30 ${(i % 3) - 1} ${40 + ((i * 31) % 30)} 0`, 0.8); }, { tone: 0.5 });
  s.ink(K, (g) => {
    for (let i = 1; i < 4; i++) line(g, `M10 ${9 + i * 32} L158 ${9 + i * 32}`, 1.6);
    line(g, 'M10 155 L158 155', 1.6);
    boxLine(g, 9, 9, 150, 128, 5, 3.2); boxLine(g, 9, 136, 150, 40, 4, 3.2);
    for (let i = 0; i < 4; i++) for (const x of [17, 151]) { circ(g, x, 18 + i * 32, 1.8); circ(g, x, 32 + i * 32, 1.8); }
    for (const x of [17, 151]) { circ(g, x, 146, 1.8); circ(g, x, 166, 1.8); }
  });
  s.ink(K, (g) => {
    g.lineCap = 'round';
    line(g, 'M84 23 L84 36', 15);
    line(g, 'M36 41 L134 41', 14);
    line(g, 'M41 41 L41 78 C41 98 37 110 29 121', 14);
    line(g, 'M60 71 L135 71', 13);
    line(g, 'M97 56 L97 124', 14);
    line(g, 'M94 76 C86 92 76 103 62 112', 12.5);
    line(g, 'M100 76 C108 92 118 103 133 111', 12.5);
  }, { wear: 0.5, rough: 0.3 });
}
