// 対局の進行。届いた出来事を順に見せ、いま何ができるかを画面に伝える。
import { ambience, music, snd } from '../audio/sound.ts';
import { FOLK } from '../cpu/folk.ts';
import type { Folk } from '../cpu/folk.ts';
import { KIND_OF, canUse, isPlant } from '../rules/cards.ts';
import type { Kind, Weather } from '../rules/cards.ts';
import {
  boatCells, boxesOn, canDive, canFloat, cannonCells, craneSeats, dealSeats, driftCells, harpoonCells, hookCells,
  linkedToSos, loose, plantCells, radioSeats, sameIsle, seaBeside, snareSeats, stormCells, supper, supply, takeable, toolAlive, waiting, walkable,
} from '../rules/can.ts';
import { weary } from '../rules/flow.ts';
import type { Cmd, Ev } from '../rules/flow.ts';
import { SOS, around, island, linked } from '../rules/grid.ts';
import type { State, Terms, Turn } from '../rules/state.ts';
import type { Stage } from '../scene/stage.ts';
import type { Host, Push } from './host.ts';
import { show } from './show.ts';
import { blank, count } from './tally.ts';
import type { Stat } from './tally.ts';
import { KIND, SAY, tell } from './words.ts';

export type Mode =
  | { m: 'idle' }
  | { m: 'take' }
  | { m: 'float'; cells: number[] }
  | { m: 'card'; id: number }
  | { m: 'aim'; id: number; how: 'use' | 'lay' | 'scrap'; cells: number[] }
  | { m: 'tool' }
  | { m: 'harpoon' }
  | { m: 'deal'; who: number; radio: number; how: 'open' | 'pitch' | 'reply'; from?: Terms };

/** who は、床ではなく人をねらうとき */
export interface Mark { cell: number; kind: 'go' | 'take' | 'both' | 'sea' | 'aim' | 'wash'; name: string; on?: boolean; who?: number }
export interface Choice { label: string; icon?: string; run: () => void; tone?: 'shu' | 'yama' | 'kami' | 'ai'; note?: string }
export interface Pop { cell: number; title: string; lines: string[]; warn?: string; choices: Choice[] }
export type Banner =
  | { t: 'day'; day: number }
  | { t: 'sky'; sky: Weather; seats: number[] }
  | { t: 'dusk' }
  | { t: 'die'; n: number; seats: number[] }
  | { t: 'ship' };

export interface Options { fast: boolean; askEnd: boolean }
/** 通し確認のときだけ速める */
export const SPEED = import.meta.env.DEV ? Number(new URLSearchParams(location.search).get('fast') ?? 1) : 1;

let made = 0;
export class Game {
  readonly id = ++made;
  readonly stage: Stage;
  readonly host: Host;
  /** 操作の判定に使う、いまの状態 */
  view!: State;
  /** 演出に合わせて動く、画面の数字 */
  disp!: State;
  ready = false;
  private doing: Mode = { m: 'idle' };
  pop: Pop | null = null;
  log: { day: number; text: string; ev: Ev['e'] }[] = [];
  bubbles = new Map<number, { text: string; loud: boolean; key: number }>();
  ban: Banner | null = null;
  toast: { text: string; icon?: string; key: number } | null = null;
  /** 「それ、床なんだけど。」を言える間 */
  yuka: { until: number; by: number; cell: number } | null = null;
  stats: Stat[] = [];
  over = false;
  brief = false;
  /** 途中から見ているので、数えた回数がそろっていない */
  partial = false;
  opts: Options;
  private queue: Push[] = [];
  private playing = false;
  /** 見せている間も、自分の手は止めなくてよい（ほかの人の返事や、持ちかけが届いただけ） */
  private held = false;
  /** 自分の手を送って、1=返事待ち、2=届いた返事をまだ見せていない */
  private flight: 0 | 1 | 2 = 0;
  /** どの知らせまで見せたか */
  private seen: number | undefined;
  private listeners = new Set<() => void>();
  private key = 0;
  private wasFloors: State['floors'] = {};
  private dead = false;

