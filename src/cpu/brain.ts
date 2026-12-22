// CPU の考え方。画面に見えている情報（look() を通した状態）だけで決める。
// サーバーの1回の持ち時間が短いので、1手あたり数ミリ秒で終わる軽さに保つ。

import { COUNT, KINDS, KIND_OF, isPlant } from '../rules/cards.ts';
import type { Kind, Tool } from '../rules/cards.ts';
import {
  GAUGE_MAX, HAND_MAX, boxesOn, canDive, canFloat, canLay, cannonCells, craneSeats, dealSeats, driftCells,
  harpoonCells, hookCells, kindOf, occupied, plantCells, radioSeats, sameIsle, seaBeside, snareSeats,
  stormCells, supply, takeable, toolAlive, turnsAhead, walkable, winchDay,
} from '../rules/can.ts';
import { fill, nothing, termsProblem, worth } from '../rules/flow.ts';
import type { Cmd } from '../rules/flow.ts';
import { SOS, around, dist } from '../rules/grid.ts';
import type { Floors } from '../rules/grid.ts';
import type { State, Terms, Turn } from '../rules/state.ts';

export interface Nature {
  /** 人の邪魔をどれだけ好むか */
  spite: number;
  /** 取引や協力にどれだけ前向きか */
  warmth: number;
  /** 帰り道と体調をどれだけ気にするか */
  care: number;
  /** 判断のぶれ。大きいほど弱い */
  noise: number;
  w?: Weights;
}
export const PLAIN: Nature = { spite: 0.35, warmth: 0.5, care: 1, noise: 0.05 };

/** 評価の重み。自動対戦（tools/tune.ts）で決めた */
export const WEIGHTS = {
  first: 1.35, second: 0.81, third: 0.52,
  spare: 0.28, plant: 0.42, winch: 0.79,
  hook: 0.64, boat: 0.28, gun: 0.25, snare: 0.16, radio: 0.06,
  near1: 0.42, near2: 0.2, near3: 0.16, near4: 0.11, rival: 0.81,
  drift: 0.64, gap: 0.14, mailGap: 1.07, homeAm: 8.01, eve: 1.35, path: 0.28,
  weak: 3.46, crane: 2.46, dive: 1.86, sea: 0.04, litter: 0.4,
};
export type Weights = typeof WEIGHTS;
const HOME = 26;
const TIRED = 2;

// ---------------------------------------------------------------- 札と体調の値打ち

/** 今日をふくめて、あと何回食事があるか */
const mealsLeft = (s: State): number => s.rule.days - s.day + 1;

function gauge(w: Weights, n: number, meals: number): number {
  const u = [w.first, w.second, w.third];
  let v = 0;
  for (let i = 0; i < Math.min(n, meals, 3); i++) v += u[i]! * (i === 1 && meals === 2 ? 1.2 : 1);
  return v;
}

function body(w: Weights, water: number, food: number, tired: number, meals: number, care: number): number {
  let t = tired;
  // 食後に水と食料が余っていれば、1つ回復できる
  if (t > 0 && water >= 2 && food >= 2) t -= 0.7;
  const weak = t > 1 ? (t - 1) * w.weak * (meals <= 3 ? 2 : 1) * care : 0;
  return gauge(w, water, meals) + gauge(w, food, meals) - t * TIRED - weak;
}

/** 手札で持っていることの値打ち */
export function keep(w: Weights, s: State, seat: number, k: Kind): number {
  const me = s.seats[seat]!;
  const m = mealsLeft(s);
  const p = worth(s.rule, k, me.wish);
  const live = turnsAhead(s, seat) > 0 ? 1 : 0;
  switch (k) {
    case 'W': return p + Math.min(2, Math.max(0, m - me.water)) * w.spare;
    case 'F': return p + Math.min(2, Math.max(0, m - me.food)) * w.spare;
    case 'R': case 'N': return p + Math.max(0, Math.min(m - 1, 5)) * w.plant * 0.5;
    case 'T': return p + Math.max(0, Math.floor((m - 1) / 2)) * w.winch * 0.5;
    case 'H': return p + live * w.hook;
    case 'B': return p + live * w.boat;
    case 'X': return p + live * w.gun;
    case 'A': return p + live * w.snare;
    case 'L': return p + live * w.radio;
    case 'G': return p;
  }
}

function handValue(w: Weights, s: State, seat: number, hand: readonly number[], box: number, extra: readonly number[] = []): number {
  const v = hand.map((id) => {
    const k = kindOf(id);
    return k ? keep(w, s, seat, k) : box;
  });
  v.push(...extra);
  v.sort((a, b) => b - a);
  let sum = 0;
  for (let i = 0; i < v.length; i++) sum += i < HAND_MAX ? v[i]! : v[i]! * 0.05;
  return sum;
}

