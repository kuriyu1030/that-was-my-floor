// 対局の進行。すべての操作は apply() を通り、確かめてから状態を変える。
// 断るときは Refusal を投げ、状態には一切触れない。

import { KIND_OF, WEATHER_OF, canUse, isPlant } from './cards.ts';
import type { Kind, Tool, Weather } from './cards.ts';
import { TOOLS } from './cards.ts';
import { SOS, around, dist, island, islands } from './grid.ts';
import {
  GAUGE_MAX, HAND_MAX, boatCells, boxesOn, canDive, canFloat, canLay, cannonCells, craneSeats, dealSeats,
  driftCells, harpoonCells, hasPort, hookCells, kindOf, linkedToSos, loose, plantCells, radioSeats,
  sameIsle, seaBeside, snareSeats, stormCells, supply, takeable, toolAlive, walkable,
} from './can.ts';
import { amOrder, arrangeSkies, next, shuffle } from './state.ts';
import type { Give, Result, Rule, Seat, State, Terms, Turn } from './state.ts';

export type Cmd =
  | { c: 'tool'; tool: Tool }
  | { c: 'trader'; card: number | null }
  | { c: 'peek'; at: number | null }
  | { c: 'drift'; at: number }
  | { c: 'walk'; to: number }
  | { c: 'take'; at: number }
  | { c: 'float'; at: number[] }
  | { c: 'gather'; what: 'water' | 'food' }
  | { c: 'rest' }
  | { c: 'use'; card: number; at?: number; who?: number }
  | { c: 'lay'; card: number; at: number }
  | { c: 'scrap'; card: number; at?: number[] }
  | { c: 'build'; at: number }
  | { c: 'crane'; who: number }
  | { c: 'reply'; ok: boolean }
  | { c: 'pick'; card: number }
  | { c: 'dive' }
  | { c: 'harpoon'; at: number }
  | { c: 'deal'; who: number; radio?: number; terms: Terms }
  | { c: 'counter'; terms: Terms }
  | { c: 'agree'; who: number; ver: number; cards: number[] }
  | { c: 'leave' }
  | { c: 'pitch'; terms: Terms | null }
  | { c: 'end' }
  | { c: 'mail'; card: number | null }
  | { c: 'trim'; cards: number[] }
  | { c: 'work'; at: number | null }
  | { c: 'heal'; yes: boolean }
  | { c: 'storm'; at: number };

export interface Shown { cards: (Kind | null)[]; water: number; food: number }

type EvBody =
  | { e: 'day'; day: number; first: number }
  | { e: 'tools' }
  | { e: 'toolset'; seat: number; tool: Tool | null }
  /** dry は、港のない島に来た難破船。何も流れ着かない */
  | { e: 'sky'; seats: number[]; sky: Weather; dry?: true }
  | { e: 'gain'; seat: number; water: number; food: number; why: Weather | Kind | 'gather' }
  | { e: 'trader'; seat: number; lost: Kind | null; got: Kind | null }
  | { e: 'peek'; seat: number; at: number | null; kind: Kind | null }
  | { e: 'drift'; seat: number; at: number }
  | { e: 'nodrift'; seats: number[]; why: 'fog' | 'port' | 'full' }
  | { e: 'turn'; seat: number; half: 0 | 1; net: boolean }
  | { e: 'walk'; seat: number; path: number[] }
  | { e: 'take'; seat: number; at: number; up: boolean; kind: Kind | null }
  | { e: 'float'; seat: number; at: number[] }
  | { e: 'rest'; seat: number }
  | { e: 'use'; seat: number; kind: Kind; at?: number; who?: number; hit?: Kind; up?: boolean; got?: Kind | null }
  | { e: 'lay'; seat: number; at: number; kind: Kind }
  | { e: 'scrap'; seat: number; stuff: Kind; got: Kind | null }
  | { e: 'build'; seat: number; at: number; kind: Kind }
  | { e: 'craneAsk'; seat: number; who: number }
  | { e: 'craneNo'; seat: number; who: number }
  | { e: 'crane'; seat: number; who: number; kinds: Kind[] }
  | { e: 'cranePick'; seat: number; kind: Kind }
  | { e: 'craneEnd'; kind: Kind }
  | { e: 'dive'; seat: number; kinds: (Kind | null)[] }
  | { e: 'divePick'; seat: number; kind: Kind | null }
  | { e: 'harpoon'; seat: number; at: number; up: boolean; kind: Kind | null }
  | { e: 'dealOpen'; seat: number; who: number; radio: boolean }
  | { e: 'dealTurn'; seat: number; who: number }
  | { e: 'dealShut'; seat: number; who: number; by: number }
  | { e: 'pitch'; seat: number; who: number }
  | { e: 'deal'; seat: number; who: number; radio: boolean; gave: Shown; got: Shown }
  | { e: 'mail'; seat: number; kind: Kind | null }
  | { e: 'nomail'; seat: number }
  | { e: 'book'; seat: number; ok: boolean }
  | { e: 'trim'; seat: number; kinds: Kind[] }
  | { e: 'dusk' }
  | { e: 'work'; seat: number; at: number; plant: Kind; kind: Kind | null }
  /** water と food は食後の残り。lack は足りなかった数で、水が足りなければ dry */
  | { e: 'meal'; seat: number; water: number; food: number; tired: number; lack: number; dry: boolean }
  | { e: 'heal'; seat: number }
  | { e: 'die'; n: number; seats: number[] }
  | { e: 'storm'; seat: number; at: number; kind: Kind; up: boolean }
  | { e: 'calm'; seat: number }
  | { e: 'split'; at: number; parts: number[][] }
  | { e: 'join'; at: number; seats: number[] }
  | { e: 'mix'; what: 'deck' | 'skies' }
  | { e: 'over'; result: Result };

/** only: その席にだけ見せる中身。look.ts で本人の分だけを重ねる */
export type Ev = EvBody & { only?: Record<number, Record<string, unknown>> };

export class Refusal extends Error {}
const no = (why: string): never => {
  throw new Refusal(why);
};

export function start(s: State): Ev[] {
  const ev: Ev[] = [];
  dawn(s, ev);
  return ev;
}

