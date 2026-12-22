// 盤面。箱・人形・小物・カメラを持ち、毎フレーム描く。
import { FOLK } from '../cpu/folk.ts';
import { KIND_OF, KINDS, isPlant } from '../rules/cards.ts';
import type { Kind } from '../rules/cards.ts';
import { SOS, around, at as cellAt, cx, cy } from '../rules/grid.ts';
import type { Floor } from '../rules/grid.ts';
import type { State } from '../rules/state.ts';
import atlas from './board.json' with { type: 'json' };
import { Batch, picture, texture } from './gl.ts';
import type { Tex } from './gl.ts';
import { HOURS, Sea } from './sea.ts';
import type { Hour, Palette, Shore } from './sea.ts';
import { Tweens, back, both, lin, out } from './tween.ts';

/** マスの間隔 */
export const GX = 103;
export const GY = 89;
/** 上下左右のとなりに床がない側を、内へ寄せる量。斜めの床とは、水を隔てて見えるように */
const IN = 9;
export const wx = (c: number): number => cx(c) * GX;
export const wy = (c: number): number => cy(c) * GY;
const FRAMES = atlas.at as unknown as Record<string, [number, number, number, number]>;
const S = atlas.s;
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);
/** マスごとに決まる、ばらつき */
const vary = (c: number, n: number): number => {
  let h = Math.imul((c & 255) * 31 + (c >> 8) * 57 + n * 101, 2654435761);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  return (((h ^ (h >>> 13)) >>> 0) % 1000) / 1000;
};

export interface Crate {
  cell: number;
  t: 'S' | 'P' | 'C';
  n: number;
  /** 中身の知れている札。伏せた箱なら null */
  kind: Kind | null;
  x: number; y: number; z: number;
  rot: number; k: number; a: number;
  /** 海に接している度合い。水線の濃さになる */
  p: number;
  /** 上・右・下・左の、となりに床がない度合い */
  side: [number, number, number, number];
  sink: number;
  glow: number;
}
export type Face = 0 | 1 | 2 | 3;
export interface Doll {
  seat: number; who: number;
  cell: number;
  x: number; y: number; z: number;
  sx: number; sy: number; tilt: number; nod: number; k: number; a: number;
  face: Face;
  base: Face;
  blink: number;
  net: number;
  /** 船に乗っている間は、船といっしょに動く */
  on: { p: Prop; dx: number; dy: number } | null;
  off: boolean;
}
interface Bit { name: string; x: number; y: number; z: number; vx: number; vy: number; vz: number; g: number; rot: number; vr: number; k: number; life: number; age: number; tint: [number, number, number]; fade: boolean }
/** 一時的に描く絵 */
/** 船の絵の、甲板の高さ（上から） */
export const DECK = 105;
export interface Prop { name: string; x: number; y: number; z: number; k: number; kx: number; rot: number; a: number; front: boolean; under?: boolean; kind?: Kind; keep?: boolean }

