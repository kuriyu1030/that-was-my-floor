// 画面に出す言葉。短く、ですます。
import type { Kind, Tool, Weather } from '../rules/cards.ts';
import type { Ev, Shown } from '../rules/flow.ts';
import type { Rule } from '../rules/state.ts';

export const KIND: Record<Kind, { name: string; use: string; do?: string }> = {
  W: { name: '水筒', use: '水が2つ増えます。', do: '飲む' },
  F: { name: '缶詰', use: '食料が2つ増えます。', do: '開ける' },
  R: { name: '雨水タンク', use: '海に置けば床になります。夕方、上かとなりにいる人の水が1つ増えます。' },
  N: { name: '漁網', use: '海に置けば床になります。夕方、上かとなりにいる人の食料が1つ増えます。' },
  T: { name: '引き揚げ機', use: '海に置けば床になります。偶数日の夕方、上かとなりにいる人が札を1枚もらえます。' },
  G: { name: '金塊', use: '持って帰れば3点。ばらして箱にもできますが、もったいない。' },
  X: { name: '小型砲', use: '4マス以内の、だれも乗っていない床を1枚壊します。', do: '撃つ' },
  A: { name: '投げ網', use: '3マス以内の人に投げます。その人は次の番、歩けません。', do: '投げる' },
  B: { name: '渡し舟', use: '3マス以内の床へ、海をこえて渡ります。', do: '渡る' },
  H: { name: '引き鉤', use: 'まっすぐ、海を1マスはさんだ先の箱を手元に引き寄せます。', do: '引く' },
  L: { name: '無線機', use: '離れた島にいる人と、1度だけ取引できます。', do: 'つなぐ' },
};
export const TOOL: Record<Tool, { name: string; use: string; when: string }> = {
  crane: { name: '二人用クレーン', use: '荷を3つ引き揚げて、自分、相手の順に1つずつ取ります。', when: '同じ島にだれかがいるとき' },
  dive: { name: '潜水服', use: '海の底で荷を2つ見て、1つだけ持ち帰ります。', when: '島に自分ひとりのとき' },
  harpoon: { name: '回収銛', use: '3マス以内の床を1枚、離れたまま取ります。', when: 'ほかの人がいる島の床に届くとき' },
};
export const SKY_NAME: Record<Weather, { name: string; use: string }> = {
  rain: { name: '天の恵み', use: '島のみんなの水が1つ増えます。' },
  shoal: { name: '魚群', use: '島のみんなの食料が1つ増えます。' },
  wreck: { name: '難破船', use: '箱が2つ流れ着きます。' },
  fog: { name: '濃霧', use: '今朝は何も流れ着きません。' },
  trader: { name: '漂流商人', use: '手札を1枚、中身の分からない札と替えてくれます。' },
  clear: { name: '透き通る海', use: '伏せた箱を1つ、自分だけのぞけます。' },
};

/** 朝にめくった天気の札。島ごとに1枚。dry は、港のない島に来た難破船 */
export interface Sky { sky: Weather; seats: number[]; dry?: boolean }
export const skyUse = (x: Sky): string => (x.dry ? 'この島には港がないので、何も流れ着きません。' : SKY_NAME[x.sky].use);

/** 手番でなくても言えること */
export const SAY = ['それ、床なんだけど。', 'ありがとう。', 'ごめん。', 'ちょっと待って。', 'いい話がある。', '助けて。', '見逃して。', '……。'] as const;

const things = (x: Shown): string => {
  const a: string[] = [];
  const count = new Map<string, number>();
  for (const k of x.cards) {
    const n = k ? KIND[k].name : '伏せた札';
    count.set(n, (count.get(n) ?? 0) + 1);
  }
  for (const [n, c] of count) a.push(c > 1 ? `${n}${c}枚` : n);
  if (x.water) a.push(`水${x.water}`);
  if (x.food) a.push(`食料${x.food}`);
  return a.length ? a.join('と') : '何もなし';
};

/** 朝の天気 */
const SKY: Record<Weather, string> = {
  rain: 'に、雨が降った',
  shoal: 'に、魚の群れが来た',
  wreck: 'に、難破船の荷が流れてきた',
  fog: 'は、霧で何も見えない',
  trader: 'に、漂流商人が来た',
  clear: 'から、海の底まで見える',
};

/** だれのいる島か */
export const isleOf = (seats: readonly number[], name: (i: number) => string, all: number, and = 'と'): string => `${seats.length === all && all > 1 ? 'みんな' : seats.map(name).join(and)}の島`;