/** 中身の分からない箱の平均。もう見えている札は除いて考える */
function hiddenWorth(w: Weights, s: State, seat: number): number {
  const left: Record<string, number> = { ...COUNT };
  const seen = (id: number): void => {
    const k = KIND_OF[id];
    if (k) left[k]!--;
  };
  for (const id of s.pile) seen(id);
  for (const p of s.seats) {
    for (const id of p.hand) seen(id);
    if (p.mail >= 0) seen(p.mail);
  }
  for (const k in s.floors) if (s.floors[k]!.t === 'C' && s.floors[k]!.n >= 0) seen(s.floors[k]!.n);
  let n = 0;
  let sum = 0;
  for (const k of KINDS) {
    const c = Math.max(0, left[k]!);
    n += c;
    sum += c * keep(w, s, seat, k);
  }
  return n ? sum / n : 1;
}

// ---------------------------------------------------------------- 場所の値打ち

interface Sight {
  /** 歩数。島の中だけ */
  steps: Map<number, number>;
  /** 自分以外で同じ島にいる席 */
  mates: number[];
  port: boolean;
}

function survey(s: State, f: Floors, from: number, seat: number): Sight {
  const steps = new Map<number, number>([[from, 0]]);
  const todo = [from];
  let port = false;
  for (let i = 0; i < todo.length; i++) {
    const c = todo[i]!;
    const d = steps.get(c)! + 1;
    if (f[c]!.t === 'P') port = true;
    for (const n of around(c)) {
      if (f[n] && !steps.has(n)) {
        steps.set(n, d);
        todo.push(n);
      }
    }
  }
  const mates: number[] = [];
  s.seats.forEach((p, i) => {
    if (i !== seat && steps.has(p.at)) mates.push(i);
  });
  return { steps, mates, port };
}

/** SOS まで、あと何マス海を埋めればつながるか */
export function gapTo(f: Floors, from: number): number {
  if (from === SOS) return 0;
  const best = new Map<number, number>([[from, 0]]);
  let ring: number[] = [from];
  for (let g = 0; g < 12; g++) {
    const next: number[] = [];
    for (let i = 0; i < ring.length; i++) {
      const c = ring[i]!;
      if (c === SOS) return g;
      if (best.get(c)! < g) continue;
      for (const n of around(c)) {
        const cost = f[n] ? g : g + 1;
        const old = best.get(n);
        if (old !== undefined && old <= cost) continue;
        if (!f[n] && dist(n, SOS) > dist(from, SOS) + 2) continue;
        best.set(n, cost);
        if (cost === g) ring.push(n);
        else next.push(n);
      }
    }
    ring = next;
  }
  return 12;
}

export class Mind {
  s: State;
  seat: number;
  nat: Nature;
  rnd: () => number;
  w: Weights;
  box: number;
  constructor(s: State, seat: number, nat: Nature, rnd: () => number) {
    this.s = s;
    this.seat = seat;
    this.nat = nat;
    this.rnd = rnd;
    this.w = nat.w ?? WEIGHTS;
    this.box = hiddenWorth(this.w, s, seat);
  }

  keep(k: Kind): number {
    return keep(this.w, this.s, this.seat, k);
  }

  fuzz(): number {
    return (this.rnd() + this.rnd() - 1) * this.nat.noise * 6;
  }

  value(c: number): number {
    const f = this.s.floors[c];
    if (!f) return this.box;
    return f.n >= 0 ? this.keep(KIND_OF[f.n]!) : this.box;
  }

