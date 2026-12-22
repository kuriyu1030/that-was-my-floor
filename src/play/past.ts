// これまでの出来事を、後から読み返せるように綴じておく。進行役も、開き直した人へ渡す分をここで選ぶ。
import type { Ev } from '../rules/flow.ts';
import { turnOf } from '../rules/can.ts';
import type { State } from '../rules/state.ts';
import { gist, tell } from './words.ts';
import type { Cast, Sky } from './words.ts';

/** 開き直した人に渡すのは、おとといの朝から */
const KEEP = 3;
/** 読み返すときには要らない出来事 */
const SMALL: ReadonlySet<Ev['e']> = new Set(['walk', 'toolset', 'build', 'dealTurn', 'craneEnd', 'mix', 'over']);

/** 新しい出来事を足し、古い日の分を落とす。必ず、朝から始まる */
export function recall(past: readonly Ev[], evs: readonly Ev[]): Ev[] {
  const all = [...past, ...evs.filter((e) => !SMALL.has(e.e))];
  const days = all.flatMap((e, i) => (e.e === 'day' ? [i] : []));
  return days.length ? all.slice(days.at(-KEEP) ?? days[0]) : [];
}

/** 最後の朝にめくられた、天気の札 */
export function skies(past: readonly Ev[]): Sky[] {
  let list: Sky[] = [];
  for (const e of past) {
    if (e.e === 'day') list = [];
    else if (e.e === 'sky') list.push({ sky: e.sky, seats: e.seats, dry: !!e.dry });
  }
  return list;
}

/** 一日のうちの、いつごろか */
export function whenOf(v: State): string {
  const p = v.phase;
  const turn = turnOf(v);
  if (turn) return turn.half ? '午後' : '午前';
  return p.t === 'dusk' || (p.t === 'trim' && p.next === 'meal') ? '夕方' : p.t === 'night' ? '嵐' : p.t === 'over' ? '帰る日' : '朝';
}

export interface Part { day: number; when: string; lines: Cast[] }
export class Past {
  readonly parts: Part[] = [];
  constructor(day: number, when: string) {
    this.open(day, when);
  }
  private open(day: number, when: string): void {
    this.parts.push({ day, when, lines: [] });
  }
  /** ひとまとめに見せた出来事を、1行で書き足す */
  add(same: readonly Ev[], name: (i: number) => string, all: number): void {
    const e = same[0]!;
    const { day, when } = this.parts.at(-1)!;
    if (e.e === 'day') { this.open(e.day, '朝'); return; }
    if (e.e === 'dusk') { this.open(day, '夕方'); return; }
    if (e.e === 'turn') {
      const now = e.half ? '午後' : '午前';
      if (now !== when) this.open(day, now);
      return;
    }
    if (e.e === 'die') this.open(day, '嵐');
    const { lines } = this.parts.at(-1)!;
    // 島が分かれた、つながったは、その元になった手に続けて書く
    if (e.e === 'split' || e.e === 'join') {
      if (e.e === 'split' ? !e.parts.some((x) => x.length) : e.seats.length < 2) return;
      const text = tell(e, name, all)!;
      const last = lines.at(-1);
      if (!last) lines.push({ seats: [], text });
      else if (!last.text.endsWith(text)) last.text += text;
      return;
    }
    const c = gist(same, name, all);
    if (c) { lines.push({ ...c }); return; }
    const text = tell(e, name, all);
    if (text) lines.push({ seats: 'seats' in e ? e.seats : [], text });
  }
}