/** 出来事を1行の文にする。記録と読み上げに使う。all は遊んでいる人数 */
export function tell(ev: Ev, name: (i: number) => string, all: number): string | null {
  const n = (i: number): string => name(i);
  const isle = (list: readonly number[], and: string): string => isleOf(list, n, all, and);
  switch (ev.e) {
    case 'day': return `${ev.day}日目の朝。`;
    case 'sky': return `${isle(ev.seats, 'と')}${SKY[ev.sky]}。`;
    case 'gain': return !ev.water && !ev.food ? null : `${n(ev.seat)}の${[ev.water ? `水が${ev.water}` : '', ev.food ? `食料が${ev.food}` : ''].filter(Boolean).join('、')}増えた。`;
    case 'trader': return ev.lost ? `${n(ev.seat)}が漂流商人に${KIND[ev.lost].name}を渡した${ev.got ? `。代わりは${KIND[ev.got].name}` : ''}。` : null;
    case 'peek': return ev.at === null ? null : `${n(ev.seat)}が箱を1つのぞいた${ev.kind ? `。中身は${KIND[ev.kind].name}` : ''}。`;
    case 'drift': return `${n(ev.seat)}の島に箱が流れ着いた。`;
    case 'nodrift': return ev.why === 'fog' ? null : ev.why === 'port' ? `${isle(ev.seats, '、')}には港がなく、何も流れ着かなかった。` : `${isle(ev.seats, '、')}には、もう箱の流れ着く場所がない。`;
    case 'take': return `${n(ev.seat)}が${ev.up && ev.kind ? KIND[ev.kind].name : '伏せた箱'}を取った${!ev.up && ev.kind ? `。中身は${KIND[ev.kind].name}` : ''}。`;
    case 'float': return `${n(ev.seat)}が箱を${ev.at.length}つ浮かべた。`;
    case 'rest': return `${n(ev.seat)}は行動を見送った。`;
    case 'use': {
      const w = KIND[ev.kind].name;
      if (ev.kind === 'X') return `${n(ev.seat)}が小型砲で${ev.hit ? KIND[ev.hit].name : '箱'}の床を壊した。`;
      if (ev.kind === 'A') return `${n(ev.seat)}が${n(ev.who!)}に網を投げた。`;
      if (ev.kind === 'H') return `${n(ev.seat)}が引き鉤で${ev.got ? KIND[ev.got].name : '箱'}を引き寄せた。`;
      return `${n(ev.seat)}が${w}を使った。`;
    }
    case 'lay': return `${n(ev.seat)}が${KIND[ev.kind].name}を床にした。`;
    case 'scrap': return `${n(ev.seat)}が${KIND[ev.stuff].name}をばらした。`;
    case 'craneAsk': return `${n(ev.seat)}が${n(ev.who)}をクレーンに誘った。`;
    case 'craneNo': return `${n(ev.who)}は断った。`;
    case 'crane': return `クレーンで${ev.kinds.map((k) => KIND[k].name).join('、')}が揚がった。`;
    case 'cranePick': return `${n(ev.seat)}は${KIND[ev.kind].name}を選んだ。`;
    case 'dive': return `${n(ev.seat)}が海に潜った。`;
    case 'divePick': return ev.kind ? `${n(ev.seat)}は${KIND[ev.kind].name}を持ち帰った。` : `${n(ev.seat)}が荷を1つ持ち帰った。`;
    case 'harpoon': return `${n(ev.seat)}が銛で${ev.kind ? KIND[ev.kind].name : '伏せた箱'}を取った。`;
    case 'dealOpen': return `${n(ev.seat)}が${n(ev.who)}に取引を持ちかけた${ev.radio ? '（無線）' : ''}。`;
    case 'dealShut': return `${n(ev.by)}が話を打ち切った。`;
    case 'pitch': return `${n(ev.seat)}が${n(ev.who)}に話を持ちかけた。`;
    case 'deal': return `取引成立。${n(ev.seat)}から${things(ev.gave)}、${n(ev.who)}から${things(ev.got)}。`;
    case 'mail': return ev.kind ? `${n(ev.seat)}は${KIND[ev.kind].name}を船に預けた。` : `${n(ev.seat)}は何も預けなかった。`;
    case 'nomail': return `${n(ev.seat)}はSOSとつながっていないので、船に預けられなかった。`;
    case 'book': return ev.ok ? `${n(ev.seat)}は帰りの船を予約した。` : `${n(ev.seat)}はSOSとつながっていない。帰れない。`;
    case 'trim': return `${n(ev.seat)}が${ev.kinds.map((k) => KIND[k].name).join('、')}を捨てた。`;
    case 'work': return `${n(ev.seat)}が${KIND[ev.plant].name}を使った${ev.kind ? `。${KIND[ev.kind].name}が揚がった` : ''}。`;
    case 'meal': return ev.lack ? `${n(ev.seat)}は${ev.lack > 1 ? '水も食料も' : ev.dry ? '水が' : '食料が'}足りず、疲れた。` : null;
    case 'heal': return `${n(ev.seat)}の疲れが1つとれた。`;
    case 'die': return ev.n ? `嵐。サイコロは${ev.n}。${ev.seats.map(n).join('、')}の島が壊れる。` : '最後の夜は大嵐。全員の島が壊れる。';
    case 'storm': return `${n(ev.seat)}の島の${ev.up ? KIND[ev.kind].name : '箱'}が流された。${ev.up ? '' : `中身は${KIND[ev.kind].name}。`}`;
    case 'calm': return `${n(ev.seat)}の島には、もう流される箱がない。`;
    case 'split': return '島が分かれた。';
    case 'join': return '島がつながった。';
    case 'mix': return ev.what === 'deck' ? '捨て札を混ぜて、山に戻した。' : null;
    default: return null;
  }
}