  /** その場所で番を終えたときの値打ち */
  place(f: Floors, at: number): number {
    const { s, seat, nat, w } = this;
    const sight = survey(s, f, at, seat);
    const turns = turnsAhead(s, seat);
    let v = 0;

    // 次の番に取れる床
    if (turns > 0) {
      const got: number[] = [];
      for (const [c, d] of sight.steps) {
        const x = f[c]!;
        if (x.t !== 'C' || d > 3 || c === at || occupied(s, c)) continue;
        let q = x.n >= 0 ? this.keep(KIND_OF[x.n]!) : this.box;
        for (const m of sight.mates) if (dist(s.seats[m]!.at, c) <= 3) q *= w.rival;
        if (d === 3) q *= 0.95;
        got.push(q);
      }
      got.sort((a, b) => b - a);
      const horizon = Math.min(1, turns / 2);
      const near = [w.near1, w.near2, w.near3, w.near4];
      for (let i = 0; i < Math.min(4, got.length); i++) v += got[i]! * near[i]! * horizon;
      let sea = 0;
      for (const c of around(at)) if (!f[c]) sea++;
      v += Math.min(2, sea) * w.sea;
    }

    // 明日の朝の漂着
    if (s.day < s.rule.days && sight.port) v += w.drift / (1 + sight.mates.length);

    // 夕方に使える施設
    const m = mealsLeft(s);
    const me = s.seats[seat]!;
    let plant = 0;
    for (const c of [at, ...around(at)]) {
      const x = f[c];
      if (x?.t !== 'C' || !x.up || x.n < 0) continue;
      const k = KIND_OF[x.n]!;
      if (k === 'R') plant = Math.max(plant, (me.water < GAUGE_MAX ? 1 : 0.3) * Math.min(3, m) * w.plant);
      if (k === 'N') plant = Math.max(plant, (me.food < GAUGE_MAX ? 1 : 0.3) * Math.min(3, m) * w.plant);
      if (k === 'T') plant = Math.max(plant, (winchDay(s.day) ? 1 : 0.55) * w.winch * (m > 1 || winchDay(s.day) ? 1 : 0));
    }
    v += plant;

    // SOS への道
    const g = sight.steps.has(SOS) ? 0 : gapTo(f, at);
    const far = sight.steps.get(SOS) ?? dist(at, SOS) + g;
    const half = s.phase.t === 'turn' ? s.phase.half : 0;
    const { days, mail } = s.rule;
    if (s.day === days) {
      if (half === 1) v += g === 0 ? HOME : -g * 2;
      else v += (g === 0 ? 2 : 0) - g * w.homeAm * nat.care - far * w.path;
    } else if (s.day === days - 1) {
      v -= (g * w.eve + Math.max(0, far - 1) * w.path) * nat.care * (half === 1 ? 1.4 : 0.8);
    } else if (s.day === mail) {
      if (half === 1) v += g === 0 ? this.mailGain() : 0;
      else v -= g * w.mailGap;
    } else if (s.day === mail - 1) v -= g * w.gap * 2;
    else v -= g * w.gap * (s.day > days - 4 ? 2 : 1);

    // 人の道を断つ
    if (nat.spite > 0) {
      for (let i = 0; i < s.n; i++) {
        if (i === seat) continue;
        const p = s.seats[i]!;
        const ahead = turnsAhead(s, i);
        const late = s.day === days && p.booked === 'yet' && ahead > 0;
        const post = s.day === mail && p.mail < 0 && (half === 0 || ahead > (days - mail) * 2);
        if (!late && !post) continue;
        const og = gapTo(f, p.at);
        v += nat.spite * Math.min(3, og) * (late ? 1.6 : 0.5);
      }
    }
    return v;
  }

  /** 中間便に出せたときの得 */
  mailGain(): number {
    const { s, seat } = this;
    const me = s.seats[seat]!;
    if (!me.hand.length) return 0;
    if (s.rule.post === 'plus') return 2.6;
    return Math.max(...me.hand.map((id) => worth(s.rule, KIND_OF[id]!, me.wish))) + 0.4;
  }

  mind(f: Floors, at: number, hand: readonly number[], water: number, food: number, extra: readonly number[] = []): number {
    const me = this.s.seats[this.seat]!;
    return (
      this.place(f, at) +
      handValue(this.w, this.s, this.seat, hand, this.box, extra) +
      body(this.w, water, food, me.tired, mealsLeft(this.s), this.nat.care)
    );
  }
}

const without = (f: Floors, c: number): Floors => {
  const g = { ...f };
  delete g[c];
  return g;
};
const withBox = (f: Floors, cells: readonly number[]): Floors => {
  const g = { ...f };
  for (const c of cells) g[c] = { t: 'C', n: -1, up: false, seen: 0 };
  return g;
};

// ---------------------------------------------------------------- 決める

