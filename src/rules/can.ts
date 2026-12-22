// 「いま何ができるか」を調べる関数。
// 中身を伏せた状態（look.ts で作る画面用の状態）でも同じ答えになる。
// 裏箱の中身で候補が変わると、それだけで中身がばれてしまうため。

import { KIND_OF, isPlant } from './cards.ts';
import type { Kind } from './cards.ts';
import { SOS, around, dist, island, linked, walks } from './grid.ts';
import type { State, Turn } from './state.ts';

export const HAND_MAX = 5;
export const GAUGE_MAX = 3;

export const kindOf = (id: number): Kind | null => KIND_OF[id] ?? null;

export const occupied = (s: State, c: number): boolean => s.seats.some((p) => p.at === c);

/** 無人の通常タイル（取る・壊すの対象） */
export const loose = (s: State, c: number): boolean => s.floors[c]?.t === 'C' && !occupied(s, c);

/** 山と捨て札を合わせて、あと何枚引けるか */
export const supply = (s: State): number => s.deck.length + s.pile.length;

export const turnOf = (s: State): Turn | null =>
  s.phase.t === 'turn' ? s.phase : s.phase.t === 'trim' ? s.phase.turn : null;

export const linkedToSos = (s: State, seat: number): boolean => linked(s.floors, s.seats[seat]!.at, SOS);
export const sameIsle = (s: State, a: number, b: number): boolean =>
  linked(s.floors, s.seats[a]!.at, s.seats[b]!.at);

/** 残りの手番（いま進行中の番は含めない） */
export const turnsAhead = (s: State, seat: number): number => {
  const now = turnOf(s)?.seat === seat ? 1 : 0;
  return s.rule.days * 2 - s.seats[seat]!.turns - now;
};

// --- 歩く・取る・浮かべる ---

export function walkable(s: State, seat: number): Map<number, number[]> {
  const t = s.phase;
  if (t.t !== 'turn' || t.seat !== seat || t.sub || t.net) return new Map();
  // 歩いた直後なら、取引をしていない限り歩き直せる（まだ何も決まっていないので）
  if (t.step === 0) return walks(s.floors, t.from, 2);
  if (t.step === 1 && !t.dealt.length) {
    const w = walks(s.floors, t.from, 2);
    w.set(t.from, []);
    w.delete(s.seats[seat]!.at);
    return w;
  }
  return new Map();
}

export const takeable = (s: State, from: number): number[] => around(from).filter((c) => loose(s, c));
export const seaBeside = (s: State, from: number): number[] => around(from).filter((c) => !s.floors[c]);

/** 沖の箱を引き寄せて浮かべられるか。遊ぶルールの最終日は、海が荒れてできない */
export const canFloat = (s: State): boolean =>
  supply(s) > 0 && (s.rule.floatLast || s.day < s.rule.days);
/** 手札のまま床として置ける札か */
export const canLay = (s: State, k: Kind): boolean => s.rule.lay === 'any' || isPlant(k);

// --- 使い切り札 ---

export function cannonCells(s: State, from: number): number[] {
  return Object.keys(s.floors).map(Number).filter((c) => {
    const d = dist(from, c);
    return d >= 1 && d <= 4 && loose(s, c);
  });
}
export function boatCells(s: State, from: number): number[] {
  return Object.keys(s.floors).map(Number).filter((c) => {
    const d = dist(from, c);
    return d >= 1 && d <= 3;
  });
}
export function hookCells(s: State, from: number): number[] {
  const mid = around(from);
  return mid.flatMap((m, i) => {
    const far = around(m)[i]!;
    return !s.floors[m] && loose(s, far) ? [far] : [];
  });
}
export function snareSeats(s: State, seat: number): number[] {
  const me = s.seats[seat]!;
  return s.seats.flatMap((p, i) =>
    i !== seat && p.snare < 0 && dist(me.at, p.at) <= 3 && turnsAhead(s, i) > 0 ? [i] : []);
}
export const radioSeats = (s: State, seat: number): number[] =>
  s.seats.flatMap((_, i) => (i !== seat && !sameIsle(s, seat, i) ? [i] : []));

/** いまの機会に、同じ島で取引できる相手 */
export function dealSeats(s: State, seat: number): number[] {
  const t = s.phase;
  if (t.t !== 'turn' || t.seat !== seat || t.sub) return [];
  return s.seats.flatMap((_, i) =>
    i !== seat && !t.dealt.includes(i) && sameIsle(s, seat, i) ? [i] : []);
}