/** 盤の下に出す実況。だれの、どんな出来事か */
export interface Cast { seats: number[]; text: string; kind?: Kind }
/** 言うことが同じ人を、まとめる */
const group = <E extends { seat: number }>(list: readonly E[], key: (e: E) => string): [string, number[]][] => {
  const by = new Map<string, number[]>();
  for (const e of list) by.set(key(e), [...(by.get(key(e)) ?? []), e.seat]);
  return [...by];
};
/** まとめて見せる出来事を、1つの文にする。盤のまん中に札が出る出来事や、小さな出来事には出さない */
export function gist(evs: readonly Ev[], name: (i: number) => string, all: number): Cast | null {
  const ev = evs[0]!;
  const who = (list: readonly number[]): string => (list.length === all && all > 1 ? 'みんな' : list.map(name).join('と'));
  switch (ev.e) {
    case 'day': case 'sky': case 'dusk': case 'die': case 'split': case 'join': case 'over': case 'mix': return null;
    case 'turn': return { seats: [ev.seat], text: `${name(ev.seat)}の番。` };
    case 'gain': {
      const list = evs.filter((e) => e.e === 'gain' && e.water + e.food > 0) as Extract<Ev, { e: 'gain' }>[];
      if (!list.length) return null;
      // 同じだけ増えた人を、まとめて言う
      const part = group(list, (e) => [e.water ? `水が${e.water}` : '', e.food ? `食料が${e.food}` : ''].filter(Boolean).join('、'));
      return { seats: list.map((e) => e.seat), text: `${part.map(([what, seats]) => `${who(seats)}の${what}`).join('、')}増えた。` };
    }
    case 'meal': {
      const poor = evs.filter((e) => e.e === 'meal' && e.lack > 0) as Extract<Ev, { e: 'meal' }>[];
      if (!poor.length) return { seats: evs.map((e) => (e.e === 'meal' ? e.seat : 0)), text: `${who(evs.map((e) => (e.e === 'meal' ? e.seat : 0)))}、水と食料を1つずつ使った。` };
      const what = new Set(poor.map((e) => (e.lack > 1 ? '水も食料も' : e.dry ? '水が' : '食料が')));
      return { seats: poor.map((e) => e.seat), text: `${who(poor.map((e) => e.seat))}は${what.size === 1 ? [...what][0]! : '水や食料が'}足りず、疲れた。` };
    }
    case 'heal': return { seats: evs.map((e) => (e.e === 'heal' ? e.seat : 0)), text: `${who(evs.map((e) => (e.e === 'heal' ? e.seat : 0)))}の疲れが1つとれた。` };
    case 'work': {
      const list = evs as Extract<Ev, { e: 'work' }>[];
      const seats = list.map((e) => e.seat);
      if (list.length < 2) return { seats, text: tell(ev, name, all)!, kind: ev.plant };
      const part = group(list, (e) => KIND[e.plant].name);
      const up = list.filter((e) => e.kind).map((e) => `${name(e.seat)}の荷は${KIND[e.kind!].name}。`).join('');
      return { seats, text: `${part.map(([what, own]) => `${who(own)}が${what}`).join('、')}を使った。${up}`, ...(part.length < 2 ? { kind: ev.plant } : {}) };
    }
    default: {
      const text = tell(ev, name, all);
      if (!text) return null;
      const seats = 'seat' in ev ? ('who' in ev && typeof ev.who === 'number' && ev.e !== 'use' ? [ev.seat, ev.who] : [ev.seat]) : 'seats' in ev ? ev.seats : [];
      const kind = ev.e === 'scrap' ? ev.stuff : ev.e === 'trader' ? ev.got : 'kind' in ev ? ev.kind : null;
      return { seats, text, ...(kind ? { kind } : {}) };
    }
  }
}