export function decide(v: State, seat: number, rnd: () => number, nat: Nature = PLAIN): Cmd {
  const p = v.phase;
  const me = v.seats[seat]!;
  const m = new Mind(v, seat, nat, rnd);
  const best = <T>(a: readonly T[], score: (x: T) => number): T => {
    let top = a[0] as T;
    let high = -Infinity;
    for (const x of a) {
      const q = score(x) + m.fuzz();
      if (q > high) {
        high = q;
        top = x;
      }
    }
    return top;
  };
  switch (p.t) {
    case 'tools': return { c: 'tool', tool: pickTool(v, seat, rnd, nat) };
    case 'dawn':
      if (p.ask === 'drift') {
        return { c: 'drift', at: best(driftCells(v, me.at), (c) => {
          let q = -dist(c, me.at) * 0.4 + m.place(withBox(v.floors, [c]), me.at);
          v.seats.forEach((o, i) => { if (i !== seat && dist(o.at, c) <= 2) q -= 0.3; });
          return q;
        }) };
      }
      if (p.ask === 'trader') {
        const low = lowest(m, me.hand);
        return { c: 'trader', card: low !== null && keep(m.w, v, seat, KIND_OF[low]!) < m.box - 0.15 ? low : null };
      }
      return { c: 'peek', at: peekAt(v, seat) };
    case 'trim': {
      const sorted = [...me.hand].sort((a, b) => keep(m.w, v, seat, KIND_OF[a]!) - keep(m.w, v, seat, KIND_OF[b]!));
      return { c: 'trim', cards: sorted.slice(0, me.hand.length - HAND_MAX) };
    }
    case 'dusk': {
      if (p.step === 'heal') {
        const left = mealsLeft(v) - 1;
        const stay = body(m.w, me.water, me.food, me.tired, left, nat.care);
        const heal = body(m.w, me.water - 1, me.food - 1, me.tired - 1, left, nat.care);
        return { c: 'heal', yes: left === 0 || heal > stay - 0.2 };
      }
      const cells = plantCells(v, me.at);
      return { c: 'work', at: best(cells, (c) => {
        const k = KIND_OF[v.floors[c]!.n]!;
        if (k === 'T') return 1.3;
        const g = k === 'R' ? me.water : me.food;
        return g >= GAUGE_MAX ? 0 : g === 0 ? 3 : 1.5 - g * 0.3;
      }) };
    }
    case 'night': {
      const home = m.place(v.floors, me.at);
      return { c: 'storm', at: best(stormCells(v, seat), (c) => {
        const f = without(v.floors, c);
        let q = m.place(f, me.at) - home;
        // 嵐のあとは翌日になる。人の近くの床から先に失わせる
        for (let i = 0; i < v.n; i++) {
          if (i === seat) continue;
          const o = v.seats[i]!;
          if (dist(o.at, c) === 1) q += 0.25 * nat.spite;
          q += nat.spite * 0.3 * (gapTo(f, o.at) - gapTo(v.floors, o.at));
        }
        return q;
      }) };
    }
    case 'over': throw new Error('終わっている');
    case 'turn': break;
  }

  const u = p.sub;
  if (u) {
    switch (u.t) {
      case 'scrap': return { c: 'build', at: best(seaBeside(v, me.at), (c) => {
        const f = { ...v.floors, [c]: { t: 'C' as const, n: u.got, up: true, seen: 0 } };
        return m.place(f, me.at);
      }) };
      case 'craneAsk': {
        // 相手が先に選ぶ分だけ不利。2人だけの対局では特に渋る
        const yes = v.n === 2 ? 0.45 + nat.warmth * 0.5 : 0.8 + nat.warmth * 0.2;
        return { c: 'reply', ok: rnd() < yes };
      }
      case 'crane': case 'dive':
        return { c: 'pick', card: best(u.cards, (id) => keep(m.w, v, seat, KIND_OF[id]!)) };
      case 'mail': return { c: 'mail', card: posting(m) };
      case 'deal': return answer(m, p);
    }
  }
  return play(m, p);
}

function pickTool(v: State, seat: number, rnd: () => number, nat: Nature): Tool {
  const alone = canDive(v, seat);
  const w: [Tool, number][] = [
    ['crane', (v.n === 2 ? 0.6 : 1.1) + nat.warmth * 0.8 + (alone ? 0 : 0.5)],
    ['dive', 1 + (alone ? 0.6 : 0)],
    ['harpoon', 0.7 + nat.spite * 1.2],
  ];
  let r = rnd() * w.reduce((a, x) => a + x[1], 0);
  for (const [t, x] of w) if ((r -= x) <= 0) return t;
  return 'dive';
}

function lowest(m: Mind, hand: readonly number[]): number | null {
  let low: number | null = null;
  for (const id of hand) {
    if (low === null || m.keep(KIND_OF[id]!) < m.keep(KIND_OF[low]!)) low = id;
  }
  return low;
}

function peekAt(v: State, seat: number): number | null {
  const me = v.seats[seat]!;
  const c = boxesOn(v, me.at).filter((x) => v.floors[x]!.n < 0).sort((a, b) => dist(a, me.at) - dist(b, me.at));
  return c[0] ?? null;
}

/** 中間便に出す札。点が高くて、手元で役に立たないものから */
function posting(m: Mind): number | null {
  const { s, seat } = m;
  const me = s.seats[seat]!;
  let top: number | null = null;
  let high = -Infinity;
  for (const id of me.hand) {
    const k = KIND_OF[id]!;
    const p = worth(s.rule, k, me.wish);
    // 倍になる船に、点にならない札を送っても意味がない
    if (s.rule.post === 'double' && p === 0) continue;
    const q = p * 2 - (m.keep(k) - p);
    if (q > high) {
      high = q;
      top = id;
    }
  }
  return top;
}

// ---------------------------------------------------------------- 手番