export function apply(s: State, seat: number, cmd: Cmd): Ev[] {
  const ev: Ev[] = [];
  const p = s.phase;
  switch (cmd.c) {
    case 'tool': {
      if (p.t !== 'tools' || !p.need.includes(seat)) return no('道具を選ぶ時間ではありません');
      if (!TOOLS.includes(cmd.tool)) return no('その道具はありません');
      p.pick[seat] = cmd.tool;
      p.need = p.need.filter((i) => i !== seat);
      ev.push({ e: 'toolset', seat, tool: null, only: { [seat]: { tool: cmd.tool } } });
      if (!p.need.length) {
        s.seats.forEach((q, i) => {
          q.tool = p.pick[i]!;
          q.toolUsed = false;
        });
        morning(s, ev);
      }
      return ev;
    }
    case 'trader': case 'peek': {
      if (p.t !== 'dawn' || p.ask !== cmd.c || !p.need.includes(seat)) return no('いまは選べません');
      if (cmd.c === 'trader') {
        if (cmd.card !== null && !s.seats[seat]!.hand.includes(cmd.card)) return no('その札を持っていません');
        p.ans[seat] = cmd.card;
      } else {
        if (cmd.at !== null && !boxesOn(s, s.seats[seat]!.at).includes(cmd.at)) return no('同じ島の伏せた箱だけ、のぞけます');
        p.ans[seat] = cmd.at;
      }
      p.need = p.need.filter((i) => i !== seat);
      if (!p.need.length) {
        p.ask = null;
        skyAnswers(s, ev);
        drift(s, ev);
      }
      return ev;
    }
    case 'drift': {
      if (p.t !== 'dawn' || p.ask !== 'drift' || p.need[0] !== seat) return no('いまは選べません');
      if (!driftCells(s, s.seats[seat]!.at).includes(cmd.at)) return no('そこには流れ着きません');
      p.ask = null;
      p.need = [];
      land(s, ev, seat, cmd.at);
      p.left--;
      drift(s, ev);
      return ev;
    }
    case 'trim': return trim(s, ev, seat, cmd.cards);
    case 'work': case 'heal': {
      if (p.t !== 'dusk' || p.step !== cmd.c || !p.need.includes(seat)) return no('いまは選べません');
      if (cmd.c === 'work') {
        if (cmd.at !== null && !plantCells(s, s.seats[seat]!.at).includes(cmd.at)) return no('その施設は使えません');
        p.ans[seat] = cmd.at;
      } else p.ans[seat] = cmd.yes ? 1 : 0;
      p.need = p.need.filter((i) => i !== seat);
      if (!p.need.length) {
        if (p.step === 'work') works(s, ev, p.ans);
        else heals(s, ev, p.ans);
      }
      return ev;
    }
    case 'storm': {
      if (p.t !== 'night' || p.need[0] !== seat) return no('いまは選べません');
      if (!stormCells(s, seat).includes(cmd.at)) return no('自分の島の、人のいない床を選びます');
      p.need.shift();
      wreck(s, ev, seat, cmd.at);
      storm(s, ev);
      return ev;
    }
    default:
      inTurn(s, ev, seat, cmd);
      stale(s);
      return ev;
  }
}

/** 持ちかけた話のうち、もう成り立たなくなったものを片付ける。島が分かれたら、その話も終わり */
function stale(s: State): void {
  const t = s.phase;
  if (t.t !== 'turn' || !t.pitches.length) return;
  t.pitches = t.pitches.filter((p) => sameIsle(s, p.who, t.seat) && !termsProblem(s, p.who, t.seat, p.terms));
}

// ---------------------------------------------------------------- 山と捨て札

function draw(s: State, ev: Ev[]): number {
  if (!s.deck.length) {
    if (!s.pile.length) return -1;
    s.deck = shuffle(s.rng, s.pile);
    s.pile = [];
    ev.push({ e: 'mix', what: 'deck' });
  }
  return s.deck.shift()!;
}

const has = (hand: readonly number[], id: number): boolean => hand.includes(id);
function drop(hand: number[], id: number): void {
  hand.splice(hand.indexOf(id), 1);
}
/** 手札から抜く。hidden なら、何が抜けたか周りに分からないので、見えていた印も全部消す */
function lose(p: Seat, id: number, hidden = false): void {
  drop(p.hand, id);
  p.shown = hidden ? [] : p.shown.filter((x) => x !== id);
}
/** 手札に加える。open なら、全員が見ている前で手に入れた */
function take(p: Seat, id: number, open: boolean): void {
  p.hand.push(id);
  if (open) p.shown.push(id);
}

// ---------------------------------------------------------------- 床の増減

/** 床を1枚なくし、島が分かれたら知らせる */
function lift(s: State, ev: Ev[], c: number): number {
  const id = s.floors[c]!.n;
  delete s.floors[c];
  const parts: Set<number>[] = [];
  for (const d of around(c)) {
    if (s.floors[d] && !parts.some((p) => p.has(d))) parts.push(island(s.floors, d));
  }
  if (parts.length > 1) ev.push({ e: 'split', at: c, parts: parts.map((p) => [...p]) });
  return id;
}

function put(s: State, ev: Ev[], c: number, id: number, up: boolean): void {
  const near: Set<number>[] = [];
  for (const d of around(c)) {
    if (s.floors[d] && !near.some((p) => p.has(d))) near.push(island(s.floors, d));
  }
  s.floors[c] = { t: 'C', n: id, up, seen: 0 };
  if (near.length > 1) {
    const isle = island(s.floors, c);
    ev.push({ e: 'join', at: c, seats: s.seats.flatMap((p, i) => (isle.has(p.at) ? [i] : [])) });
  }
}

// ---------------------------------------------------------------- 朝

function dawn(s: State, ev: Ev[]): void {
  s.day++;
  ev.push({ e: 'day', day: s.day, first: s.first });
  if (s.rule.toolDays.includes(s.day)) {
    for (const p of s.seats) {
      p.tool = null;
      p.toolUsed = false;
    }
    s.phase = { t: 'tools', pick: s.seats.map(() => null), need: amOrder(s) };
    ev.push({ e: 'tools' });
    return;
  }
  morning(s, ev);
}

function morning(s: State, ev: Ev[]): void {
  // 有人島を、当番（午前の順が最も早い人）の順に並べる。ここで決めたら朝の間は変えない
  const isles: number[][] = [];
  const all = islands(s.floors);
  const where = new Map<Set<number>, number[]>();
  for (const i of amOrder(s)) {
    const isle = all.find((c) => c.has(s.seats[i]!.at))!;
    const got = where.get(isle);
    if (got) got.push(i);
    else {
      const list = [i];
      where.set(isle, list);
      isles.push(list);
    }
  }
  s.phase = { t: 'dawn', isles, i: -1, ev: -1, ask: null, need: [], ans: s.seats.map(() => null), left: 0 };
  sky(s, ev);
}

