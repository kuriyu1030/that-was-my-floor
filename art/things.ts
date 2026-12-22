// 海に浮かぶもの。木箱、港、SOS。上の面と手前の側面が見える角度で描く。
import { INK, PAPER, Sheet, at, box, boxLine, circ, cut, fade, line, oval, path, poly, rag, ring } from './ink.ts';
import type { G, Plate } from './ink.ts';

const K = INK.sumi;
/** 箱の寸法。上の面 100×86、側面の高さ 27、まわりに 5 の余白 */
export const BOX = { w: 110, h: 124, x: 5, y: 5, top: 86, side: 27 };
const SHADE: Plate = { dots: { cell: 2.3, angle: 45 }, wear: 0.05, rough: 0.05, tone: 0.5 };

const topShape = (g: G): void => box(g, 5, 5, 100, 87, 3);
const sideShape = (g: G): void => box(g, 5, 88, 100, 30, 2.4);

function planks(s: Sheet, seed: number, rows: number, tones: string[], y0: number, h: number, vertical = false): void {
  const size = (vertical ? 100 : h) / rows;
  for (let i = 0; i < rows; i++) {
    const c = tones[Math.floor(Math.abs(Math.sin(seed * 12.9 + i * 78.2)) * 977) % tones.length]!;
    s.base(c, (g) => (vertical ? box(g, 5 + i * size + 0.3, y0, size - 0.6, h, 0.8) : box(g, 5, y0 + i * size + 0.3, 100, size - 0.6, 0.8)), { rough: 0.25, wear: 0 });
  }
  // 木目
  s.ink(INK.kuri, (g) => {
    for (let i = 0; i < rows; i++) {
      for (let k = 0; k < 4; k++) {
        const a = rag(seed + i * 3.1, k * 2.7, 5);
        const b = rag(seed + i * 1.7, k * 5.1, 6);
        const len = 14 + b * 52;
        if (vertical) {
          const x = 5 + i * size + 3 + (k + a * 0.7) * ((size - 6) / 4);
          line(g, `M${x} ${y0 + 3 + a * 12} q${(b - 0.5) * 3} ${h * 0.4} 0 ${h * 0.7}`, 0.55);
        } else {
          const y = y0 + i * size + 3 + (k + b * 0.6) * ((size - 6) / 4);
          const x = 9 + a * (88 - len);
          line(g, `M${x} ${y} q${len / 2} ${(b - 0.5) * 3.4} ${len} 0`, 0.55);
        }
      }
      if ((i + seed) % 2 === 0 && !vertical) {
        const kx = 18 + rag(seed, i, 9) * 70;
        const ky = y0 + (i + 0.5) * size;
        oval(g, kx, ky, 2.4, 1.3);
        line(g, `M${kx - 6} ${ky + 0.6} q6 -4.4 12 0 M${kx - 6} ${ky - 0.6} q6 4.4 12 0`, 0.5);
      }
    }
  }, { tone: 0.5, wear: 0.4 });
}

const nail = (g: G, x: number, y: number): void => circ(g, x, y, 1.15);

/** 木箱の本体。label のための場所は空けておく */
function crate(s: Sheet, seed: number): void {
  s.base('#a8713f', sideShape, { rough: 0.3 });
  planks(s, seed + 40, 2, ['#b57d48', '#a8713f', '#b98350'], 90, 27);
  s.ink(INK.kuri, (g) => { fade(g, 0, 90, 0, 119, 0.15, 0.7); sideShape(g); }, { tone: 0.75, wear: 0.1 });
  s.base('#d9a566', topShape, { rough: 0.35 });
  planks(s, seed, 4, ['#dcaa6b', '#d39d5c', '#e2b478', '#cf9854'], 5, 87);
  s.ink(K, (g) => {
    for (let i = 1; i < 4; i++) line(g, `M5.5 ${5 + i * 21.75} L104.5 ${5 + i * 21.75}`, 1.15);
    line(g, 'M5.5 104.6 L104.5 104.6', 1.1);
    boxLine(g, 5, 5, 100, 87, 3, 2.1);
    line(g, 'M5 91 L5 114 Q5 118 9 118 L101 118 Q105 118 105 114 L105 91', 2.1);
    for (let i = 0; i < 4; i++) for (const x of [10.5, 99.5]) { nail(g, x, 11 + i * 21.75); nail(g, x, 20.5 + i * 21.75); }
    for (const x of [10.5, 99.5]) { nail(g, x, 97.5); nail(g, x, 111.5); }
  });
  s.base('#f3d49c', (g) => line(g, 'M8 7.4 L101 7.4', 1), { tone: 0.7 });
}