function play(m: Mind, t: Turn): Cmd {
  const { s, seat, nat, rnd } = m;
  const me = s.seats[seat]!;

  const pitched = takePitch(m, t);
  if (pitched) return pitched;

  if (t.step <= 1) {
    const deal = t.step === 0 || t.dealt.length === 0 ? offerDeal(m, t) : null;
    if (deal) return deal;
    // 歩く先 × 行動
    // 歩いたあとは、着いた場所でできることだけを考える（行ったり来たりしない）
    const spots: number[] = t.step === 0 ? [me.at, ...walkable(s, seat).keys()] : [me.at];
    type Plan = { q: number; at: number; act: Cmd };
    const plans: Plan[] = [];
    const add = (at: number, q: number, act: Cmd): void => {
      plans.push({ q: q + m.fuzz(), at, act });
    };
    for (const at of spots) {
      // 自分が動いた先を「人のいる床」として数え直すため、仮に動かす
      const was = me.at;
      me.at = at;
      const base = m.mind(s.floors, at, me.hand, me.water, me.food);
      add(at, base - 0.2, { c: 'rest' });
      const up = (n: number): number => Math.min(GAUGE_MAX, n + s.rule.gather);
      if (me.water < GAUGE_MAX) add(at, m.mind(s.floors, at, me.hand, up(me.water), me.food), { c: 'gather', what: 'water' });
      if (me.food < GAUGE_MAX) add(at, m.mind(s.floors, at, me.hand, me.water, up(me.food)), { c: 'gather', what: 'food' });
      for (const c of takeable(s, at)) {
        add(at, m.mind(without(s.floors, c), at, me.hand, me.water, me.food, [m.value(c)]), { c: 'take', at: c });
      }
      if (canFloat(s)) {
        const sea = seaBeside(s, at);
        for (let i = 0; i < sea.length; i++) {
          for (let j = i + 1; j < sea.length; j++) {
            add(at, m.mind(withBox(s.floors, [sea[i]!, sea[j]!]), at, me.hand, me.water, me.food), { c: 'float', at: [sea[i]!, sea[j]!] });
          }
          add(at, m.mind(withBox(s.floors, [sea[i]!]), at, me.hand, me.water, me.food), { c: 'float', at: [sea[i]!] });
        }
      }
      me.at = was;
    }
    plans.sort((a, b) => b.q - a.q);
    // 上位の案だけ、続けて使う手札まで考える
    let top = plans[0]!;
    let high = -Infinity;
    for (const p of plans.slice(0, 7)) {
      const q = p.q + cardGain(m, t, p.at, p.act);
      if (q > high) {
        high = q;
        top = p;
      }
    }
    if (top.at !== me.at) return { c: 'walk', to: top.at };
    return top.act;
  }

  if (t.step === 2) {
    const c = bestCard(m, t, s.floors, me.at);
    if (c && c.gain > 0.12) return c.cmd;
    const deal = rnd() < nat.warmth ? offerDeal(m, t) : null;
    if (deal) return deal;
  }
  return { c: 'end' };
}

/** 行動のあとに手札を使うと、どれだけ良くなるか */
function cardGain(m: Mind, t: Turn, at: number, act: Cmd): number {
  const { s, seat } = m;
  const me = s.seats[seat]!;
  let f = s.floors;
  if (act.c === 'take') f = without(f, act.at);
  if (act.c === 'float') f = withBox(f, act.at);
  const was = me.at;
  me.at = at;
  const keepFloors = s.floors;
  s.floors = f;
  const c = bestCard(m, t, f, at);
  s.floors = keepFloors;
  me.at = was;
  return c ? Math.max(0, c.gain) : 0;
}