/** 次の島のイベントを開く */
function sky(s: State, ev: Ev[]): void {
  const p = s.phase;
  if (p.t !== 'dawn') return;
  p.i++;
  if (p.i >= p.isles.length) {
    overflow(s, ev, 'noon', amOrder(s), null);
    return;
  }
  if (!s.skies.length) {
    s.skies = shuffle(s.rng, s.skyPile);
    s.skyPile = [];
    if (s.remix) s.skies = arrangeSkies(s.skies, s.remix);
    ev.push({ e: 'mix', what: 'skies' });
  }
  p.ev = s.skies.shift()!;
  p.ans = s.seats.map(() => null);
  const who = p.isles[p.i]!;
  const w = WEATHER_OF[p.ev]!;
  ev.push({ e: 'sky', seats: [...who], sky: w, ...(w === 'wreck' && !hasPort(s, s.seats[who[0]!]!.at) ? { dry: true } : {}) });
  p.left = w === 'wreck' ? 2 : w === 'fog' ? 0 : 1;

  if (w === 'rain' || w === 'shoal') {
    for (const i of who) gain(s, ev, i, w === 'rain' ? 1 : 0, w === 'shoal' ? 1 : 0, w);
  } else if (w === 'trader' && supply(s) > 0) {
    p.need = who.filter((i) => s.seats[i]!.hand.length > 0);
    if (p.need.length) p.ask = 'trader';
  } else if (w === 'clear' && boxesOn(s, s.seats[who[0]!]!.at).length) {
    p.need = [...who];
    p.ask = 'peek';
  }
  if (!p.ask) drift(s, ev);
}

function skyAnswers(s: State, ev: Ev[]): void {
  const p = s.phase;
  if (p.t !== 'dawn') return;
  const w = WEATHER_OF[p.ev]!;
  for (const i of p.isles[p.i]!) {
    const a = p.ans[i] ?? null;
    if (w === 'trader') {
      if (a === null) continue;
      // 出す札を脇に置いてから引き、最後に捨てる。自分の札を引き直すことはない
      lose(s.seats[i]!, a);
      const got = draw(s, ev);
      s.pile.push(a);
      if (got >= 0) s.seats[i]!.hand.push(got);
      ev.push({ e: 'trader', seat: i, lost: KIND_OF[a]!, got: null, only: { [i]: { got: kindOf(got) } } });
    } else if (w === 'clear' && a !== null) {
      const f = s.floors[a]!;
      f.seen |= 1 << i;
      ev.push({ e: 'peek', seat: i, at: a, kind: null, only: { [i]: { kind: kindOf(f.n) } } });
    }
  }
}

/** 箱を流れ着かせる。選ぶ場所があれば当番に聞く */
function drift(s: State, ev: Ev[]): void {
  const p = s.phase;
  if (p.t !== 'dawn') return;
  const who = p.isles[p.i]!;
  const boss = who[0]!;
  const home = s.seats[boss]!.at;
  if (p.left === 0 && WEATHER_OF[p.ev] === 'fog') {
    if (hasPort(s, home)) ev.push({ e: 'nodrift', seats: [...who], why: 'fog' });
  } else if (!hasPort(s, home)) {
    ev.push({ e: 'nodrift', seats: [...who], why: 'port' });
  } else {
    while (p.left > 0) {
      const cells = supply(s) ? driftCells(s, home) : [];
      if (!cells.length) {
        ev.push({ e: 'nodrift', seats: [...who], why: 'full' });
        break;
      }
      if (cells.length > 1 || !s.rule.brisk) {
        p.ask = 'drift';
        p.need = [boss];
        return;
      }
      land(s, ev, boss, cells[0]!);
      p.left--;
    }
  }
  s.skyPile.push(p.ev);
  p.ev = -1;
  sky(s, ev);
}

function land(s: State, ev: Ev[], seat: number, c: number): void {
  const id = draw(s, ev);
  ev.push({ e: 'drift', seat, at: c });
  put(s, ev, c, id, false);
}

function gain(s: State, ev: Ev[], seat: number, water: number, food: number, why: Weather | Kind | 'gather'): void {
  const p = s.seats[seat]!;
  const w = Math.min(GAUGE_MAX, p.water + water) - p.water;
  const f = Math.min(GAUGE_MAX, p.food + food) - p.food;
  p.water += w;
  p.food += f;
  ev.push({ e: 'gain', seat, water: w, food: f, why });
}

// ---------------------------------------------------------------- 手札の整理

function overflow(s: State, ev: Ev[], go: 'noon' | 'meal' | 'turn', order: number[], turn: Turn | null): void {
  const need = order.filter((i) => s.seats[i]!.hand.length > HAND_MAX);
  if (need.length) {
    s.phase = { t: 'trim', need, next: go, turn };
    return;
  }
  onward(s, ev, go, turn);
}

function trim(s: State, ev: Ev[], seat: number, cards: number[]): Ev[] {
  const p = s.phase;
  if (p.t !== 'trim' || !p.need.includes(seat)) return no('いまは整理できません');
  const me = s.seats[seat]!;
  const hand = me.hand;
  if (cards.length !== hand.length - HAND_MAX) return no(`${hand.length - HAND_MAX}枚選んでください`);
  if (new Set(cards).size !== cards.length || cards.some((c) => !has(hand, c))) return no('その札を持っていません');
  for (const c of cards) {
    lose(me, c);
    s.pile.push(c);
  }
  ev.push({ e: 'trim', seat, kinds: cards.map((c) => KIND_OF[c]!) });
  p.need = p.need.filter((i) => i !== seat);
  if (!p.need.length) onward(s, ev, p.next, p.turn);
  return ev;
}

function onward(s: State, ev: Ev[], go: 'noon' | 'meal' | 'turn', turn: Turn | null): void {
  if (go === 'noon') beginTurn(s, ev, 0, 0);
  else if (go === 'meal') meal(s, ev);
  else nextTurn(s, ev, turn!);
}

// ---------------------------------------------------------------- 手番

function beginTurn(s: State, ev: Ev[], half: 0 | 1, i: number): void {
  const am = amOrder(s);
  const seat = half === 0 ? am[i]! : am[s.n - 1 - i]!;
  const me = s.seats[seat]!;
  const net = me.snare >= 0;
  if (net) {
    s.pile.push(me.snare);
    me.snare = -1;
  }
  s.phase = { t: 'turn', half, i, seat, step: 0, from: me.at, net, dealt: [], sub: null, pitches: [], refused: [] };
  ev.push({ e: 'turn', seat, half, net });
}

