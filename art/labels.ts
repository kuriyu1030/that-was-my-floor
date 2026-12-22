// 札の絵。木箱に貼るラベルでもあり、手札の絵でもある。100×100の座標で描く。
import type { Kind } from '../src/rules/cards.ts';
import { INK, PAPER, Sheet, at, box, boxLine, circ, cut, fade, line, oval, ovalLine, path, poly, rays, ring, wave } from './ink.ts';
import type { G, Plate } from './ink.ts';

const K = INK.sumi;
/** 網点の陰 */
const SHADE: Plate = { dots: { cell: 2.1, angle: 45 }, wear: 0.1, rough: 0.05, tone: 0.55 };
const shift = (x: number, y: number, o: Plate = {}): Plate => ({ off: [x, y], ...o });

/** 地色と枠 */
function ground(s: Sheet, color: string | null, extra?: (g: G) => void): void {
  s.base(PAPER, (g) => box(g, 0.8, 0.8, 98.4, 98.4, 3.5), { rough: 0.3 });
  if (color) s.ink(color, (g) => {
    box(g, 6.5, 6.5, 87, 87, 1.5);
    if (extra) cut(g, extra);
  }, shift(0.35, -0.25, { wear: 0.4 }));
}
function rim(s: Sheet, color: string = K): void {
  s.ink(color, (g) => {
    boxLine(g, 4, 4, 92, 92, 2.6, 1.3);
    boxLine(g, 7, 7, 86, 86, 1.4, 0.6);
  });
}
const inFrame = (g: G, draw: (g: G) => void): void => {
  g.save();
  g.beginPath();
  g.rect(6.5, 6.5, 87, 87);
  g.clip();
  draw(g);
  g.restore();
};

const DROP = 'M0 -11 C5 -4 8.6 1 8.6 5.4 A8.6 8.6 0 0 1 -8.6 5.4 C-8.6 1 -5 -4 0 -11Z';
const fish = (g: G): void => {
  path(g, 'M-17 0 C-10 -9 5 -10 12 -1.5 L20 -8 C18.5 -2.5 18.5 2.5 20 8 L12 1.5 C5 10 -10 9 -17 0Z');
};
const fishCut = (g: G): void => {
  circ(g, -10.5, -1.4, 1.5);
  line(g, 'M-5.4 -5.4 C-3.4 -2 -3.4 2 -5.4 5.4', 1.1);
  line(g, 'M1 -3 C2.4 -1 2.4 1 1 3', 0.9);
  line(g, 'M5.5 -2.4 C6.6 -0.8 6.6 0.8 5.5 2.4', 0.9);
};