function bestCard(m: Mind, t: Turn, f: Floors, at: number): { gain: number; cmd: Cmd } | null {
  const { s, seat, nat } = m;
  const me = s.seats[seat]!;
  const meals = mealsLeft(s);
  const now = m.mind(f, at, me.hand, me.water, me.food);
  let top: { gain: number; cmd: Cmd } | null = null;
  const add = (q: number, cmd: Cmd): void => {
    const gain = q - now + m.fuzz() * 0.5;
    if (!top || gain > top.gain) top = { gain, cmd };
  };
  const seen = new Set<Kind>();
  const sea = seaBeside(s, at);
  for (const id of me.hand) {
    const k = KIND_OF[id]!;
    if (seen.has(k)) continue;
    seen.add(k);
    const rest = me.hand.filter((x) => x !== id);
    switch (k) {
      case 'W':
        if (me.water < Math.min(GAUGE_MAX, meals)) add(m.mind(f, at, rest, Math.min(3, me.water + 2), me.food), { c: 'use', card: id });
        break;
      case 'F':
        if (me.food < Math.min(GAUGE_MAX, meals)) add(m.mind(f, at, rest, me.water, Math.min(3, me.food + 2)), { c: 'use', card: id });
        break;
      case 'H':
        for (const c of hookCells(s, at)) {
          add(m.mind(without(f, c), at, rest, me.water, me.food, [m.value(c)]), { c: 'use', card: id, at: c });
        }
        break;
      case 'B': {
        for (const key in f) {
          const c = Number(key);
          const d = dist(at, c);
          if (d < 1 || d > 3) continue;
          me.at = c;
          add(m.mind(f, c, rest, me.water, me.food) - 0.1, { c: 'use', card: id, at: c });
          me.at = at;
        }
        break;
      }
      case 'X': {
        // 効き目があるのは、だれかの帰り道か、目の前の宝を断つとき
        if (nat.spite <= 0) break;
        for (const c of cannonCells(s, at)) {
          let hurt = 0;
          const g = f[c]!;
          for (let i = 0; i < s.n; i++) {
            if (i === seat) continue;
            const o = s.seats[i]!;
            if (g.up && g.n >= 0 && KIND_OF[g.n] === 'G' && dist(o.at, c) <= 3 && dist(at, c) > 3) hurt += 0.8;
          }
          add(m.mind(without(f, c), at, rest, me.water, me.food) + hurt * nat.spite * 2, { c: 'use', card: id, at: c });
        }
        break;
      }
      case 'A':
        for (const i of snareSeats(s, seat)) {
          const o = s.seats[i]!;
          const og = gapTo(f, o.at);
          const late = s.day === s.rule.days ? 2.2 : s.day === s.rule.mail ? 0.8 : 0.5;
          const stuck = takeable(s, o.at).length === 0 ? 0.6 : 0.2;
          add(m.mind(f, at, rest, me.water, me.food) + nat.spite * (late * Math.min(2, og) + stuck) * 1.4, { c: 'use', card: id, who: i });
        }
        break;
      default: break;
    }
    // 床として置く。橋になるときか、施設を据えるとき
    if (canLay(s, k)) for (const c of sea) {
      const g = { ...f, [c]: { t: 'C' as const, n: id, up: true, seen: 0 } };
      add(m.mind(g, at, rest, me.water, me.food) - (isPlant(k) ? 0 : m.w.litter), { c: 'lay', card: id, at: c });
    }
    // いらない札を箱にばらす。最後の日は、惜しい札でも橋にする
    if (s.rule.scrap === 'boxes' && supply(s) && (m.keep(k) < m.box || s.day === s.rule.days)) {
      for (let i = 0; i < sea.length; i++) {
        const j = (i + 1) % sea.length;
        const to = i === j ? [sea[i]!] : [sea[i]!, sea[j]!];
        add(m.mind(withBox(f, to), at, rest, me.water, me.food), { c: 'scrap', card: id, at: to });
      }
    }
  }
  if (me.tool && !me.toolUsed && toolAlive(s, t.half)) {
    if (me.tool === 'crane') {
      // 断られた相手に、同じ番のうちは何度も頼まない
      const who = craneSeats(s, seat).filter((i) => !t.refused.includes(i));
      if (who.length && m.rnd() < 0.85) {
        const i = who.reduce((a, b) => (s.seats[b]!.hand.length < s.seats[a]!.hand.length ? b : a));
        add(m.mind(f, at, me.hand, me.water, me.food, [m.w.crane]) - 0.2, { c: 'crane', who: i });
      }
    }
    if (me.tool === 'dive' && canDive(s, seat)) add(m.mind(f, at, me.hand, me.water, me.food, [m.w.dive]), { c: 'dive' });
    if (me.tool === 'harpoon') {
      for (const c of harpoonCells(s, seat)) {
        add(m.mind(without(f, c), at, me.hand, me.water, me.food, [m.value(c)]) + nat.spite * 0.2, { c: 'harpoon', at: c });
      }
    }
  }
  return top;
}

// ---------------------------------------------------------------- 取引

/** 手札と体調だけで見た値打ち。seat は相手でもよい（知らない札は平均で考える） */
function purse(m: Mind, seat: number, water: number, food: number, hand: readonly number[], extra: readonly number[] = []): number {
  const { s, w } = m;
  return handValue(w, s, seat, hand, 1, extra) + body(w, water, food, s.seats[seat]!.tired, mealsLeft(s), 1);
}

