// 通信の試験。サーバーに本物の線をつなぎ、部屋を作って遊び切る。
//   npx wrangler dev --port 8787 --var TRIAL:1   を動かしてから
//   node e2e/net.ts [http://127.0.0.1:8787]
// 公開先のURLを渡すと、送りすぎで止められないように、本物の端末と同じくらいの間合いで送る。
import { decide } from '../src/cpu/brain.ts';
import { waiting } from '../src/rules/can.ts';
import { recall } from '../src/play/past.ts';
import type { Cmd, Ev } from '../src/rules/flow.ts';
import type { State } from '../src/rules/state.ts';
import { WIRE } from '../src/net/wire.ts';
import type { Down, RoomInfo, Up } from '../src/net/wire.ts';

const BASE = (process.argv[2] ?? 'http://127.0.0.1:8787').replace(/\/$/, '');
const LIVE = BASE.startsWith('https:');
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const bad: string[] = [];
const must = (ok: unknown, what: string): void => { if (!ok) bad.push(what); };
/** 公開先では、知らせ1回に0.25秒ほどかかる。ひとりとCPUの対局は知らせが210〜230回なので、1分近くになる */
const END = Date.now() + (LIVE ? 100_000 : 55_000);
const until = async (f: () => unknown, what: string, ms = 9000): Promise<boolean> => {
  const t = Date.now();
  while (!f()) {
    if (Date.now() - t > ms || Date.now() > END) { bad.push(`時間切れ: ${what}`); return false; }
    await sleep(15);
  }
  return true;
};

