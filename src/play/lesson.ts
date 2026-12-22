// 触って覚える、短い一局。ルールの本体はそのまま使い、台本どおりに進める。
import { FOLK } from '../cpu/folk.ts';
import { linkedToSos } from '../rules/can.ts';
import { KIND_OF } from '../rules/cards.ts';
import type { Kind } from '../rules/cards.ts';
import { apply } from '../rules/flow.ts';
import type { Cmd, Ev } from '../rules/flow.ts';
import { SOS, at } from '../rules/grid.ts';
import type { Floors } from '../rules/grid.ts';
import { SIX } from '../rules/house.ts';
import { look, lookEv } from '../rules/look.ts';
import { create } from '../rules/state.ts';
import type { State } from '../rules/state.ts';
import type { Game } from './game.ts';
import type { Host, Player, Push } from './host.ts';

/** いまの場面で、何を見せて、何を押せるか */
export interface Lock {
  n: number;
  of: number;
  head: string;
  text: string;
  acts: ReadonlySet<string>;
  cells: ReadonlySet<number>;
  /** ちがうものを押したとき */
  no: string;
  /** 場面の切れ目に、画面いっぱいに出す文 */
  cut: string;
}
type Step =
  | { t: 'you'; head: string; text: string; acts: string[]; cells?: number[]; no?: string; ok: (c: Cmd, s: State) => string | null }
  | { t: 'say'; head: string; text: string }
  | { t: 'they'; before?: (s: State) => void; cmd: (s: State) => Cmd }
  | { t: 'cut'; text: string; set: (s: State) => void };

const N = at(0, -2);
const GAP = at(0, -1);
const GOLD = at(1, -2);
/** その種類の、n枚目の札の番号 */
const card = (k: Kind, n = 0): number => KIND_OF.indexOf(k) + n;
const box = (k: Kind, n = 0, up = false): Floors[number] => ({ t: 'C', n: card(k, n), up, seen: 0 });
const port = (n: number): Floors[number] => ({ t: 'P', n, up: true, seen: 0 });
const sos: Floors[number] = { t: 'S', n: -1, up: true, seen: 0 };