function nextTurn(s: State, ev: Ev[], t: Turn): void {
  s.seats[t.seat]!.turns++;
  if (t.i + 1 < s.n) beginTurn(s, ev, t.half, t.i + 1);
  else if (t.half === 0) beginTurn(s, ev, 1, 0);
  else dusk(s, ev);
}

function step(t: Turn, to: 0 | 1 | 2 | 3): void {
  if (t.step !== to) t.dealt = [];
  t.step = to;
}

function inTurn(s: State, ev: Ev[], seat: number, cmd: Cmd): Ev[] {
  const t = s.phase;
  if (t.t !== 'turn') return no('いまはできません');
  const u = t.sub;

  // 取引では、手番でない人も操作できる
  if (cmd.c === 'counter' || cmd.c === 'agree' || cmd.c === 'leave' || cmd.c === 'pitch') return haggle(s, ev, t, seat, cmd);
  if (cmd.c === 'reply') {
    if (u?.t !== 'craneAsk' || u.who !== seat) return no('いまは返事できません');
    return craneReply(s, ev, t, cmd.ok);
  }
  if (cmd.c === 'pick') return pick(s, ev, t, seat, cmd.card);

  if (t.seat !== seat) return no('ほかの人の番です');
  const me = s.seats[seat]!;

  if (cmd.c === 'build') {
    if (u?.t !== 'scrap') return no('いまは置けません');
    if (!seaBeside(s, me.at).includes(cmd.at)) return no('となりの海に置きます');
    put(s, ev, cmd.at, u.got, true);
    s.pile.push(u.stuff);
    ev.push({ e: 'build', seat, at: cmd.at, kind: KIND_OF[u.got]! });
    t.sub = null;
    step(t, 3);
    return ev;
  }
  if (cmd.c === 'mail') {
    if (u?.t !== 'mail') return no('いまは預けられません');
    if (cmd.card !== null) {
      if (!has(me.hand, cmd.card)) return no('その札を持っていません');
      lose(me, cmd.card);
      me.mail = cmd.card;
    }
    ev.push({ e: 'mail', seat, kind: cmd.card === null ? null : KIND_OF[cmd.card]! });
    t.sub = null;
    closeTurn(s, ev, t);
    return ev;
  }
  if (u) return no('先にいまの選択を終えてください');

  switch (cmd.c) {
    case 'walk': {
      if (t.net) return no('網がからまって歩けません');
      const w = walkable(s, seat);
      if (!w.size && t.step > 1) return no('歩くのは行動の前です');
      if (t.step === 1 && t.dealt.length) return no('取引のあとは、歩き直せません');
      const path = w.get(cmd.to);
      if (!path) return no('2歩で届く床を選んでください');
      // 歩き直しのときは、いまの場所からの道のりを見せる
      const shown = me.at === t.from ? path : stroll(s, me.at, cmd.to);
      me.at = cmd.to;
      step(t, 1);
      ev.push({ e: 'walk', seat, path: shown });
      return ev;
    }
    case 'take': {
      if (t.step > 1) return no('この番の行動はもう終わりました');
      if (!takeable(s, me.at).includes(cmd.at)) return no('となりの、人のいない床だけ取れます');
      const f = s.floors[cmd.at]!;
      const kind = KIND_OF[f.n]!;
      ev.push({ e: 'take', seat, at: cmd.at, up: f.up, kind: f.up ? kind : null, only: { [seat]: { kind } } });
      take(me, lift(s, ev, cmd.at), f.up);
      step(t, 2);
      return ev;
    }
    case 'float': {
      if (t.step > 1) return no('この番の行動はもう終わりました');
      if (!s.rule.floatLast && s.day === s.rule.days) return no('最後の日は海が荒れて、箱を浮かべられません。手札をばらせば、橋は架けられます');
      if (!canFloat(s)) return no('もう箱がありません');
      const sea = seaBeside(s, me.at);
      if (cmd.at.length < 1 || cmd.at.length > 2 || new Set(cmd.at).size !== cmd.at.length) return no('1か所か2か所を選びます');
      if (cmd.at.some((c) => !sea.includes(c))) return no('となりの海だけに浮かべられます');
      const n = Math.min(cmd.at.length, supply(s));
      const cells = cmd.at.slice(0, n);
      ev.push({ e: 'float', seat, at: cells });
      for (const c of cells) put(s, ev, c, draw(s, ev), false);
      step(t, 2);
      return ev;
    }
    case 'gather': {
      if (t.step > 1) return no('この番の行動はもう終わりました');
      if (cmd.what !== 'water' && cmd.what !== 'food') return no('水か食料を選びます');
      gain(s, ev, seat, cmd.what === 'water' ? s.rule.gather : 0, cmd.what === 'food' ? s.rule.gather : 0, 'gather');
      step(t, 2);
      return ev;
    }
    case 'rest': {
      if (t.step > 1) return no('この番の行動はもう終わりました');
      ev.push({ e: 'rest', seat });
      step(t, 2);
      return ev;
    }
    case 'use': return use(s, ev, t, cmd);
    case 'lay': {
      if (t.step > 2) return no('この番の手札はもう使いました');
      if (!has(me.hand, cmd.card)) return no('その札を持っていません');
      if (!canLay(s, KIND_OF[cmd.card]!)) return no('床として置けるのは、施設の札だけです');
      if (!seaBeside(s, me.at).includes(cmd.at)) return no('となりの海に置きます');
      lose(me, cmd.card);
      ev.push({ e: 'lay', seat, at: cmd.at, kind: KIND_OF[cmd.card]! });
      put(s, ev, cmd.at, cmd.card, true);
      step(t, 3);
      return ev;
    }
    case 'scrap': {
      if (t.step > 2) return no('この番の手札はもう使いました');
      if (!has(me.hand, cmd.card)) return no('その札を持っていません');
      const sea = seaBeside(s, me.at);
      if (!sea.length) return no('となりに海がありません');
      if (!supply(s)) return no('山に札がありません');
      if (s.rule.scrap === 'boxes') {
        const to = cmd.at ?? [];
        if (to.length < 1 || to.length > 2 || new Set(to).size !== to.length || to.some((c) => !sea.includes(c))) return no('となりの海を、1か所か2か所選びます');
        lose(me, cmd.card);
        const cells = to.slice(0, supply(s));
        ev.push({ e: 'scrap', seat, stuff: KIND_OF[cmd.card]!, got: null }, { e: 'float', seat, at: cells });
        for (const c of cells) put(s, ev, c, draw(s, ev), false);
        s.pile.push(cmd.card);
        step(t, 3);
        return ev;
      }
      lose(me, cmd.card);
      const got = draw(s, ev);
      ev.push({ e: 'scrap', seat, stuff: KIND_OF[cmd.card]!, got: KIND_OF[got]! });
      t.sub = { t: 'scrap', stuff: cmd.card, got };
      return ev;
    }
    case 'crane': case 'dive': case 'harpoon': return tool(s, ev, t, cmd);
    case 'deal': {
      const radio = cmd.radio ?? -1;
      if (radio >= 0) {
        if (t.step > 2) return no('この番の手札はもう使いました');
        if (!has(me.hand, radio) || KIND_OF[radio] !== 'L') return no('無線機を持っていません');
        if (!radioSeats(s, seat).includes(cmd.who)) return no('別の島の人だけ呼び出せます');
      } else if (!dealSeats(s, seat).includes(cmd.who)) {
        return no(t.dealt.includes(cmd.who) ? 'この人とは、次の行動のあとにまた取引できます' : '同じ島の人とだけ取引できます');
      }
      if (weary(t, cmd.who)) return no('この番は、もう話を聞いてもらえません');
      const why = termsProblem(s, seat, cmd.who, cmd.terms, radio);
      if (why) return no(why);
      t.sub = { t: 'deal', who: cmd.who, radio, ver: 1, by: 0, terms: tidy(cmd.terms) };
      ev.push({ e: 'dealOpen', seat, who: cmd.who, radio: radio >= 0 });
      return ev;
    }
    case 'end': {
      closing(s, ev, t);
      return ev;
    }
    default:
      return no('いまはできません');
  }
}