export class Stage {
  readonly tw = new Tweens();
  readonly crates = new Map<number, Crate>();
  dolls: Doll[] = [];
  private bits: Bit[] = [];
  readonly props = new Set<Prop>();
  /** 綱: 始点と終点（世界座標、z込み） */
  ropes = new Set<{ x0: number; y0: number; x1: number; y1: number; a: number }>();
  readonly cam = { x: 0, y: 0, z: 0.8, shake: 0 };
  private aim = { x: 0, y: 0, z: 0.8 };
  /** 画面のうち、盤に使える余白（CSS画素） */
  pad = { t: 0, r: 0, b: 0, l: 0 };
  /** 手元のふちから盤へ張り出す札の厚み。押してもらうマスは、ここにも入れない */
  lip = { r: 0, b: 0 };
  /** 手元も帯もしまって、画面いっぱいを盤に使っている */
  bare = false;
  /** 題字の裏の見本。番の印を出さない */
  plain = false;
  /** 箱のほかに、必ず画面に入れる範囲（世界座標）。迎えの船の分 */
  berth: { x0: number; y0: number; x1: number; y1: number } | null = null;
  /** 番の人の頭の上に印を出す。いなければ -1 */
  now = -1;
  private nowAt = 0;
  free = false;
  /** 箱のほかに、画面に入れておきたいマス */
  extra: number[] = [];
  hour: Hour = 'am';
  private pal: Palette = HOURS.am;
  rain = 0;
  fog = 0;
  flash = 0;
  rough = 0;
  calm = false;
  w = 0;
  h = 0;
  dpr = 1;
  private maxDpr = 2.5;
  private gl!: WebGL2RenderingContext;
  private sea!: Sea;
  private batch!: Batch;
  private tex: (Tex | null)[] = [null, null, null, null];
  private images: HTMLImageElement[] = [];
  private ripAt = 0;
  private rips: { x: number; y: number; age: number }[] = [];
  private last = 0;
  private beats: number[] = [];
  private span = 0;
  /** これより遅いコマが続いたら、重いとみなす（ミリ秒） */
  private limit = 27;
  private trial: { from: number; mid: number; n: number } | null = null;
  private raf = 0;
  private dead = false;
  time = 0;
  /** 毎フレーム、描いたあとに呼ぶ */
  after: (() => void) | null = null;
  readonly canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.dead = true; });
    canvas.addEventListener('webglcontextrestored', () => { this.setup(); this.dead = false; });
  }

  async load(): Promise<void> {
    this.images = await Promise.all(['board', 'labels', 'heads'].map((n) => picture(`/art/${n}.webp`)));
    this.setup();
    this.resize();
    const loop = (now: number): void => {
      this.raf = requestAnimationFrame(loop);
      // 波のほかに動くものがない間は、描く回数を半分にして電池を持たせる。120Hzの画面でも60回まで
      const rest = this.resting(now);
      const gap = now - (this.last || now - 17);
      if (gap < (rest ? 29 : 10)) return;
      this.last = now;
      if (!rest) this.pace(gap);
      // 休みのはずなのに遅いときは、しばらく続けて描いて、本当に重いのかを量る
      else if (gap > 60) this.touched = now;
      this.tick(Math.min(60, gap));
    };
    this.raf = requestAnimationFrame(loop);
  }
  stop(): void {
    cancelAnimationFrame(this.raf);
  }
  private touched = 0;
  private resting(now: number): boolean {
    const { aim: a, cam: c } = this;
    return !this.tw.active && !this.bits.length && this.rain < 0.05 && c.shake < 0.3 && now - this.touched > 500
      && (Math.abs(a.x - c.x) + Math.abs(a.y - c.y)) * c.z < 0.4 && Math.abs(a.z - c.z) < 0.002;
  }

  private setup(): void {
    const gl = this.canvas.getContext('webgl2', { alpha: false, antialias: true, powerPreference: 'high-performance' });
    if (!gl) throw new Error('nogl');
    this.gl = gl;
    this.sea = new Sea(gl);
    this.batch = new Batch(gl);
    this.tex = this.images.map((im) => texture(gl, im));
  }

  /** 後から要る絵を読み込む */
  private asked = new Set<string>();
  want(slot: number, name: string): void {
    if (this.asked.has(name)) return;
    this.asked.add(name);
    void picture(`/art/${name}.webp`).then((im) => {
      this.images[slot] = im;
      this.tex[slot] = texture(this.gl, im);
    }).catch(() => this.asked.delete(name));
  }

  /**
   * 重い端末では、細かさを下げる。2段下げても速くならなければ、省電力などで回数のほうが
   * 抑えられているので、元の細かさに戻して、その速さをふつうとみなす。
   */
  private pace(gap: number): void {
    if (this.time < 3) return;
    this.beats.push(gap);
    this.span += gap;
    if (this.beats.length < 40 && (this.beats.length < 4 || this.span < 1200)) return;
    const mid = this.beats.sort((a, b) => a - b)[this.beats.length >> 1]!;
    this.beats = [];
    this.span = 0;
    if (mid <= this.limit) { this.trial = null; return; }
    const t = this.trial;
    const lower = [2, 1.5, 1, 0.75, 0.5].find((x) => x < this.dpr - 0.01);
    if (t && mid < t.mid * 0.8) this.trial = null;
    else if (t && (t.n > 1 || !lower)) {
      this.maxDpr = t.from;
      this.limit = t.mid * 1.35;
      this.trial = null;
      this.resize();
      return;
    }
    if (!lower) return;
    this.trial ??= { from: this.dpr, mid, n: 0 };
    this.trial.n++;
    this.maxDpr = lower;
    this.resize();
  }

  resize(): void {
    const w = this.canvas.clientWidth || innerWidth;
    const h = this.canvas.clientHeight || innerHeight;
    this.dpr = Math.min(this.maxDpr, devicePixelRatio || 1);
    this.w = w;
    this.h = h;
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
  }

  // -------------------------------------------------------------- 中身

  crate(c: number, f: Floor): Crate {
    return {
      cell: c, t: f.t, n: f.n, kind: f.t === 'C' && f.up && f.n >= 0 ? KIND_OF[f.n]! : null,
      x: wx(c), y: wy(c), z: 0, rot: 0, k: 1, a: 1, p: 1, side: this.crates.get(c)?.side ?? around(c).map((o) => (this.crates.has(o) ? 0 : 1)) as Crate['side'], sink: 0, glow: 0,
    };
  }

  /** 状態にぴったり合わせる */
  sync(v: State, looks: number[]): void {
    // 迎えの船に乗った人は、もう盤にいない
    const home = v.phase.t === 'over' ? v.phase.result.lines.filter((l) => l.saved).map((l) => l.seat) : [];
    for (const c of this.crates.keys()) if (!v.floors[c]) this.crates.delete(c);
    for (const k in v.floors) {
      const c = Number(k);
      const now = this.crate(c, v.floors[c]!);
      const was = this.crates.get(c);
      if (!was || was.kind !== now.kind || was.n !== now.n || was.z || was.a < 1 || was.p < 1 || was.sink) this.crates.set(c, now);
    }
    v.seats.forEach((p, i) => {
      const d = this.dolls[i];
      const base: Face = p.tired >= 2 ? 3 : 0;
      if (!d) this.dolls[i] = { seat: i, who: looks[i] ?? 0, cell: p.at, x: 0, y: 0, z: 0, sx: 1, sy: 1, tilt: 0, nod: 0, k: 1, a: 1, face: base, base, blink: rnd(1, 4), net: p.snare >= 0 ? 1 : 0, off: home.includes(i), on: null };
      else Object.assign(d, { who: looks[i] ?? d.who, cell: p.at, base, face: d.face === d.base ? base : d.face, net: p.snare >= 0 ? 1 : 0, z: 0, sx: 1, sy: 1, tilt: 0, k: 1, a: 1, off: home.includes(i), on: null });
    });
    this.dolls.length = v.n;
    for (const d of this.dolls) [d.x, d.y] = this.stand(d.seat, d.cell);
    for (const p of this.props) if (!p.keep) this.props.delete(p);
    v.seats.forEach((p, i) => { if (p.booked === 'yes' && v.phase.t !== 'over') this.flag(i); });
    this.ropes.clear();
    this.point(v.phase.t === 'turn' ? v.phase.seat : -1);
  }
  /** 番の印を、だれの上に置くか */
  point(seat: number): void {
    if (this.plain) seat = -1;
    if (this.now === seat) return;
    this.now = seat;
    this.nowAt = this.time;
  }
  /** 席の旗。帰りの船を押さえた印に、SOSの床へ立てる */
  flag(seat: number): Prop {
    const name = `flag${seat}`;
    for (const p of this.props) if (p.name === name) return p;
    return this.prop(name, wx(SOS) - 30 + seat * 20, wy(SOS) - 26, 24, { k: 0.8, front: false, keep: true });
  }
  /** 盤を片づけて、次の対局に備える */
  clear(): void {
    this.tw.finish();
    this.crates.clear();
    this.dolls = [];
    this.props.clear();
    this.ropes.clear();
    this.bits = [];
    this.rips = [];
    this.fog = this.flash = 0;
    this.extra = [];
    this.berth = null;
    this.bare = this.free = false;
    this.now = -1;
  }

  /** 同じ床に何人もいるときは、少しずつずれて立つ */
  stand(seat: number, cell: number): [number, number] {
    const here = this.dolls.filter((d) => d.cell === cell || d.seat === seat);
    const i = here.findIndex((d) => d.seat === seat);
    const n = here.length;
    const spots = n <= 1 ? [[0, 15]] : n === 2 ? [[-23, 12], [23, 18]] : n === 3 ? [[-28, 8], [28, 8], [0, 26]] : [[-27, 2], [27, 2], [-23, 28], [26, 28]];
    const [dx, dy] = spots[Math.max(0, i)]!;
    return [wx(cell) + dx!, wy(cell) + dy!];
  }
  /** 立ち位置を整え直す */
  async settle(ms = 180): Promise<void> {
    await Promise.all(this.dolls.map((d) => {
      const [x, y] = this.stand(d.seat, d.cell);
      const [a, b] = [d.x, d.y];
      if (Math.abs(a - x) + Math.abs(b - y) < 0.5) return undefined;
      return this.tw.go(ms, (t) => { d.x = a + (x - a) * t; d.y = b + (y - b) * t; });
    }));
  }

  // -------------------------------------------------------------- カメラ

  /** 盤全体が入る位置と拡大率 */
  private fit(cells?: number[]): { x: number; y: number; z: number } {
    const list = cells ?? [...this.crates.keys(), ...this.dolls.map((d) => d.cell)];
    const more = cells ? [] : this.extra;
    if (!list.length) return { x: 0, y: 0, z: 0.8 };
    const xs = list.map(wx);
    const ys = list.map(wy);
    const pad = this.edge();
    // all は島の端、must は必ず見せるマスの端。右と下は、張り出した札の分（lip）だけ、must を内側に置く
    type Span = { all: [number, number]; must: [number, number] | null; size: number; lip: number };
    const far = (v: number[], n: number, m: number): [number, number] => [Math.min(...v) - n, Math.max(...v) + m];
    const X: Span = { all: far(xs, GX * 1.12, GX * 1.12), must: more.length ? far(more.map(wx), GX * 0.62, GX * 0.58) : null, size: Math.max(80, this.w - pad.l - pad.r), lip: this.lip.r };
    const Y: Span = { all: far(ys, GY * 1.56, GY * 1.35), must: more.length ? far(more.map(wy), GY * 0.75, GY * 0.58) : cells ? null : far(ys, 0, GY * 0.84), size: Math.max(80, this.h - pad.t - pad.b), lip: this.lip.b };
    // いちばん上の床に人がいるときは、頭の上に出す印と札の分も空ける
    if (!cells) for (const d of this.dolls) if (!d.off) Y.all[0] = Math.min(Y.all[0], wy(d.cell) - GY * 1.9);
    if (!cells && this.berth) {
      const { x0, x1, y0, y1 } = this.berth;
      X.must = Y.must = null;
      X.all = [Math.min(Math.min(...xs) - GX * 0.8, x0), Math.max(Math.max(...xs) + GX * 0.8, x1)];
      Y.all = [Math.min(Y.all[0], y0), Math.max(Math.max(...ys) + GY * 0.7, y1)];
    }
    const from = (a: Span): number => Math.min(a.all[0], a.must?.[0] ?? a.all[0]);
    const most = (a: Span): number => Math.min(a.size / (a.all[1] - from(a)), a.must ? (a.size - a.lip) / (a.must[1] - from(a)) : 9);
    const z = Math.min(1.28, Math.max(0.26, Math.min(most(X), most(Y))));
    const mid = (a: Span): number => {
      const half = a.size / 2 / z;
      if (!a.must) return (a.all[0] + a.all[1]) / 2;
      // 小さい画面に収まりきらない島では、必ず見せるマスのほうを取る
      return Math.min(a.must[0] + half, Math.max(a.must[1] + a.lip / z - half, (from(a) + Math.max(a.all[1], a.must[1] + a.lip / z)) / 2));
    };
    return { x: mid(X), y: mid(Y), z };
  }
  frame(now = false): void {
    if (this.free) return;
    this.aim = this.fit();
    if (now) Object.assign(this.cam, this.aim);
  }
  whole(): void {
    this.free = false;
    this.frame();
  }
  /** ある範囲へ寄る。手で動かしていたら従う */
  look(cells: number[]): void {
    this.free = true;
    this.aim = this.fit(cells);
  }
  pan(dx: number, dy: number): void {
    this.free = true;
    this.touched = performance.now();
    this.aim = { x: this.cam.x - dx / this.cam.z, y: this.cam.y - dy / this.cam.z, z: this.cam.z };
    Object.assign(this.cam, this.aim);
  }
  zoom(k: number, px: number, py: number): void {
    this.free = true;
    this.touched = performance.now();
    const [ax, ay] = this.world(px, py);
    const z = Math.min(1.9, Math.max(0.26, this.cam.z * k));
    this.cam.z = z;
    const [bx, by] = this.world(px, py);
    this.cam.x += ax - bx;
    this.cam.y += ay - by;
    this.aim = { x: this.cam.x, y: this.cam.y, z };
  }
  /** 盤に使わない余白。手元をしまっている間は、実況の札の分だけ */
  edge(): { t: number; r: number; b: number; l: number } {
    return this.bare ? { t: 86, r: 8, b: 14, l: 8 } : this.pad;
  }
  private mid(): [number, number] {
    const p = this.edge();
    return [(p.l + this.w - p.r) / 2, (p.t + this.h - p.b) / 2];
  }
  /** 手元と帯をしまって、画面いっぱいを使う。見えている絵は、そこから動かさない */
  open(): void {
    if (this.bare) return;
    const [x, y] = this.mid();
    this.bare = true;
    const [a, b] = this.mid();
    this.cam.x += (a - x) / this.cam.z;
    this.cam.y += (b - y) / this.cam.z;
    this.whole();
  }
  screen(x: number, y: number): [number, number] {
    const [mx, my] = this.mid();
    return [(x - this.cam.x) * this.cam.z + mx, (y - this.cam.y) * this.cam.z + my];
  }
  world(px: number, py: number): [number, number] {
    const [mx, my] = this.mid();
    return [(px - mx) / this.cam.z + this.cam.x, (py - my) / this.cam.z + this.cam.y];
  }
  pick(px: number, py: number): number {
    const [x, y] = this.world(px, py);
    return cellAt(Math.round(x / GX), Math.round(y / GY));
  }
  /** 箱がゆっくり上下する量。となりとは少しずつずれる */
  bob(x: number, y: number): number {
    if (this.calm) return 0;
    const t = this.time;
    return Math.sin(t * 1.15 + x * 0.0052 + y * 0.0071) * (1.9 + this.rough * 3.4) + Math.sin(t * 0.67 - x * 0.009) * 0.9;
  }

  /** 船の上下 */
  private heave(): number {
    return this.calm ? 0 : Math.sin(this.time * 1.25) * 3.6;
  }
  /** 画面の端までの広さ（世界座標での、横幅の半分） */
  reach(): number {
    return this.w / 2 / this.aim.z;
  }

  // -------------------------------------------------------------- 粒

  spray(x: number, y: number, n = 9, power = 1): void {
    if (this.tw.rush) return;
    for (let i = 0; i < n; i++) {
      const a = rnd(0, Math.PI * 2);
      const v = rnd(30, 120) * power;
      this.bits.push({ name: 'spray', x: x + Math.cos(a) * 34, y: y + Math.sin(a) * 26, z: 0, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.6, vz: rnd(110, 250) * power, g: 620, rot: 0, vr: 0, k: rnd(0.28, 0.6), life: 0.85, age: 0, tint: [1, 1, 1], fade: false });
    }
    this.ripple(x, y);
  }
  ripple(x: number, y: number): void {
    this.rips.push({ x, y, age: 0 });
    if (this.rips.length > 8) this.rips.shift();
  }
  burst(name: string, x: number, y: number, z: number, n: number, power = 1, k = 0.6): void {
    if (this.tw.rush) return;
    for (let i = 0; i < n; i++) {
      const a = rnd(0, Math.PI * 2);
      const v = rnd(40, 170) * power;
      this.bits.push({ name, x, y, z, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.7, vz: rnd(60, 260) * power, g: 560, rot: rnd(0, 6), vr: rnd(-7, 7), k: k * rnd(0.6, 1.2), life: rnd(0.5, 1), age: 0, tint: [1, 1, 1], fade: true });
    }
  }
  puff(x: number, y: number, z: number, n = 4, k = 0.7): void {
    if (this.tw.rush) return;
    for (let i = 0; i < n; i++) this.bits.push({ name: 'puff', x: x + rnd(-10, 10), y, z: z + rnd(-6, 8), vx: rnd(-30, 30), vy: rnd(-8, 8), vz: rnd(14, 46), g: -12, rot: rnd(-0.4, 0.4), vr: rnd(-1, 1), k: k * rnd(0.6, 1.1), life: rnd(0.6, 1.1), age: 0, tint: [1, 1, 1], fade: true });
  }

  prop(name: string, x: number, y: number, z = 0, o: Partial<Prop> = {}): Prop {
    const p: Prop = { name, x, y, z, k: 1, kx: 1, rot: 0, a: 1, front: true, ...o };
    this.props.add(p);
    return p;
  }

  // -------------------------------------------------------------- 時刻

  async turnTo(hour: Hour, ms = 1100): Promise<void> {
    if (this.hour === hour) return;
    this.hour = hour;
    const a = this.pal;
    const b = HOURS[hour];
    const mix = (p: number[], q: number[], t: number): number[] => p.map((v, i) => v + (q[i]! - v) * t);
    const dark = hour === 'storm' ? 1 : 0;
    const r0 = this.rough;
    await this.tw.go(ms, (t) => {
      this.pal = { deep: mix(a.deep, b.deep, t), mid: mix(a.mid, b.mid, t), lite: mix(a.lite, b.lite, t), foam: mix(a.foam, b.foam, t), light: mix(a.light, b.light, t) };
      this.rough = r0 + (dark - r0) * t;
      this.rain = Math.max(0, r0 + (dark - r0) * t);
    }, both);
  }
  async mist(on: boolean): Promise<void> {
    const a = this.fog;
    await this.tw.go(900, (t) => { this.fog = a + ((on ? 1 : 0) - a) * t; }, lin);
  }
  async lightning(): Promise<void> {
    if (this.calm) return;
    await this.tw.go(420, (t) => { this.flash = t < 0.12 ? 0.75 : t < 0.24 ? 0.12 : t < 0.32 ? 0.55 : 0.5 * (1 - t); }, lin);
    this.flash = 0;
  }
  shake(n = 9): void {
    if (!this.calm) this.cam.shake = Math.max(this.cam.shake, n);
  }

  // -------------------------------------------------------------- 描画

  private q = new Float32Array(8);
  /** 論理寸法 w×h の絵を、(ox,oy) を (x,y) に合わせて置く */
  private put(x: number, y: number, w: number, h: number, ox: number, oy: number, kx: number, ky: number, rot: number, uv: [number, number, number, number], tex: number, a: number, r = 1, g = 1, b = 1, lit = 0): void {
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    const q = this.q;
    const x0 = -ox * kx;
    const x1 = (w - ox) * kx;
    const y0 = -oy * ky;
    const y1 = (h - oy) * ky;
    q[0] = x + x0 * c - y0 * s; q[1] = y + x0 * s + y0 * c;
    q[2] = x + x1 * c - y0 * s; q[3] = y + x1 * s + y0 * c;
    q[4] = x + x1 * c - y1 * s; q[5] = y + x1 * s + y1 * c;
    q[6] = x + x0 * c - y1 * s; q[7] = y + x0 * s + y1 * c;
    this.batch.quad(q, ...uv, r, g, b, a, tex, lit);
  }
  private spr(name: string, x: number, y: number, ox: number, oy: number, k = 1, rot = 0, a = 1, kx = k, tint: [number, number, number] = [1, 1, 1], lit = 0): void {
    const f = FRAMES[name];
    if (!f) return;
    const [X, Y, W, H] = f;
    this.put(x, y, W / S, H / S, ox, oy, kx, k, rot, [X / atlas.w, Y / atlas.h, (X + W) / atlas.w, (Y + H) / atlas.h], 0, a, ...tint, lit);
  }
  private label(k: Kind, x: number, y: number, w: number, ky: number, rot: number, a: number, lit = 0): void {
    const i = KINDS.indexOf(k);
    const u = (i % 4) / 4;
    const v = Math.floor(i / 4) / 3;
    this.put(x, y, w, w, w / 2, w / 2, 1, ky, rot, [u, v, u + 0.25, v + 1 / 3], 1, a, 1, 1, 1, lit);
  }

  /** 床のない側は、すき間を空ける。となりが来たり、いなくなったりしたら、なめらかに寄せ直す */
  private fitSides(e: number): void {
    for (const c of this.crates.values()) {
      around(c.cell).forEach((o, i) => {
        const to = c.p > 0.5 && (this.crates.get(o)?.p ?? 0) > 0.5 ? 0 : 1;
        const d = to - c.side[i]!;
        c.side[i] = Math.abs(d) < 0.01 ? to : c.side[i]! + d * e;
      });
    }
  }
  /** 岸の形。上下左右でつながる箱を、1つの島として番号を振る */
  private shores(): Shore[] {
    const list = [...this.crates.values()].filter((c) => c.p > 0.01);
    const isle = new Map<number, number>();
    let n = 0;
    for (const c of list) {
      if (c.p <= 0.5 || isle.has(c.cell)) continue;
      isle.set(c.cell, n);
      for (const q = [c.cell]; q.length;) for (const o of around(q.pop()!)) if (!isle.has(o) && (this.crates.get(o)?.p ?? 0) > 0.5) { isle.set(o, n); q.push(o); }
      n++;
    }
    // 沈みかけや浮きかけの箱は、となりの島に入れておく
    for (const c of list) if (!isle.has(c.cell)) isle.set(c.cell, around(c.cell).map((o) => isle.get(o)).find((x) => x !== undefined) ?? n++);
    return list.map((c) => {
      const [up, right, down, left] = c.side;
      return { x: c.x + IN * (left - right) / 2, y: c.y + 21 + IN * (up - down) / 2, w: 49 - IN * (left + right) / 2, h: 42 - IN * (up + down) / 2, p: c.p, isle: isle.get(c.cell)! };
    }).sort((a, b) => a.isle - b.isle);
  }

  private drawCrate(c: Crate): void {
    const [up, right, down, left] = c.side;
    const x = c.x + IN * (left - right) / 2;
    const y = c.y - c.z + this.bob(c.x, c.y) * (c.z > 2 ? 0 : 1) + c.sink + IN * (up - down) / 2;
    const kx = c.k * (1 - IN * (left + right) / 110);
    const ky = c.k * (1 - IN * (up + down) / 97);
    const wob = this.calm ? 0 : Math.sin(this.time * 0.9 + c.x * 0.01 + c.y * 0.013) * (0.004 + this.rough * 0.012);
    const rot = c.rot + wob;
    const key = c.cell;
    const g = c.glow;
    const tint: [number, number, number] = [1 + g * 0.22, 1 + g * 0.2, 1 + g * 0.1];
    if (c.t === 'S') this.spr('sos', x, y, 55, 48.5, ky, rot, c.a, kx, tint);
    else if (c.t === 'P') this.spr('port', x, y, 55, 48.5, ky, rot, c.a, kx, tint);
    else if (c.kind) {
      // 表面に絵が乗るのは施設だけ。ほかの札は、白木の床になる
      this.spr(`bare${Math.floor(vary(key, 1) * 3)}`, x, y, 55, 48.5, ky, rot, c.a, kx, tint);
      if (isPlant(c.kind)) this.label(c.kind, x, y, (88 - IN * Math.max(left + right, up + down) / 2) * c.k, 0.875, rot + (vary(key, 2) - 0.5) * 0.075, c.a);
    } else this.spr(`shut${Math.floor(vary(key, 3) * 4)}`, x, y, 55, 48.5, ky, rot, c.a, kx, tint);
  }

  private drawDoll(d: Doll): void {
    const bob = d.on ? this.heave() : this.bob(d.x, d.y) * (d.z > 2 ? 0.2 : 1);
    const breath = this.calm ? 0 : Math.sin(this.time * 2.1 + d.seat * 1.7) * 0.011;
    const x = d.x;
    const y = d.y + bob - d.z;
    const k = 0.92 * d.k;
    const sx = d.sx * (1 - breath) * k;
    const sy = d.sy * (1 + breath) * k;
    const id = FOLK[d.who]!.id;
    if (!d.on && (d.z > 1 || !d.off)) this.spr('dot', x, d.y + bob + 1, 24, 24, 0.24 * k * (1 - Math.min(0.5, d.z / 200)), 0, 0.3 * d.a, 0.92 * k * (1 - Math.min(0.5, d.z / 200)), [0.09, 0.13, 0.17]);
    this.spr(`body${d.seat}`, x, y, 30, 64, sy, d.tilt, d.a, sx);
    this.spr(`wear-${id}`, x, y, 30, 64, sy, d.tilt, d.a, sx);
    const hx = x + Math.sin(d.tilt) * 53 * sy;
    const hy = y - Math.cos(d.tilt) * 53 * sy;
    const f = d.blink < 0.11 && d.face !== 2 && d.face !== 3 ? 1 : d.face;
    const u = d.who / 8;
    const v = f / 4;
    this.put(hx, hy, 84, 84, 42, 66, sx, sy, d.tilt + d.nod + (this.calm ? 0 : Math.sin(this.time * 1.3 + d.seat * 2.1) * 0.022), [u, v, u + 0.125, v + 0.25], 2, d.a);
    if (d.net > 0) this.spr('net', x, y - 46 * k, 70, 70, 0.62 * d.net * k, Math.sin(this.time * 0.8) * 0.03, 0.96 * d.a, 0.58 * d.net * k);
  }

  private tick(dt: number): void {
    const s = dt / 1000;
    this.time += s;
    this.tw.tick(dt);
    const e = 1 - Math.exp(-s * 5.5);
    this.cam.x += (this.aim.x - this.cam.x) * e;
    this.cam.y += (this.aim.y - this.cam.y) * e;
    this.cam.z += (this.aim.z - this.cam.z) * e;
    this.cam.shake *= Math.exp(-s * 6);
    this.fitSides(1 - Math.exp(-s * 9));
    for (const r of this.rips) r.age += s;
    this.rips = this.rips.filter((r) => r.age < 1.5);
    for (let i = this.bits.length - 1; i >= 0; i--) {
      const b = this.bits[i]!;
      b.age += s;
      b.vz -= b.g * s;
      b.x += b.vx * s; b.y += b.vy * s; b.z += b.vz * s; b.rot += b.vr * s;
      if (b.age > b.life || (b.z < -4 && b.vz < 0)) this.bits.splice(i, 1);
    }
    for (const d of this.dolls) {
      if (d.on) { d.x = d.on.p.x + d.on.dx; d.y = d.on.p.y + d.on.dy; }
      d.blink -= s;
      if (d.blink < 0) d.blink = rnd(2.2, 5.6);
    }
    this.ripAt += s;
    if (!this.dead && !document.hidden) this.render();
    this.after?.();
  }

  private render(): void {
    const { gl, cam, canvas, dpr } = this;
    const z = cam.z;
    const [mx, my] = this.mid();
    const sh = cam.shake;
    // 画面中央の世界座標
    const X = cam.x + (this.w / 2 - mx) / z + (sh > 0.1 ? rnd(-sh, sh) / z : 0);
    const Y = cam.y + (this.h / 2 - my) / z + (sh > 0.1 ? rnd(-sh, sh) / z : 0);
    const view = [X, Y, this.w / 2 / z, this.h / 2 / z] as const;
    const crates = [...this.crates.values()].sort((a, b) => a.y - b.y || a.x - b.x);
    this.sea.shore(this.shores());
    this.sea.rip.fill(0);
    this.rips.forEach((r, i) => this.sea.rip.set([r.x, r.y + 20, 0.4 + r.age * 1.7, Math.max(0, 1 - r.age / 1.5)], i * 4));
    gl.viewport(0, 0, canvas.width, canvas.height);
    this.sea.paint(view, this.calm ? 0 : this.time, 1 / (z * dpr), this.rough, this.pal);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const cv = [X, Y, (2 * z) / this.w, (2 * z) / this.h] as const;
    const light = this.pal.light as [number, number, number];
    for (const p of this.props) if (p.under) this.drawProp(p);
    for (const c of crates) if (c.z <= 2) this.drawCrate(c);
    const back = [...this.props].filter((p) => !p.front && !p.under);
    for (const p of back) this.drawProp(p);
    for (const c of crates) if (c.z > 2) this.drawCrate(c);
    for (const r of this.ropes) this.rope(r.x0, r.y0, r.x1, r.y1, r.a);
    for (const d of [...this.dolls].sort((a, b) => a.y - b.y)) if (!d.off) this.drawDoll(d);
    for (const p of this.props) if (p.front && !p.under) this.drawProp(p);
    this.drawNow();
    for (const b of this.bits) this.spr(b.name, b.x, b.y - b.z, 24, 24, b.k * (b.fade ? 1 - (b.age / b.life) ** 3 * 0.7 : 1), b.rot, b.fade ? Math.min(1, (1 - b.age / b.life) * 2.4) : 1, undefined, b.tint);
    this.batch.flush(cv, light, this.tex);
    this.sea.veil(view, canvas.width, canvas.height, this.calm ? 0 : this.time, this.rain, this.fog, this.flash, this.rough);
  }

  /** 番の人の頭の上の印。替わったときは、上から降りてくる */
  private drawNow(): void {
    const d = this.dolls[this.now];
    if (!d || d.off) return;
    const t = Math.min(1, (this.time - this.nowAt) / 0.32);
    const fall = this.calm ? 0 : (1 - t) ** 2 * 46;
    const swing = this.calm ? 0 : Math.sin(this.time * 4.2) * 3.4;
    this.spr('now', d.x, d.y + this.bob(d.x, d.y) - d.z - 126 * d.k - fall + swing, 20, 34, 1, 0, t);
  }

  private drawProp(p: Prop): void {
    const y = p.y - p.z;
    if (p.kind) {
      const w = 88 * p.k;
      const i = KINDS.indexOf(p.kind);
      const u = (i % 4) / 4;
      const v = Math.floor(i / 4) / 3;
      this.put(p.x, y, w, w, w / 2, w / 2, p.kx, 1, p.rot, [u, v, u + 0.25, v + 1 / 3], 1, p.a);
      return;
    }
    if (p.name === 'ship') {
      this.want(3, 'ship');
      this.put(p.x, y + this.heave(), 330, 200, 165, 130, p.k, p.k, p.rot, [0, 0, 1, 1], 3, p.a);
      return;
    }
    // 船べりから下だけを、乗った人の手前に重ねる
    if (p.name === 'hull') {
      this.put(p.x, y + this.heave(), 330, 200 - DECK, 165, 130 - DECK, p.k, p.k, p.rot, [0, DECK / 200, 1, 1], 3, p.a);
      return;
    }
    const f = FRAMES[p.name];
    if (f) this.spr(p.name, p.x, y, f[2] / S / 2, f[3] / S / 2, p.k, p.rot, p.a, p.k * p.kx);
  }

  private rope(x0: number, y0: number, x1: number, y1: number, a: number): void {
    const n = Math.max(4, Math.round(Math.hypot(x1 - x0, y1 - y0) / 7));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const sag = Math.sin(t * Math.PI) * 9;
      this.spr('dot', x0 + (x1 - x0) * t, y0 + (y1 - y0) * t + sag, 24, 24, 0.115, 0, a, 0.115, i % 2 ? [0.55, 0.36, 0.2] : [0.9, 0.68, 0.36]);
    }
  }

  // -------------------------------------------------------------- よく使う動き

  /** 人形が跳ねて動く */
  async hop(d: Doll, x: number, y: number, high = 26, ms = 230): Promise<void> {
    const [a, b] = [d.x, d.y];
    const lean = Math.sign(x - a) * 0.11;
    await this.tw.go(60, (t) => { d.sy = 1 - 0.13 * t; d.sx = 1 + 0.1 * t; });
    await this.tw.go(ms, (t) => {
      d.x = a + (x - a) * t;
      d.y = b + (y - b) * t;
      d.z = Math.sin(t * Math.PI) * high;
      d.sy = 0.87 + 0.23 * Math.sin(Math.min(1, t * 1.3) * Math.PI);
      d.sx = 2 - d.sy;
      d.tilt = Math.sin(t * Math.PI) * lean;
    }, lin);
    d.z = 0;
    await this.tw.go(110, (t) => { d.sy = 0.84 + 0.16 * t; d.sx = 1.14 - 0.14 * t; }, back);
    d.sx = d.sy = 1;
    d.tilt = 0;
  }
  /** その場でうなずくように弾む */
  async nudge(d: Doll, k = 0.12): Promise<void> {
    await this.tw.go(90, (t) => { d.sy = 1 - k * t; d.sx = 1 + k * 0.8 * t; });
    await this.tw.go(200, (t) => { d.sy = 1 - k + k * t; d.sx = 1 + k * 0.8 * (1 - t); }, back);
    d.sx = d.sy = 1;
  }
  /** 表情を少しの間だけ変える */
  mood(d: Doll | undefined, f: Face, ms = 1600): void {
    if (!d || this.tw.rush) return;
    d.face = f;
    void this.tw.wait(ms).then(() => { if (d.face === f) d.face = d.base; });
  }
  async shiver(d: Doll, ms = 420): Promise<void> {
    const x = d.x;
    await this.tw.go(ms, (t) => { d.x = x + Math.sin(t * 38) * 4 * (1 - t); }, lin);
    d.x = x;
  }
  /** 箱が空から落ちて浮かぶ */
  async land(c: Crate, from = 150): Promise<void> {
    c.p = 0;
    c.z = from;
    this.crates.set(c.cell, c);
    const r = (vary(c.cell, 9) - 0.5) * 0.7;
    await this.tw.go(260, (t) => { c.z = from * (1 - t); c.rot = r * (1 - t); }, (t) => t * t);
    this.spray(c.x, c.y + 22, 10);
    void this.tw.go(420, (t) => { c.p = t; }, out);
    await this.tw.go(420, (t) => { c.sink = Math.sin(t * Math.PI * 2.2) * 8 * (1 - t); c.rot = Math.sin(t * 9) * 0.05 * (1 - t); }, lin);
    c.sink = c.rot = 0;
  }
  /** 箱が海から離れる。ms の間、手をかけて揺する */
  async pull(c: Crate, ms = 110): Promise<void> {
    if (ms > 200) await this.tw.go(ms - 110, (t) => { c.rot = Math.sin(t * 26) * 0.075 * Math.sin(t * Math.PI); }, lin);
    void this.tw.go(380, (t) => { c.p = 1 - t; });
    await this.tw.go(110, (t) => { c.rot = Math.sin(t * 14) * 0.07; c.z = 5 * t; }, lin);
    this.spray(c.x, c.y + 24, 8, 0.8);
  }
}
export { back, both, lin, out };
