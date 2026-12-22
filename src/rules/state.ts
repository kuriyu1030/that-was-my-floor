// 対局の状態。まるごと JSON にして保存できる形にしておく。

import { CARD_TOTAL, KIND_OF, KINDS, WEATHERS, WEATHER_OF, WEATHER_TOTAL, WISHES } from './cards.ts';
import type { Kind, Tool, Weather } from './cards.ts';
import { SOS, at } from './grid.ts';
import type { Floors } from './grid.ts';

export interface Rule {
  id: string;
  days: number;
  /** 中間便の日 */
  mail: number;
  /** 持ち出し道具を選ぶ日 */
  toolDays: number[];
  /** 水と食料の初期値 */
  start: number;
  /** 最終日にも箱を浮かべられるか */
  floatLast: boolean;
  /** 頼まれ物を配るか */
  wish: boolean;
  /** 調達で得る量 */
  gather: number;
  /** 金塊でも頼まれ物でもない札の点 */
  junk: number;
  /** 中間便。plus=どの札でも追加2点、double=送った宝の点が2倍 */
  post: 'plus' | 'double';
  /** 解体。build=新しい札を表で建てる、boxes=裏向きの箱2つにばらして浮かべる */
  scrap: 'build' | 'boxes';
  /** 最後の夜は、全員が1枚ずつ床を失うか */
  gale: boolean;
  /** 同点のとき、残った水と食料で決めるか */
  tieBreak: boolean;
  /** 選ぶ余地のない処理を聞かずに進めるか */
  brisk: boolean;
  /** 港の島の形。full=欠けのない2×3、notch=外側の2マスがない */
  isle: 'full' | 'notch';
  /** 手札のまま床として置ける札。plant=施設だけ、any=どれでも */
  lay: 'plant' | 'any';
}

/** 渡す物。up=false は伏せて渡す札で、as は本人がそう言っているだけの種類 */
export interface Give {
  cards: { id: number; up: boolean; as?: Kind }[];
  water: number;
  food: number;
}
/** ほしい物。'?' は「どれでも1枚」 */
export interface Want {
  cards: (Kind | '?')[];
  water: number;
  food: number;
}
export interface Terms { give: Give; want: Want }

export interface Seat {
  /** 港の番号（0=北 1=南 2=東 3=西） */
  port: number;
  at: number;
  water: number;
  food: number;
  tired: number;
  /** 札の番号。他人の分は -1 で埋めて送る */
  hand: number[];
  /** 手札のうち、全員が見て知っている札 */
  shown: number[];
  /** 前に置かれた投げ網の札。なければ -1 */
  snare: number;
  /** 中間便に預けた札。なければ -1 */
  mail: number;
  booked: 'yet' | 'yes' | 'no';
  tool: Tool | null;
  toolUsed: boolean;
  /** 頼まれ物。他人の分は null */
  wish: Kind | null;
  /** 終えた手番の数 */
  turns: number;
}

export type Sub =
  | { t: 'scrap'; stuff: number; got: number }
  | { t: 'craneAsk'; who: number }
  | { t: 'crane'; who: number; cards: number[]; mine: boolean }
  | { t: 'dive'; cards: number[] }
  /** by は、いまの条件を出した側（0=手番の人、1=相手） */
  | { t: 'deal'; who: number; radio: number; ver: number; by: 0 | 1; terms: Terms }
  | { t: 'mail' };

export interface Turn {
  t: 'turn';
  half: 0 | 1;
  /** その区間の何番目か */
  i: number;
  seat: number;
  /** 0=始まり 1=歩いた後 2=行動の後 3=手札の後 */
  step: 0 | 1 | 2 | 3;
  /** 手番が始まったときの場所 */
  from: number;
  /** 投げ網で歩けない番か */
  net: boolean;
  /** この機会に取引を済ませた相手 */
  dealt: number[];
  sub: Sub | null;
  /** 手番でない人から持ちかけられている取引 */
  pitches: { who: number; ver: number; terms: Terms }[];
  /** この番に取引やクレーンを断った人（断った回数だけ並ぶ） */
  refused: number[];
}

export type Phase =
  | { t: 'tools'; pick: (Tool | null)[]; need: number[] }
  | {
      t: 'dawn';
      isles: number[][];
      i: number;
      /** 処理中のイベント札 */
      ev: number;
      ask: 'trader' | 'peek' | 'drift' | null;
      need: number[];
      ans: (number | null)[];
      left: number;
    }
  | Turn
  | { t: 'trim'; need: number[]; next: 'noon' | 'meal' | 'turn'; turn: Turn | null }
  | { t: 'dusk'; step: 'work' | 'heal'; need: number[]; ans: (number | null)[] }
  | { t: 'night'; die: number; need: number[] }
  | { t: 'over'; result: Result };

export interface Line {
  seat: number;
  saved: boolean;
  /** 手札の点・中間便の点・疲労の減点・合計 */
  hand: number;
  mail: number;
  tired: number;
  total: number;
}
export interface Result {
  lines: Line[];
  winners: number[];
}

export interface State {
  v: 1;
  rule: Rule;
  n: number;
  rng: [number, number, number, number];
  day: number;
  /** 今日の先手の席 */
  first: number;
  seats: Seat[];
  floors: Floors;
  /** 山。先頭が一番上 */
  deck: number[];
  pile: number[];
  skies: number[];
  skyPile: number[];
  phase: Phase;
  /** 試験用に決めておく出目と、混ぜ直したあとのイベントの並び */
  dice?: number[];
  remix?: Weather[];
}