/** 歩き直しで見せる道のり */
function stroll(s: State, from: number, to: number): number[] {
  const back = new Map<number, number>([[from, -1]]);
  const todo = [from];
  while (todo.length) {
    const c = todo.shift()!;
    if (c === to) break;
    for (const d of around(c)) {
      if (s.floors[d] && !back.has(d)) {
        back.set(d, c);
        todo.push(d);
      }
    }
  }
  const path: number[] = [];
  for (let c = to; c !== from && c >= 0; c = back.get(c) ?? -1) path.unshift(c);
  return path;
}

function use(s: State, ev: Ev[], t: Turn, cmd: { card: number; at?: number; who?: number }): Ev[] {
  const seat = t.seat;
  const me = s.seats[seat]!;
  if (t.step > 2) return no('この番の手札はもう使いました');
  if (!has(me.hand, cmd.card)) return no('その札を持っていません');
  const k = KIND_OF[cmd.card]!;
  if (!canUse(k)) return no('この札は使えません');
  const spend = (): void => {
    lose(me, cmd.card);
    s.pile.push(cmd.card);
  };
  switch (k) {
    case 'W': case 'F': {
      spend();
      ev.push({ e: 'use', seat, kind: k });
      gain(s, ev, seat, k === 'W' ? 2 : 0, k === 'F' ? 2 : 0, k);
      break;
    }
    case 'X': {
      if (cmd.at === undefined || !cannonCells(s, me.at).includes(cmd.at)) return no('4マス以内の、人のいない床を狙います');
      const f = s.floors[cmd.at]!;
      spend();
      ev.push({ e: 'use', seat, kind: k, at: cmd.at, hit: KIND_OF[f.n]!, up: f.up });
      s.pile.push(lift(s, ev, cmd.at));
      break;
    }
    case 'A': {
      if (cmd.who === undefined || !snareSeats(s, seat).includes(cmd.who)) return no('3マス以内の、網のかかっていない人を狙います');
      lose(me, cmd.card);
      s.seats[cmd.who]!.snare = cmd.card;
      ev.push({ e: 'use', seat, kind: k, who: cmd.who, at: s.seats[cmd.who]!.at });
      break;
    }
    case 'B': {
      if (cmd.at === undefined || !boatCells(s, me.at).includes(cmd.at)) return no('3マス以内の床へ渡れます');
      spend();
      ev.push({ e: 'use', seat, kind: k, at: cmd.at });
      me.at = cmd.at;
      break;
    }
    case 'H': {
      if (cmd.at === undefined || !hookCells(s, me.at).includes(cmd.at)) return no('まっすぐ、海を1マスはさんだ床に届きます');
      const f = s.floors[cmd.at]!;
      const kind = KIND_OF[f.n]!;
      spend();
      ev.push({ e: 'use', seat, kind: k, at: cmd.at, up: f.up, got: f.up ? kind : null, only: { [seat]: { got: kind } } });
      take(me, lift(s, ev, cmd.at), f.up);
      break;
    }
    case 'L': return no('無線機は、取引の相手を選んで使います');
    default: return no('この札は使えません');
  }
  step(t, 3);
  return ev;
}

/** 同じ番に3回断られたら、その人にはもう頼めない */
export const weary = (t: Turn, who: number): boolean => t.refused.filter((i) => i === who).length >= 3;

// ---------------------------------------------------------------- 持ち出し道具

function tool(s: State, ev: Ev[], t: Turn, cmd: { c: Tool; who?: number; at?: number }): Ev[] {
  const seat = t.seat;
  const me = s.seats[seat]!;
  if (t.step > 2) return no('この番の手札はもう使いました');
  if (me.tool !== cmd.c || me.toolUsed) return no('その道具は持ち出していません');
  if (!toolAlive(s, t.half)) return no('道具を使える期限を過ぎました');
  if (cmd.c === 'crane') {
    if (supply(s) < 3) return no('引き揚げる荷がもうありません');
    if (cmd.who === undefined || !craneSeats(s, seat).includes(cmd.who)) return no('同じ島の人とだけ動かせます');
    if (weary(t, cmd.who)) return no('この番は、もう話を聞いてもらえません');
    t.sub = { t: 'craneAsk', who: cmd.who };
    ev.push({ e: 'craneAsk', seat, who: cmd.who });
    return ev;
  }
  if (cmd.c === 'dive') {
    if (supply(s) < 2) return no('引き揚げる荷がもうありません');
    if (!canDive(s, seat)) return no('島に自分ひとりのときだけ潜れます');
    const cards = [draw(s, ev), draw(s, ev)];
    me.toolUsed = true;
    t.sub = { t: 'dive', cards };
    ev.push({ e: 'dive', seat, kinds: [null, null], only: { [seat]: { kinds: cards.map((c) => KIND_OF[c]) } } });
    return ev;
  }
  if (cmd.at === undefined || !harpoonCells(s, seat).includes(cmd.at)) return no('3マス以内の、ほかの人がいる島の床を狙います');
  const f = s.floors[cmd.at]!;
  const kind = KIND_OF[f.n]!;
  me.toolUsed = true;
  ev.push({ e: 'harpoon', seat, at: cmd.at, up: f.up, kind: f.up ? kind : null, only: { [seat]: { kind } } });
  take(me, lift(s, ev, cmd.at), f.up);
  step(t, 3);
  return ev;
}