/** ルールの早見 */
export const guide = (r: Rule): { head: string; text: string }[] => [
  { head: '帰る', text: `${r.days}日目の午後、自分の番が終わったときに、SOSまで床がつながっていれば船に乗れます。ただし、夕食のあとの疲れが2つ以上だと乗れません。帰れた人の中で、点がいちばん高い人の勝ちです。` },
  { head: '点', text: `金塊は1枚3点。「頼まれ物」は、自分だけが知っている札の種類で、これも1枚3点。ほかの札は${r.junk || 0}点です。疲れは1つにつき2点引かれます。同じ点なら、疲れの少ない人、残った水と食料の多い人、SOSの近くにいて先に船に乗る人、の順で決まります。` },
  { head: '船便', text: `${r.mail}日目の午後、自分の番が終わったときにSOSとつながっていれば、札を1枚だけ先に船へ預けられます。その札の点は倍です。` },
  { head: '番', text: '1日に2回。午前は「先」の印の人から順に、午後は逆の順に回ります。印は毎日、次の人へ移ります。番が来たら、歩く、行動、手札の順に進みます。どれも飛ばせます。次の手を打つまでは、見出しを押せば前に戻れます。「番を終える」を押すと、次の人に回ります。' },
  { head: '床', text: '木箱の中身は、取るまで分かりません。絵のついた床は、だれかが置いた施設です。「となり」は、上下左右の4マスだけ。斜めの床とは、つながっていません。港とSOSは、だれにも取れません。' },
  { head: '歩く', text: '2マスまで。床の上だけ。斜めには進めません。' },
  { head: '行動', text: `となりの箱か施設を取る。箱を2つまで浮かべる。水をくむ。魚をとる。このうち1つだけです。水と食料は、1回で${r.gather}つ増えます。人が乗っている床は取れません。` },
  { head: '手札', text: '行動のあとに、1枚だけ。そのまま使うか、箱2つにばらして、となりの海に浮かべます。施設の札は、床として置きます。代わりに道具を使ってもかまいません。番の終わりに5枚をこえていたら、こえた分は捨てます。' },
  { head: '取引', text: '自分の番に、同じ島の人と。同じ人に話せるのは1回ずつ。歩く、行動、手札のどれかを済ませると、また話せます。3回断られたら、その番はもう聞いてもらえません。ほかの人の番でも、話を持ちかけておけます。' },
  { head: '朝', text: '人のいる島ごとに、天気の札を1枚めくります。その島に港があれば、箱も流れ着きます。めくった札は、次の朝まで左に出ています。押すと、大きく読めます。' },
  { head: '夕方', text: '上かとなりにある雨水タンク、漁網、引き揚げ機を、どれか1つだけ使えます。そのあと食事で、水と食料が1つずつ減ります。足りないと、その分だけ疲れます。食後に両方余っていれば、1つずつ使って疲れを1つとれます。' },
  { head: '嵐', text: `夜にサイコロを振ります。1と2なら1人、3と4なら2人、5と6なら3人まで。「先」の人から順に当たり、自分の島の床を1枚ずつ流されます。どれを流すかは、本人が選びます。${r.gale ? `${r.days - 1}日目の夜は大嵐で、全員です。` : ''}` },
  { head: '最後の日', text: r.floatLast ? '何も変わりません。' : '海が荒れて、行動の「浮かべる」はできません。橋は、手札をばらして架けます。施設の札を置いても、橋になります。' },
  { head: '待つ間', text: 'ほかの人が何をしたかは、手元の上の黒い札に出ます。海を押すと、見終わるのを待たずに次へ進みます。見せる速さは、設定で選べます。見のがしたことは、日付の帯か「これまで」を押すと読み返せます。' },
];
