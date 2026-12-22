import { FOLK } from '../src/cpu/folk.ts';
import { BODY, HEAD, HEADS, WEAR, body } from './folk.ts';
import type { Face } from './folk.ts';
import { INK, Sheet } from './ink.ts';
import { LABELS } from './labels.ts';
import { BIT, BITS, SKIES, SKY, TOOLS_ART, boat, die, net, pennant, ship, title, titleCrate } from './scenes.ts';
import { FRAME, FRAMES, ICONS, appIcon, grain, icon, mark } from './ui.ts';
import { BOX, CRATES, SEAT, bare, port, shut, sos } from './things.ts';

type Out = { name: string; data: string };

async function url(c: OffscreenCanvas, type = 'image/png', q = 0.92): Promise<string> {
  const b = await c.convertToBlob({ type, quality: q });
  return new Promise((ok) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.readAsDataURL(b);
  });
}

/** 並べて1枚にする */
function lay(list: OffscreenCanvas[], cols: number, gap = 12, bg = '#5b9c9c'): OffscreenCanvas {
  const w = Math.max(...list.map((c) => c.width)) + gap;
  const h = Math.max(...list.map((c) => c.height)) + gap;
  const c = new OffscreenCanvas(w * Math.min(cols, list.length) + gap, h * Math.ceil(list.length / cols) + gap);
  const g = c.getContext('2d')!;
  g.fillStyle = bg;
  g.fillRect(0, 0, c.width, c.height);
  list.forEach((x, i) => g.drawImage(x, gap + (i % cols) * w, gap + Math.floor(i / cols) * h));
  return c;
}

const label = (k: string, scale: number): OffscreenCanvas => {
  const s = new Sheet(100, 100, scale);
  LABELS[k as keyof typeof LABELS](s);
  return s.grain(0.06).done();
};

const make = (w: number, h: number, scale: number, draw: (s: Sheet) => void, grain = 0.05): OffscreenCanvas => {
  const s = new Sheet(w, h, scale);
  draw(s);
  return s.grain(grain).done();
};
const thing = (scale: number, draw: (s: Sheet) => void): OffscreenCanvas => make(BOX.w, BOX.h, scale, draw);
/** ラベルを貼った箱 */
const packed = (k: string, scale: number, i = 0): OffscreenCanvas => {
  const c = thing(scale, (s) => bare(s, i));
  const g = c.getContext('2d')!;
  g.translate(55 * scale, 48.5 * scale);
  g.rotate((((i * 37) % 5) - 2) * 0.012);
  g.drawImage(label(k, scale), -43 * scale, -37.4 * scale, 86 * scale, 74.8 * scale);
  return c;
};
const doll = (id: string, seat: number, f: Face, scale: number): OffscreenCanvas => {
  const c = new OffscreenCanvas(90 * scale, 130 * scale);
  const g = c.getContext('2d')!;
  g.drawImage(make(BODY.w, BODY.h, scale, (s) => body(s, seat)), 15 * scale, 58 * scale);
  g.drawImage(make(BODY.w, BODY.h, scale, (s) => WEAR[id]!(s)), 15 * scale, 58 * scale);
  g.drawImage(make(HEAD.w, HEAD.h, scale, (s) => HEADS[id]!(s, f)), 3 * scale, 6 * scale);
  return c;
};