export const LABELS: Record<Kind, (s: Sheet) => void> = {
  // 水筒
  W(s) {
    ground(s, INK.mizu, (g) => inFrame(g, () => rays(g, 50, 57, 30, 90, 18, 0.5, 0.42)));
    s.base(PAPER, (g) => { circ(g, 50, 58, 28.5); box(g, 42, 20, 16, 14, 2); });
    s.ink(INK.ai, (g) => {
      circ(g, 50, 58, 28);
      box(g, 43, 24, 14, 10, 1);
      cut(g, () => { ring(g, 50, 58, 21.5, 2.4); circ(g, 50, 58, 15.5); });
    }, shift(0.5, 0.4));
    s.ink(INK.shu, (g) => { box(g, 40.5, 14.5, 19, 10.5, 2.6); }, shift(-0.5, 0.3));
    s.base(INK.shu, (g) => {
      line(g, 'M24.5 47 C13 30 23 10 40 18', 3.8);
      line(g, 'M75.5 47 C87 30 77 10 60 18', 3.8);
    }, { rough: 0.2 });
    s.ink(INK.nami, (g) => at(g, 50, 58.5, 0, 1.02, () => path(g, DROP)), shift(0.4, 0.2));
    s.ink(K, (g) => {
      ring(g, 50, 58, 28.4, 2.2);
      boxLine(g, 40.5, 14.5, 19, 10.5, 2.6, 1.9);
      line(g, 'M43 25.5 L43 31 M57 25.5 L57 31', 2);
      line(g, 'M45 17.5 L45 22 M50 17.5 L50 22 M55 17.5 L55 22', 1.2);
      circ(g, 25, 47.5, 2.7);
      circ(g, 75, 47.5, 2.7);
    });
    s.ink(K, (g) => { fade(g, 46, 40, 76, 76, 0, 0.95); circ(g, 50, 58, 27.6); cut(g, () => circ(g, 50, 58, 15.5)); }, SHADE);
    s.base(PAPER, (g) => { line(g, 'M27.5 52 C29.5 43 34.5 37 41 34.4', 2.3); at(g, 46.6, 60, 0, 1, () => line(g, 'M0 -3 C-2 0 -2.2 2.6 -1 5', 1.7)); }, { rough: 0.2 });
    rim(s);
  },

  // 缶詰
  F(s) {
    ground(s, INK.yama, (g) => inFrame(g, () => rays(g, 50, 92, 20, 120, 26, 0.5, 0.4)));
    const body = 'M20 42 L20 73 C20 79.5 33.5 84.5 50 84.5 C66.5 84.5 80 79.5 80 73 L80 42Z';
    s.base(PAPER, (g) => { path(g, body); oval(g, 50, 42, 30, 10.5); path(g, 'M22 39 C18 22 34 10 54 12 C73 14 83 24 79 37 C70 30 34 28 22 39Z'); });
    s.ink(INK.shu, (g) => {
      path(g, 'M20 49 C26 57 74 57 80 49 L80 72 C74 80 26 80 20 72Z');
      cut(g, () => at(g, 49, 66.5, 0, 1.12, () => fish(g)));
    }, shift(0.5, 0.35));
    s.ink(INK.shu, (g) => at(g, 49, 66.5, 0, 1.12, () => fishCut(g)), shift(0.5, 0.35));
    s.ink(INK.nezu, (g) => { oval(g, 50, 42, 26, 8); }, { tone: 0.7 });
    s.ink(INK.momo, (g) => { oval(g, 42, 43, 9, 4); oval(g, 58, 42, 10, 4.4); }, { tone: 0.95 });
    s.ink(INK.nezu, (g) => path(g, 'M26 34 C26 22 40 15 54 16 C68 17 77 25 75.5 33 C64 27 38 26 26 34Z'), { tone: 0.55 });
    s.ink(K, (g) => {
      line(g, body, 2.2);
      ovalLine(g, 50, 42, 30, 10.5, 2.2);
      ovalLine(g, 50, 42, 26, 8, 1.1);
      line(g, 'M22 39 C18 22 34 10 54 12 C73 14 83 24 79 37 C70 30 34 28 22 39Z', 2.2);
      line(g, 'M20 49 C26 57 74 57 80 49 M20 72 C26 80 74 80 80 72', 1.2);
      ring(g, 60, 21.5, 3.4, 1.8);
      line(g, 'M36 41.5 C40 39.5 45 40 48 42 M52 43 C56 40 62 40 66 42', 1.1);
    });
    s.ink(K, (g) => { fade(g, 48, 0, 82, 0, 0, 0.9); path(g, body); cut(g, () => oval(g, 50, 42, 30, 10.5)); }, SHADE);
    rim(s);
  },

  // 雨水タンク
  R(s) {
    ground(s, '#8fb0b4', (g) => inFrame(g, () => {
      for (let i = 0; i < 26; i++) {
        const x = 6 + ((i * 37) % 98);
        const y = 2 + ((i * 53) % 88);
        line(g, `M${x} ${y} l-3.6 11.5`, 1.5);
      }
    }));
    s.ink(INK.ai, (g) => inFrame(g, () => {
      path(g, 'M0 88 Q25 84 50 88 T100 87 L100 100 L0 100Z');
      path(g, 'M0 0 L100 0 L100 12 C92 17 86 11 80 14 C72 18 68 10 60 12 C50 16 44 9 36 12 C28 17 22 10 14 14 C8 17 4 13 0 14Z');
    }), { tone: 0.92 });
    const barrel = 'M31 43 L69 43 C76 54 76 74 69 88 L31 88 C24 74 24 54 31 43Z';
    s.base(PAPER, (g) => { path(g, barrel); poly(g, [20, 22, 80, 22, 60, 42, 40, 42]); });
    s.ink(INK.kiji, (g) => path(g, barrel), shift(0.4, 0.3));
    s.ink(INK.cha, (g) => { path(g, 'M57 43 L69 43 C76 54 76 74 69 88 L57 88 C61 74 61 54 57 43Z'); }, { tone: 0.55 });
    s.ink(INK.shu, (g) => poly(g, [20, 23, 80, 23, 60, 42, 40, 42]), shift(-0.4, 0.4));
    s.ink(K, (g) => {
      line(g, barrel, 2.2);
      line(g, 'M27.5 53.5 C40 57 60 57 72.5 53.5', 4);
      line(g, 'M27.5 77 C40 80.5 60 80.5 72.5 77', 4);
      line(g, 'M43 44 C40 58 40 74 43 87 M57 44 C60 58 60 74 57 87', 1.2);
      line(g, 'M20 22 L80 22 L60 42 L40 42Z', 2.2);
      ovalLine(g, 50, 22, 30, 4.4, 2);
    });
    s.ink(INK.ai, (g) => { oval(g, 50, 22, 28, 3.3); });
    s.base(PAPER, (g) => { for (const [x, y, k] of [[33, 13.5, 0.55], [51, 10.8, 0.42], [68, 14, 0.5]] as const) at(g, x, y, 0, k * 1.28, () => path(g, DROP)); }, { rough: 0.15 });
    s.ink(INK.ai, (g) => { for (const [x, y, k] of [[33, 13.5, 0.55], [51, 10.8, 0.42], [68, 14, 0.5]] as const) at(g, x, y, 0, k, () => path(g, DROP)); });
    s.ink(K, (g) => { box(g, 46.5, 64, 7, 6, 1); line(g, 'M50 70 L50 74.5 M44.5 63 L55.5 63', 2.2); });
    s.ink(K, (g) => { fade(g, 50, 0, 76, 0, 0, 0.9); path(g, barrel); }, SHADE);
    rim(s);
  },

  // 漁網
  N(s) {
    ground(s, INK.ai, (g) => inFrame(g, () => {
      for (let i = 0; i <= 8; i++) {
        const x = 18 + i * 8;
        line(g, `M${x} ${28 + Math.sin((i / 8) * Math.PI) * 9} C${x + 5} 48 ${x - 4} 60 ${34 + i * 4} 84`, 1.15);
      }
      for (let j = 0; j < 7; j++) {
        const y = 32 + j * 8;
        const w = 32 - j * 2.4;
        line(g, `M${50 - w} ${y - 3} Q50 ${y + 15 - j} ${50 + w} ${y - 3}`, 1.15);
      }
    }));
    const catchFish = (g: G): void => {
      at(g, 40, 58, -24, 0.98, () => fish(g));
      at(g, 61, 67, 18, 0.82, () => fish(g));
    };
    s.base(PAPER, (g) => { catchFish(g); at(g, 57, 45, 170, 0.6, () => fish(g)); });
    s.ink(INK.yama, (g) => { at(g, 40, 58, -24, 0.94, () => fish(g)); at(g, 57, 45, 170, 0.56, () => fish(g)); }, shift(0.4, 0.3));
    s.ink(INK.shu, (g) => at(g, 61, 67, 18, 0.78, () => fish(g)), shift(0.4, 0.2));
    s.ink(K, (g) => {
      at(g, 40, 58, -24, 0.94, () => fishCut(g));
      at(g, 61, 67, 18, 0.78, () => fishCut(g));
      at(g, 57, 45, 170, 0.56, () => fishCut(g));
    });
    s.base(PAPER, (g) => { box(g, 11.5, 16, 7, 70, 2); box(g, 81.5, 16, 7, 70, 2); });
    s.ink(INK.kiji, (g) => { box(g, 12, 16.5, 6, 69, 2); box(g, 82, 16.5, 6, 69, 2); }, shift(0.4, 0));
    s.base(INK.shu, (g) => { for (const [x, y] of [[22, 27.6], [33, 34.4], [44, 37.6], [56, 37.6], [67, 34.4], [78, 27.6]] as const) circ(g, x, y, 4); });
    s.ink(K, (g) => {
      line(g, 'M15 24 Q50 51 85 24', 1.7);
      boxLine(g, 12, 16.5, 6, 69, 2, 1.7);
      boxLine(g, 82, 16.5, 6, 69, 2, 1.7);
      for (const [x, y] of [[22, 27.6], [33, 34.4], [44, 37.6], [56, 37.6], [67, 34.4], [78, 27.6]] as const) ring(g, x, y, 4, 1.4);
    });
    s.base(PAPER, (g) => { for (const [x, y] of [[21, 26.4], [32, 33.2], [43, 36.4], [55, 36.4], [66, 33.2], [77, 26.4]] as const) circ(g, x, y, 1); }, { rough: 0.1 });
    rim(s);
  },

  // 引き揚げ機
  T(s) {
    ground(s, INK.kiji, (g) => inFrame(g, () => { circ(g, 66, 30, 17); }));
    s.ink(INK.nami, (g) => inFrame(g, () => {
      path(g, 'M0 82 Q8 77 16 82 T32 82 T48 82 T64 82 T80 82 T96 82 T112 82 L112 100 L0 100Z');
    }), { tone: 0.95 });
    const wood: number[][] = [[17, 84, 24, 84, 47, 17, 41, 17], [61, 84, 54, 84, 41, 17, 47, 17], [40, 13, 86, 22, 85, 28, 39, 20]];
    s.base(PAPER, (g) => { for (const p of wood) poly(g, p); });
    s.ink(INK.cha, (g) => { for (const p of wood) poly(g, p); }, shift(0.4, 0.3));
    s.base(PAPER, (g) => { circ(g, 37.5, 57, 14); box(g, 62, 55, 25, 21, 1); });
    s.ink(INK.yama, (g) => { circ(g, 37.5, 57, 13.5); box(g, 62, 55, 25, 21, 1); }, shift(-0.4, 0.3));
    s.ink(K, (g) => {
      for (const p of wood) { g.lineWidth = 2; g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i]!, p[i + 1]!); g.closePath(); g.stroke(); }
      ring(g, 37.5, 57, 13.5, 2.2);
      ring(g, 37.5, 57, 10, 1.1);
      ring(g, 37.5, 57, 6.8, 1.1);
      circ(g, 37.5, 57, 3.2);
      line(g, 'M37.5 57 L24 66 L24 73', 3);
      line(g, 'M49 49.5 L80 24 L74.5 42', 1.7);
      circ(g, 79, 25, 4);
      line(g, 'M74.5 42 L74.5 47 M74.5 47 L62.5 55.5 M74.5 47 L86.5 55.5', 1.7);
      boxLine(g, 62, 55, 25, 21, 1, 2);
      line(g, 'M62 62 L87 62 M62 69 L87 69', 1.2);
      line(g, 'M64 74 L85 57', 1.6);
    });
    s.ink(K, (g) => { fade(g, 60, 55, 90, 80, 0, 0.9); box(g, 62, 55, 25, 21, 1); }, SHADE);
    s.ink(K, (g) => { fade(g, 32, 50, 52, 70, 0, 0.8); circ(g, 37.5, 57, 13.5); }, SHADE);
    s.base(PAPER, (g) => { circ(g, 78.2, 24.2, 1.3); inFrame(g, () => { wave(g, 6, 94, 88.5, 1.2, 16, 1.4, 4); }); }, { rough: 0.15 });
    rim(s);
  },

  // 金塊
  G(s) {
    ground(s, INK.shu, (g) => inFrame(g, () => rays(g, 50, 50, 37, 92, 24, 0, 0.44)));
    const bar = (g: G, x: number, y: number, f: (g: G, d: string, k: 'top' | 'front' | 'side') => void): void => at(g, x, y, 0, 1, () => {
      f(g, 'M-13 -9 L9 -9 L15 -3 L-9 -3Z', 'top');
      f(g, 'M-9 -3 L15 -3 L20 12 L-13.5 12Z', 'front');
      f(g, 'M-13 -9 L-9 -3 L-13.5 12 L-18.5 5Z', 'side');
    });
    const spots: [number, number][] = [[33, 70], [66, 70], [50, 48.5]];
    for (const [x, y] of spots) {
      s.base(INK.yama, (g) => bar(g, x, y, (h, d) => path(h, d)), { rough: 0.1, wear: 0 });
      s.base('#f8dc8e', (g) => bar(g, x, y, (h, d, k) => { if (k === 'top') path(h, d); }), { rough: 0.1, wear: 0 });
      s.ink(INK.cha, (g) => bar(g, x, y, (h, d, k) => { if (k === 'side') path(h, d); }), { tone: 0.75 });
      s.ink(K, (g) => bar(g, x, y, (h, d) => line(h, d, 2)));
      s.ink(K, (g) => at(g, x, y, 0, 1, () => { boxLine(g, -4, 1.4, 14, 6.4, 1.4, 1.2); }));
      s.ink(K, (g) => at(g, x, y, 0, 1, () => { fade(g, 0, 0, 18, 12, 0, 0.75); path(g, 'M-9 -3 L15 -3 L20 12 L-13.5 12Z'); }), SHADE);
    }
    s.base(PAPER, (g) => {
      const star = (x: number, y: number, k: number): void => at(g, x, y, 0, k, () => path(g, 'M0 -8 C0.9 -2 2 -0.9 8 0 C2 0.9 0.9 2 0 8 C-0.9 2 -2 0.9 -8 0 C-2 -0.9 -0.9 -2 0 -8Z'));
      star(70, 32, 1.15);
      star(28.5, 40, 0.85);
      star(50, 22, 0.7);
      star(81, 57, 0.5);
    }, { rough: 0.12 });
    rim(s);
  },

  // 小型砲
  X(s) {
    ground(s, null);
    s.ink(INK.shu, (g) => inFrame(g, () => rays(g, 77, 29, 14, 120, 24, 0.5, 0.46)), { wear: 0.4 });
    s.base(INK.yama, (g) => at(g, 77, 28, 0, 1, () => path(g, 'M0 -21 L5 -9 L17 -14 L11 -3 L23 2 L11 6 L15 18 L4 11 L-4 20 L-6 9 L-19 10 L-10 1 L-19 -9 L-7 -8Z')), { rough: 0.2 });
    s.base(PAPER, (g) => at(g, 77, 28, 12, 0.52, () => path(g, 'M0 -21 L5 -9 L17 -14 L11 -3 L23 2 L11 6 L15 18 L4 11 L-4 20 L-6 9 L-19 10 L-10 1 L-19 -9 L-7 -8Z')), { rough: 0.2 });
    s.base('#33444f', (g) => {
      at(g, 41, 53, -33, 1, () => path(g, 'M-24 -11 C-31 -8 -31 8 -24 11 L23 8 L23 10 L30 10 L30 -10 L23 -10 L23 -8Z'));
      circ(g, -100, 0, 1);
    }, { rough: 0.12 });
    s.base(INK.cha, (g) => path(g, 'M16 78 L25 58 L60 58 L69 78Z'), { rough: 0.15 });
    s.base(INK.yama, (g) => { circ(g, 30, 76, 11.5); circ(g, 57, 78, 9); }, { rough: 0.12 });
    s.ink(K, (g) => {
      at(g, 41, 53, -33, 1, () => {
        line(g, 'M-24 -11 C-31 -8 -31 8 -24 11 L23 8 L23 10 L30 10 L30 -10 L23 -10 L23 -8Z', 2.2);
        line(g, 'M-14 -10.2 L-14 10.2 M8 -9 L8 9', 2.4);
        circ(g, -32, 0, 3.4);
      });
      line(g, 'M16 78 L25 58 L60 58 L69 78Z', 2.1);
      ring(g, 30, 76, 11.5, 2.4);
      ring(g, 57, 78, 9, 2.4);
      circ(g, 30, 76, 3.2);
      circ(g, 57, 78, 2.6);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + 0.2;
        line(g, `M30 76 L${30 + Math.cos(a) * 11} ${76 + Math.sin(a) * 11}`, 1.5);
        line(g, `M57 78 L${57 + Math.cos(a) * 8.6} ${78 + Math.sin(a) * 8.6}`, 1.3);
      }
      inFrame(g, () => line(g, 'M6 88.6 L94 88.6', 2));
    });
    s.base(PAPER, (g) => at(g, 41, 53, -33, 1, () => line(g, 'M-20 -5.6 L20 -4.4', 1.7)), { rough: 0.2 });
    rim(s);
  },

  // 投げ網
  A(s) {
    ground(s, INK.murasaki, (g) => inFrame(g, () => { oval(g, 50, 72, 41, 16); }));
    s.ink(INK.nami, (g) => inFrame(g, () => oval(g, 50, 72, 41, 16)), { tone: 0.9 });
    s.base(PAPER, (g) => at(g, 51, 72, 9, 1.32, () => fish(g)), { rough: 0.15 });
    s.ink(INK.shu, (g) => at(g, 51, 72, 9, 1.24, () => fish(g)), shift(0.4, 0.3));
    s.ink(K, (g) => at(g, 51, 72, 9, 1.24, () => fishCut(g)));
    // 頂点(49,15)から、海面の輪まで広がる網
    const N = 14;
    const on = (i: number, k: number): [number, number] => {
      const a = (i / N) * Math.PI * 2;
      const r = Math.pow(k, 0.72);
      return [49 + (Math.cos(a) * 40 + 1) * r, 15 + 56 * k + Math.sin(a) * 15.5 * r];
    };
    const net = (g: G, from: number, to: number, w: number): void => {
      g.lineWidth = w;
      for (let i = from; i <= to; i++) {
        g.beginPath();
        for (let j = 0; j <= 12; j++) g.lineTo(...on(i, j / 12));
        g.stroke();
      }
      for (const k of [0.16, 0.32, 0.49, 0.66, 0.83]) {
        g.beginPath();
        for (let i = from * 4; i <= to * 4; i++) g.lineTo(...on(i / 4, k));
        g.stroke();
      }
    };
    s.base('#c3b2c6', (g) => net(g, 7, 14, 1), { rough: 0.15 });
    s.base(PAPER, (g) => {
      net(g, 0, 7, 1.5);
      g.lineWidth = 2.4;
      g.beginPath();
      for (let i = 0; i <= 60; i++) g.lineTo(...on((i / 60) * N, 1));
      g.stroke();
      line(g, 'M49 15 C46 10 56 11 53 3', 2.8);
    }, { rough: 0.15 });
    s.base(INK.yama, (g) => { for (let i = 0; i < N; i++) circ(g, ...on(i, 1), i < 8 ? 3.5 : 2.6); }, { rough: 0.12 });
    s.ink(K, (g) => { for (let i = 0; i < N; i++) ring(g, ...on(i, 1), i < 8 ? 3.5 : 2.6, 1.3); circ(g, 49, 15.5, 3); });
    rim(s);
  },

  // 渡し舟
  B(s) {
    ground(s, INK.mizu, (g) => inFrame(g, () => circ(g, 27, 31, 13)));
    s.ink(INK.shu, (g) => circ(g, 27, 31, 11), { tone: 0.9 });
    s.ink(INK.nami, (g) => inFrame(g, () => path(g, 'M0 66 Q9 60 18 66 T36 66 T54 66 T72 66 T90 66 T108 66 L108 100 L0 100Z')), { tone: 1 });
    const hull = 'M12 51 C22 56 74 56 90 45 C87 62 77 75 66 77 L33 77 C22 75 14 64 12 51Z';
    s.base(PAPER, (g) => path(g, hull));
    s.ink(INK.shu, (g) => { path(g, 'M14.5 59 C26 63 76 63 87.5 55 C83 67 75 76 66 77 L33 77 C24 75.5 17 68 14.5 59Z'); }, shift(0.4, 0.3));
    s.ink(INK.kiji, (g) => path(g, 'M12 51 C22 56 74 56 90 45 L87.5 55 C76 63 26 63 14.5 59Z'), shift(-0.3, 0.3));
    s.base(PAPER, (g) => { line(g, 'M36 39 L63 82', 5); at(g, 65.6, 86, -32, 1, () => oval(g, 0, 0, 5, 9)); });
    s.ink(INK.yama, (g) => { line(g, 'M36 39 L63 82', 3.6); at(g, 65.6, 86, -32, 1, () => oval(g, 0, 0, 4.2, 8.2)); });
    s.ink(K, (g) => {
      line(g, hull, 2.3);
      line(g, 'M14.5 59 C26 63 76 63 87.5 55', 1.7);
      line(g, 'M34 57.4 L36 52.2 M56 57 L55 52', 1.8);
      line(g, 'M34.6 40 L62 83.6 M38 38 L65 81', 1.2);
      ovalLine(g, 0, 0, 0.01, 0.01, 0.1);
      at(g, 65.6, 86, -32, 1, () => ovalLine(g, 0, 0, 4.6, 8.6, 1.6));
      circ(g, 47, 57.4, 2.4);
    });
    s.ink(K, (g) => { fade(g, 0, 58, 0, 80, 0, 0.8); path(g, hull); }, SHADE);
    s.base(PAPER, (g) => inFrame(g, () => {
      line(g, 'M6 80 Q12 75 18 80 T30 80 M70 80 Q76 75 82 80 T94 80', 2);
      line(g, 'M8 88 Q14 84 20 88 T32 88 T44 88 M74 89 Q80 85 86 89 T98 89', 1.7);
      line(g, 'M58 22 q4 -4.6 7.4 0 q3.4 -4.6 7.4 0 M70 32 q3 -3.4 5.6 0 q2.6 -3.4 5.6 0', 1.7);
    }), { rough: 0.2 });
    rim(s);
  },

  // 引き鉤
  H(s) {
    ground(s, INK.matsu, (g) => inFrame(g, () => rays(g, 47, 56, 38, 95, 14, 0.5, 0.3)));
    const rope = 'M47 22 C58 2 88 8 86 26 C84 43 62 38 66 27 C70 17 91 22 97 34';
    s.base(PAPER, (g) => inFrame(g, () => line(g, rope, 7.4)));
    s.ink(INK.yama, (g) => inFrame(g, () => line(g, rope, 5.6)), shift(0.3, 0.2));
    s.ink(K, (g) => inFrame(g, () => {
      g.setLineDash([1.3, 3.1]);
      g.lineCap = 'butt';
      line(g, rope, 5.6);
      g.setLineDash([]);
    }), { tone: 0.9 });
    // 左右の爪、奥の爪、手前の爪
    const claw = 'M47 62 C44 84 17 82 15 53 C22 70 38 68 41 58Z';
    const claw2 = 'M47 62 C50 84 77 82 79 53 C72 70 56 68 53 58Z';
    const back = 'M43.5 60 C42 52 43 46 47 40 C51 46 52 52 50.5 60Z';
    const front = 'M41 57 L53 57 C56 70 55 82 47 91 C39 82 38 70 41 57Z';
    const shaft = (g: G): void => box(g, 42.8, 30, 8.4, 32, 2);
    s.base(PAPER, (g) => { for (const d of [claw, claw2, front]) { path(g, d); line(g, d, 4); } ring(g, 47, 25, 6.4, 7); shaft(g); });
    s.base('#8fa09f', (g) => path(g, back), { rough: 0.12 });
    s.base('#c9d2cb', (g) => { path(g, claw); path(g, claw2); ring(g, 47, 25, 6.4, 4.4); shaft(g); path(g, front); }, { rough: 0.12 });
    s.ink(K, (g) => {
      line(g, claw, 2.2);
      line(g, claw2, 2.2);
      ring(g, 47, 25, 8.8, 1.9);
      ring(g, 47, 25, 4.1, 1.7);
      cut(g, () => { shaft(g); path(g, front); });
      boxLine(g, 42.8, 31, 8.4, 28, 2, 2.1);
      line(g, front, 2.2);
      line(g, 'M47 64 L47 88', 1.3);
    });
    s.base(INK.shu, (g) => box(g, 40, 52, 14, 8, 2.4), { rough: 0.12 });
    s.ink(K, (g) => { boxLine(g, 40, 52, 14, 8, 2.4, 2); line(g, 'M44.5 53 L44.5 59 M49.5 53 L49.5 59', 1.2); });
    s.ink(K, (g) => { fade(g, 46, 0, 80, 0, 0.1, 0.9); path(g, claw2); fade(g, 46, 0, 55, 0, 0, 0.8); path(g, 'M47 57 L53 57 C56 70 55 82 47 91Z'); }, SHADE);
    s.base(PAPER, (g) => { line(g, 'M45.2 34 L45.2 48', 1.5); line(g, 'M18.6 64 C21.6 71 26 74.6 32 75.4', 1.5); }, { rough: 0.15 });
    rim(s);
  },

  // 無線機
  L(s) {
    ground(s, INK.momo);
    s.base(PAPER, (g) => inFrame(g, () => {
      for (const r of [9, 16.5, 24, 31.5]) {
        g.lineWidth = 2.7;
        g.beginPath();
        g.arc(77, 18, r, Math.PI * 0.62, Math.PI * 1.08);
        g.stroke();
      }
    }), { rough: 0.2 });
    s.base(PAPER, (g) => { box(g, 14, 40, 72, 46, 5); line(g, 'M70 42 L77 18', 5); });
    s.ink(INK.nami, (g) => { box(g, 15, 41, 70, 44, 4); cut(g, () => { circ(g, 36, 63, 15.5); box(g, 56, 48, 23, 11, 1.5); }); }, shift(0.4, 0.4));
    s.ink(INK.shu, (g) => { circ(g, 61, 72.5, 5); circ(g, 77, 18, 3.6); }, shift(0.2, 0.2));
    s.ink(INK.yama, (g) => { circ(g, 75, 72.5, 5); box(g, 56.5, 48.5, 22, 10, 1.2); }, shift(0.2, 0.2));
    s.ink(K, (g) => {
      boxLine(g, 15, 41, 70, 44, 4, 2.3);
      ring(g, 36, 63, 15.5, 2);
      for (let i = -2; i <= 2; i++) { const w = Math.sqrt(168 - (i * 5.2) ** 2); line(g, `M${36 - w} ${63 + i * 5.2} L${36 + w} ${63 + i * 5.2}`, 2.1); }
      boxLine(g, 56.5, 48.5, 22, 10, 1.2, 1.6);
      line(g, 'M60 58 L60 54 M64 58 L64 55.4 M68 58 L68 54 M72 58 L72 55.4 M75.6 58 L75.6 54', 0.9);
      line(g, 'M66 57.6 L69.4 50', 1.5);
      ring(g, 61, 72.5, 5, 1.7);
      ring(g, 75, 72.5, 5, 1.7);
      line(g, 'M61 72.5 L61 68.4 M75 72.5 L78 69.8', 1.7);
      line(g, 'M70 41 L77 18', 2.3);
      ring(g, 77, 18, 3.6, 1.6);
      line(g, 'M24 41 C24 30 48 30 48 41', 3);
      box(g, 20, 85, 9, 3.4, 1);
      box(g, 71, 85, 9, 3.4, 1);
    });
    s.ink(K, (g) => { fade(g, 0, 60, 0, 88, 0, 0.8); box(g, 15, 41, 70, 44, 4); cut(g, () => circ(g, 36, 63, 15.5)); }, SHADE);
    rim(s);
  },
};
