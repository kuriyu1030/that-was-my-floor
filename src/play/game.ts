// 対局の進行。届いた出来事を順に見せ、いま何ができるかを画面に伝える。
import { ambience, music, snd } from '../audio/sound.ts';
import { FOLK } from '../cpu/folk.ts';
import type { Folk } from '../cpu/folk.ts';
import { KIND_OF, canUse, isPlant } from '../rules/cards.ts';
import type { Kind } from '../rules/cards.ts';
import {
  boatCells, boxesOn, canDive, canFloat, canLay, cannonCells, craneSeats, dealSeats, driftCells, harpoonCells, hookCells,
  linkedToSos, loose, plantCells, radioSeats, sameIsle, seaBeside, snareSeats, stormCells, supper, supply, takeable, toolAlive, waiting, walkable,
} from '../rules/can.ts';
import { weary } from '../rules/flow.ts';
import type { Cmd, Ev } from '../rules/flow.ts';
import { SOS, around, island, linked } from '../rules/grid.ts';
import type { State, Terms, Turn } from '../rules/state.ts';
import type { Stage } from '../scene/stage.ts';
import type { Host, Push } from './host.ts';
import { AFTER, EACH, LEAD, OTHERS, PACE, bundles, read } from './pace.ts';
import { Past, skies, whenOf } from './past.ts';
import { show } from './show.ts';
import { blank, count } from './tally.ts';
import type { Stat } from './tally.ts';
import { KIND, SAY, gist, tell } from './words.ts';
import type { Cast, Sky } from './words.ts';

export type Mode =
  | { m: 'idle' }
  | { m: 'take' }
  | { m: 'gather'; what: 'water' | 'food' }
  | { m: 'float'; cells: number[] }
  | { m: 'card'; id: number }
  | { m: 'aim'; id: number; how: 'use' | 'lay' | 'scrap'; cells: number[] }
  | { m: 'tool' }
  | { m: 'harpoon' }
  | { m: 'deal'; who: number; radio: number; how: 'open' | 'pitch' | 'reply'; from?: Terms };

/** 自分の番の段階。1=歩く 2=行動 3=手札か道具 4=あとは終えるだけ */
export type Leg = 1 | 2 | 3 | 4;
/** who は、床ではなく人をねらうとき */
export interface Mark { cell: number; kind: 'go' | 'take' | 'sea' | 'aim' | 'wash'; name: string; on?: boolean; who?: number }
export interface Choice { label: string; icon?: string; run: () => void; tone?: 'shu' | 'yama' | 'kami' | 'ai'; note?: string }
export interface Pop { cell: number; title: string; lines: string[]; warn?: string; choices: Choice[] }
export type Banner =
  | { t: 'day'; day: number }
  | ({ t: 'sky' } & Sky)
  | { t: 'dusk' }
  | { t: 'die'; n: number; seats: number[] };

/** pace は、見せる速さ（0=ゆっくり、1=ふつう、2=はやい）。autoEnd は、することがなくなった番を自動で終えるか */
export interface Options { pace: 0 | 1 | 2; autoEnd: boolean }
/** 通し確認のときだけ速める */
export const SPEED = import.meta.env.DEV ? Number(new URLSearchParams(location.search).get('fast') ?? 1) : 1;

