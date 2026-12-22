// 海に浮かぶもの。木箱、港、SOS。上の面と手前の側面が見える角度で描く。
import { INK, PAPER, Sheet, at, box, boxLine, circ, fade, line, oval, path, poly, rag, ring } from './ink.ts';
import type { G, Plate } from './ink.ts';

const K = INK.sumi;
/** 箱の寸法。上の面 100×86、側面の高さ 27、まわりに 5 の余白 */
export const BOX = { w: 110, h: 124, x: 5, y: 5, top: 86, side: 27 };
const SHADE: Plate = { dots: { cell: 2.3, angle: 45 }, wear: 0.05, rough: 0.05, tone: 0.5 };

const topShape = (g: G): void => box(g, 5, 5, 100, 87, 3);
const sideShape = (g: G): void => box(g, 5, 88, 100, 30, 2.4);

/** 板を並べる。木目は、板だと分かるだけの薄さにとどめる */
function planks(s: Sheet, seed: number, rows: number, tones: string[], y0: number, h: number, vertical = false): void {
  const size = (vertical ? 100 : h) / rows;
  for (let i = 0; i < rows; i++) {
    const c = tones[Math.floor(Math.abs(Math.sin(seed * 12.9 + i * 78.2)) * 977) % tones.length]!;
    s.base(c, (g) => (vertical ? box(g, 5 + i * size + 0.3, y0, size - 0.6, h, 0.8) : box(g, 5, y0 + i * size + 0.3, 100, size - 0.6, 0.8)), { rough: 0.25, wear: 0 });
  }
  s.ink(INK.kuri, (g) => {
    for (let i = 0; i < rows; i++) for (let k = 0; k < 2; k++) {
      const a = rag(seed + i * 3.1, k * 2.7, 5);
      const b = rag(seed + i * 1.7, k * 5.1, 6);
      const at = i * size + size * (k ? 0.68 : 0.32);
      const len = (vertical ? h : 100) * (0.24 + b * 0.3);
      const from = 10 + a * ((vertical ? h : 100) - len - 20);
      line(g, vertical ? `M${5 + at} ${y0 + from} l0 ${len}` : `M${5 + from} ${y0 + at} l${len} 0`, 0.5);
    }
  }, { tone: 0.2, wear: 0.5 });
}

const nail = (g: G, x: number, y: number): void => circ(g, x, y, 1.15);

