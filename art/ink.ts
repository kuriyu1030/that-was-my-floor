// 版画の刷りを再現する。1色ごとに版を描き、版ずれ・かすれ・網点をつけて紙に重ねる。

export type G = CanvasRenderingContext2D;
export type RGB = [number, number, number];

export const hex = (h: string): RGB => {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** インクの色 */
export const INK = {
  sumi: '#1f2a33', shu: '#d8442b', ai: '#1e4e79', nami: '#2f8f8b', yama: '#e9a92b',
  mizu: '#7dbfc4', cha: '#9a5f35', kuri: '#6b3f26', kiji: '#d9a566', matsu: '#3f7a4c',
  murasaki: '#6b4a86', momo: '#e98f73', nezu: '#8d9793', kon: '#24466f', ume: '#a83232',
} as const;
export const PAPER = '#f3e7cb';

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const hash = (x: number, y: number, s: number): number => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** なめらかな乱れ */
export function noise(x: number, y: number, s: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const u = x - xi;
  const v = y - yi;
  const a = u * u * (3 - 2 * u);
  const b = v * v * (3 - 2 * v);
  return lerp(lerp(hash(xi, yi, s), hash(xi + 1, yi, s), a), lerp(hash(xi, yi + 1, s), hash(xi + 1, yi + 1, s), a), b);
}

/** 向きの違う乱れを重ねて、格子の癖を消したもの */
export function rag(x: number, y: number, s: number): number {
  const a = noise(x * 0.86 + y * 0.5, y * 0.86 - x * 0.5, s);
  const b = noise(x * 1.21 - y * 1.63 + 9.7, y * 1.21 + x * 1.63 + 3.1, s + 1);
  return a * 0.64 + b * 0.36;
}

export interface Plate {
  /** 版ずれ（論理座標） */
  off?: [number, number];
  /** 網点。cell は点の間隔、angle は度。描いた濃さがそのまま点の大きさになる */
  dots?: { cell: number; angle: number };
  /** かすれの強さ 0..1 */
  wear?: number;
  /** ふちの揺れ（論理座標） */
  rough?: number;
  /** true なら下の色を透かさず塗りつぶす */
  solid?: boolean;
  /** 濃さ */
  tone?: number;
  /** すでに刷ってある所にだけ乗せる */
  inside?: boolean;
}

export class Sheet {
  readonly w: number;
  readonly h: number;
  readonly px: number;
  readonly W: number;
  readonly H: number;
  private rgb: Float32Array;
  private al: Float32Array;
  private seed = 1;

  /** w,h は論理寸法、scale は論理1あたりの画素数 */
  constructor(w: number, h: number, scale: number, paper: string | null = null) {
    this.w = w;
    this.h = h;
    this.px = scale;
    this.W = Math.round(w * scale);
    this.H = Math.round(h * scale);
    this.rgb = new Float32Array(this.W * this.H * 3).fill(1);
    this.al = new Float32Array(this.W * this.H);
    if (paper) {
      const [r, g, b] = hex(paper);
      for (let i = 0; i < this.al.length; i++) {
        this.al[i] = 1;
        this.rgb[i * 3] = r / 255;
        this.rgb[i * 3 + 1] = g / 255;
        this.rgb[i * 3 + 2] = b / 255;
      }
    }
  }

  private mask(draw: (g: G) => void): Uint8ClampedArray {
    const c = new OffscreenCanvas(this.W, this.H);
    const g = c.getContext('2d', { willReadFrequently: true }) as unknown as G;
    g.scale(this.px, this.px);
    g.lineJoin = 'round';
    g.lineCap = 'round';
    g.fillStyle = '#000';
    g.strokeStyle = '#000';
    draw(g);
    return g.getImageData(0, 0, this.W, this.H).data;
  }

  /** 1色を刷る */
  ink(color: string, draw: (g: G) => void, o: Plate = {}): this {
    const m = this.mask(draw);
    const { W, H, px } = this;
    const s = this.seed++;
    const [r, g, b] = hex(color).map((v) => v / 255) as RGB;
    const ox = (o.off?.[0] ?? 0) * px;
    const oy = (o.off?.[1] ?? 0) * px;
    const rough = (o.rough ?? 0.22) * px;
    const wear = o.wear ?? 0.3;
    const tone = o.tone ?? 1;
    const f = 1 / (4.6 * px);
    const cell = o.dots ? o.dots.cell * px : 0;
    const ang = ((o.dots?.angle ?? 0) * Math.PI) / 180;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const nx = rag(x * f, y * f, s * 7) - 0.5;
        const ny = rag(x * f, y * f, s * 7 + 3) - 0.5;
        const sx = x - ox + nx * rough * 2;
        const sy = y - oy + ny * rough * 2;
        const ix = Math.floor(sx);
        const iy = Math.floor(sy);
        if (ix < 0 || iy < 0 || ix >= W - 1 || iy >= H - 1) continue;
        const fx = sx - ix;
        const fy = sy - iy;
        const k = (iy * W + ix) * 4 + 3;
        let a = lerp(lerp(m[k]!, m[k + 4]!, fx), lerp(m[k + W * 4]!, m[k + W * 4 + 4]!, fx), fy) / 255;
        if (a <= 0.004) continue;
        if (cell) {
          const u = ((x * ca + y * sa) / cell) * Math.PI * 2;
          const v = ((-x * sa + y * ca) / cell) * Math.PI * 2;
          const scr = (Math.cos(u) + Math.cos(v)) / 4 + 0.5;
          const e = 2.2 / cell;
          a = Math.min(1, Math.max(0, (a - (1 - scr)) / e + 0.5));
        }
        if (wear) {
          const big = rag(x / (px * 10), y / (px * 10), s * 11);
          const mid = rag(x / (px * 0.95), y / (px * 0.95), s * 13);
          const hole = Math.min(1, Math.max(0, (mid * 0.62 + big * 0.55 - 0.785) * 20));
          a *= 1 - wear * 0.2 * big - wear * hole * 0.95;
        }
        a *= tone;
        const i = y * W + x;
        const j = i * 3;
        const under = this.al[i]!;
        if (o.inside) a *= under;
        if (a <= 0) continue;
        if (o.solid) {
          const out = a + under * (1 - a);
          this.rgb[j] = (r * a + this.rgb[j]! * under * (1 - a)) / out;
          this.rgb[j + 1] = (g * a + this.rgb[j + 1]! * under * (1 - a)) / out;
          this.rgb[j + 2] = (b * a + this.rgb[j + 2]! * under * (1 - a)) / out;
          this.al[i] = out;
        } else {
          // 紙の上では掛け合わせ、何も無い所ではインクそのものの色
          const mr = this.rgb[j]! * (1 - a * (1 - r));
          const mg = this.rgb[j + 1]! * (1 - a * (1 - g));
          const mb = this.rgb[j + 2]! * (1 - a * (1 - b));
          const out = a + under * (1 - a);
          const w1 = under / out;
          this.rgb[j] = mr * w1 + r * (1 - w1);
          this.rgb[j + 1] = mg * w1 + g * (1 - w1);
          this.rgb[j + 2] = mb * w1 + b * (1 - w1);
          this.al[i] = out;
        }
      }
    }
    return this;
  }

  /** 紙や木など、下地になる形を置く */
  base(color: string, draw: (g: G) => void, o: Plate = {}): this {
    return this.ink(color, draw, { wear: 0.05, rough: 0.15, ...o, solid: true });
  }

  /** 紙の繊維のような細かなむら */
  grain(k = 0.05): this {
    const { W, H, px } = this;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const n = (noise(x / (px * 0.5), y / (px * 0.5), 91) - 0.5) + (hash(x, y, 5) - 0.5) * 0.5 + (noise(x / (px * 14), y / (px * 14), 92) - 0.5) * 0.7;
        const q = 1 + n * k;
        const j = (y * W + x) * 3;
        this.rgb[j]! *= q;
        this.rgb[j + 1]! *= q;
        this.rgb[j + 2]! *= q;
      }
    }
    return this;
  }

  /** 形の外側を消す */
  clip(draw: (g: G) => void): this {
    const m = this.mask(draw);
    for (let i = 0; i < this.al.length; i++) this.al[i]! *= m[i * 4 + 3]! / 255;
    return this;
  }

  done(): OffscreenCanvas {
    const c = new OffscreenCanvas(this.W, this.H);
    const g = c.getContext('2d')!;
    const im = g.createImageData(this.W, this.H);
    for (let i = 0; i < this.al.length; i++) {
      im.data[i * 4] = Math.round(Math.min(1, this.rgb[i * 3]!) * 255);
      im.data[i * 4 + 1] = Math.round(Math.min(1, this.rgb[i * 3 + 1]!) * 255);
      im.data[i * 4 + 2] = Math.round(Math.min(1, this.rgb[i * 3 + 2]!) * 255);
      im.data[i * 4 + 3] = Math.round(this.al[i]! * 255);
    }
    g.putImageData(im, 0, 0);
    return c;
  }
}