// --- 持ち出し道具 ---

/** 選んだ道具がまだ使える時期か */
export function toolAlive(s: State, half: 0 | 1): boolean {
  const last = s.day <= s.rule.mail ? s.rule.mail : s.rule.days;
  return s.day < last || (s.day === last && half === 0);
}
export const craneSeats = (s: State, seat: number): number[] =>
  supply(s) < 3 ? [] : s.seats.flatMap((_, i) => (i !== seat && sameIsle(s, seat, i) ? [i] : []));
export function canDive(s: State, seat: number): boolean {
  if (supply(s) < 2) return false;
  const isle = island(s.floors, s.seats[seat]!.at);
  return !s.seats.some((p, i) => i !== seat && isle.has(p.at));
}
export function harpoonCells(s: State, seat: number): number[] {
  const me = s.seats[seat]!.at;
  const near = Object.keys(s.floors).map(Number).filter((c) => {
    const d = dist(me, c);
    return d >= 1 && d <= 3 && loose(s, c);
  });
  if (!near.length) return [];
  const others = new Set<number>();
  s.seats.forEach((p, i) => {
    if (i !== seat && !others.has(p.at)) for (const c of island(s.floors, p.at)) others.add(c);
  });
  return near.filter((c) => others.has(c));
}

// --- 朝・夕方・夜 ---

/** 朝の漂着先。ほかの島とつながる場所は除き、港の隣を優先する */
export function driftCells(s: State, from: number): number[] {
  const isle = island(s.floors, from);
  const shore = new Set<number>();
  const quay = new Set<number>();
  let port = false;
  for (const c of isle) {
    const isPort = s.floors[c]!.t === 'P';
    port ||= isPort;
    for (const d of around(c)) {
      if (s.floors[d]) continue;
      if (around(d).some((n) => s.floors[n] && !isle.has(n))) continue;
      shore.add(d);
      if (isPort) quay.add(d);
    }
  }
  if (!port) return [];
  return [...(quay.size ? quay : shore)].sort((a, b) => a - b);
}
export const hasPort = (s: State, from: number): boolean => {
  for (const c of island(s.floors, from)) if (s.floors[c]!.t === 'P') return true;
  return false;
};
export const boxesOn = (s: State, from: number): number[] =>
  [...island(s.floors, from)].filter((c) => s.floors[c]!.t === 'C' && !s.floors[c]!.up);

export const winchDay = (day: number): boolean => day % 2 === 0;

/** 足元と上下左右にある、今日動く施設 */
export function plantCells(s: State, from: number): number[] {
  return [from, ...around(from)].filter((c) => {
    const f = s.floors[c];
    if (f?.t !== 'C' || !f.up) return false;
    const k = kindOf(f.n);
    return !!k && isPlant(k) && (k !== 'T' || winchDay(s.day));
  });
}

/** このまま夕食を迎えたら、疲れがいくつになるか。使える施設1つと、食後の回復も見込む */
export function supper(s: State, seat: number): number {
  const p = s.seats[seat]!;
  const near = plantCells(s, p.at).map((c) => kindOf(s.floors[c]!.n));
  return Math.min(...[null, ...near].map((k) => {
    const water = Math.min(GAUGE_MAX, p.water + (k === 'R' ? 1 : 0));
    const food = Math.min(GAUGE_MAX, p.food + (k === 'N' ? 1 : 0));
    const tired = p.tired + (water ? 0 : 1) + (food ? 0 : 1);
    return tired && water > 1 && food > 1 ? tired - 1 : tired;
  }));
}

/** 嵐で壊せる床（自分のいる島の無人の通常タイル） */
export const stormCells = (s: State, seat: number): number[] =>
  [...island(s.floors, s.seats[seat]!.at)].filter((c) => loose(s, c)).sort((a, b) => a - b);

/** 返事を待っている席 */
export function waiting(s: State): number[] {
  const p = s.phase;
  switch (p.t) {
    case 'tools': case 'dawn': case 'trim': case 'dusk':
      return p.need;
    case 'night':
      return p.need.slice(0, 1);
    case 'turn': {
      const u = p.sub;
      if (!u) return [p.seat];
      if (u.t === 'craneAsk') return [u.who];
      if (u.t === 'crane') return [u.mine ? p.seat : u.who];
      if (u.t === 'deal') return [u.by === 0 ? u.who : p.seat];
      return [p.seat];
    }
    case 'over':
      return [];
  }
}