class Bot {
  ws!: WebSocket;
  room: RoomInfo | null = null;
  view: State | null = null;
  n = 0;
  no: string[] = [];
  gone = '';
  old = false;
  said: number[] = [];
  poked = 0;
  evs = 0;
  bytes = 0;
  /** 途中から見直す知らせに付いてきた、集計の人数 */
  tally = 0;
  /** この対局で見た出来事と、見直す知らせに付いてきた、直近の出来事 */
  saw: Ev[] = [];
  past: Ev[] = [];
  /** 自分で考えて動くか */
  auto = true;
  closed = 0;
  readonly key: string;
  readonly name: string;
  private code: string;
  private id = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private nod: ReturnType<typeof setTimeout> | undefined;
  constructor(code: string, name: string) {
    this.code = code;
    this.name = name;
    this.key = `${name}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
  }
  async open(who = 0, v = WIRE): Promise<this> {
    this.asked = 0;
    this.ws = new WebSocket(`${BASE.replace('http', 'ws')}/api/room/${this.code}`);
    this.ws.onmessage = (e) => {
      const raw = String(e.data);
      if (raw === 'q') return;
      this.bytes += raw.length;
      this.got(JSON.parse(raw) as Down);
    };
    this.ws.onclose = (e) => { this.closed = e.code; };
    await new Promise<void>((ok, no) => { this.ws.onopen = () => ok(); this.ws.onerror = () => no(new Error('つながらない')); });
    this.up({ t: 'hi', v, key: this.key, name: this.name, who });
    return this;
  }
  up(u: Up): void {
    if (this.ws.readyState === 1) this.ws.send(JSON.stringify(u));
  }
  do(cmd: Cmd, n = this.n): void {
    this.up({ t: 'do', id: ++this.id, cmd, n });
  }
  /** 返事を待っている操作。画面と同じく、返るまで次は送らない */
  private asked = 0;
  private got(m: Down): void {
    if (m.t === 'room') this.room = m.room;
    else if (m.t === 'gone') { this.gone = m.why; this.old = !!m.old; }
    else if (m.t === 'no') { this.no.push(m.why); if (m.id === this.asked) this.asked = 0; }
    else if (m.t === 'say') this.said.push(m.i);
    else if (m.t === 'poke') this.poked++;
    else {
      must(m.n > this.n || m.whole, `${this.name}: 知らせの順番が前後した`);
      if (m.whole) { this.tally = m.tally?.length ?? 0; this.past = m.past ?? []; }
      if (m.evs[0]?.e === 'day' && m.evs[0].day === 1) this.saw = [];
      this.saw.push(...m.evs);
      this.n = m.n;
      if (m.id === this.asked) this.asked = 0;
      this.view = m.view;
      this.evs += m.evs.length;
      this.spy(m);
      clearTimeout(this.nod);
      if (LIVE) this.nod = setTimeout(() => this.up({ t: 'ok', n: this.n }), 150);
      else this.up({ t: 'ok', n: m.n });
    }
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.move(), LIVE ? 230 : 4);
  }
  /** 見えてはいけない物が届いていないか */
  private spy(m: Extract<Down, { t: 'push' }>): void {
    const me = this.room?.me ?? -1;
    const v = m.view;
    if (v.phase.t === 'over') return;
    must(v.deck.every((x) => x === -1), '山札の中身が届いている');
    must(v.skies.every((x) => x === -1), '天気の山が届いている');
    must(v.rng.every((x) => x === 0), '乱数の種が届いている');
    v.seats.forEach((p, i) => {
      if (i === me) return;
      const u = v.phase.t === 'turn' ? v.phase.sub : null;
      must(p.hand.filter((x) => x >= 0).every((x) => p.shown.includes(x) || (u?.t === 'deal' && u.radio === x)), '人の手札が見えている');
      must(p.wish === null, '人の頼まれ物が見えている');
      must(p.toolUsed || p.tool === null, '人の道具が見えている');
    });
    for (const e of [...m.evs, ...(m.past ?? [])]) must(!('only' in e), '本人だけの中身が、そのまま届いている');
  }
  move(): void {
    const me = this.room?.me ?? -1;
    if (!this.auto || this.asked || !this.view || me < 0 || this.view.phase.t === 'over' || !waiting(this.view).includes(me)) return;
    this.do(decide(this.view, me, Math.random));
    this.asked = this.id;
  }
  close(): void {
    clearTimeout(this.timer);
    clearTimeout(this.nod);
    this.ws.close();
  }
}
const make = async (): Promise<string> => {
  const r = await fetch(`${BASE}/api/room`, { method: 'POST' });
  const x = (await r.json()) as { code?: string; why?: string };
  if (!x.code) throw new Error(`部屋を作れない ${r.status} ${x.why}`);
  return x.code;
};
const over = (b: Bot): boolean => b.view?.phase.t === 'over';
const facts = (v: State): string => JSON.stringify([v.day, Object.keys(v.floors).sort(), v.seats.map((p) => [p.at, p.water, p.food, p.tired, p.hand.length])]);

/** 人だけ・CPU入りで、最後まで遊ぶ。途中で1人の線を切って戻す */
async function full(people: number, cpus: number, rule: string): Promise<string> {
  const code = await make();
  const bots: Bot[] = [];
  for (let i = 0; i < people; i++) { bots.push(await new Bot(code, `人${i + 1}`).open(i)); await until(() => bots[i]!.room, '部屋の知らせ'); }
  const a = bots[0]!;
  must(a.room!.host === 0 && a.room!.me === 0, '最初の人が主になる');
  a.up({ t: 'set', rule });
  for (let i = 0; i < cpus; i++) a.up({ t: 'cpu', on: true });
  await until(() => a.room!.seats.length === people + cpus && a.room!.rule === rule, '席がそろう');
  bots.at(-1)!.up({ t: 'go' });
  await sleep(60);
  must(people === 1 || a.room!.state === 'lobby', '主でない人が始められた');
  const t = Date.now();
  a.up({ t: 'go' });
  await until(() => a.view, '始まる');
  if (people > 1) {
    await until(() => a.view!.day >= 2, '2日目', 30000);
    const b = bots[1]!;
    b.close();
    const was = recall([], b.saw);
    await until(() => a.room!.seats[1]!.on === false, '切れたことが伝わる');
    b.view = null;
    await b.open(1);
    await until(() => b.view && b.room?.me === 1, '同じ席に戻れる');
    must(b.tally === people + cpus, '戻った人に、それまでの集計が届いていない');
    // 日が進んでいれば、古い日の分は落ちている
    const from = was.slice(was.findIndex((e) => JSON.stringify(e) === JSON.stringify(b.past[0])));
    must(from.length > 5 && JSON.stringify(b.past.slice(0, from.length)) === JSON.stringify(from), '戻った人に渡した出来事が、切れる前に見た物と違う');
  }
  const done = await until(() => bots.every(over), `${people}人とCPU${cpus}で最後まで`, LIVE ? 90_000 : 52_000);
  const v = bots.map((x) => (x.view ? facts(x.view) : ''));
  must(new Set(v).size === 1, '端末ごとに盤が食い違っている');
  // 開き直しても、最初から見ていたのと同じ出来事を読み返せる
  a.close();
  a.view = null as State | null;
  await a.open(0);
  await until(() => a.view, '終わったあとに開き直せる');
  // 終わっていなければ、線が切れている間にも出来事が増えるので、比べられない
  must(!done || JSON.stringify(a.past) === JSON.stringify(recall([], a.saw)), '開き直した人に渡した出来事が、見ていた物と違う');
  must(bots.every((x) => x.no.length < 3), `断られすぎ: ${bots.flatMap((x) => x.no).slice(0, 3).join(' / ')}`);
  const s = `${people}人+CPU${cpus} ${rule}: ${((Date.now() - t) / 1000).toFixed(1)}秒 知らせ${a.n}回 1人${(a.bytes / 1024).toFixed(0)}KB 勝ち=${a.view?.phase.t === 'over' ? a.view.phase.result.winners.join(',') : '?'}`;
  // もう一局と、部屋へ戻る
  if (people === 2 && !LIVE) {
    const n = a.n;
    const b = bots[1]!;
    // 結果を見ている間に線が切れた人の席は、再戦でも残る
    b.close();
    await until(() => a.room!.seats[1]!.on === false, '結果の画面で切れたことが伝わる');
    a.up({ t: 'go' });
    await until(() => a.view!.phase.t !== 'over' && a.n > n && a.room!.games === 2, '再戦');
    must(a.room!.seats.length === 2, '切れていた人の席が、再戦で消えた');
    b.view = null;
    await b.open(1);
    await until(() => b.view && b.room?.me === 1, '再戦でも同じ席に戻れる');
    await until(() => bots.every(over), '再戦も最後まで', 40000);
    a.up({ t: 'lobby' });
    await until(() => bots.every((x) => x.room!.state === 'lobby'), '部屋へ戻る');
  }
  for (const x of bots) x.close();
  return s;
}

/** 入る・出る・外す・おかしな送り物 */
async function rough(): Promise<string> {
  const ghost = await new Bot('000001', '迷子').open();
  await until(() => ghost.gone, 'ない部屋だと伝わる');
  const code = await make();
  const a = await new Bot(code, 'あ').open(3);
  await until(() => a.room, '入る');
  const b = await new Bot(code, '  長い名前は八文字まで  ').open(3);
  await until(() => b.room, '入る');
  must(b.room!.seats[1]!.name === '長い名前は八文字', `名前の切り詰め: ${b.room!.seats[1]!.name}`);
  must(b.room!.seats[0]!.who !== b.room!.seats[1]!.who, '同じ姿の人が2人いる');
  const c = await new Bot(code, '\u202e<b>x</b>').open(5);
  await until(() => a.room!.seats.length === 3, '3人目');
  must(!a.room!.seats[2]!.name.includes('\u202e'), '向きを変える文字が残っている');
  b.up({ t: 'kick', seat: 0, who: 3 });
  b.up({ t: 'cpu', on: true });
  a.up({ t: 'kick', seat: 2, who: 0 });
  a.up({ t: 'kick', seat: 2, who: 5 });
  await until(() => c.gone && a.room!.seats.length === 2, '外す');
  a.auto = b.auto = false;
  for (const junk of ['', '{', 'null', '[]', '1', '{"t":"do"}', '{"t":"do","id":1,"cmd":null}', '{"t":"nope"}', '{"t":"set","rule":"__proto__","limit":"9"}', '{"t":"sub","seat":-1}', 'x'.repeat(5000)]) a.ws.send(junk);
  a.up({ t: 'do', id: 7, cmd: { c: 'end' } });
  a.up({ t: 'go' });
  await until(() => a.view, '始まる');
  must(a.view!.rule.id === 'six', 'ルールが壊れた');
  a.no = [];
  a.up({ t: 'do', id: 1, cmd: { c: 'tool', tool: 'dive' }, n: 0 });
  await until(() => a.no.some((x) => x.includes('番が変わりました')), '古い知らせを見て決めた操作は断る');
  a.no = [];
  for (const cmd of [{ c: 'walk', to: 'x' }, { c: 'take', at: -5 }, { c: 'float', at: [1, 2, 3] }, { c: 'deal', who: 9, terms: {} }, { c: 'tool', tool: 'bomb' }, { c: 'pick', card: 1e9 }, { c: 'constructor' }]) a.up({ t: 'do', id: 1, cmd: cmd as unknown as Cmd });
  await until(() => a.no.length >= 7, 'おかしな操作は断る');
  const n = a.no.length;
  a.up({ t: 'say', i: 0 });
  b.up({ t: 'poke', seat: 0 });
  await until(() => b.said.includes(0) && a.poked === 1, 'ひとことと、つつく');
  const late = await new Bot(code, '見物').open();
  await until(() => late.view, '見物できる');
  must(late.room!.me === -1, '始まってから席に着けた');
  must(late.view!.seats.every((p) => p.wish === null), '見物の人に秘密が見えている');
  // 主が抜けても、CPUが続ける。ここまでに送りすぎて切られていないことも確かめる
  b.auto = true;
  b.move();
  if (LIVE) await sleep(2500);
  must(a.closed === 0, `主の線が切られた ${a.closed}`);
  a.up({ t: 'bye' });
  await until(() => b.room!.seats[0]!.sub, '抜けた人の代打', 4000);
  await until(() => over(b), '抜けたあとも最後まで', 45000);
  // 主の役は、対局が終わったときに渡る
  await until(() => b.room!.host === 1, '主の引き継ぎ', 4000);
  // 送りすぎの人は切る
  for (let k = 0; k < 6 && !late.closed; k++) {
    for (let i = 0; i < 1500; i++) late.up({ t: 'say', i: 1 });
    await sleep(300);
  }
  // 手元のサーバーは基準をゆるめてあるので、パソコンが混んでいると、切るまでに30秒ほどかかる
  await until(() => late.closed === 4008, '送りすぎは切る', 45_000);
  for (const x of [a, b, c, late]) x.close();
  return `入り直し・外す・おかしな送り物: 断った操作 ${n}`;
}

/** 席を外した人の番は、しばらくしてCPUが進める */
async function away(): Promise<string> {
  const code = await make();
  const a = await new Bot(code, 'いる人').open(0);
  const b = await new Bot(code, '消える人').open(1);
  await until(() => a.room?.seats.length === 2, '2人');
  a.up({ t: 'go' });
  await until(() => b.view, '始まる');
  b.auto = false;
  await sleep(300);
  b.close();
  const t = Date.now();
  await until(() => a.room!.seats[1]!.sub, '代打が入る', LIVE ? 34000 : 14000);
  const s = (Date.now() - t) / 1000;
  must(LIVE ? s > 22 && s < 32 : s > 5 && s < 12, `代打までの時間 ${s.toFixed(0)}秒`);
  const n = a.n;
  await until(() => a.n > n + 6, '代打で進む', 9000);
  b.auto = true;
  b.view = null;
  await b.open(1);
  await until(() => a.room!.seats[1]!.on && !a.room!.seats[1]!.sub && b.view, '戻ったら自分で遊べる');
  a.close();
  b.close();
  return `席を外した人: ${s.toFixed(0)}秒で代打`;
}

/** 前の版の端末は、席に着かせずに読み込み直しを勧める */
async function past(): Promise<string> {
  const code = await make();
  const a = await new Bot(code, '新').open();
  const b = await new Bot(code, '旧').open(1, WIRE - 1);
  await until(() => b.closed > 0, '古い端末が断られない', 4000);
  must(b.old && !b.room, '古い端末に、読み込み直しを勧めていない');
  must(a.room?.seats.length === 1, '古い端末が席に着いた');
  a.up({ t: 'bye' });
  return `古い端末: 「${b.gone}」`;
}

const t0 = Date.now();
const jobs: [string, () => Promise<string>][] = [
  ['2人', () => full(2, 0, 'six')], ['4人', () => full(4, 0, 'six')], ['3人とCPU', () => full(3, 1, 'six')], ['1人とCPU', () => full(1, 3, 'six')], ['4人10日', () => full(4, 0, 'ten')],
  ['乱暴', rough], ['席を外す', away], ['古い端末', past],
];
// 公開先では、混まないように場面をしぼる
const pick = LIVE ? jobs.filter(([n]) => ['2人', '1人とCPU', '乱暴', '席を外す', '古い端末'].includes(n)) : jobs;
const out = await Promise.all(pick.map(([n, f]) => f().catch((e: unknown) => { bad.push(`${n}: ${(e as Error).message}`); return `${n}: 失敗`; })));
console.log(out.join('\n'));
console.log(bad.length ? `\n問題 ${bad.length}件\n${[...new Set(bad)].slice(0, 20).join('\n')}` : '\n問題なし', `(${((Date.now() - t0) / 1000).toFixed(0)}秒)`);
process.exit(bad.length ? 1 : 0);