  constructor(stage: Stage, host: Host, opts: Options) {
    this.stage = stage;
    this.host = host;
    this.opts = opts;
    this.stats = host.players.map(blank);
    host.onPush = (p) => {
      this.queue.push(p);
      void this.run();
    };
    host.onSay = (seat, line) => this.heard(seat, line);
    host.onChange = () => this.bump();
  }
  /** もう片づけた対局か */
  get gone(): boolean {
    return this.dead;
  }
  close(): void {
    this.dead = true;
    this.host.close();
    this.stage.tw.finish();
  }

  /** 操作を受けつけない間 */
  get busy(): boolean {
    return !this.ready || this.flight > 0 || (this.playing && !this.held);
  }
  /** いま何をしようとしているか */
  get mode(): Mode {
    return this.doing;
  }
  set mode(m: Mode) {
    const was = this.pitching();
    this.doing = m;
    // 番の人へ話を組み立てている間は、その人がCPUなら待ってもらう
    if (was !== this.pitching()) this.host.hold?.(!was);
  }
  private pitching(): boolean {
    return this.doing.m === 'deal' && this.doing.how === 'pitch';
  }

  listen(f: () => void): () => void {
    this.listeners.add(f);
    return () => this.listeners.delete(f);
  }
  bump(): void {
    for (const f of this.listeners) f();
  }

  // -------------------------------------------------------------- 再生

