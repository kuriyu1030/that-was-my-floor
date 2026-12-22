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
import { recall } from './past.ts';
import { LATE, blank, count, turnKey } from './tally.ts';
import type { Stat } from './tally.ts';

export interface Player { name: string; who: number; cpu: boolean; on: boolean }
export interface Push {
  evs: Ev[];
  view: State;
  /** 何番目の知らせか */
  n?: number;
  /** 途中から見直すための知らせ。それまでに数えた回数が分かれば、tally に入れる */
  whole?: true;
  tally?: Stat[];
  /** 途中から見直すとき、それまでに起きたこと */
  past?: Ev[];
}
export interface Host {
  readonly me: number;
  players: Player[];
  /** 練習のときだけ: いま押してよいもの */
  readonly lock?: Lock;
  /** 出来事が届いたとき */
  onPush: (p: Push) => void;
  onSay: (seat: number, line: number) => void;
  onChange: () => void;
  /** 断られたら理由を投げる。n は、どの知らせまで見て決めたか */
  send(cmd: Cmd, n?: number): Promise<void>;
  say(line: number): void;
  /** 画面側の演出が終わって、手が空いた */
  idle(): void;
  /** 相手はみんなCPU。紙を開いている間は、待ってもらえる */
  readonly alone?: boolean;
  /** 話を組み立てている間、CPUに待ってもらう */
  hold?(on: boolean): void;
  /** CPUの考える間を飛ばす */
  hurry?(): void;
  close(): void;
}

export interface Saved { s: State; players: Player[]; me: number; when: number; tally?: Stat[]; past?: Ev[] }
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
  readonly alone = true;
  players: Player[];
  onPush: (p: Push) => void = () => {};
  onSay: (seat: number, line: number) => void = () => {};
  onChange: () => void = () => {};
  /** 相手の考える間（ミリ秒） */
  pause = 420;
  private s: State;
  private timer = 0;
  private next: (() => void) | null = null;
  private shut = false;
  private keepSave: boolean;
  private tally: Stat[] | undefined;
  private past: Ev[];
  private wait = false;
  /** 画面側の手が空いている */
  private free = false;
  private n = 0;
  /** いまの番が始まった知らせ */
  private from = 0;
  private turn = '';

  constructor(s: State, players: Player[], me: number, keepSave = true, tally?: Stat[], past: Ev[] = []) {
    this.s = s;
    this.players = players;
    this.me = me;
    this.keepSave = keepSave;
    this.tally = tally;
    this.past = past;
  }
  static fresh(rule: Rule, players: Player[], me: number, seed = `${Date.now()}-${Math.random()}`, keepSave = true): Solo {
    return new Solo(create({ n: players.length, rule, seed }), players, me, keepSave, players.map(blank));
  }
  /** 始める。続きからなら、いまの状態だけを渡す */
  open(resume = false): void {
    this.push(resume ? [] : start(this.s), resume);
  }
  private push(evs: Ev[], whole = false): void {
    const { tally } = this;
    this.free = false;
    this.n++;
    const k = turnKey(this.s);
    if (k !== this.turn) { this.turn = k; this.from = this.n; }
    const mine = (list: Ev[]): Ev[] => list.map((e) => lookEv(e, this.me));
    if (this.keepSave) {
      this.past = recall(this.past, evs);
      keep(this.s.phase.t === 'over' ? null : { s: this.s, players: this.players, me: this.me, when: Date.now(), past: this.past, ...(tally ? { tally } : {}) });
    }
    this.onPush({ evs: mine(evs), view: look(this.s, this.me), n: this.n, ...(whole ? { whole, past: mine(this.past), ...(tally ? { tally: structuredClone(tally) } : {}) } : {}) });
  }
  /** 1手進める */
  private step(seat: number, cmd: Cmd): void {
    const floors = { ...this.s.floors };
    const at = this.s.seats.map((p) => p.at);
    const evs = apply(this.s, seat, cmd);
    if (this.tally) for (const e of evs) count(this.tally, e, floors, at);
    this.push(evs);
  }
  async send(cmd: Cmd, n?: number): Promise<void> {
    if (n !== undefined && n < this.from) throw new Refusal(LATE);
    this.step(this.me, cmd);
  }
  say(line: number): void {
    if (line === 0 && this.tally) this.tally[this.me]!.yuka++;
    this.onSay(this.me, line);
  }
  hold(on: boolean): void {
    this.wait = on;
    if (on) { clearTimeout(this.timer); this.next = null; } else if (this.free) this.idle();
  }
  idle(): void {
    clearTimeout(this.timer);
    this.next = null;
    this.free = true;
    if (this.shut || this.wait || this.s.phase.t === 'over') return;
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
    this.next = () => this.run(seat, decide(look(this.s, seat), seat, Math.random, FOLK[this.players[seat]!.who]!.nature));
    this.timer = window.setTimeout(() => this.hurry(), this.pause * (0.7 + Math.random() * 0.6));
  }
  hurry(): void {
    clearTimeout(this.timer);
    const f = this.next;
    this.next = null;
    f?.();
  }
  private run(seat: number, cmd: Cmd): void {
    if (this.shut) return;
    try {
      this.step(seat, cmd);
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