export async function look(names: string[], scale: number): Promise<Out[]> {
  const out: Out[] = [];
  for (const n of names) {
    if (n === 'labels') out.push({ name: 'labels.png', data: await url(lay(Object.keys(LABELS).map((k) => label(k, scale)), 4)) });
    else if (n === 'things') {
      out.push({ name: 'things.png', data: await url(lay([
        ...Array.from({ length: CRATES }, (_, i) => thing(scale, (s) => shut(s, i))),
        thing(scale, sos), ...[0, 1, 2, 3].map((i) => thing(scale, (s) => port(s, i))),
        ...['W', 'G', 'X', 'R'].map((k, i) => packed(k, scale, i)),
      ], 5)) });
    } else if (n === 'folk') {
      out.push({ name: 'folk.png', data: await url(lay([
        ...FOLK.map((p, i) => doll(p.id, i % 4, 0, scale)),
        ...FOLK.map((p, i) => doll(p.id, (i + 1) % 4, ((i % 3) + 1) as Face, scale)),
      ], 8)) });
    } else if (n === 'skies') {
      out.push({ name: 'skies.png', data: await url(lay([
        ...Object.values(SKIES).map((d) => make(SKY.w, SKY.h, scale, d)),
        ...Object.values(TOOLS_ART).map((d) => make(100, 100, scale, d)),
      ], 3)) });
    } else if (n === 'ships') {
      out.push({ name: 'ships.png', data: await url(lay([
        make(330, 200, scale, ship), make(130, 110, scale, boat), make(140, 140, scale, net),
        ...[1, 2, 5, 6].map((i) => make(90, 98, scale, (s) => die(s, i))),
        ...SEAT.map((c, i) => make(60, 70, scale, (s) => pennant(s, i, c))),
        ...Object.values(BITS).map((d) => make(BIT, BIT, scale, d)),
      ], 4, 6)) });
    } else if (n === 'ui') {
      out.push({ name: 'ui.png', data: await url(lay([
        ...Object.values(FRAMES).map((d) => make(FRAME, FRAME, scale, d)),
        make(108, 94, scale, (s) => mark(s, INK.shu)), make(128, 128, scale, (s) => appIcon(s, false)),
      ], 6)) }, { name: 'icons.png', data: await url(lay(Object.keys(ICONS).map((k) => make(48, 48, scale * 1.4, (s) => icon(s, k), 0)), 9, 10, '#f3e7cb')) });
    } else if (n === 'title') {
      const c = make(420, 316, scale, title);
      const g = c.getContext('2d')!;
      g.save();
      g.translate(88 * scale, 206 * scale);
      g.rotate(-0.1);
      g.drawImage(make(170, 190, scale, titleCrate), -85 * scale, -95 * scale);
      g.restore();
      out.push({ name: 'title.png', data: await url(lay([c], 1)) });
    } else if (n in LABELS) out.push({ name: `${n}.png`, data: await url(label(n, scale)) });
  }
  return out;
}

// ---------------------------------------------------------------- 本番用

interface Piece { name: string; w: number; h: number; draw: () => OffscreenCanvas }
/** 3倍で焼く。棚に並べるように詰める */
const S = 3;
function boardPieces(): Piece[] {
  const p = (name: string, w: number, h: number, d: (s: Sheet) => void): Piece => ({ name, w: w * S, h: h * S, draw: () => make(w, h, S, d) });
  return [
    ...Array.from({ length: CRATES }, (_, i) => p(`shut${i}`, BOX.w, BOX.h, (s) => shut(s, i))),
    ...[0, 1, 2].map((i) => p(`bare${i}`, BOX.w, BOX.h, (s) => bare(s, i))),
    p('sos', BOX.w, BOX.h, sos),
    ...[0, 1, 2, 3].map((i) => p(`port${i}`, BOX.w, BOX.h, (s) => port(s, i))),
    p('net', 140, 140, net),
    p('boat', 130, 110, boat),
    ...[0, 1, 2, 3].map((i) => p(`body${i}`, BODY.w, BODY.h, (s) => body(s, i))),
    ...FOLK.map((f) => p(`wear-${f.id}`, BODY.w, BODY.h, WEAR[f.id]!)),
    ...SEAT.map((c, i) => p(`flag${i}`, 60, 70, (s) => pennant(s, i, c))),
    ...Object.entries(BITS).map(([k, d]) => p(k, BIT, BIT, d)),
  ];
}
function pack(list: Piece[], W: number, gap = 8): { at: Record<string, number[]>; H: number } {
  const at: Record<string, number[]> = {};
  let x = gap;
  let y = gap;
  let row = 0;
  for (const p of list) {
    if (x + p.w + gap > W) {
      x = gap;
      y += row + gap;
      row = 0;
    }
    at[p.name] = [x, y, p.w, p.h];
    x += p.w + gap;
    row = Math.max(row, p.h);
  }
  return { at, H: y + row + gap };
}
/** 同じ大きさの絵を格子に並べる。画面側では background-position でも使う */
function grid(n: number, cols: number, w: number, h: number, draw: (i: number) => OffscreenCanvas): OffscreenCanvas {
  const c = new OffscreenCanvas(cols * w, Math.ceil(n / cols) * h);
  const g = c.getContext('2d')!;
  for (let i = 0; i < n; i++) g.drawImage(draw(i), (i % cols) * w, Math.floor(i / cols) * h);
  return c;
}
const WEBP = 'image/webp';
const inset = (w: number, h: number, px: number, src: OffscreenCanvas): OffscreenCanvas => {
  const c = new OffscreenCanvas(w, h);
  c.getContext('2d')!.drawImage(src, px, px, w - px * 2, h - px * 2);
  return c;
};

