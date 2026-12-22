// 対局の相手側。ひとり用（この端末で進める）と、通信用が同じ形を持つ。
import { decide, maybePitch } from '../cpu/brain.ts';
import { FOLK } from '../cpu/folk.ts';
import { sameIsle, waiting } from '../rules/can.ts';
import { Refusal, apply, start } from '../rules/flow.ts';
import type { Cmd, Ev } from '../rules/flow.ts';
import { look, lookEv } from '../rules/look.ts';
import { create } from '../rules/state.ts';
import type { Rule, State } from '../rules/state.ts';
import type { Lock } from './lesson.ts';

export interface Player { name: string; who: number; cpu: boolean; on: boolean }
export interface Push { evs: Ev[]; view: State }
export interface Host {
  readonly me: number;
  players: Player[];
  /** 練習のときだけ: いま押してよいもの */
  readonly lock?: Lock;
  /** 出来事が届いたとき */
  onPush: (p: Push) => void;
  onSay: (seat: number, line: number) => void;
  onChange: () => void;
  /** 断られたら理由を投げる */
  send(cmd: Cmd): Promise<void>;
  say(line: number): void;
  /** 画面側の演出が終わって、手が空いた */
  idle(): void;
  close(): void;
}

export interface Saved { s: State; players: Player[]; me: number; when: number }
const KEY = 'yuka.solo';
export const saved = (): Saved | null => {
  try {
    const x = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Saved | null;
    return x?.s.v === 1 && x.s.phase.t !== 'over' ? x : null;
  } catch {
    return null;
  }
};
const keep = (x: Saved | null): void => {
  try {
    if (x) localStorage.setItem(KEY, JSON.stringify(x));
    else localStorage.removeItem(KEY);
  } catch { /* 残せない環境でも、そのまま遊べる */ }
};
export const forget = (): void => keep(null);

export class Solo implements Host {
  readonly me: number;
  players: Player[];
  onPush: (p: Push) => void = () => {};
  onSay: (seat: number, line: number) => void = () => {};
  onChange: () => void = () => {};
  /** 相手の考える間（ミリ秒） */
  pause = 420;
  private s: State;
  private timer = 0;
  private shut = false;
  private keepSave: boolean;

  constructor(s: State, players: Player[], me: number, keepSave = true) {
    this.s = s;
    this.players = players;
    this.me = me;
    this.keepSave = keepSave;
  }
  static fresh(rule: Rule, players: Player[], me: number, seed = `${Date.now()}-${Math.random()}`, keepSave = true): Solo {
    return new Solo(create({ n: players.length, rule, seed }), players, me, keepSave);
  }
  /** 始める。続きからなら、いまの状態だけを渡す */
  open(resume = false): void {
    const evs = resume ? [] : start(this.s);
    this.push(evs);
  }
  private push(evs: Ev[]): void {
    if (this.keepSave) {
      keep(this.s.phase.t === 'over' ? null : { s: this.s, players: this.players, me: this.me, when: Date.now() });
    }
    this.onPush({ evs: evs.map((e) => lookEv(e, this.me)), view: look(this.s, this.me) });
  }
  async send(cmd: Cmd): Promise<void> {
    this.push(apply(this.s, this.me, cmd));
  }
  say(line: number): void {
    this.onSay(this.me, line);
  }
  idle(): void {
    clearTimeout(this.timer);
    if (this.shut || this.s.phase.t === 'over') return;
    // 手番でないCPUからの持ちかけ。何度も話しかけられると落ち着かないので、番ごとに1回まで
    const p = this.s.phase;
    if (p.t === 'turn' && !p.sub && p.seat === this.me && p.step < 3 && !p.pitches.length && !p.dealt.length && Math.random() < 0.8) {
      const near = this.players.flatMap((q, k) => (q.cpu && k !== this.me && sameIsle(this.s, k, this.me) ? [k] : []));
      const i = near[Math.floor(Math.random() * near.length)];
      if (i !== undefined) {
        const c = maybePitch(look(this.s, i), i, Math.random, FOLK[this.players[i]!.who]!.nature);
        if (c) {
          this.timer = window.setTimeout(() => this.run(i, c), 900);
          return;
        }
      }
    }
    const w = waiting(this.s).filter((i) => i !== this.me || this.players[i]!.cpu);
    if (!w.length) return;
    const seat = w[0]!;
    this.timer = window.setTimeout(() => {
      this.run(seat, decide(look(this.s, seat), seat, Math.random, FOLK[this.players[seat]!.who]!.nature));
    }, this.pause * (0.7 + Math.random() * 0.6));
  }
  private run(seat: number, cmd: Cmd): void {
    if (this.shut) return;
    try {
      this.push(apply(this.s, seat, cmd));
    } catch (e) {
      if (!(e instanceof Refusal)) throw e;
      this.idle();
    }
  }
  close(): void {
    this.shut = true;
    clearTimeout(this.timer);
  }
}