  /** 自分が何を待たれているか。手元も同じなら、ほかの人の知らせが届いても、選びかけはそのまま使える */
  private need(v: State): string {
    const me = this.host.me;
    if (me < 0 || !waiting(v).includes(me)) return '';
    const p = v.phase;
    const { hand, at, water, food, tired } = v.seats[me]!;
    return JSON.stringify([v.day, p.t, p.t === 'turn' ? [p.half, p.step, p.sub] : p.t === 'dawn' ? p.ask : p.t === 'dusk' ? p.step : 0, hand, at, water, food, tired]);
  }
  /** 開いている物のうち、次の局面ではもう合わない物をたたむ */
  private tidy(next: State): void {
    const same = (c: number): boolean => JSON.stringify([this.view.floors[c], this.view.seats.map((s) => s.at === c)]) === JSON.stringify([next.floors[c], next.seats.map((s) => s.at === c)]);
    // 押して中身を見ているだけなら、自分の番が来るまでは閉じない
    if (this.pop && !((this.held || (!this.pop.choices.length && !this.need(next))) && same(this.pop.cell))) this.pop = null;
    const m = this.mode;
    if (this.held || m.m === 'idle') return;
    if (m.m === 'deal' && m.how === 'pitch' && !this.flight) {
      if (this.partner(next) === m.who && !this.need(next)) return;
      this.note(next.phase.t === 'turn' && next.phase.seat === m.who ? 'いまは話しかけられません' : `${this.name(m.who)}の番が終わりました`);
    }
    this.mode = { m: 'idle' };
  }
  private async run(): Promise<void> {
    if (this.playing) return;
    this.playing = true;
    const { stage } = this;
    while (this.queue.length && !this.dead) {
      const p = this.queue.shift()!;
      this.held = !!this.view && !this.flight && this.need(p.view) !== '' && this.need(p.view) === this.need(this.view);
      // 溜まりすぎたとき、画面が隠れているときは、動きを省いて追いつく
      stage.tw.rush = document.hidden || this.queue.length > 5 || !this.view;
      stage.tw.rate = SPEED * (this.opts.fast ? 1.75 : 1) * (this.queue.length > 1 ? 1.4 : 1);
      if (!this.view) {
        this.view = this.disp = structuredClone(p.view);
        stage.sync(p.view, this.host.players.map((x) => x.who));
        // 始まりは、箱を伏せた状態に戻してから見せる
        stage.frame(true);
        stage.tw.rush = document.hidden || p.evs.length === 0;
        this.ready = true;
      }
      if (p.whole) {
        if (p.tally) this.stats = p.tally;
        else this.partial = true;
      }
      this.tidy(p.view);
      this.bump();
      for (let i = 0; i < p.evs.length; i++) {
        const e = p.evs[i]!;
        // 食事などは、みんな同時に
        const same: Ev[] = [e];
        if (e.e === 'meal' || e.e === 'gain' || e.e === 'heal' || e.e === 'work') while (p.evs[i + 1]?.e === e.e) same.push(p.evs[++i]!);
        for (const x of same) this.write(x);
        this.tune();
        await Promise.all(same.map(async (x, n) => {
          await stage.tw.wait(n * 110);
          await show(this, x);
        }));
        if (this.dead) return;
        if (document.hidden) stage.tw.rush = true;
      }
      this.view = p.view;
      this.disp = structuredClone(p.view);
      this.seen = p.n;
      stage.sync(p.view, this.host.players.map((x) => x.who));
      stage.frame();
      if (p.view.phase.t === 'over') this.over = true;
      this.tune();
      stage.tw.rush = false;
    }
    this.playing = false;
    if (this.flight === 2) this.flight = 0;
    this.hour();
    this.room();
    this.bump();
    if (this.dead) return;
    this.host.idle();
    this.auto();
  }
  /** 時刻に合った空にする（続きから始めたときなど） */
  private hour(): void {
    const p = this.view.phase;
    void this.stage.turnTo(p.t === 'turn' ? (p.half ? 'pm' : 'am') : p.t === 'dusk' ? 'dusk' : p.t === 'night' ? 'storm' : p.t === 'trim' ? this.stage.hour : 'dawn', 600);
  }
  /** 局面に合った曲 */
  tune(): void {
    if (this.brief || !this.disp) return;
    const p = this.disp.phase.t;
    if (p === 'over') return;
    music(p === 'night' ? 'storm' : this.disp.day === this.disp.rule.days ? 'last' : 'day');
    ambience(p === 'night' ? 'rain' : 'sea');
  }
  /** もうすることがなければ、番を終える */
  private auto(): void {
    const t = this.mine();
    if (this.host.lock || !t || t.sub || t.step < 2 || this.opts.askEnd || t.pitches.length) return;
    // 取引の相手がいるうちは、勝手に終わらせない
    if (!this.why('deal') || !this.why('tool')) return;
    if (t.step === 2 && this.self.hand.length) return;
    const at = this.view;
    void this.stage.tw.wait(500).then(() => {
      if (this.view === at && !this.busy && this.mode.m === 'idle') void this.act({ c: 'end' });
    });
  }

  private write(ev: Ev): void {
    count(this.stats, ev, this.disp.floors, this.disp.seats.map((p) => p.at));
    if (ev.e === 'take' || ev.e === 'harpoon' || (ev.e === 'use' && (ev.kind === 'H' || ev.kind === 'X'))) {
      this.wasFloors = { ...this.disp.floors };
      delete this.disp.floors[ev.at!];
    } else if (ev.e === 'storm') {
      this.wasFloors = { ...this.disp.floors };
      delete this.disp.floors[ev.at];
    } else if (ev.e === 'float') {
      for (const c of ev.at) this.disp.floors[c] = { t: 'C', n: -1, up: false, seen: 0 };
    } else if (ev.e === 'lay') this.disp.floors[ev.at] = { t: 'C', n: KIND_OF.indexOf(ev.kind), up: true, seen: 0 };
    else if (ev.e === 'drift') this.disp.floors[ev.at] = { t: 'C', n: -1, up: false, seen: 0 };
    const text = tell(ev, (i) => this.name(i), this.host.me);
    if (text) {
      this.log.push({ day: this.disp.day, text, ev: ev.e });
      if (this.log.length > 300) this.log.shift();
    }
  }
  /** 直前に失われた床をふくむ島 */
  before(cell: number): Set<number> {
    return island(this.wasFloors[cell] ? this.wasFloors : this.disp.floors, cell);
  }