function script(mate: string): Step[] {
  return [
    {
      t: 'you', head: '歩く', acts: ['walk'], cells: [N],
      text: '気がつくと、海の上。足の下は、ぜんぶ積み荷の木箱です。光っている床を押すと、そこまで歩きます。1回の番に2マスまで。',
      ok: (c) => (c.c === 'walk' ? null : 'まず、光っている床へ歩いてみてください'),
    },
    {
      t: 'you', head: '取る', acts: ['take'], cells: [GOLD],
      text: '床は、取れます。となりの光っている箱を押して「取る」。床が1枚減って、手札が1枚増えます。',
      ok: (c) => (c.c === 'take' ? null : 'となりの箱を取ってみてください'),
    },
    {
      t: 'you', head: '手札', acts: ['end'],
      text: '中身は金塊でした。持って帰れば3点。行動のあとは、手札を1枚だけ使えます。金塊はとっておいて、「使わずに終える」を押してください。',
      ok: (c) => (c.c === 'end' ? null : '下の「使わずに終える」を押してください'),
    },
    {
      t: 'they',
      before: (s) => { s.seats[0]!.wish = 'B'; },
      cmd: () => ({ c: 'deal', who: 0, terms: { give: { cards: [{ id: card('B'), up: true }], water: 0, food: 0 }, want: { cards: [], water: 1, food: 0 } } }),
    },
    {
      t: 'you', head: '取引', acts: ['agree'],
      text: `${mate}が、話を持ってきました。渡し舟は、あなたの「頼まれ物」。持って帰ると、あなただけ3点になります。水1つなら、悪くありません。`,
      ok: (c) => (c.c === 'agree' ? null : 'ここは「応じる」にしておきましょう'),
    },
    { t: 'they', cmd: () => ({ c: 'walk', to: SOS }) },
    { t: 'they', cmd: () => ({ c: 'take', at: GAP }) },
    { t: 'say', head: '取られる', text: `取引が済んだとたん、${mate}が床を1枚はがしていきました。言いたいことがあれば、どうぞ。` },
    { t: 'they', cmd: () => ({ c: 'end' }) },
    { t: 'they', cmd: () => ({ c: 'gather', what: 'food' }) },
    { t: 'they', cmd: () => ({ c: 'end' }) },
    {
      t: 'you', head: '浮かべる', acts: ['float'], cells: [GAP, GOLD],
      text: '迎えの船は、SOSまで床がつながっている人しか乗せません。「浮かべる」で、海に箱を2つまで足せます。取られた所を、ふさいでください。',
      ok: (c, s) => {
        if (c.c !== 'float') return '「浮かべる」を押して、場所を選んでください';
        return c.at.includes(GAP) || linkedToSos(s, 0) ? null : 'そこだけだと、SOSに届きません。下のほうも選んでください';
      },
    },
    {
      t: 'you', head: '番の終わり', acts: ['end'],
      text: 'つながりました。水と食料は、毎日の夕方に1つずつ減ります。足りないと疲れて、点が引かれます。「水をくむ」「魚をとる」も行動のひとつです。',
      ok: (c) => (c.c === 'end' ? null : '下の「使わずに終える」を押してください'),
    },
    {
      t: 'you', head: '嵐', acts: ['storm'], cells: [N, GAP, GOLD, at(-1, -2), at(0, 1), at(1, 1)],
      text: '夜は嵐です。サイコロの目で、床を流される人数が決まります。今夜はふたりとも。流す床は、自分で選べます。SOSへの道は残して。',
      ok: (c) => (c.c === 'storm' ? null : '流される床を選んでください'),
    },
    { t: 'cut', text: 'それから、いろいろあって。', set: lastDay },
    {
      t: 'you', head: '最後の日', acts: ['card', 'scrap'], cells: [GAP],
      text: '最後の日は海が荒れて、「浮かべる」はできません。橋は、手札をばらして架けます。点にならない缶詰を押して「箱2つにばらす」。',
      ok: (c) => (c.c !== 'scrap' ? '手札の缶詰を押してください' : KIND_OF[c.card] === 'F' ? null : 'それは3点の札です。缶詰にしておきましょう'),
    },
    {
      t: 'you', head: '帰る', acts: ['end'],
      text: 'SOSまでつながりました。このまま番を終えれば、船に乗れます。',
      ok: (c) => (c.c === 'end' ? null : '下の「番を終える」を押してください'),
    },
  ];
}

function firstDay(): State {
  const s = create({ n: 2, rule: { ...SIX, toolDays: [] }, seed: 'lesson', ports: [0, 1], first: 0 });
  s.day = 1;
  s.first = 0;
  s.dice = [4];
  s.floors = {
    [N]: port(0), [at(0, 2)]: port(1), [SOS]: sos,
    [at(-1, -2)]: box('W', 1), [GOLD]: box('G'), [GAP]: box('F', 1), [at(0, 1)]: box('L', 1), [at(1, 1)]: box('H', 1),
  };
  Object.assign(s.seats[0]!, { at: at(-1, -2), water: 2, food: 2, hand: [], shown: [], wish: null });
  Object.assign(s.seats[1]!, { at: at(0, 2), water: 2, food: 2, hand: [card('B')], shown: [], wish: 'A' });
  s.deck = [card('A'), card('X'), card('H'), card('L'), card('W', 2), card('F', 2), card('N')];
  s.phase = { t: 'turn', half: 0, i: 0, seat: 0, step: 0, from: at(-1, -2), net: false, dealt: [], sub: null, pitches: [], refused: [] };
  return s;
}
function lastDay(s: State): void {
  s.day = s.rule.days;
  s.first = 0;
  s.floors = {
    [N]: port(0), [at(0, 2)]: port(1), [SOS]: sos,
    [GOLD]: box('R', 0, true), [at(-1, 2)]: box('N', 0, true), [at(1, 0)]: box('W', 3), [at(-1, -2)]: box('X', 1),
  };
  Object.assign(s.seats[0]!, { at: N, water: 2, food: 2, tired: 0, hand: [card('G'), card('B'), card('F')], shown: [card('B')], wish: 'B', turns: 11 });
  Object.assign(s.seats[1]!, { at: at(0, 2), water: 1, food: 1, tired: 1, hand: [card('W', 4)], shown: [], booked: 'no', turns: 12 });
  s.phase = { t: 'turn', half: 1, i: 1, seat: 0, step: 2, from: N, net: false, dealt: [], sub: null, pitches: [], refused: [] };
}