/** その条件に応じたときの損得。渡す札も決める */
export function weigh(m: Mind, from: number, x: Terms, radio = -1): { gain: number; cards: number[] } | null {
  const { s, seat, nat } = m;
  const me = s.seats[seat]!;
  let mine = me.hand.filter((id) => id !== radio);
  const cards: number[] = [];
  const known = fill(mine, { ...x.want, cards: x.want.cards.filter((k) => k !== '?') });
  if (!known) return null;
  let i = 0;
  for (const k of x.want.cards) {
    const id = k === '?' ? lowest(m, mine.filter((c) => !known.includes(c) && !cards.includes(c))) : known[i++]!;
    if (id === null) return null;
    cards.push(id);
  }
  mine = me.hand.filter((id) => !cards.includes(id));
  const w = x.give.water - x.want.water;
  const f = x.give.food - x.want.food;
  if (me.water + w > GAUGE_MAX || me.food + f > GAUGE_MAX || me.water + w < 0 || me.food + f < 0) return null;
  // 伏せた札は、言い分を半分だけ信じる
  const got = x.give.cards.map((c) => {
    if (c.id >= 0) return m.keep(KIND_OF[c.id]!);
    const say = c.as ? m.keep(c.as) : m.box;
    return 0.5 * say + 0.5 * Math.min(say, 0.4);
  });
  const gain =
    purse(m, seat, me.water + w, me.food + f, mine, got) - purse(m, seat, me.water, me.food, me.hand);
  // 相手だけが大きく得をする話には乗りにくい
  const o = s.seats[from]!;
  const theirs = purse(m, from, o.water - w, o.food - f, o.hand) - purse(m, from, o.water, o.food, o.hand)
    + cards.reduce((a, id) => a + worth(s.rule, KIND_OF[id]!, null), 0) - x.give.cards.length * 1.2;
  const envy = Math.max(0, theirs - gain) * (s.n === 2 ? 0.45 : 0.18) * (1.3 - nat.warmth);
  return { gain: gain - envy, cards };
}

function answer(m: Mind, t: Turn): Cmd {
  const { nat, rnd } = m;
  const u = t.sub;
  if (u?.t !== 'deal') return { c: 'leave' };
  const from = u.by === 0 ? t.seat : u.who;
  const w = weigh(m, from, u.terms, u.radio);
  const bar = 0.22 - nat.warmth * 0.3;
  if (w && w.gain > bar) return { c: 'agree', who: from, ver: u.ver, cards: w.cards };
  // 少し足りないだけなら、条件を変えて返す（何度も行き来しない）
  if (u.ver < 3 && rnd() < 0.35 + nat.warmth * 0.6) {
    const x = counterTerms(m, from, u.terms, u.radio);
    if (x) return { c: 'counter', terms: x };
  }
  return { c: 'leave' };
}

function counterTerms(m: Mind, to: number, x: Terms, radio: number): Terms | null {
  const { s, seat } = m;
  const me = s.seats[seat]!;
  const mine = fill(me.hand.filter((id) => id !== radio), { ...x.want, cards: x.want.cards.filter((k) => k !== '?') }) ?? [];
  // 相手の言い分をひっくり返して、もう少しもらう
  const base: Terms = {
    give: { cards: mine.map((id) => ({ id, up: true })), water: x.want.water, food: x.want.food },
    want: { cards: x.give.cards.map((c) => (c.id >= 0 ? KIND_OF[c.id]! : c.as ?? '?')), water: x.give.water, food: x.give.food },
  };
  const tries: Terms[] = [];
  const more = (w: number, f: number): Terms => ({ give: base.give, want: { ...base.want, water: base.want.water + w, food: base.want.food + f } });
  tries.push(more(1, 0), more(0, 1));
  if (base.give.cards.length > 1) tries.push({ ...base, give: { ...base.give, cards: base.give.cards.slice(1) } });
  if (base.give.water) tries.push({ ...base, give: { ...base.give, water: base.give.water - 1 } });
  if (base.give.food) tries.push({ ...base, give: { ...base.give, food: base.give.food - 1 } });
  let top: Terms | null = null;
  let high = 0.15;
  for (const y of tries) {
    if (termsProblem(s, seat, to, y, radio)) continue;
    const e = appraise(m, to, y);
    if (e.mine > high && e.theirs > -0.6) {
      high = e.mine;
      top = y;
    }
  }
  return top;
}

/** 自分が出す条件の損得を、両方の側から見積もる */
function appraise(m: Mind, to: number, x: Terms): { mine: number; theirs: number } {
  const { s, seat, w: k0 } = m;
  const me = s.seats[seat]!;
  const o = s.seats[to]!;
  const w = x.want.water - x.give.water;
  const f = x.want.food - x.give.food;
  const gone = x.give.cards.map((c) => c.id);
  const get = x.want.cards.map((k) => (k === '?' ? 0.6 : m.keep(k)));
  const mine = purse(m, seat, me.water + w, me.food + f, me.hand.filter((id) => !gone.includes(id)), get) - purse(m, seat, me.water, me.food, me.hand);
  const lose = x.want.cards.reduce((a, k) => a + (k === '?' ? 0.6 : keep(k0, s, to, k)), 0);
  const gainCards = x.give.cards.reduce((a, c) => a + keep(k0, s, to, KIND_OF[c.id]!), 0);
  const theirs = body(k0, o.water - w, o.food - f, o.tired, mealsLeft(s), 1) - body(k0, o.water, o.food, o.tired, mealsLeft(s), 1) + gainCards - lose;
  return { mine, theirs };
}