  name(i: number): string {
    return i === this.host.me ? 'あなた' : this.host.players[i]?.name ?? '？';
  }

  // -------------------------------------------------------------- 話す

  hush(seat: number, text: string, loud = false, ms = 2600): void {
    if (this.stage.tw.rush || seat === this.host.me && !loud) return;
    // 自分の番には、目印を隠さないように短く
    if (!loud && this.disp.phase.t === 'turn' && this.disp.phase.seat === this.host.me) ms = 1500;
    const key = ++this.key;
    this.bubbles.set(seat, { text, loud, key });
    this.bump();
    window.setTimeout(() => {
      if (this.bubbles.get(seat)?.key === key) {
        this.bubbles.delete(seat);
        this.bump();
      }
    }, ms / SPEED);
  }
  /** CPUのせりふ */
  chat(seat: number, when: keyof Folk['say']): void {
    const p = this.host.players[seat];
    if (!p?.cpu) return;
    const list = FOLK[p.who]!.say[when];
    this.hush(seat, list[(this.log.length + seat) % list.length]!);
  }
  heard(seat: number, line: number): void {
    const text = line === 0 ? 'それ、床なんだけど。' : null;
    if (line === 0) {
      this.stats[seat]!.yuka++;
      snd('yuka');
      const d = this.stage.dolls[seat];
      if (d) void this.stage.nudge(d, 0.22);
    } else snd('talk');
    this.hush(seat, text ?? SAY[line] ?? '', true, line === 0 ? 3400 : 2800);
  }
  robbed(seat: number, by: number, cell: number, near: boolean): void {
    const mine = seat === this.host.me;
    if (mine) {
      this.yuka = { until: this.host.lock ? Infinity : Date.now() + 7000, by, cell };
      if (!this.host.lock) window.setTimeout(() => this.bump(), 7100);
      this.bump();
    } else if (this.host.players[seat]?.cpu) {
      // どの端末でも、同じ人が同じことを言うように決める
      const x = (this.log.length * 7 + seat * 3 + by) % 10;
      if (!near && x > 2) return;
      window.setTimeout(() => this.chat(seat, 'robbed'), 500);
      if (x % 5 < 2) window.setTimeout(() => this.chat(by, 'took'), 1500);
    }
  }
  sayYuka(): void {
    this.yuka = null;
    this.host.say(0);
    this.bump();
  }

  note(text: string, icon?: string): void {
    if (this.stage.tw.rush) return;
    const key = ++this.key;
    this.toast = { text, key, ...(icon ? { icon } : {}) };
    this.bump();
    window.setTimeout(() => {
      if (this.toast?.key === key) {
        this.toast = null;
        this.bump();
      }
    }, 2300);
  }
  banner(b: Banner | null): void {
    if (this.stage.tw.rush && b) return;
    this.ban = b;
    this.bump();
  }

  // -------------------------------------------------------------- 操作

  async act(cmd: Cmd): Promise<void> {
    // 話を持ちかけるのは、相手が動いている最中でもよい
    if (this.flight || (this.busy && !(this.ready && cmd.c === 'pitch'))) return;
    this.pop = null;
    // 条件を組んだ紙は、通ってからたたむ。断られたら、続きから直せる
    if (this.mode.m !== 'deal') this.mode = { m: 'idle' };
    this.stage.extra = [];
    this.flight = 1;
    this.bump();
    try {
      await this.host.send(cmd, this.seen);
      this.flight = this.playing ? 2 : 0;
      this.mode = { m: 'idle' };
      this.bump();
    } catch (e) {
      this.flight = 0;
      snd('no');
      this.note((e as Error).message || 'うまくいきませんでした');
      this.bump();
    }
  }