const JOBS: Record<string, () => Promise<Out[]>> = {
  async frames() {
    return Promise.all([
      ...Object.entries(FRAMES).map(async ([k, d]) => ({ name: `f-${k}.webp`, data: await url(make(FRAME, FRAME, 3, d), WEBP, 0.92) })),
      ...([['go', '#2f9a5a'], ['take', INK.shu], ['sea', '#ffffff'], ['aim', INK.yama]] as const).map(async ([k, c]) => ({ name: `m-${k}.webp`, data: await url(make(108, 94, 3, (s) => mark(s, c)), WEBP, 0.9) })),
      { name: 'grain.webp', data: await url(make(128, 128, 2, grain, 0.11), WEBP, 0.8) },
    ]);
  },
  async icons() {
    const keys = Object.keys(ICONS);
    return [
      { name: 'icons.webp', data: await url(grid(keys.length, 8, 120, 120, (i) => make(48, 48, 2.5, (s) => icon(s, keys[i]!), 0)), WEBP, 0.92) },
      { name: 'icons.json', data: `data:,${btoa(JSON.stringify(keys))}` },
    ];
  },
  async app() {
    return Promise.all(([['icon-512', 4, false], ['icon-192', 1.5, false], ['maskable-512', 4, true], ['apple-180', 180 / 128, true]] as const).map(async ([n, k, safe]) => ({ name: `${n}.png`, data: await url(make(128, 128, k, (s) => appIcon(s, safe))) })));
  },
  async board() {
    const list = boardPieces();
    const { at, H } = pack(list, 2048);
    const c = new OffscreenCanvas(2048, H);
    const g = c.getContext('2d')!;
    for (const p of list) g.drawImage(p.draw(), at[p.name]![0]!, at[p.name]![1]!);
    return [
      { name: 'board.webp', data: await url(c, WEBP, 0.9) },
      { name: 'board.json', data: `data:,${btoa(JSON.stringify({ w: 2048, h: H, s: S, at }))}` },
    ];
  },
  async labels() {
    const keys = Object.keys(LABELS);
    return [{ name: 'labels.webp', data: await url(grid(keys.length, 4, 320, 320, (i) => inset(320, 320, 6, label(keys[i]!, 3.2))), WEBP, 0.88) }];
  },
  async heads() {
    return [{ name: 'heads.webp', data: await url(grid(32, 8, 252, 252, (i) => make(HEAD.w, HEAD.h, 3, (s) => HEADS[FOLK[i % 8]!.id]!(s, Math.floor(i / 8) as Face))), WEBP, 0.9) }];
  },
  async skies() {
    return [{ name: 'skies.webp', data: await url(grid(6, 2, 640, 400, (i) => make(SKY.w, SKY.h, 4, Object.values(SKIES)[i]!)), WEBP, 0.86) }];
  },
  async tools() {
    return [{ name: 'tools.webp', data: await url(grid(3, 3, 360, 360, (i) => make(100, 100, 3.6, Object.values(TOOLS_ART)[i]!)), WEBP, 0.88) }];
  },
  async dice() {
    return [{ name: 'dice.webp', data: await url(grid(6, 6, 270, 294, (i) => make(90, 98, 3, (s) => die(s, i + 1))), WEBP, 0.9) }];
  },
  async ship() {
    return [{ name: 'ship.webp', data: await url(make(330, 200, 3.4, ship), WEBP, 0.9) }];
  },
  async title() {
    return [
      { name: 'title.webp', data: await url(make(420, 316, 3, title), WEBP, 0.9) },
      { name: 'title-crate.webp', data: await url(make(170, 190, 3, titleCrate), WEBP, 0.9) },
    ];
  },
};

export const jobs = (): string[] => Object.keys(JOBS);
export const bake = (job: string): Promise<Out[]> => JOBS[job]!();
export { INK };