const stencil = (g: G, text: string, x: number, y: number, size: number, k = 1): void => {
  g.save();
  g.translate(x, y);
  g.scale(k, 1);
  g.font = `${size}px Kanban`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 0, 0);
  g.restore();
};
/** 型紙のつなぎの隙間 */
const bridges = (g: G, xs: number[], y0: number, y1: number): void => cut(g, () => { for (const x of xs) line(g, `M${x} ${y0} L${x} ${y1}`, 1.1); });

/** 伏せた箱に吹きつけた荷印 */
const MARKS: ((g: G) => void)[] = [
  (g) => { // 天地無用
    for (const x of [30, 80]) path(g, `M${x} 17 l11 15 l-6.6 0 l0 18 l-8.8 0 l0 -18 l-6.6 0Z`);
    box(g, 17, 53.5, 76, 3.2);
    stencil(g, '天地無用', 55, 72, 21);
    bridges(g, [31, 55, 78], 61, 84);
  },
  (g) => { // 水濡厳禁。海に浮いているのに
    path(g, 'M30 44 C32 26 44 18 55 18 C66 18 78 26 80 44 C74 39 68 39 63.5 44 C58 39 52 39 46.5 44 C42 39 36 39 30 44Z');
    line(g, 'M55 42 L55 54 C55 60 47 60 47 55', 3);
    line(g, 'M55 18 L55 14', 3);
    stencil(g, '水濡厳禁', 55, 73, 21);
    bridges(g, [31, 55, 78], 62, 85);
  },
  (g) => { // ワレモノ
    path(g, 'M42 15 L68 15 L65 34 C64 40 59 42 57 42.4 L57 51 L64 54 L64 56.6 L46 56.6 L46 54 L53 51 L53 42.4 C51 42 46 40 45 34Z');
    cut(g, () => line(g, 'M58 15 L55 22 L60 27 L56.4 33', 1.7));
    stencil(g, 'ワレモノ', 55, 73, 22);
    bridges(g, [32, 55, 77], 62, 85);
  },
  (g) => { // 取扱注意
    boxLine(g, 15, 15, 80, 66, 2, 3);
    stencil(g, '取扱', 55, 34, 31, 1.12);
    stencil(g, '注意', 55, 64, 31, 1.12);
    bridges(g, [40.5, 70], 18, 80);
  },
];

export const CRATES = MARKS.length;
/** 伏せた箱 */
export function shut(s: Sheet, i: number): void {
  crate(s, i * 7 + 3);
  s.ink(K, MARKS[i]!, { tone: 0.86, wear: 0.85, rough: 0.28 });
}
/** ラベルを貼る箱 */
export function bare(s: Sheet, i: number): void {
  crate(s, i * 5 + 11);
}

/** 席の旗。色と柄の両方で見分ける */
export const SEAT = ['#24507f', '#d8442b', '#1f8a70', '#74508f'] as const;
export function flag(g: G, seat: number, x: number, y: number, w: number, h: number): void {
  // 抜き（紙色）になる柄
  const cx = x + w / 2;
  const cy = y + h / 2;
  if (seat === 0) {
    const t = Math.min(w, h) * 0.12;
    poly(g, [x, y, x + t * 1.5, y, x + w, y + h - t * 1.5, x + w, y + h, x + w - t * 1.5, y + h, x, y + t * 1.5]);
    poly(g, [x + w, y, x + w, y + t * 1.5, x + t * 1.5, y + h, x, y + h, x, y + h - t * 1.5, x + w - t * 1.5, y]);
  } else if (seat === 1) circ(g, cx, cy, Math.min(w, h) * 0.29);
  else if (seat === 2) box(g, x, y + h * 0.36, w, h * 0.28);
  else poly(g, [cx, y + h * 0.13, x + w * 0.5 + h * 0.37, cy, cx, y + h * 0.87, x + w * 0.5 - h * 0.37, cy]);
}

