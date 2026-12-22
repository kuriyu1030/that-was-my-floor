// 試験用の小さな卓。札は種類の記号、マスは「D4」のような名前で指定する。
import { KIND_OF } from '../src/rules/cards.ts';
import type { Kind } from '../src/rules/cards.ts';
import { apply, fill, start } from '../src/rules/flow.ts';
import type { Cmd, Ev } from '../src/rules/flow.ts';
import { spot } from '../src/rules/grid.ts';
import { PLAN, create } from '../src/rules/state.ts';
import type { Rule, Setup, State, Terms } from '../src/rules/state.ts';

export class Table {
  s: State;
  log: Ev[] = [];
  constructor(o: Partial<Setup> & { rule?: Rule } = {}) {
    this.s = create({ n: 2, rule: PLAN, seed: 'test', ports: [0, 1, 2, 3].slice(0, o.n ?? 2), first: 0, ...o });
    this.log.push(...start(this.s));
  }
  do(seat: number, cmd: Cmd): Ev[] {
    const ev = apply(this.s, seat, cmd);
    this.log.push(...ev);
    return ev;
  }
  /** 手札からその種類の札を1枚さがす */
  card(seat: number, k: Kind): number {
    const id = this.s.seats[seat]!.hand.find((c) => KIND_OF[c] === k);
    if (id === undefined) throw new Error(`席${seat}は${k}を持っていない（${this.hand(seat)}）`);
    return id;
  }
  hand(seat: number): string {
    return this.s.seats[seat]!.hand.map((c) => KIND_OF[c]).sort().join('');
  }
  /** 手札を配り直す（山から探して持たせる） */
  deal(seat: number, kinds: string): void {
    for (const k of kinds) this.s.seats[seat]!.hand.push(this.grab(k as Kind));
  }
  grab(k: Kind): number {
    const i = this.s.deck.findIndex((c) => KIND_OF[c] === k);
    if (i < 0) throw new Error(`山に${k}がない`);
    return this.s.deck.splice(i, 1)[0]!;
  }
  /** 盤を作り直す。例: { D3: 'G', E2: '?W' }（?付きは裏向き） */
  board(cells: Record<string, string>): void {
    for (const k in this.s.floors) {
      const f = this.s.floors[k]!;
      if (f.t === 'C') {
        this.s.deck.push(f.n);
        delete this.s.floors[k];
      }
    }
    for (const [name, v] of Object.entries(cells)) {
      const up = v[0] !== '?';
      this.s.floors[spot(name)] = { t: 'C', n: this.grab((up ? v : v.slice(1)) as Kind), up, seen: 0 };
    }
  }
  /** 指定した日・区間の、その席の番にする */
  turn(seat: number, day = 2, half: 0 | 1 = 0): this {
    const { s } = this;
    s.day = day;
    // 午前なら先頭、午後なら最後の番になるように先手を合わせる
    s.first = half === 0 ? seat : seat;
    const i = half === 0 ? 0 : s.n - 1;
    s.seats.forEach((p, k) => {
      const am = (k - s.first + s.n) % s.n;
      const done = half === 0 ? am < i : s.n - 1 - am < i;
      p.turns = (day - 1) * 2 + half + (done ? 1 : 0);
    });
    s.phase = { t: 'turn', half, i, seat, step: 0, from: s.seats[seat]!.at, net: false, dealt: [], sub: null, pitches: [], refused: [] };
    return this;
  }
  /** 取引の条件。give / want は「札の記号＋水の数＋食料の数」 */
  terms(seat: number, give: [string, number?, number?], want: [string, number?, number?] = [''], as?: Kind): Terms {
    const used = new Set<number>();
    const cards = [...give[0]].map((k) => {
      const id = this.s.seats[seat]!.hand.find((c) => KIND_OF[c] === k && !used.has(c));
      if (id === undefined) throw new Error(`席${seat}は${k}を持っていない`);
      used.add(id);
      return { id, up: !as, ...(as ? { as } : {}) };
    });
    return {
      give: { cards, water: give[1] ?? 0, food: give[2] ?? 0 },
      want: { cards: [...want[0]] as Terms['want']['cards'], water: want[1] ?? 0, food: want[2] ?? 0 },
    };
  }
  /** a が条件を出し、b がその場で応じる */
  trade(a: number, b: number, give: [string, number?, number?], want: [string, number?, number?] = [''], radio?: number): void {
    this.do(a, { c: 'deal', who: b, terms: this.terms(a, give, want), ...(radio === undefined ? {} : { radio }) });
    this.agree(b, a);
  }
  agree(b: number, a: number): void {
    const p = this.s.phase;
    if (p.t !== 'turn') throw new Error('手番ではない');
    const x = p.sub?.t === 'deal' ? p.sub : p.pitches.find((q) => q.who === a)!;
    this.do(b, { c: 'agree', who: a, ver: x.ver, cards: fill(this.s.seats[b]!.hand, x.terms.want) ?? [] });
  }
  winners(): number[] | null {
    const p = this.s.phase;
    return p.t === 'over' ? p.result.winners : null;
  }
  move(seat: number, to: string): this {
    this.s.seats[seat]!.at = spot(to);
    return this;
  }
  /** 札の番号 → 記号 */
  at0(id: number): Kind {
    return KIND_OF[id]!;
  }
  at(name: string): string | null {
    const f = this.s.floors[spot(name)];
    if (!f) return null;
    return f.t === 'C' ? (f.up ? '' : '?') + KIND_OF[f.n] : f.t;
  }
  /** 道具選びと朝の選択を、当たり障りなく済ませて最初の手番まで進める */
  toNoon(): this {
    this.idle((s) => s.phase.t !== 'turn');
    return this;
  }
  /** 条件が成り立つ間、何もしない選択で進める */
  idle(go: (s: State) => boolean): void {
    for (let i = 0; i < 5000 && go(this.s) && this.s.phase.t !== 'over'; i++) {
      const [seat, cmd] = pass(this.s);
      this.do(seat, cmd);
    }
  }
}

import { driftCells, stormCells, waiting } from '../src/rules/can.ts';

/** 何もしない（できるだけ盤を動かさない）選択 */
export function pass(s: State): [number, Cmd] {
  const p = s.phase;
  const seat = waiting(s)[0]!;
  switch (p.t) {
    case 'tools': return [seat, { c: 'tool', tool: 'dive' }];
    case 'dawn':
      if (p.ask === 'drift') return [seat, { c: 'drift', at: driftCells(s, s.seats[seat]!.at)[0]! }];
      return p.ask === 'trader' ? [seat, { c: 'trader', card: null }] : [seat, { c: 'peek', at: null }];
    case 'trim': {
      const h = s.seats[seat]!.hand;
      return [seat, { c: 'trim', cards: h.slice(5) }];
    }
    case 'dusk': return p.step === 'work' ? [seat, { c: 'work', at: null }] : [seat, { c: 'heal', yes: false }];
    case 'night': return [seat, { c: 'storm', at: stormCells(s, seat)[0]! }];
    case 'turn': {
      const u = p.sub;
      if (!u) return [seat, { c: 'end' }];
      if (u.t === 'mail') return [seat, { c: 'mail', card: null }];
      if (u.t === 'deal') return [seat, { c: 'leave' }];
      if (u.t === 'craneAsk') return [seat, { c: 'reply', ok: false }];
      if (u.t === 'crane' || u.t === 'dive') return [seat, { c: 'pick', card: u.cards[0]! }];
      throw new Error(u.t);
    }
    case 'over': throw new Error('終わっている');
  }
}
export { spot };