  /** 自分の番なら、その番 */
  mine(): Turn | null {
    const p = this.view?.phase;
    return p?.t === 'turn' && p.seat === this.host.me && !this.busy ? p : null;
  }
  /** 自分の返事が待たれているか */
  asked(): boolean {
    return !this.busy && !!this.view && this.host.me >= 0 && waiting(this.view).includes(this.host.me);
  }
  get self() {
    return this.view.seats[this.host.me]!;
  }
  set(m: Mode): void {
    const L = this.host.lock;
    if (L && m.m === 'card' && !L.acts.has('card')) { this.note(L.no); return; }
    this.mode = m;
    this.pop = null;
    if (m.m === 'aim' || m.m === 'harpoon') {
      const t = this.targets();
      if (t.length === 1 && m.m === 'aim' && m.how !== 'scrap') this.tap(t[0]!.cell);
    }
    this.room();
    this.bump();
  }
  /** 海の上の候補も、画面に収める */
  private room(): void {
    this.stage.extra = this.targets().filter((t) => t.kind === 'sea' || t.kind === 'aim' || t.kind === 'go').map((t) => t.cell);
    this.stage.frame();
  }
  cancel(): void {
    this.set({ m: 'idle' });
  }

  /** 盤の上で選べるマス。練習の間は、台本にあるものだけ */
  targets(): Mark[] {
    const L = this.host.lock;
    if (!L) return this.options();
    return this.options().filter((m) => L.cells.has(m.cell)).map((m): Mark => (m.kind !== 'both' ? m : L.acts.has('take') ? { ...m, kind: 'take', name: '取る' } : { ...m, kind: 'go', name: '歩く' }))
      .filter((m) => (m.kind !== 'go' || L.acts.has('walk')) && (m.kind !== 'take' || L.acts.has('take')));
  }
  private options(): Mark[] {
    if (this.busy || !this.view || this.host.me < 0) return [];
    const v = this.view;
    const me = this.host.me;
    const p = v.phase;
    const m = this.mode;
    const mk = (cells: Iterable<number>, kind: Mark['kind'], name: string): Mark[] => [...cells].map((cell) => ({ cell, kind, name }));
    if (p.t === 'dawn' && p.need.includes(me)) {
      if (p.ask === 'peek') return mk(boxesOn(v, this.self.at), 'aim', 'のぞく');
      if (p.ask === 'drift') return mk(driftCells(v, this.self.at), 'sea', 'ここに流れ着く');
    }
    if (p.t === 'night' && p.need[0] === me) return mk(stormCells(v, me), 'wash', '流される');
    if (p.t === 'dusk' && p.step === 'work' && p.need.includes(me)) return mk(plantCells(v, this.self.at), 'aim', '使う');
    const t = this.mine();
    if (!t || t.sub) return [];
    if (m.m === 'float') return seaBeside(v, this.self.at).map((cell) => ({ cell, kind: 'sea', name: '浮かべる', on: m.cells.includes(cell) }));
    if (m.m === 'harpoon') return mk(harpoonCells(v, me), 'aim', '取る');
    if (m.m === 'aim') {
      if (m.how === 'lay') return mk(seaBeside(v, this.self.at), 'sea', '置く');
      if (m.how === 'scrap') return seaBeside(v, this.self.at).map((cell) => ({ cell, kind: 'sea', name: '浮かべる', on: m.cells.includes(cell) }));
      const k = KIND_OF[m.id]!;
      if (k === 'X') return mk(cannonCells(v, this.self.at), 'aim', '撃つ');
      if (k === 'B') return mk(boatCells(v, this.self.at), 'go', '渡る');
      if (k === 'H') return mk(hookCells(v, this.self.at), 'aim', '引き寄せる');
      if (k === 'A') return snareSeats(v, me).map((i) => ({ cell: v.seats[i]!.at, kind: 'aim', name: `${this.name(i)}に投げる`, who: i }));
      return [];
    }
    const grab = new Set(t.step < 2 ? takeable(v, this.self.at) : []);
    if (m.m === 'take') return mk(grab, 'take', '取る');
    if (m.m !== 'idle') return [];
    const out: Mark[] = [];
    const go = t.step === 0 || (t.step === 1 && !t.dealt.length) ? this.reach(t) : new Set<number>();
    for (const c of go) out.push({ cell: c, kind: grab.has(c) ? 'both' : 'go', name: grab.has(c) ? '歩くか取る' : '歩く' });
    for (const c of grab) if (!go.has(c)) out.push({ cell: c, kind: 'take', name: '取る' });
    return out;
  }
  private reach(t: Turn): Set<number> {
    if (t.net) return new Set();
    const w = walkable(this.view, this.host.me);
    return new Set([...w.keys()].filter((c) => c !== this.self.at));
  }