function craneReply(s: State, ev: Ev[], t: Turn, ok: boolean): Ev[] {
  const u = t.sub;
  if (u?.t !== 'craneAsk') return no('いまは返事できません');
  if (!ok) {
    t.sub = null;
    t.refused.push(u.who);
    ev.push({ e: 'craneNo', seat: t.seat, who: u.who });
    return ev;
  }
  const cards = [draw(s, ev), draw(s, ev), draw(s, ev)];
  s.seats[t.seat]!.toolUsed = true;
  t.sub = { t: 'crane', who: u.who, cards, mine: true };
  ev.push({ e: 'crane', seat: t.seat, who: u.who, kinds: cards.map((c) => KIND_OF[c]!) });
  return ev;
}

function pick(s: State, ev: Ev[], t: Turn, seat: number, card: number): Ev[] {
  const u = t.sub;
  if (u?.t === 'crane') {
    if (seat !== (u.mine ? t.seat : u.who)) return no('相手が選んでいます');
    if (!u.cards.includes(card)) return no('その札はありません');
    drop(u.cards, card);
    take(s.seats[seat]!, card, true);
    ev.push({ e: 'cranePick', seat, kind: KIND_OF[card]! });
    if (u.mine) u.mine = false;
    else {
      const rest = u.cards[0]!;
      s.pile.push(rest);
      ev.push({ e: 'craneEnd', kind: KIND_OF[rest]! });
      t.sub = null;
      step(t, 3);
    }
    return ev;
  }
  if (u?.t === 'dive') {
    if (seat !== t.seat) return no('ほかの人の番です');
    if (!u.cards.includes(card)) return no('その札はありません');
    drop(u.cards, card);
    s.seats[seat]!.hand.push(card);
    s.deck.push(u.cards[0]!);
    ev.push({ e: 'divePick', seat, kind: null, only: { [seat]: { kind: KIND_OF[card] } } });
    t.sub = null;
    step(t, 3);
    return ev;
  }
  return no('いまは選べません');
}

// ---------------------------------------------------------------- 取引

const whole = (n: number): boolean => Number.isInteger(n) && n >= 0 && n <= GAUGE_MAX;

/** この条件では成立しない理由。from が出し、to が受ける。文は reader から見た言い方にする */
export function termsProblem(s: State, from: number, to: number, x: Terms, radio = -1, reader = from): string | null {
  const p = s.seats[from]!;
  const q = s.seats[to]!;
  const [P, Q] = reader === to ? ['相手', '自分'] : ['自分', '相手'];
  const { give, want } = x;
  if (![give.water, give.food, want.water, want.food].every(whole)) return '数が正しくありません';
  const ids = give.cards.map((c) => c.id);
  if (new Set(ids).size !== ids.length || ids.some((id) => !has(p.hand, id))) return 'その札を持っていません';
  if (radio >= 0 && ids.includes(radio)) return 'いま使っている無線機は渡せません';
  if (!give.cards.length && !give.water && !give.food && !want.cards.length && !want.water && !want.food) return 'まだ何も選んでいません';
  if (give.water > p.water || give.food > p.food) return '持っている分だけ渡せます';
  if (want.water > q.water) return `${Q}の水は${q.water}しかありません`;
  if (want.food > q.food) return `${Q}の食料は${q.food}しかありません`;
  // 相手が使おうとしている無線機は、相手の渡せる札に数えない
  const free = q.hand.length - (radio >= 0 && has(q.hand, radio) ? 1 : 0);
  if (want.cards.length > free) return `${Q}が渡せる札は${free}枚です`;
  // 水と食料は、差し引いた一方向の量で考える
  const w = give.water - want.water;
  const f = give.food - want.food;
  if (q.water + w > GAUGE_MAX || p.water - w > GAUGE_MAX) return `${w > 0 ? Q : P}の水が3を超えてしまいます`;
  if (q.food + f > GAUGE_MAX || p.food - f > GAUGE_MAX) return `${f > 0 ? Q : P}の食料が3を超えてしまいます`;
  return null;
}

/** 受け取った条件から、余計なものを落とす */
const tidy = (x: Terms): Terms => ({
  give: {
    cards: x.give.cards.map((c) => ({ id: c.id, up: !!c.up, ...(c.as && !c.up ? { as: c.as } : {}) })),
    water: x.give.water,
    food: x.give.food,
  },
  want: { cards: [...x.want.cards], water: x.want.water, food: x.want.food },
});