/** 計画書どおりのルール */
export const PLAN: Rule = {
  id: 'plan', days: 10, mail: 5, toolDays: [1, 6], start: 3,
  floatLast: true, wish: false, gather: 1, junk: 1,
  post: 'plus', scrap: 'build', gale: false, tieBreak: false, brisk: false,
  isle: 'notch', lay: 'any',
};

/** 港ごとの [港, 脇A, 脇B, 橋, 沖の3マス]。橋のほかで 2×3 になる。notch の島には、沖の後ろ2つがない */
export const PORTS: readonly (readonly [number, number, number, number, number, number, number])[] = [
  [at(0, -2), at(-1, -2), at(1, -2), at(0, -1), at(-1, -3), at(0, -3), at(1, -3)],
  [at(0, 2), at(1, 2), at(-1, 2), at(0, 1), at(1, 3), at(0, 3), at(-1, 3)],
  [at(2, 0), at(2, -1), at(2, 1), at(1, 0), at(3, -1), at(3, 0), at(3, 1)],
  [at(-2, 0), at(-2, 1), at(-2, -1), at(-1, 0), at(-3, 1), at(-3, 0), at(-3, -1)],
];

// --- 乱数（sfc32）。状態に持たせて、同じ種からは同じ対局になるようにする ---

export function seedRng(seed: string): [number, number, number, number] {
  let h = 0x811c9dc5;
  const out: number[] = [];
  for (let k = 0; k < 4; k++) {
    for (let i = 0; i < seed.length; i++) {
      h ^= seed.charCodeAt(i) + k * 131;
      h = Math.imul(h, 0x01000193);
    }
    h ^= h >>> 15;
    out.push(h | 0);
  }
  const r = out as [number, number, number, number];
  for (let i = 0; i < 12; i++) next(r);
  return r;
}

/** 0以上1未満 */
export function next(r: [number, number, number, number]): number {
  const t = (((r[0] + r[1]) | 0) + r[3]) | 0;
  r[3] = (r[3] + 1) | 0;
  r[0] = r[1] ^ (r[1] >>> 9);
  r[1] = (r[2] + (r[2] << 3)) | 0;
  r[2] = (r[2] << 21) | (r[2] >>> 11);
  r[2] = (r[2] + t) | 0;
  return (t >>> 0) / 4294967296;
}

export function shuffle<T>(r: [number, number, number, number], a: T[]): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(next(r) * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

export interface Setup {
  n: number;
  rule: Rule;
  seed: string;
  /** 席ごとの港。省くとくじ */
  ports?: number[];
  first?: number;
  /** 山を上から決め打ちする（初期の箱 → 山の順）。試験用 */
  deck?: string;
  skies?: Weather[];
  dice?: number[];
  remix?: Weather[];
}

export function create(o: Setup): State {
  const rng = seedRng(o.seed);
  const ids = shuffle(rng, [...Array(CARD_TOTAL).keys()]);
  const skies = shuffle(rng, [...Array(WEATHER_TOTAL).keys()]);
  const deck = o.deck ? arrange(ids, o.deck) : ids;
  const ports = o.ports ?? shuffle(rng, [...Array(o.n).keys()]);
  const first = o.first ?? Math.floor(next(rng) * o.n);

  const floors: Floors = { [SOS]: { t: 'S', n: 0, up: true, seen: 0 } };
  for (let p = 0; p < o.n; p++) {
    const [port, ...boxes] = PORTS[p]!;
    floors[port!] = { t: 'P', n: p, up: true, seen: 0 };
    for (const c of o.rule.isle === 'notch' ? boxes.slice(0, 4) : boxes) floors[c] = { t: 'C', n: deck.shift()!, up: false, seen: 0 };
  }

  const wishes = shuffle(rng, [...WISHES]);
  const seats: Seat[] = ports.map((port, i) => ({
    port,
    at: PORTS[port]![0],
    water: o.rule.start,
    food: o.rule.start,
    tired: 0,
    hand: [],
    shown: [],
    snare: -1,
    mail: -1,
    booked: 'yet',
    tool: null,
    toolUsed: false,
    wish: o.rule.wish ? wishes[i]! : null,
    turns: 0,
  }));

  return {
    v: 1, rule: o.rule, n: o.n, rng, day: 0, first, seats, floors,
    deck, pile: [],
    skies: o.skies ? arrangeSkies(skies, o.skies) : skies,
    skyPile: [],
    // 始まる前。start() で1日目の朝に入る
    phase: { t: 'tools', pick: seats.map(() => null), need: [] },
    ...(o.dice ? { dice: [...o.dice] } : {}),
    ...(o.remix ? { remix: [...o.remix] } : {}),
  };
}

/** 札の束を、指定した種類の並びが上に来るように並べ替える */
function arrange(ids: number[], order: string): number[] {
  const rest = [...ids];
  const top: number[] = [];
  for (const ch of order.replace(/\s/g, '')) {
    if (!KINDS.includes(ch as Kind)) throw new Error(`知らない記号: ${ch}`);
    const i = rest.findIndex((id) => KIND_OF[id] === ch);
    if (i < 0) throw new Error(`${ch} が足りない`);
    top.push(rest.splice(i, 1)[0]!);
  }
  return [...top, ...rest];
}
export function arrangeSkies(ids: number[], order: Weather[]): number[] {
  const rest = [...ids];
  const top: number[] = [];
  for (const w of order) {
    if (!WEATHERS.includes(w)) throw new Error(`知らないイベント: ${w}`);
    const i = rest.findIndex((id) => WEATHER_OF[id] === w);
    if (i < 0) throw new Error(`${w} が足りない`);
    top.push(rest.splice(i, 1)[0]!);
  }
  return [...top, ...rest];
}

/** その日の午前の順（席） */
export const amOrder = (s: State): number[] =>
  Array.from({ length: s.n }, (_, i) => (s.first + i) % s.n);