/** 上の面と側面のふち */
const edges = (g: G, w: number): void => {
  boxLine(g, 5, 5, 100, 87, 3, w);
  line(g, 'M5 91 L5 114 Q5 118 9 118 L101 118 Q105 118 105 114 L105 91', w);
};
function side(s: Sheet, seed: number, tones: string[]): void {
  s.base(tones[0]!, sideShape, { rough: 0.3 });
  planks(s, seed + 40, 2, tones, 90, 27);
  s.ink(INK.kuri, (g) => { fade(g, 0, 90, 0, 119, 0.15, 0.7); sideShape(g); }, { tone: 0.75, wear: 0.1 });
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
// 床の表面は無地にする。絵が乗るのは SOS と施設だけ

export const CRATES = 4;
/** 伏せた箱。横に打った板のふた */
export function shut(s: Sheet, i: number): void {
  side(s, i * 7 + 3, ['#a8713f', '#b57d48', '#b98350']);
  s.base('#d9a566', topShape, { rough: 0.35 });
  planks(s, i * 7 + 3, 4, ['#dcaa6b', '#d5a161', '#e0b073', '#d19b59'], 5, 87);
  s.ink(K, (g) => {
    for (let k = 1; k < 4; k++) line(g, `M5.5 ${5 + k * 21.75} L104.5 ${5 + k * 21.75}`, 1.15);
    line(g, 'M5.5 104.6 L104.5 104.6', 1.1);
    edges(g, 2.1);
    for (let k = 0; k < 4; k++) for (const x of [10.5, 99.5]) { nail(g, x, 11 + k * 21.75); nail(g, x, 20.5 + k * 21.75); }
    for (const x of [10.5, 99.5]) { nail(g, x, 97.5); nail(g, x, 111.5); }
  });
  s.base('#f3d49c', (g) => line(g, 'M8 7.4 L101 7.4', 1), { tone: 0.7 });
}
/** 札を置いた床。中身が知れているので、縦に張った白木で見分ける。施設なら、この上に絵が乗る */
export function bare(s: Sheet, i: number): void {
  side(s, i * 5 + 11, ['#c39a63', '#ba8f58', '#cba36d']);
  s.base('#ecd3a4', topShape, { rough: 0.35 });
  planks(s, i * 5 + 11, 5, ['#efd9ad', '#e8cd9b', '#f3e0b9', '#e5c893'], 5, 87, true);
  s.ink(K, (g) => {
    for (let k = 1; k < 5; k++) line(g, `M${5 + k * 20} 6 L${5 + k * 20} 91.5`, 1.05);
    line(g, 'M5.5 104.6 L104.5 104.6', 1.1);
    edges(g, 2.1);
    for (let k = 0; k < 5; k++) for (const y of [10, 87]) nail(g, 15 + k * 20, y);
    for (const x of [10.5, 99.5]) { nail(g, x, 97.5); nail(g, x, 111.5); }
  });
  s.base('#fff1cf', (g) => line(g, 'M8 7.4 L101 7.4', 1), { tone: 0.7 });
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

/** 港。はずせない床。潮で色の抜けた桟橋に、綱をかける杭が立つ */
export function port(s: Sheet): void {
  side(s, 5, ['#6f5a47', '#66523f', '#79634e']);
  s.base('#a3927a', topShape, { rough: 0.35 });
  planks(s, 23, 4, ['#a89780', '#9c8b74', '#b1a18a', '#94836d'], 5, 87);
  s.ink(K, (g) => {
    for (let k = 1; k < 4; k++) line(g, `M5.5 ${5 + k * 21.75} L104.5 ${5 + k * 21.75}`, 1.3);
    edges(g, 2.3);
  });
  // 船よけの古タイヤ
  for (const x of [27, 55, 83]) {
    s.base('#2b363d', (g) => circ(g, x, 105, 9.4), { rough: 0.2 });
    s.base('#7a5030', (g) => circ(g, x, 105, 4.1), { rough: 0.2 });
    s.ink(K, (g) => { ring(g, x, 105, 9.4, 1.5); ring(g, x, 105, 4.1, 1.4); line(g, `M${x} 96 L${x} 91`, 1.6); });
    s.base('#6e7b80', (g) => { g.lineWidth = 1; g.beginPath(); g.arc(x, 105, 7, Math.PI * 1.05, Math.PI * 1.6); g.stroke(); });
  }
  // 綱をかける杭。奥の2本に、綱が渡してある
  const rope = 'M17 17 C36 31 74 31 93 17';
  s.base('#d9c08f', (g) => line(g, rope, 5.2), { rough: 0.2 });
  s.ink(K, (g) => { line(g, 'M17 14.4 C36 28.4 74 28.4 93 14.4 M17 19.6 C36 33.6 74 33.6 93 19.6', 1.2); for (let k = 0; k < 11; k++) { const t = 0.08 + k * 0.084; const x = 17 + 76 * t; const y = 17 + 42 * t * (1 - t); line(g, `M${x - 1.6} ${y + 2} l3.2 -4`, 0.9); } });
  for (const [x, y] of [[16, 17], [94, 17], [16, 84], [94, 84]] as const) {
    s.base('#2f3f4a', (g) => { box(g, x - 5, y - 7, 10, 13, 2); oval(g, x, y - 8, 8, 4.2); });
    s.base('#6e7f88', (g) => oval(g, x - 1.6, y - 8.8, 4, 1.6), { rough: 0.2 });
    s.ink(K, (g) => { boxLine(g, x - 5, y - 7, 10, 13, 2, 1.4); g.beginPath(); g.ellipse(x, y - 8, 8, 4.2, 0, 0, 7); g.lineWidth = 1.5; g.stroke(); });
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