function haggle(s: State, ev: Ev[], t: Turn, seat: number, cmd: Extract<Cmd, { c: 'counter' | 'agree' | 'leave' | 'pitch' }>): Ev[] {
  const u = t.sub;
  if (cmd.c === 'pitch') {
    if (seat === t.seat) return no('自分の番では、相手を選んで取引します');
    if (cmd.terms) {
      const why = termsProblem(s, seat, t.seat, cmd.terms);
      if (why) return no(why);
    }
    const old = t.pitches.find((p) => p.who === seat);
    t.pitches = t.pitches.filter((p) => p.who !== seat);
    if (cmd.terms) {
      t.pitches.push({ who: seat, ver: (old?.ver ?? 0) + 1, terms: tidy(cmd.terms) });
      ev.push({ e: 'pitch', seat, who: t.seat });
    }
    return ev;
  }

  if (cmd.c === 'agree' && !u) {
    // 持ちかけられた取引に応じる
    if (seat !== t.seat) return no('ほかの人の番です');
    const p = t.pitches.find((x) => x.who === cmd.who);
    if (!p) return no('その話はもう終わっています');
    if (p.ver !== cmd.ver) return no('条件が変わりました。もう一度確かめてください');
    if (!dealSeats(s, seat).includes(cmd.who)) {
      return no(t.dealt.includes(cmd.who) ? 'この人とは、次の行動のあとにまた取引できます' : '同じ島の人とだけ取引できます');
    }
    settle(s, ev, t, cmd.who, seat, p.terms, cmd.cards, -1);
    t.pitches = t.pitches.filter((x) => x !== p);
    return ev;
  }

  if (u?.t !== 'deal') return no('取引は終わっています');
  if (seat !== t.seat && seat !== u.who) return no('この取引には加われません');
  if (cmd.c === 'leave') {
    t.sub = null;
    if (seat === u.who) t.refused.push(seat);
    ev.push({ e: 'dealShut', seat: t.seat, who: u.who, by: seat });
    return ev;
  }
  const giver = u.by === 0 ? t.seat : u.who;
  if (seat === giver) return no('相手の返事を待っています');
  if (cmd.c === 'counter') {
    const why = termsProblem(s, seat, giver, cmd.terms, u.radio);
    if (why) return no(why);
    u.terms = tidy(cmd.terms);
    u.by = u.by === 0 ? 1 : 0;
    u.ver++;
    ev.push({ e: 'dealTurn', seat, who: giver });
    return ev;
  }
  if (cmd.ver !== u.ver) return no('条件が変わりました。もう一度確かめてください');
  settle(s, ev, t, giver, seat, u.terms, cmd.cards, u.radio);
  return ev;
}

/** giver が出した条件に taker が応じる。cards は、ほしいと言われた札にあてる自分の札 */
function settle(s: State, ev: Ev[], t: Turn, giver: number, taker: number, x: Terms, cards: number[], radio: number): void {
  const why = termsProblem(s, giver, taker, x, radio, taker);
  if (why) no(why);
  const p = s.seats[giver]!;
  const q = s.seats[taker]!;
  if (cards.length !== x.want.cards.length) no('渡す札を選んでください');
  if (new Set(cards).size !== cards.length || cards.some((id) => !has(q.hand, id))) no('その札を持っていません');
  if (radio >= 0 && cards.includes(radio)) no('いま使っている無線機は渡せません');
  x.want.cards.forEach((k, i) => {
    if (k !== '?' && KIND_OF[cards[i]!] !== k) no('ほしいと言われた札と違います');
  });

  const w = x.give.water - x.want.water;
  const f = x.give.food - x.want.food;
  p.water -= w;
  q.water += w;
  p.food -= f;
  q.food += f;
  for (const c of x.give.cards) {
    lose(p, c.id, !c.up);
    take(q, c.id, c.up);
  }
  cards.forEach((id, i) => {
    const open = x.want.cards[i] !== '?';
    lose(q, id, !open);
    take(p, id, open);
  });
  // 伏せた札と「どれでも」の札は、当人どうしだけが中身を知る
  const given = (all: boolean): Shown => ({
    cards: x.give.cards.map((c) => (c.up || all ? KIND_OF[c.id]! : null)), water: x.give.water, food: x.give.food,
  });
  const taken = (all: boolean): Shown => ({
    cards: cards.map((id, i) => (all || x.want.cards[i] !== '?' ? KIND_OF[id]! : null)), water: x.want.water, food: x.want.food,
  });
  // 記録は「手番の人が渡した物・受け取った物」にそろえる
  const flip = giver !== t.seat;
  const view = (all: boolean): { gave: Shown; got: Shown } =>
    flip ? { gave: taken(all), got: given(all) } : { gave: given(all), got: taken(all) };
  const who = flip ? giver : taker;
  ev.push({
    e: 'deal', seat: t.seat, who, radio: radio >= 0, ...view(false),
    only: { [t.seat]: view(true), [who]: view(true) },
  });
  t.sub = null;
  if (radio >= 0) {
    lose(s.seats[t.seat]!, radio);
    s.pile.push(radio);
    step(t, 3);
  } else t.dealt.push(who);
}

/** 応じる側が、ほしいと言われた札を手札から探す。足りなければ null */
export function fill(hand: number[], want: Terms['want'], skip = -1): number[] | null {
  const rest = hand.filter((id) => id !== skip);
  const out: number[] = [];
  for (const k of want.cards) {
    if (k === '?') return null;
    const i = rest.findIndex((id) => KIND_OF[id] === k);
    if (i < 0) return null;
    out.push(rest.splice(i, 1)[0]!);
  }
  return out;
}

/** 求められた札を、手札から選ぶ。「何でも」には、点にならない札から先にあてる。足りなければ null */
export function choose(hand: number[], want: Terms['want'], wish: Kind | null, radio = -1): number[] | null {
  const named = fill(hand, { ...want, cards: want.cards.filter((k) => k !== '?') }, radio);
  if (!named) return null;
  const dear = (id: number): number => Number(KIND_OF[id] === 'G' || KIND_OF[id] === wish);
  const spare = hand.filter((id) => id !== radio && !named.includes(id)).sort((a, b) => dear(a) - dear(b));
  if (spare.length < want.cards.length - named.length) return null;
  return want.cards.map((k) => (k === '?' ? spare : named).shift()!);
}

export const nothing = (): Give => ({ cards: [], water: 0, food: 0 });

// ---------------------------------------------------------------- 船の受付と手番の終わり

function closing(s: State, ev: Ev[], t: Turn): void {
  const seat = t.seat;
  const me = s.seats[seat]!;
  if (t.half === 1 && s.day === s.rule.mail) {
    if (!linkedToSos(s, seat)) ev.push({ e: 'nomail', seat });
    else if (me.hand.length) {
      t.sub = { t: 'mail' };
      return;
    }
  }
  if (t.half === 1 && s.day === s.rule.days) {
    const ok = linkedToSos(s, seat);
    me.booked = ok ? 'yes' : 'no';
    ev.push({ e: 'book', seat, ok });
  }
  closeTurn(s, ev, t);
}

function closeTurn(s: State, ev: Ev[], t: Turn): void {
  const order = Array.from({ length: s.n }, (_, i) => (t.seat + i) % s.n);
  overflow(s, ev, 'turn', order, t);
}

// ---------------------------------------------------------------- 夕方