/** 双方が得になりそうな条件を探す */
function findTerms(m: Mind, to: number, radio = -1): Terms | null {
  const { s, seat, nat } = m;
  const me = s.seats[seat]!;
  const o = s.seats[to]!;
  const gives: Terms['give'][] = [];
  if (me.water >= 1) gives.push({ ...nothing(), water: 1 });
  if (me.food >= 1) gives.push({ ...nothing(), food: 1 });
  const seen = new Set<Kind>();
  for (const id of me.hand) {
    const k = KIND_OF[id]!;
    if (id === radio || seen.has(k) || k === 'G' || k === me.wish) continue;
    seen.add(k);
    gives.push({ ...nothing(), cards: [{ id, up: true }] });
    if (me.water >= 2) gives.push({ cards: [{ id, up: true }], water: 1, food: 0 });
    if (me.food >= 2) gives.push({ cards: [{ id, up: true }], water: 0, food: 1 });
  }
  const wants: Terms['want'][] = [];
  if (o.water >= 1) wants.push({ cards: [], water: 1, food: 0 });
  if (o.food >= 1) wants.push({ cards: [], water: 0, food: 1 });
  if (o.water >= 1 && o.food >= 1) wants.push({ cards: [], water: 1, food: 1 });
  // 相手が持っていると分かっている宝。頼まれ物は、当てずっぽうでもたまに聞いてみる
  const known = new Set(o.hand.filter((id) => id >= 0).map((id) => KIND_OF[id]!));
  if (known.has('G')) wants.push({ cards: ['G'], water: 0, food: 0 });
  if (me.wish && me.wish !== 'G' && (known.has(me.wish) || (o.hand.some((id) => id < 0) && m.rnd() < 0.12))) {
    wants.push({ cards: [me.wish], water: 0, food: 0 });
  }
  let top: Terms | null = null;
  let high = 0.3;
  for (const give of gives) {
    for (const want of wants) {
      if (termsProblem(s, seat, to, { give, want }, radio)) continue;
      const e = appraise(m, to, { give, want });
      // 相手が持っていないかもしれない札は、当たる見込みで割り引く
      const luck = want.cards.some((k) => k !== '?' && !known.has(k)) ? 0.4 : 1;
      if (e.mine < 0.25 || e.theirs < 0.05) continue;
      const q = Math.min(e.mine, 1.5) * luck + Math.min(e.theirs, 1) * (0.4 + nat.warmth * 0.4) * luck;
      if (q > high) {
        high = q;
        top = { give, want };
      }
    }
  }
  return top;
}

function offerDeal(m: Mind, t: Turn): Cmd | null {
  const { s, seat, nat, rnd } = m;
  if (rnd() > 0.25 + nat.warmth * 0.5) return null;
  for (const who of dealSeats(s, seat)) {
    if (t.refused.includes(who)) continue;
    const x = findTerms(m, who);
    if (x) return { c: 'deal', who, terms: x };
  }
  if (t.step === 2 || t.step === 1) {
    const radio = s.seats[seat]!.hand.find((id) => KIND_OF[id] === 'L');
    if (radio !== undefined && s.seats[seat]!.wish !== 'L') {
      for (const who of radioSeats(s, seat)) {
        if (t.refused.includes(who)) continue;
        const x = findTerms(m, who, radio);
        if (x && appraise(m, who, x).mine > 1.3) return { c: 'deal', who, radio, terms: x };
      }
    }
  }
  return null;
}

function takePitch(m: Mind, t: Turn): Cmd | null {
  const ok = dealSeats(m.s, m.seat);
  for (const p of t.pitches) {
    if (!ok.includes(p.who)) continue;
    const w = weigh(m, p.who, p.terms);
    if (w && w.gain > 0.25 - m.nat.warmth * 0.3) return { c: 'agree', who: p.who, ver: p.ver, cards: w.cards };
  }
  return null;
}

/** 人の番に、こちらから取引を持ちかけるか */
export function maybePitch(v: State, seat: number, rnd: () => number, nat: Nature = PLAIN): Cmd | null {
  const t = v.phase;
  if (t.t !== 'turn' || t.seat === seat || t.sub || t.pitches.some((p) => p.who === seat) || t.dealt.includes(seat) || !sameIsle(v, seat, t.seat)) return null;
  const m = new Mind(v, seat, nat, rnd);
  const x = findTerms(m, t.seat);
  return x ? { c: 'pitch', terms: x } : null;
}