// ---------------------------------------------------------------- 形の道具

export const path = (g: G, d: string): void => { g.fill(new Path2D(d)); };
export const line = (g: G, d: string, w: number): void => {
  g.lineWidth = w;
  g.stroke(new Path2D(d));
};
export const circ = (g: G, x: number, y: number, r: number): void => {
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
};
export const ring = (g: G, x: number, y: number, r: number, w: number): void => {
  g.lineWidth = w;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.stroke();
};
export const oval = (g: G, x: number, y: number, a: number, b: number, t = 0): void => {
  g.beginPath();
  g.ellipse(x, y, a, b, t, 0, Math.PI * 2);
  g.fill();
};
export const ovalLine = (g: G, x: number, y: number, a: number, b: number, w: number, t = 0): void => {
  g.lineWidth = w;
  g.beginPath();
  g.ellipse(x, y, a, b, t, 0, Math.PI * 2);
  g.stroke();
};
export const box = (g: G, x: number, y: number, w: number, h: number, r = 0): void => {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fill();
};
export const boxLine = (g: G, x: number, y: number, w: number, h: number, r: number, lw: number): void => {
  g.lineWidth = lw;
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.stroke();
};
export const poly = (g: G, p: number[]): void => {
  g.beginPath();
  for (let i = 0; i < p.length; i += 2) g.lineTo(p[i]!, p[i + 1]!);
  g.closePath();
  g.fill();
};
/** 中心から広がる光の筋 */
export const rays = (g: G, x: number, y: number, r0: number, r1: number, n: number, turn = 0, fat = 0.5): void => {
  for (let i = 0; i < n; i++) {
    const a = ((i + turn) / n) * Math.PI * 2;
    const b = (fat * Math.PI) / n;
    poly(g, [
      x + Math.cos(a - b * (r0 / r1 + 0.02)) * r0, y + Math.sin(a - b * (r0 / r1 + 0.02)) * r0,
      x + Math.cos(a - b) * r1, y + Math.sin(a - b) * r1,
      x + Math.cos(a + b) * r1, y + Math.sin(a + b) * r1,
      x + Math.cos(a + b * (r0 / r1 + 0.02)) * r0, y + Math.sin(a + b * (r0 / r1 + 0.02)) * r0,
    ]);
  }
};
/** 抜き。描いた所を版から消す */
export const cut = (g: G, draw: (g: G) => void): void => {
  g.save();
  g.globalCompositeOperation = 'destination-out';
  draw(g);
  g.restore();
};
/** 回したり動かしたりして描く */
export const at = (g: G, x: number, y: number, deg: number, k: number, draw: (g: G) => void): void => {
  g.save();
  g.translate(x, y);
  g.rotate((deg * Math.PI) / 180);
  g.scale(k, k);
  draw(g);
  g.restore();
};
/** 波の線 */
export const wave = (g: G, x0: number, x1: number, y: number, amp: number, len: number, w: number, shift = 0): void => {
  g.lineWidth = w;
  g.beginPath();
  for (let x = x0; x <= x1; x += 0.5) {
    const v = y + Math.sin(((x + shift) / len) * Math.PI * 2) * amp;
    if (x === x0) g.moveTo(x, v);
    else g.lineTo(x, v);
  }
  g.stroke();
};
/** 横に濃くなる塗り（網点と組み合わせて陰にする） */
export const fade = (g: G, x0: number, y0: number, x1: number, y1: number, a0: number, a1: number): void => {
  const q = g.createLinearGradient(x0, y0, x1, y1);
  q.addColorStop(0, `rgba(0,0,0,${a0})`);
  q.addColorStop(1, `rgba(0,0,0,${a1})`);
  g.fillStyle = q;
};