const NONE: ReadonlySet<never> = new Set();
export class Lesson implements Host {
  readonly me = 0;
  players: Player[];
  lock: Lock;
  game: Game | null = null;
  /** 間合いの早送り */
  rate = 1;
  onPush: (p: Push) => void = () => {};
  onSay: (seat: number, line: number) => void = () => {};
  onChange: () => void = () => {};
  private s = firstDay();
  private steps: Step[];
  private i = 0;
  private timer = 0;
  private shut = false;

  constructor(name: string, who: number) {
    const mate = who === 1 ? 2 : 1;
    this.players = [{ name, who, cpu: false, on: true }, { name: FOLK[mate]!.name, who: mate, cpu: true, on: true }];
    this.steps = script(FOLK[mate]!.name);
    this.lock = { n: 0, of: this.steps.filter((x) => x.t === 'you' || x.t === 'say').length, head: '', text: '', acts: NONE, cells: NONE, no: '', cut: '' };
  }
  open(): void {
    this.push([]);
  }
  private push(evs: Ev[]): void {
    this.onPush({ evs: evs.map((e) => lookEv(e, 0)), view: look(this.s, 0) });
  }
  private after(ms: number, f: () => void): void {
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => { if (!this.shut) f(); }, ms / this.rate);
  }
  private show(o: Partial<Lock>): void {
    this.lock = { ...this.lock, ...o };
    this.onChange();
  }

  /** 動きが落ち着いたら、台本の次へ */
  idle(): void {
    const x = this.steps[this.i];
    if (!x || this.shut || this.lock.cut) return;
    const n = this.steps.slice(0, this.i + 1).filter((y) => y.t === 'you' || y.t === 'say').length;
    if (x.t === 'you' || x.t === 'say') {
      if (this.lock.n === n) return;
      this.show({ n, head: x.head, text: x.text, acts: new Set(x.t === 'you' ? x.acts : ['say']), cells: new Set(x.t === 'you' ? x.cells : []), no: x.t === 'you' ? x.no ?? 'いまは、上に書いてあることをためしてください' : '' });
      return;
    }
    if (x.t === 'they') {
      this.after(650, () => {
        this.i++;
        x.before?.(this.s);
        this.push(apply(this.s, 1, x.cmd(this.s)));
      });
      return;
    }
    this.show({ cut: x.text, acts: NONE, cells: NONE });
    this.after(1900, () => {
      this.i++;
      x.set(this.s);
      this.push([]);
      this.after(300, () => {
        this.show({ cut: '', head: '', text: '' });
        this.push([{ e: 'day', day: this.s.day, first: 0 }, { e: 'turn', seat: 0, half: 1, net: false }]);
      });
    });
  }
  async send(cmd: Cmd): Promise<void> {
    const x = this.steps[this.i];
    if (x?.t !== 'you') throw new Error('少し待ってください');
    const why = x.ok(cmd, this.s);
    if (why) throw new Error(why);
    const evs = apply(this.s, 0, cmd);
    this.i++;
    this.lock = { ...this.lock, acts: NONE, cells: NONE };
    this.push(evs);
  }
  say(line: number): void {
    this.onSay(0, line);
    if (this.steps[this.i]?.t !== 'say') return;
    this.i++;
    this.lock = { ...this.lock, acts: NONE };
    this.after(1300, () => {
      const says = FOLK[this.players[1]!.who]!.say.took;
      this.game?.hush(1, says[says.length - 1]!, false, 2600);
      this.after(1700, () => this.idle());
    });
  }
  close(): void {
    this.shut = true;
    clearTimeout(this.timer);
  }
}