/** 盤のまん中に札を出す出来事 */
const SCENE: ReadonlySet<Ev['e']> = new Set(['day', 'sky', 'dusk', 'die', 'over']);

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
  /** 開いている紙。その間、CPUには待ってもらう */
  private papers = new Set<string>();
  pop: Pop | null = null;
  /** 読み返すために綴じた、これまでの出来事 */
  past!: Past;
  /** 今日めくった天気の札。次の朝まで、左に出しておく */
  skies: Sky[] = [];
  /** 文で伝えた出来事の数と、その最後の文 */
  said = 0;
  last = '';
  bubbles = new Map<number, { text: string; loud: boolean; key: number }>();
  ban: Banner | null = null;
  toast: { text: string; icon?: string; key: number } | null = null;
  /** 盤の下の実況。ほかの人が何をしたか */
  cast: (Cast & { key: number }) | null = null;
  /** これから動く所。先に枠で示して、目を向けてもらう */
  focus: { cells: number[]; kind: Mark['kind']; key: number } | null = null;
  /** まん中に札の出る出来事を見せている。その間は、下の実況を引っこめる */
  scene = false;
  /** 迎えの船の場面。手元も帯もしまって、画面いっぱいに見せる */
  finale = false;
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
  /** いま出している文を、読み終わるころ */
  private ripe = 0;
  private lull = 0;
  private wasFloors: State['floors'] = {};
  private dead = false;
  /** 押して進めた段階。まだ手は打っていないので、戻れる */
  private gate: { at: string; leg: number } | null = null;
  /** 見せている間は、段階の札が先に動かないように、直前の段階を覚えておく */
  private was: { turn: string; leg: Leg } = { turn: '', leg: 1 };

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
    clearTimeout(this.lull);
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
    const was = this.waits();
    this.doing = m;
    if (was !== this.waits()) this.host.hold?.(!was);
  }
  /** 紙を開いた、閉じた。相手がCPUだけなら、読んでいる間は先へ進めない */
  paper(what: string, on: boolean): void {
    const was = this.waits();
    if (on) this.papers.add(what);
    else this.papers.delete(what);
    if (was !== this.waits()) this.host.hold?.(!was);
  }
  /** CPUに待ってもらうか。番の人へ話を組み立てている間は、その人がCPUなら通信でも待ってもらう */
  private waits(): boolean {
    return this.pitching() || (!!this.host.alone && this.papers.size > 0);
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
      stage.tw.rush = document.hidden || this.queue.length > 9 || !this.view;
      stage.tw.rate = SPEED * PACE[this.opts.pace] * (this.queue.length > 4 ? 2 : this.queue.length > 1 ? 1.3 : 1);
      if (!this.view) {
        this.view = this.disp = structuredClone(p.view);
        stage.sync(p.view, this.host.players.map((x) => x.who));
        // 始まりは、箱を伏せた状態に戻してから見せる
        stage.frame(true);
        stage.tw.rush = document.hidden || p.evs.length === 0;
        this.ready = true;
        this.past = new Past(p.view.day, whenOf(p.view));
      }
      if (p.whole) {
        if (p.past) {
          this.past = new Past(p.view.day, whenOf(p.view));
          for (const same of bundles(p.past)) this.bind(same);
          this.skies = skies(p.past);
        }
        if (p.tally) this.stats = p.tally;
        else this.partial = true;
      }
      this.tidy(p.view);
      this.bump();
      // 食事などは、みんな同時に
      for (const same of bundles(p.evs)) {
        await this.play(same);
        if (this.dead) return;
        if (document.hidden) stage.tw.rush = true;
      }
      // 最後の文も、読み終わってから手を渡す
      if (!this.queue.length) await stage.tw.until(this.ripe);
      if (this.dead) return;
      this.view = p.view;
      this.disp = structuredClone(p.view);
      this.seen = p.n;
      stage.sync(p.view, this.host.players.map((x) => x.who));
      stage.frame();
      if (p.view.phase.t === 'over') this.over = true;
      this.tune();
      stage.tw.rush = false;
    }
    this.playing = this.scene = false;
    if (this.flight === 2) this.flight = 0;
    this.hour();
    this.room();
    this.bump();
    if (this.dead) return;
    this.host.idle();
    this.auto();
    // 相手が人で、考え込んでいるときは、実況を「だれの番か」に戻す
    clearTimeout(this.lull);
    this.lull = window.setTimeout(() => { if (!this.playing) { this.cast = null; this.bump(); } }, 4200);
  }
  /** 1つの出来事を見せる。文を出し、場所を示してから動かし、読み終わるまで待つ */
  private async play(same: Ev[]): Promise<void> {
    const { tw } = this.stage;
    const e = same[0]!;
    const mine = this.own('seat' in e && same.length === 1 ? e.seat : -1);
    const cast = this.brief ? null : gist(same, (i) => this.name(i), this.disp.n);
    // 午前の終わりの人が、続けて午後の初めに動くので、折り返したことを知らせる
    const was = this.disp.phase;
    if (cast && e.e === 'turn' && e.half && was.t === 'turn' && !was.half) cast.text = `午後になった。${cast.text}`;
    // 前の文を読み終わるまで待つ。文の出ない出来事は、読んでいる間に見せてしまう
    if (cast || SCENE.has(e.e)) await tw.until(this.ripe);
    tw.haste = 1;
    if (this.dead) return;
    for (const x of same) this.write(x);
    this.bind(same);
    this.tune();
    const from = tw.clock;
    this.scene = SCENE.has(e.e);
    if (cast || this.scene) this.cast = cast && { ...cast, key: ++this.key };
    // 島が分かれた、つながったは、その元になった手の文に書き足す
    const isle = this.told() ? this.isle(e) : null;
    if (isle) {
      const text = `${isle}。`;
      this.cast = this.cast ? { ...this.cast, text: this.cast.text + text } : { seats: [], text, key: ++this.key };
      this.ripe = Math.max(this.ripe, from) + text.length * EACH;
    }
    tw.pace = mine ? 1 : OTHERS;
    if (!mine) {
      const cells = this.spot(e);
      if (cells.length && !tw.rush) this.focus = { cells, kind: e.e === 'storm' ? 'wash' : e.e === 'float' || e.e === 'drift' || e.e === 'lay' ? 'sea' : e.e === 'peek' || e.e === 'work' ? 'aim' : e.e === 'use' && e.kind === 'B' ? 'go' : 'take', key: ++this.key };
      this.bump();
      if (cast) await tw.until(from + (LEAD[e.e] ?? 0));
      if (this.dead) return;
    }
    await Promise.all(same.map(async (x, n) => {
      await tw.wait(n * 110);
      await show(this, x);
    }));
    tw.pace = 1;
    if (this.focus) { this.focus = null; this.bump(); }
    // 自分が選んでいる最中に届いた話などは、読み終わりを待たない
    if (cast) this.ripe = mine || (this.held && !this.told()) ? tw.clock : e.e === 'turn' ? from + (cast.text.length > 8 ? 1500 : 900) : Math.max(from + read(cast.text), tw.clock + AFTER);
  }
  /** 席を外している間、CPUが自分の代わりに進めている */
  private get covered(): boolean {
    return this.host.players[this.host.me]?.on === false;
  }
  /** 自分で動かした手か。何をしたか分かっているので、待たせずに見せる */
  own(seat: number): boolean {
    return this.brief || (seat === this.host.me && !this.covered);
  }
  /** いまの出来事を、手元のふちの実況で伝えているか。自分の番と練習では、伝える所がほかの物でふさがっている */
  told(): boolean {
    const p = this.disp.phase;
    return !this.brief && !this.host.lock && (this.covered || !(this.asked() || (p.t === 'turn' && p.seat === this.host.me)));
  }
  /** 自分のいる島が分かれた、つながった */
  isle(e: Ev): string | null {
    const me = this.host.me;
    const at = this.disp.seats[me]?.at;
    if (at === undefined) return null;
    if (e.e === 'split') return e.parts.some((x) => x.length) && this.before(e.at).has(at) ? '島が分かれた' : null;
    return e.e === 'join' && e.seats.includes(me) && e.seats.length > 1 ? '島がつながった' : null;
  }
  /** その出来事が起きるマス */
  private spot(e: Ev): number[] {
    if (e.e === 'float') return e.at;
    if (e.e === 'use' && e.who !== undefined) return [this.disp.seats[e.who]!.at];
    return 'at' in e && typeof e.at === 'number' && e.e !== 'split' && e.e !== 'join' ? [e.at] : [];
  }
  /** 待たずに次へ。盤の海や、実況の札を押したとき */
  hurry(): void {
    if (!this.playing) { this.host.hurry?.(); return; }
    this.stage.tw.haste = 7;
    this.ripe = 0;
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
  /** 設定で選んでいれば、することのなくなった番を終える。ふだんは、自分で押すまで終わらない */
  private auto(): void {
    const t = this.mine();
    if (!this.opts.autoEnd || this.host.lock || !t || t.sub || t.pitches.length || this.leg() < 4 || !this.why('deal')) return;
    const at = this.view;
    void this.stage.tw.wait(1000).then(() => {
      if (this.view === at && !this.busy && this.mode.m === 'idle' && this.leg() === 4) void this.act({ c: 'end' });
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
    const text = tell(ev, (i) => this.name(i), this.disp.n);
    if (text) { this.said++; this.last = text; }
  }
  private bind(same: Ev[]): void {
    if (!this.brief) this.past.add(same, (i) => this.name(i), this.host.players.length);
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
    this.hush(seat, list[(this.said + seat) % list.length]!);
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
      const x = (this.said * 7 + seat * 3 + by) % 10;
      if (!near && x > 2) return;
      window.setTimeout(() => this.chat(seat, 'robbed'), 500);
      // 取った側の返しは、取られた側のせりふを引っこめてから
      if (x % 5 < 2) window.setTimeout(() => { this.bubbles.delete(seat); this.chat(by, 'took'); }, 2300);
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
  /** 実況の札に、文を出す。急がせるのは、文が替わるまで */
  caption(text: string, seats: number[] = []): void {
    if (this.brief) return;
    this.stage.tw.haste = 1;
    this.cast = { text, seats, key: ++this.key };
    this.bump();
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
    if (cmd.c === 'walk') this.gate = null;
    // 条件を組んだ紙は、通ってからたたむ。断られたら、続きから直せる
    if (this.mode.m !== 'deal') this.mode = { m: 'idle' };
    this.stage.extra = [];
    this.flight = 1;
    // ほかの人の知らせを見せている途中なら、切り上げる
    if (this.playing) this.hurry();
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
  /** いま選ぶ段階。前の段階を済ませるか、飛ばすかしないと、次は選べない */
  leg(): Leg {
    const p = this.view.phase;
    if (p.t !== 'turn') return 4;
    const turn = [this.view.day, p.half, p.i].join();
    const t = this.mine();
    if (!t || t.sub) return this.was.turn === turn ? this.was.leg : 1;
    const L = this.host.lock;
    const open = (n: number): boolean => (n === 1 ? t.step < 2 && walkable(this.view, this.host.me).size > 0 : n === 2 ? t.step < 2 : t.step < 3 && this.playable());
    let leg = this.gate?.at === turn + t.step ? this.gate.leg : t.step > 1 ? 3 : (L?.acts.size ? L.acts.has('walk') : !t.step) ? 1 : 2;
    while (leg < 4 && !open(leg)) leg++;
    this.was = { turn, leg: leg as Leg };
    return this.was.leg;
  }
  /** 手札か道具の中に、いま使える物があるか */
  private playable(): boolean {
    const { hand } = this.self;
    return this.why('tool') === null || (this.host.lock ? hand.length > 0 : hand.some((id) => this.can(id)));
  }
  /** その札に、いまできることがあるか */
  can(id: number): boolean {
    return !this.useWhy(id) || !this.layWhy(id) || !this.scrapWhy();
  }
  /** 歩かない、行動しない。画面の上だけのことなので、次の手を打つまでは戻れる */
  pass(): void {
    const leg = this.leg();
    if (this.mine() && leg < 3) this.jump(leg + 1);
  }
  canBack(to: 1 | 2): boolean {
    const t = this.mine();
    return !!t && !this.host.lock && t.step < 2 && this.leg() > to && (to > 1 || walkable(this.view, this.host.me).size > 0);
  }
  back(to: 1 | 2): void {
    if (this.canBack(to)) this.jump(to);
  }
  private jump(leg: number): void {
    this.gate = { at: this.was.turn + this.mine()!.step, leg };
    this.set({ m: 'idle' });
  }
  set(m: Mode): void {
    const L = this.host.lock;
    if (L && m.m === 'card' && !L.acts.has('card')) { this.note(L.no); return; }
    this.mode = m;
    this.pop = null;
    // 選べるマスが1つなら、押したことにして確かめに進む
    if (m.m === 'take' || (m.m === 'aim' && m.how !== 'scrap')) {
      const t = this.targets();
      if (t.length === 1) this.tap(t[0]!.cell);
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
    return L ? this.options().filter((m) => L.cells.has(m.cell) && (m.kind !== 'go' || L.acts.has('walk')) && (m.kind !== 'take' || L.acts.has('take'))) : this.options();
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
    const leg = m.m === 'idle' || m.m === 'take' ? this.leg() : 0;
    if (leg === 1) return mk([...walkable(v, me).keys()].filter((c) => c !== this.self.at), 'go', '歩く');
    return leg === 2 ? mk(takeable(v, this.self.at), 'take', '取る') : [];
  }

  /** 盤のマスが押された */
  tap(cell: number): void {
    if (!this.view) return;
    const m = this.mode;
    const hit = this.targets().find((x) => x.cell === cell);
    const v = this.view;
    // ほかの人が動いている間に海を押したら、待たずに次へ。まん中に札が出ている間は、どこを押しても
    if (!hit && !this.asked() && (this.ban || this.finale || !this.disp.floors[cell])) { this.hurry(); return; }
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
    if (hit.kind === 'go') { void this.act({ c: 'walk', to: cell }); return; }
    const w = this.warn(cell);
    pop(this.what(cell), '取る', { c: 'take', at: cell }, { icon: 'take', lines: this.inside(cell) ? this.about(cell) : [], ...(w ? { warn: w } : {}) });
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
    const leg = t && !t.sub && !this.host.lock ? this.leg() : 0;
    if (!f) {
      this.pop = null;
      if (leg && leg < 3 && canFloat(this.view) && seaBeside(this.view, this.self.at).includes(cell)) {
        snd('tap');
        this.pop = leg === 1 ? { cell, title: '海', lines: ['箱を浮かべるのは、次の「行動」で。'], choices: [] }
          : { cell, title: '海', lines: [], choices: [{ label: '箱を浮かべる', icon: 'float', tone: 'shu', run: () => this.set({ m: 'float', cells: [cell] }) }] };
      }
      this.bump();
      return;
    }
    snd('tap');
    const who = this.view.seats.flatMap((p, i) => (p.at === cell ? [i] : []));
    const lines = f.t === 'S' ? ['帰りの船が着く床。はずせません。'] : f.t === 'P' ? ['はずせない床。朝、この島に人がいれば、箱が流れ着きます。'] : this.about(cell);
    if (who.length) lines.push(`${who.map((i) => this.name(i)).join('と')}が乗っています。`);
    this.pop = { cell, title: this.what(cell), lines, choices: leg === 1 && cell === this.self.at ? [{ label: '歩かない', icon: 'next', run: () => this.pass() }] : [] };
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
    if (what === 'float') return !canFloat(v) ? (supply(v) ? '最後の日は海が荒れて、浮かべられません。手札をばらせば、橋にできます' : '箱の山がありません') : seaBeside(v, this.self.at).length ? null : 'となりに海がありません';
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
    if (!canUse(k)) return isPlant(k) ? '床として置いて使います' : '使い道はありません';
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
  /** 床として置けるのは、施設の札だけ */
  layable(id: number): boolean {
    return canLay(this.view, KIND_OF[id]!);
  }
  layWhy(id: number): string | null {
    const L = this.host.lock;
    if (L && !L.acts.has('lay')) return L.no;
    return this.why('card') ?? (!this.layable(id) ? '床として置けるのは、施設の札だけです' : this.shore());
  }
  scrapWhy(): string | null {
    const L = this.host.lock;
    if (L && !L.acts.has('scrap')) return L.no;
    return this.why('card') ?? this.shore() ?? (supply(this.view) ? null : '箱の山がありません');
  }
  private shore(): string | null {
    return seaBeside(this.view, this.self.at).length ? null : 'となりに海がありません';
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