function dusk(s: State, ev: Ev[]): void {
  ev.push({ e: 'dusk' });
  const ans: (number | null)[] = s.seats.map(() => null);
  const need: number[] = [];
  for (const i of amOrder(s)) {
    let cells = plantCells(s, s.seats[i]!.at);
    if (s.rule.brisk) {
      // 使っても何も増えない施設は除き、残りが1種類なら聞かずに使う
      const seen = new Set<Kind>();
      cells = cells.filter((c) => {
        const k = KIND_OF[s.floors[c]!.n] ?? 'T';
        const p = s.seats[i]!;
        const good = k === 'R' ? p.water < GAUGE_MAX : k === 'N' ? p.food < GAUGE_MAX : supply(s) > 0;
        if (!good || seen.has(k)) return false;
        seen.add(k);
        return true;
      });
      if (cells.length === 1) {
        ans[i] = cells[0]!;
        continue;
      }
    }
    if (cells.length) need.push(i);
  }
  s.phase = { t: 'dusk', step: 'work', need, ans };
  if (!need.length) works(s, ev, ans);
}

function works(s: State, ev: Ev[], ans: (number | null)[]): void {
  for (const i of amOrder(s)) {
    const c = ans[i] ?? null;
    if (c === null) continue;
    const plant = KIND_OF[s.floors[c]!.n]!;
    if (!isPlant(plant)) continue;
    if (plant === 'T') {
      const id = draw(s, ev);
      if (id >= 0) s.seats[i]!.hand.push(id);
      ev.push({ e: 'work', seat: i, at: c, plant, kind: null, only: { [i]: { kind: kindOf(id) } } });
    } else {
      ev.push({ e: 'work', seat: i, at: c, plant, kind: null });
      gain(s, ev, i, plant === 'R' ? 1 : 0, plant === 'N' ? 1 : 0, plant);
    }
  }
  overflow(s, ev, 'meal', amOrder(s), null);
}

function meal(s: State, ev: Ev[]): void {
  const need: number[] = [];
  const ans: (number | null)[] = s.seats.map(() => null);
  for (const i of amOrder(s)) {
    const p = s.seats[i]!;
    let lack = 0;
    const dry = p.water < 1;
    if (p.water > 0) p.water--;
    else lack++;
    if (p.food > 0) p.food--;
    else lack++;
    p.tired += lack;
    ev.push({ e: 'meal', seat: i, water: p.water, food: p.food, tired: p.tired, lack, dry });
    if (p.water && p.food && p.tired) {
      // 最終日は残しても使い道がないので、必ず回復したほうがよい
      if (s.rule.brisk && s.day === s.rule.days) ans[i] = 1;
      else need.push(i);
    }
  }
  s.phase = { t: 'dusk', step: 'heal', need, ans };
  if (!need.length) heals(s, ev, ans);
}

function heals(s: State, ev: Ev[], ans: (number | null)[]): void {
  for (const i of amOrder(s)) {
    if (!ans[i]) continue;
    const p = s.seats[i]!;
    p.water--;
    p.food--;
    p.tired--;
    ev.push({ e: 'heal', seat: i });
  }
  if (s.day === s.rule.days) finish(s, ev);
  else night(s, ev);
}

// ---------------------------------------------------------------- 夜

export const stormCount = (n: number, die: number): number => (die <= 2 ? 1 : die <= 4 ? 2 : Math.min(n, 3));

function night(s: State, ev: Ev[]): void {
  const die = s.dice?.length ? s.dice.shift()! : 1 + Math.floor(next(s.rng) * 6);
  // 最後の夜は大嵐。出目によらず全員が失う
  const gale = s.rule.gale && s.day === s.rule.days - 1;
  const need = amOrder(s).slice(0, gale ? s.n : stormCount(s.n, die));
  s.phase = { t: 'night', die, need };
  ev.push({ e: 'die', n: gale ? 0 : die, seats: [...need] });
  storm(s, ev);
}

function storm(s: State, ev: Ev[]): void {
  const p = s.phase;
  if (p.t !== 'night') return;
  while (p.need.length) {
    const seat = p.need[0]!;
    const cells = stormCells(s, seat);
    if (cells.length > 1 || (cells.length === 1 && !s.rule.brisk)) return;
    p.need.shift();
    if (cells.length) wreck(s, ev, seat, cells[0]!);
    else ev.push({ e: 'calm', seat });
  }
  s.first = (s.first + 1) % s.n;
  dawn(s, ev);
}

function wreck(s: State, ev: Ev[], seat: number, c: number): void {
  if (!loose(s, c)) return;
  const f = s.floors[c]!;
  ev.push({ e: 'storm', seat, at: c, kind: KIND_OF[f.n]!, up: f.up });
  s.pile.push(lift(s, ev, c));
}

// ---------------------------------------------------------------- 救助と勝敗

export const worth = (r: Rule, k: Kind, wish: Kind | null): number => (k === 'G' || k === wish ? 3 : r.junk);

export function tally(s: State, seat: number): Result['lines'][number] {
  const p = s.seats[seat]!;
  const pts = (id: number): number => {
    const k = kindOf(id);
    return k ? worth(s.rule, k, p.wish) : 0;
  };
  const hand = p.hand.reduce((a, id) => a + pts(id), 0);
  const mail = p.mail < 0 ? 0 : s.rule.post === 'double' ? pts(p.mail) * 2 : pts(p.mail) + 2;
  const tired = -2 * p.tired;
  return { seat, saved: p.booked === 'yes' && p.tired <= 1, hand, mail, tired, total: hand + mail + tired };
}

function finish(s: State, ev: Ev[]): void {
  const lines = s.seats.map((_, i) => tally(s, i));
  const saved = lines.filter((l) => l.saved);
  const top = Math.max(...saved.map((l) => l.total));
  const best = saved.filter((l) => l.total === top);
  const least = Math.min(...best.map((l) => s.seats[l.seat]!.tired));
  let front = best.filter((l) => s.seats[l.seat]!.tired === least);
  if (s.rule.tieBreak && front.length > 1) {
    const left = (l: { seat: number }): number => s.seats[l.seat]!.water + s.seats[l.seat]!.food;
    const most = Math.max(...front.map(left));
    front = front.filter((l) => left(l) === most);
    // それでも並んだら、SOSの近くにいて、先に船に乗った人
    const far = (l: { seat: number }): number => dist(s.seats[l.seat]!.at, SOS);
    const near = Math.min(...front.map(far));
    front = front.filter((l) => far(l) === near);
  }
  const winners = front.map((l) => l.seat);
  const result: Result = { lines, winners };
  s.phase = { t: 'over', result };
  ev.push({ e: 'over', result });
}