  /** 盤のマスが押された */
  tap(cell: number): void {
    if (!this.view) return;
    const m = this.mode;
    const hit = this.targets().find((x) => x.cell === cell);
    const v = this.view;
    if (!hit) {
      if (m.m === 'idle' || m.m === 'take') this.inspect(cell);
      else snd('no');
      return;
    }
    snd('tap');
    if (m.m === 'float' || (m.m === 'aim' && m.how === 'scrap')) {
      const had = m.cells.includes(cell);
      const max = Math.min(2, supply(v));
      m.cells = had ? m.cells.filter((c) => c !== cell) : [...m.cells, cell].slice(-max);
      this.bump();
      return;
    }
    const p = v.phase;
    const pop = (title: string, label: string, cmd: Cmd, o: { lines?: string[]; warn?: string; icon?: string; tone?: Choice['tone'] } = {}): void => {
      this.pop = { cell, title, lines: o.lines ?? [], ...(o.warn ? { warn: o.warn } : {}), choices: [{ label, run: () => void this.act(cmd), tone: o.tone ?? 'shu', ...(o.icon ? { icon: o.icon } : {}) }] };
      this.bump();
    };
    if (p.t === 'dawn') {
      if (p.ask === 'peek') void this.act({ c: 'peek', at: cell });
      else void this.act({ c: 'drift', at: cell });
      return;
    }
    if (p.t === 'night') {
      const w = this.warn(cell);
      pop(this.what(cell), 'これを流す', { c: 'storm', at: cell }, { icon: 'storm', ...(w ? { warn: w } : {}) });
      return;
    }
    if (p.t === 'dusk') {
      void this.act({ c: 'work', at: cell });
      return;
    }
    if (m.m === 'harpoon') {
      const w = this.warn(cell);
      pop(this.what(cell), '銛で取る', { c: 'harpoon', at: cell }, { icon: 'take', ...(w ? { warn: w } : {}) });
      return;
    }
    if (m.m === 'aim') {
      const k = KIND_OF[m.id]!;
      if (m.how === 'lay') { pop(`${KIND[k].name}を床にする`, 'ここに置く', { c: 'lay', card: m.id, at: cell }, { icon: 'float' }); return; }
      if (k === 'A') {
        const who = v.seats.findIndex((q, i) => i !== this.host.me && q.at === cell && snareSeats(v, this.host.me).includes(i));
        pop(this.name(who), '網を投げる', { c: 'use', card: m.id, who }, { icon: 'net' });
        return;
      }
      const w = k === 'X' ? this.warn(cell) : undefined;
      pop(this.what(cell), KIND[k].do ?? '使う', { c: 'use', card: m.id, at: cell }, { icon: k === 'B' ? 'foot' : k === 'X' ? 'storm' : 'take', ...(w ? { warn: w } : {}) });
      return;
    }
    const can = hit.kind;
    if (can === 'go') { void this.act({ c: 'walk', to: cell }); return; }
    const w = this.warn(cell);
    this.pop = {
      cell, title: this.what(cell), lines: this.inside(cell) ? this.about(cell) : [], ...(w ? { warn: w } : {}),
      choices: [
        ...(can === 'both' ? [{ label: '歩く', icon: 'foot', tone: 'kami' as const, run: () => void this.act({ c: 'walk', to: cell }) }] : []),
        { label: '取る', icon: 'take', tone: 'shu', run: () => void this.act({ c: 'take', at: cell }) },
      ],
    };
    this.bump();
  }
  /** その札の値打ちをひとことで */
  gist(k: Kind): string {
    if (k === 'G') return '3点。';
    return `${k === this.self?.wish ? '頼まれ物。3点。' : ''}${KIND[k].use}`;
  }
  what(cell: number): string {
    const f = this.view.floors[cell];
    if (!f) return '海';
    if (f.t === 'S') return 'SOS';
    if (f.t === 'P') return '港';
    return f.n >= 0 ? KIND[KIND_OF[f.n]!].name : '伏せた箱';
  }
  /** 床や箱の中身。知らなければ null。表面には描かないので、押したときと、取るときに見せる */
  inside(cell: number): Kind | null {
    const f = this.view.floors[cell];
    return f?.t === 'C' && f.n >= 0 ? KIND_OF[f.n]! : null;
  }
  /** 中身についての説明 */
  private about(cell: number): string[] {
    const f = this.view.floors[cell]!;
    const k = this.inside(cell);
    return k ? [this.gist(k), ...(f.up ? [] : ['中身を知っているのは、あなただけです。'])] : ['中身は、取るまで分かりません。'];
  }
  /** 押しても何もできないマスは、何なのかを教える */
  private inspect(cell: number): void {
    const f = this.view.floors[cell];
    const t = this.mine();
    if (!f) {
      if (t && !t.sub && t.step < 2 && canFloat(this.view) && seaBeside(this.view, this.self.at).includes(cell)) {
        snd('tap');
        this.pop = { cell, title: '海', lines: [], choices: [{ label: '箱を浮かべる', icon: 'float', tone: 'shu', run: () => this.set({ m: 'float', cells: [cell] }) }] };
      } else this.pop = null;
      this.bump();
      return;
    }
    snd('tap');
    const who = this.view.seats.flatMap((p, i) => (p.at === cell ? [i] : []));
    const lines = f.t === 'S' ? ['帰りの船が着く床。はずせません。'] : f.t === 'P' ? ['はずせない床。朝、この島に人がいれば、箱が流れ着きます。'] : this.about(cell);
    if (who.length) lines.push(`${who.map((i) => this.name(i)).join('と')}が乗っています。`);
    this.pop = { cell, title: this.what(cell), lines, choices: [] };
    this.bump();
  }
  /** 床がなくなると困ることを、先に知らせる */
  warn(cell: number): string | undefined {
    const v = this.view;
    const me = this.self.at;
    const f = { ...v.floors };
    if (!island(f, me).has(cell)) return undefined;
    const home = linked(f, me, SOS);
    delete f[cell];
    if (home && !linked(f, me, SOS)) return 'SOSへの道が切れます';
    const sides = around(cell).filter((c) => f[c]);
    if (sides.length > 1 && sides.some((c) => !linked(f, sides[0]!, c))) return '島が分かれます';
    return undefined;
  }