/** 港。はずせない床 */
export function port(s: Sheet, seat: number): void {
  const c = SEAT[seat]!;
  s.base('#8a5a35', sideShape, { rough: 0.3 });
  s.ink(INK.kuri, (g) => { fade(g, 0, 90, 0, 119, 0.3, 0.9); sideShape(g); });
  s.base(PAPER, topShape, { rough: 0.35 });
  s.ink(c, (g) => {
    box(g, 6, 6, 98, 85, 2.5);
    cut(g, () => {
      g.save();
      g.beginPath();
      g.rect(15, 14, 80, 69);
      g.clip();
      flag(g, seat, 15, 14, 80, 69);
      g.restore();
      boxLine(g, 12, 11, 86, 75, 2, 1.6);
    });
  }, { wear: 0.7, rough: 0.3 });
  s.ink(K, (g) => {
    for (let i = 1; i < 5; i++) line(g, `M${5 + i * 20} 6 L${5 + i * 20} 91`, 0.9);
    boxLine(g, 5, 5, 100, 87, 3, 2.3);
    line(g, 'M5 91 L5 114 Q5 118 9 118 L101 118 Q105 118 105 114 L105 91', 2.3);
    for (let i = 0; i < 5; i++) for (const y of [9.4, 87.6]) { nail(g, 11 + i * 20, y); nail(g, 19 + i * 20, y); }
  });
  // 船よけの古タイヤ
  for (const x of [27, 55, 83]) {
    s.base('#2b363d', (g) => circ(g, x, 105, 9.4), { rough: 0.2 });
    s.base('#7a5030', (g) => circ(g, x, 105, 4.1), { rough: 0.2 });
    s.ink(K, (g) => { ring(g, x, 105, 9.4, 1.5); ring(g, x, 105, 4.1, 1.4); line(g, `M${x} 96 L${x} 91`, 1.6); });
    s.base('#6e7b80', (g) => { g.lineWidth = 1; g.beginPath(); g.arc(x, 105, 7, Math.PI * 1.05, Math.PI * 1.6); g.stroke(); });
  }
  // 綱をかける杭
  for (const [x, y] of [[13.5, 15], [96.5, 15]] as const) {
    s.base('#33444f', (g) => { box(g, x - 3.4, y - 4, 6.8, 9, 1.6); oval(g, x, y - 5, 5.4, 2.8); });
    s.ink(K, (g) => { boxLine(g, x - 3.4, y - 4, 6.8, 9, 1.6, 1.2); g.beginPath(); g.ellipse(x, y - 5, 5.4, 2.8, 0, 0, 7); g.stroke(); });
  }
}

/** 救助を待つ白い床 */
export function sos(s: Sheet): void {
  s.base('#d9cdb0', sideShape, { rough: 0.3 });
  s.ink(INK.shu, (g) => box(g, 6, 99, 98, 9), { wear: 0.5 });
  s.ink(INK.sumi, (g) => { fade(g, 0, 90, 0, 119, 0.1, 0.8); sideShape(g); }, SHADE);
  s.base('#fbf4e2', topShape, { rough: 0.35 });
  s.ink(INK.shu, (g) => {
    boxLine(g, 11, 11, 88, 75, 2.5, 3.4);
    stencil(g, 'SOS', 55, 51, 52, 0.94);
  }, { wear: 0.6, off: [0.5, 0.4] });
  s.ink(K, (g) => {
    for (let i = 1; i < 4; i++) line(g, `M5.5 ${5 + i * 21.75} L104.5 ${5 + i * 21.75}`, 0.9);
    boxLine(g, 5, 5, 100, 87, 3, 2.3);
    line(g, 'M5 91 L5 114 Q5 118 9 118 L101 118 Q105 118 105 114 L105 91', 2.3);
    for (let i = 0; i < 4; i++) for (const x of [8.6, 101.4]) nail(g, x, 15.8 + i * 21.75);
  });
}

/** 盤の上に重ねる小さな印。のぞき見した箱につける荷札 */
export function tag(s: Sheet): void {
  at0(s, (g) => path(g, 'M8 6 L46 6 L58 20 L46 34 L8 34 Q5 34 5 31 L5 9 Q5 6 8 6Z'));
}
function at0(s: Sheet, d: (g: G) => void): void {
  s.base(PAPER, d);
  s.ink(K, (g) => { line(g, 'M8 6 L46 6 L58 20 L46 34 L8 34 Q5 34 5 31 L5 9 Q5 6 8 6Z', 1.8); ring(g, 49, 20, 2.8, 1.4); });
}
export { at };