  // -------------------------------------------------------------- できること

  /** ボタンを押せない理由。押せるなら null */
  why(what: 'take' | 'float' | 'gather' | 'card' | 'deal' | 'tool'): string | null {
    const L = this.host.lock;
    if (L && !L.acts.has(what)) return L.no;
    const t = this.mine();
    if (!t) return '自分の番ではありません';
    if (t.sub) return '先に返事を待ちます';
    const v = this.view;
    if (what === 'card') return t.step > 2 ? 'この番の手札は使いました' : null;
    if (what === 'deal') {
      if (dealSeats(v, this.host.me).some((i) => !weary(t, i))) return null;
      const near = v.seats.flatMap((_, i) => (i !== this.host.me && sameIsle(v, this.host.me, i) ? [i] : []));
      if (!near.length) return '同じ島に、だれもいません';
      return near.every((i) => weary(t, i)) ? 'この番は、もう話を聞いてもらえません' : t.step > 2 ? 'この番の取引は、もう済みました' : '次に何かしたあとで、また取引できます';
    }
    if (what === 'tool') {
      const p = this.self;
      if (!p.tool) return '道具はありません';
      if (p.toolUsed) return '道具はもう使いました';
      if (t.step > 2) return 'この番の手札か道具は使いました';
      if (!toolAlive(v, t.half)) return '道具を使える時期は過ぎました';
      if (p.tool === 'crane') return craneSeats(v, this.host.me).some((i) => !weary(t, i)) ? null : craneSeats(v, this.host.me).length ? 'この番は、もう話を聞いてもらえません' : '同じ島に、組む相手がいません';
      if (p.tool === 'dive') return canDive(v, this.host.me) ? null : '島に自分ひとりのときだけ潜れます';
      return harpoonCells(v, this.host.me).length ? null : 'ほかの人がいる島に、銛が届きません';
    }
    if (t.step > 1) return t.step > 2 ? '手札や道具のあとに、行動はできません' : 'この番の行動は終わりました';
    if (what === 'take') return takeable(v, this.self.at).length ? null : 'となりに、取れる箱がありません';
    if (what === 'float') return !canFloat(v) ? (supply(v) ? '最終日は海が荒れて、浮かべられません' : '箱の山がありません') : seaBeside(v, this.self.at).length ? null : 'となりに海がありません';
    return null;
  }
  /** 札の使い道が、いまあるか */
  useWhy(id: number): string | null {
    const k = KIND_OF[id]!;
    const v = this.view;
    const at = this.self.at;
    const L = this.host.lock;
    if (L && !L.acts.has('use')) return L.no;
    const off = this.why('card');
    if (off) return off;
    if (!canUse(k)) return isPlant(k) ? '床に置いて使います' : '使い道はありません';
    if (k === 'W') return this.self.water < 3 ? null : '水はもういっぱいです';
    if (k === 'F') return this.self.food < 3 ? null : '食料はもういっぱいです';
    if (k === 'X') return cannonCells(v, at).length ? null : '届く床がありません';
    if (k === 'B') return boatCells(v, at).length ? null : '届く床がありません';
    if (k === 'H') return hookCells(v, at).length ? null : '海を1マスはさんだ先に、箱がありません';
    if (k === 'A') return snareSeats(v, this.host.me).length ? null : '3マス以内に、網を投げられる人がいません';
    const t = this.mine();
    const far = radioSeats(v, this.host.me);
    if (!far.length) return '離れた島に、だれもいません';
    return t && far.some((i) => !weary(t, i)) ? null : 'この番は、もう話を聞いてもらえません';
  }
  layWhy(): string | null {
    return this.why('card') ?? (seaBeside(this.view, this.self.at).length ? null : 'となりに海がありません');
  }
  scrapWhy(): string | null {
    if (this.host.lock) return this.host.lock.no;
    return this.layWhy() ?? (canFloat(this.view) ? null : supply(this.view) ? '最終日は海が荒れて、浮かべられません' : '箱の山がありません');
  }
  /** 手番でないとき、話を持ちかけられる相手。いなければ null */
  private partner(v: State): number | null {
    const p = v.phase;
    const me = this.host.me;
    if (this.host.lock || me < 0 || p.t !== 'turn' || p.seat === me) return null;
    return sameIsle(v, me, p.seat) && !p.dealt.includes(me) ? p.seat : null;
  }
  pitchTo(): number | null {
    const p = this.view?.phase;
    return p?.t === 'turn' && !p.sub && !this.flight ? this.partner(this.view) : null;
  }
  loose(cell: number): boolean {
    return loose(this.view, cell);
  }
  home(): boolean {
    return linkedToSos(this.view, this.host.me);
  }
  /** このまま夕食を迎えると、疲れて船に乗れないか */
  worn(): boolean {
    return supper(this.view, this.host.me) > 1;
  }
}
