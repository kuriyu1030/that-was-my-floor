// 1つの部屋。対局の進行はすべてここで決め、端末にはその人に見えるものだけを送る。
// だれも触っていない間は眠る（WebSocket Hibernation）。
import { DurableObject } from 'cloudflare:workers';
import { decide, maybePitch } from '../src/cpu/brain.ts';
import { FOLK } from '../src/cpu/folk.ts';
import { cleanCmd } from '../src/net/clean.ts';
import { LIMITS, PING, PONG, SEATS, WIRE, cleanName } from '../src/net/wire.ts';
import type { Down, RoomInfo, Up } from '../src/net/wire.ts';
import { span } from '../src/play/pace.ts';
import { recall } from '../src/play/past.ts';
import { LATE, blank, count, turnKey } from '../src/play/tally.ts';
import type { Stat } from '../src/play/tally.ts';
import { sameIsle, waiting } from '../src/rules/can.ts';
import { Refusal, apply, start } from '../src/rules/flow.ts';
import type { Cmd, Ev } from '../src/rules/flow.ts';
import { RULES } from '../src/rules/house.ts';
import { look, lookEv } from '../src/rules/look.ts';
import { create } from '../src/rules/state.ts';
import type { State } from '../src/rules/state.ts';

interface Held { key: string; name: string; who: number; cpu: boolean }
/** 保存の形の版。中身を変えたら増やす */
const SAVE = 1;
interface Data {
  v: typeof SAVE;
  code: string;
  used: number;
  host: string;
  seats: Held[];
  rule: string;
  limit: number;
  games: number;
  game: State | null;
  /** 何番目の知らせまで送ったか */
  seq: number;
  /** 最後に進んだ時刻 */
  since: number;
  /** それを、みんなが見終わるころ */
  done?: number;
  /** 席ごとの、切れた時刻。つながっていれば 0 */
  off: number[];
  sub: boolean[];
  /** 続けて時間切れになった回数 */
  late?: number[];
  /** 表彰のために数えた回数 */
  tally?: Stat[];
  /** 戻ってきた人が読み返すための、直近の出来事 */
  past?: Ev[];
  /** いまの番と、それが始まった知らせの番号 */
  turn?: string;
  from?: number;
}
/** 線ごとの覚え書き。眠っても残る */
interface Mark { key: string; name: string; who: number; ack: number; tok: number; at: number }

const S = 1000;
/** 切れてから代打が入るまで */
const AWAY = 25 * S;
/** 切れた時刻のかわりに入れる、自分で部屋を出た印 */
const GONE = 1;
/** 部屋の主が切れてから、次の人に渡すまで */
const BOSS = 45 * S;
/** 見終わるころを過ぎてから、遅れている人を待つ上限 */
const SLOW = 8 * S;
/** 1度に見せる演出の、長さの上限 */
const SHOW = 45 * S;
const KEEP_LOBBY = 2 * 3600 * S;
const KEEP_GAME = 24 * 3600 * S;
const MAX_LINES = 14;

export interface Env {
  ROOMS: DurableObjectNamespace<Room>;
  ASSETS: Fetcher;
  /** 手元の試験だけで使う。待ち時間を縮め、送りすぎの上限を上げる */
  TRIAL?: string;
}

const hash = async (s: string): Promise<string> => {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`yuka:${s}`));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('').slice(0, 40);
};

export class Room extends DurableObject<Env> {
  private d: Data | null = null;
  private read = false;
  private alarmAt = 0;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
  }

  // ---------------------------------------------------------------- 保存

  private load(): Data | null {
    if (this.read) return this.d;
    this.read = true;
    // まだ作られていない部屋では、保存の場所も作らない
    const made = this.ctx.storage.sql.exec("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'kv'").toArray().length > 0;
    const row = made ? this.ctx.storage.sql.exec<{ v: string }>('SELECT v FROM kv WHERE k = ?', 'room').toArray()[0] : undefined;
    const d = row ? (JSON.parse(row.v) as Data) : null;
    // 前の版で保存した部屋は、読めないので無かったことにする
    this.d = d?.v === SAVE ? d : null;
    // 切れた知らせが来ないまま線がなくなっていたら（機械の入れ替えなど）、いま切れたことにする
    let lost = false;
    this.d?.seats.forEach((s, i) => {
      if (s.cpu || this.d!.off[i] || this.online(i)) return;
      this.d!.off[i] = Date.now();
      lost = true;
    });
    if (lost) this.save();
    return this.d;
  }
  private save(): void {
    if (!this.d) return;
    this.d.used = Date.now();
    this.ctx.storage.sql.exec('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', 'room', JSON.stringify(this.d));
  }

  /** 部屋を作る。使用中なら false */
  async make(code: string): Promise<boolean> {
    if (this.load()) return false;
    this.ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL) WITHOUT ROWID');
    this.d = { v: SAVE, code, used: 0, host: '', seats: [], rule: 'six', limit: 0, games: 0, game: null, seq: 0, since: 0, off: [], sub: [] };
    this.save();
    await this.plan();
    return true;
  }

  // ---------------------------------------------------------------- 線

  override async fetch(req: Request): Promise<Response> {
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('websocket only', { status: 426 });
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ key: '', name: '', who: 0, ack: 0, tok: 40 * (this.env.TRIAL ? 30 : 1), at: Date.now() } satisfies Mark);
    if (!this.load()) {
      this.tell(server, { t: 'gone', why: 'その部屋は見つかりません。あいことばを確かめてください。' });
      server.close(4004, 'gone');
    } else if (this.ctx.getWebSockets().length > MAX_LINES) {
      this.tell(server, { t: 'gone', why: 'この部屋は、もう人がいっぱいです。', full: true });
      server.close(4009, 'full');
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  private tell(ws: WebSocket, m: Down): void {
    try { ws.send(JSON.stringify(m)); } catch { /* 切れかけの線 */ }
  }
  private mark(ws: WebSocket): Mark {
    return ws.deserializeAttachment() as Mark;
  }
  private seatOf(key: string): number {
    return key ? this.d!.seats.findIndex((s) => s.key === key) : -1;
  }
  /** 名乗りの済んだ線 */
  private lines(): { ws: WebSocket; m: Mark; seat: number }[] {
    return this.ctx.getWebSockets().filter((ws) => ws.readyState === 1).map((ws) => { const m = this.mark(ws); return { ws, m, seat: this.seatOf(m.key) }; }).filter((x) => x.m.key);
  }
  private online(seat: number): boolean {
    return this.lines().some((l) => l.seat === seat);
  }

  private info(seat: number, lines = this.lines()): RoomInfo {
    const d = this.d!;
    return {
      code: d.code, me: seat, host: this.seatOf(d.host), rule: d.rule, limit: d.limit, games: d.games,
      state: !d.game ? 'lobby' : d.game.phase.t === 'over' ? 'over' : 'play',
      seats: d.seats.map((s, i) => ({ name: s.name, who: s.who, cpu: s.cpu, on: s.cpu || lines.some((l) => l.seat === i), sub: !!d.sub[i] })),
      watch: new Set(lines.filter((l) => l.seat < 0).map((l) => l.m.key)).size,
    };
  }
  private roomToAll(): void {
    const lines = this.lines();
    for (const l of lines) this.tell(l.ws, { t: 'room', room: this.info(l.seat, lines) });
  }
  /** 演出を見終わって、考え始めるころ */
  private ready(): number {
    const d = this.d!;
    return Math.max(d.since, d.done ?? 0);
  }
  private wait(): number {
    const d = this.d!;
    return d.limit && d.game ? Math.max(0, this.ready() + d.limit * S - Date.now()) : 0;
  }
  private push(evs: Ev[], from?: WebSocket, id?: number): void {
    const d = this.d!;
    d.seq++;
    d.since = Date.now();
    d.done = Math.min(d.since + SHOW, Math.max(d.since, d.done ?? 0) + span(evs, (i) => d.seats[i]!.name, d.seats.length));
    const turn = turnKey(d.game!);
    if (turn !== d.turn) { d.turn = turn; d.from = d.seq; }
    d.past = recall(d.past ?? [], evs);
    this.save();
    const memo = new Map<number, string>();
    for (const l of this.lines()) {
      if (l.ws === from) {
        this.tell(l.ws, { t: 'push', n: d.seq, evs: evs.map((e) => lookEv(e, l.seat)), view: look(d.game!, l.seat), wait: this.wait(), ...(id !== undefined ? { id } : {}) });
        continue;
      }
      let s = memo.get(l.seat);
      if (!s) memo.set(l.seat, (s = JSON.stringify({ t: 'push', n: d.seq, evs: evs.map((e) => lookEv(e, l.seat)), view: look(d.game!, l.seat), wait: this.wait() } satisfies Down)));
      try { l.ws.send(s); } catch { /* 切れかけの線 */ }
    }
  }
  private view(ws: WebSocket, seat: number): void {
    const d = this.d!;
    if (d.game) this.tell(ws, { t: 'push', n: d.seq, evs: [], view: look(d.game, seat), wait: this.wait(), whole: true, ...(d.tally ? { tally: d.tally } : {}), ...(d.past ? { past: d.past.map((e) => lookEv(e, seat)) } : {}) });
  }
  /** 1手進める。数えるのは、床がなくなる前の盤で */
  private move(i: number, cmd: Cmd): Ev[] {
    const d = this.d!;
    const g = d.game!;
    const floors = { ...g.floors };
    const at = g.seats.map((p) => p.at);
    const evs = apply(g, i, cmd);
    if (d.tally) for (const e of evs) count(d.tally, e, floors, at);
    return evs;
  }

  // ---------------------------------------------------------------- 受け取り

  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (typeof raw !== 'string' || raw.length > 4096) return;
    const m = this.mark(ws);
    // 送りすぎの抑え: 1秒に6つまで、貯めは40
    const now = Date.now();
    const k = this.env.TRIAL ? 30 : 1;
    m.tok = Math.min(40 * k, m.tok + ((now - m.at) / S) * 6 * k) - 1;
    m.at = now;
    if (m.tok < 0) {
      ws.close(4008, 'too fast');
      return;
    }
    ws.serializeAttachment(m);
    let u: Up;
    try {
      u = JSON.parse(raw) as Up;
      if (typeof u !== 'object' || u === null) return;
    } catch { return; }
    if (!this.load()) {
      this.tell(ws, { t: 'gone', why: 'この部屋は、もうありません。' });
      ws.close(4004, 'gone');
      return;
    }
    try {
      await this.take(ws, m, u);
    } catch (e) {
      if (!(e instanceof Refusal)) throw e;
      this.tell(ws, { t: 'no', id: u.t === 'do' && Number.isInteger(u.id) ? u.id : 0, why: e.message });
    }
    this.drive();
    await this.plan();
  }

  private async take(ws: WebSocket, m: Mark, u: Up): Promise<void> {
    const d = this.d!;
    if (u.t === 'hi') {
      if (u.v !== WIRE) {
        this.tell(ws, { t: 'gone', why: '新しい版が出ています。読み込み直すと入れます。', old: true });
        ws.close(4010, 'old');
        return;
      }
      if (typeof u.key !== 'string' || u.key.length < 16 || u.key.length > 80) return;
      const alone = !this.lines().some((l) => l.seat >= 0);
      m.key = await hash(u.key);
      m.name = cleanName(u.name);
      m.who = Number.isInteger(u.who) && u.who >= 0 && u.who < FOLK.length ? u.who : 0;
      if (!d.game) this.sit(m);
      const i = this.seatOf(m.key);
      if (i >= 0) {
        this.back(i);
        d.off[i] = 0;
        // みんなが離れていた部屋に戻ったら、考える時間は、はじめから
        if (alone && d.game) d.since = d.done = Date.now();
      }
      m.ack = 0;
      ws.serializeAttachment(m);
      this.save();
      this.roomToAll();
      this.view(ws, i);
      this.drive();
      return;
    }
    const i = this.seatOf(m.key);
    if (!m.key) return;
    const boss = m.key === d.host;
    const lobby = !d.game;
    switch (u.t) {
      case 'ok':
        if (Number.isInteger(u.n) && u.n > m.ack && u.n <= d.seq) {
          m.ack = u.n;
          ws.serializeAttachment(m);
          this.idea(i);
          this.drive();
        }
        return;
      case 'do': {
        const cmd = cleanCmd(u.cmd);
        if (!cmd || !d.game || i < 0) throw new Refusal('いまはできません');
        // 番が変わる前に押したものが、遅れて届いた
        if (typeof u.n === 'number' && u.n < (d.from ?? 0)) throw new Refusal(LATE);
        const evs = this.move(i, cmd);
        if (this.back(i)) this.roomToAll();
        this.push(evs, ws, Number.isInteger(u.id) ? u.id : 0);
        this.ended();
        this.drive();
        return;
      }
      case 'say':
        if (i < 0 || !Number.isInteger(u.i) || u.i < 0 || u.i > 7) return;
        if (u.i === 0 && d.game && d.tally) { d.tally[i]!.yuka++; this.save(); }
        for (const l of this.lines()) this.tell(l.ws, { t: 'say', seat: i, i: u.i });
        return;
      case 'poke':
        for (const l of this.lines()) if (l.seat === u.seat && i >= 0 && l.seat !== i) this.tell(l.ws, { t: 'poke', from: i });
        return;
      case 'sub': {
        const j = u.seat;
        if (i < 0 || !d.game || !Number.isInteger(j) || !d.seats[j] || d.seats[j].cpu || !waiting(d.game).includes(j)) return;
        if (this.online(j) && Date.now() - d.since < 55 * S) throw new Refusal('もう少しだけ、待ってみてください');
        d.sub[j] = true;
        this.save();
        this.roomToAll();
        this.drive();
        return;
      }
      case 'back':
        if (i >= 0 && this.back(i)) { this.save(); this.roomToAll(); }
        return;
      case 'me': {
        if (i < 0 || !lobby) return;
        const s = d.seats[i]!;
        const name = cleanName(u.name);
        if (Number.isInteger(u.who) && u.who >= 0 && u.who < FOLK.length && !d.seats.some((x, j) => j !== i && x.who === u.who)) {
          // 名前を決めていない人は、役の名前のまま
          if (s.name === FOLK[s.who]!.name) s.name = FOLK[u.who]!.name;
          s.who = u.who;
        }
        s.name = name || FOLK[s.who]!.name;
        break;
      }
      case 'set':
        if (!boss || !lobby) return;
        if (u.rule === 'six' || u.rule === 'ten') d.rule = u.rule;
        if ((LIMITS as readonly number[]).includes(u.limit ?? -1)) d.limit = u.limit!;
        break;
      case 'cpu':
        if (!boss || !lobby) return;
        if (u.on && d.seats.length < SEATS) {
          const who = this.free(Math.floor(Math.random() * FOLK.length));
          this.add({ key: '', name: FOLK[who]!.name, who, cpu: true });
        } else if (!u.on && Number.isInteger(u.seat) && d.seats[u.seat!]?.cpu && d.seats[u.seat!]!.who === u.who) this.lose(u.seat!);
        break;
      case 'kick': {
        // 席は詰まることがあるので、姿でも確かめる
        const s = Number.isInteger(u.seat) ? d.seats[u.seat] : undefined;
        if (!boss || !lobby || !s || s.who !== u.who || u.seat === i) return;
        const { key } = s;
        for (const l of this.lines()) if (key && l.m.key === key) { this.tell(l.ws, { t: 'gone', why: '部屋から外されました。' }); l.ws.close(4003, 'out'); }
        this.lose(u.seat);
        break;
      }
      case 'go': {
        if (!boss) return;
        if (d.game && d.game.phase.t !== 'over') return;
        if (d.game) this.turnover();
        if (d.seats.length < 2) {
          d.game = null;
          this.save();
          this.roomToAll();
          throw new Refusal('2人から遊べます');
        }
        const r = new Uint32Array(4);
        crypto.getRandomValues(r);
        d.game = create({ n: d.seats.length, rule: RULES[d.rule]!, seed: r.join('-') });
        d.games++;
        d.sub = d.seats.map(() => false);
        d.late = [];
        d.tally = d.seats.map(blank);
        d.past = [];
        // 前から離れている人の番は、待たずにCPUが進める
        d.off = d.seats.map((s, j) => (s.cpu || this.online(j) ? 0 : d.off[j] || Date.now()));
        const evs = start(d.game);
        this.roomToAll();
        this.push(evs);
        this.drive();
        return;
      }
      case 'lobby': {
        if (!boss || !d.game || d.game.phase.t !== 'over') return;
        this.turnover();
        d.game = null;
        d.sub = d.seats.map(() => false);
        break;
      }
      case 'bye': {
        if (i >= 0 && lobby) this.lose(i);
        else if (i >= 0) { d.sub[i] = true; d.off[i] = GONE; }
        m.key = '';
        ws.serializeAttachment(m);
        ws.close(1000, 'bye');
        this.passHost();
        this.save();
        this.roomToAll();
        this.drive();
        return;
      }
      default: return;
    }
    this.save();
    this.roomToAll();
  }

  /** 席があいていれば座る */
  private sit(m: Mark): void {
    const d = this.d!;
    if (this.seatOf(m.key) >= 0 || d.seats.length >= SEATS) return;
    const who = this.free(m.who);
    this.add({ key: m.key, name: m.name || FOLK[who]!.name, who, cpu: false });
    if (this.seatOf(d.host) < 0) d.host = m.key;
  }
  /** 対局の合間の入れ替え。自分で出ていった人の席を空け、見ていた人が座る */
  private turnover(): void {
    const d = this.d!;
    // 電話を置いているだけかもしれないので、席は残しておく。待っている人がいて空きがないときだけ、ゆずってもらう
    const wait = (): boolean => d.seats.length >= SEATS && this.lines().some((l) => l.seat < 0);
    for (let j = d.seats.length - 1; j >= 0; j--) {
      if (d.seats[j]!.cpu || this.online(j)) continue;
      if (d.off[j] === GONE || (wait() && Date.now() - d.off[j]! > BOSS)) this.lose(j);
    }
    for (const l of this.lines()) this.sit(l.m);
  }
  /** 自分で進める。CPUが代わっていたら true */
  private back(i: number): boolean {
    const d = this.d!;
    if (d.late?.[i]) d.late[i] = 0;
    if (!d.sub[i]) return false;
    d.sub[i] = false;
    return true;
  }
  /** まだ使われていない姿 */
  private free(want: number): number {
    const used = new Set(this.d!.seats.map((s) => s.who));
    for (let k = 0; k < FOLK.length; k++) {
      const w = (want + k) % FOLK.length;
      if (!used.has(w)) return w;
    }
    return want;
  }
  private add(h: Held): void {
    const d = this.d!;
    d.seats.push(h);
    d.off[d.seats.length - 1] = 0;
    d.sub[d.seats.length - 1] = false;
  }
  private lose(seat: number): void {
    const d = this.d!;
    d.seats.splice(seat, 1);
    d.off.splice(seat, 1);
    d.sub.splice(seat, 1);
    d.late = [];
    this.passHost();
  }
  /** 主を替えてよい時刻。対局の間は替えない。渡す相手がいなければ、いつまでも来ない */
  private bossDue(): number {
    const d = this.d!;
    if (d.game && d.game.phase.t !== 'over') return Infinity;
    if (!d.seats.some((s, i) => !s.cpu && this.online(i))) return Infinity;
    const j = this.seatOf(d.host);
    if (j >= 0 && this.online(j)) return Infinity;
    return j < 0 ? 0 : (d.off[j] || 0) + BOSS;
  }
  /** 部屋の主がいなくなったら、次の人に渡す */
  private passHost(): void {
    const d = this.d!;
    if (Date.now() < this.bossDue()) return;
    d.host = d.seats.find((s, i) => !s.cpu && this.online(i))!.key;
  }
  private ended(): void {
    if (this.d!.game?.phase.t !== 'over') return;
    this.passHost();
    this.save();
    this.roomToAll();
  }

  override async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    try { ws.close(code === 1005 || code === 1006 ? 1000 : code); } catch { /* 閉じ終わっている */ }
    await this.left(ws);
  }
  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.left(ws);
  }
  private async left(ws: WebSocket): Promise<void> {
    const d = this.load();
    if (!d) return;
    const m = this.mark(ws);
    const i = this.seatOf(m.key);
    if (i >= 0 && !this.online(i)) {
      d.off[i] ||= Date.now();
      this.passHost();
      this.save();
    }
    this.roomToAll();
    this.drive();
    await this.plan();
  }

  // ---------------------------------------------------------------- 進行

  /** いま、CPUが動かしてよい席。なければ、次に確かめる時刻を返す。why は、人の代わりに入るわけ（いなくなった・時間切れ） */
  private next(): { seat: number; why?: 'away' | 'late' } | { at: number } | null {
    const d = this.d!;
    const g = d.game;
    if (!g || g.phase.t === 'over') return null;
    const lines = this.lines();
    const people = lines.filter((l) => l.seat >= 0);
    // だれも見ていない間は進めない
    if (!people.length) return null;
    const now = Date.now();
    let at = Infinity;
    // みんなが見終わるまで、CPUは待つ。ずっと遅れたままの線は数えない
    const late = this.ready() + SLOW;
    const slow = now < late && people.some((l) => l.m.ack < d.seq && l.m.ack >= d.seq - 3);
    for (const i of waiting(g)) {
      const s = d.seats[i]!;
      if (s.cpu || d.sub[i]) {
        if (!slow) return { seat: i };
        at = Math.min(at, late);
        continue;
      }
      if (!lines.some((l) => l.seat === i)) {
        const t = (d.off[i] || now) + (this.env.TRIAL ? AWAY / 4 : AWAY);
        if (now >= t && !slow) return { seat: i, why: 'away' };
        at = Math.min(at, Math.max(t, slow ? late : 0));
      } else if (d.limit) {
        // 演出の分だけ、おまけする
        const t = this.ready() + (d.limit + 5) * S;
        if (now >= t) return { seat: i, why: 'late' };
        at = Math.min(at, t);
      }
    }
    return at < Infinity ? { at } : null;
  }
  private drive(): void {
    // 何も起きない判断（道具選びなど）は、続けて済ませる
    for (let k = 0; k < 6; k++) {
      const x = this.next();
      if (!x || !('seat' in x)) return;
      if (x.why) {
        const { sub, late = [] } = this.d!;
        if (x.why === 'late') this.d!.late = Object.assign(late, { [x.seat]: (late[x.seat] ?? 0) + 1 });
        // 時間切れが続いたら、戻ってくるまでCPUに任せて、ほかの人を待たせない
        if (x.why === 'away' || late[x.seat]! > 1) {
          sub[x.seat] = true;
          this.roomToAll();
        }
      }
      const evs = this.cpu(x.seat);
      this.push(evs);
      this.ended();
      if (evs.length > 1 || (evs[0] && evs[0].e !== 'toolset')) return;
    }
  }
  private cpu(i: number): Ev[] {
    const d = this.d!;
    const g = d.game!;
    const nat = FOLK[d.seats[i]!.who]!.nature;
    for (let k = 0; k < 4; k++) {
      try {
        return this.move(i, decide(look(g, i), i, Math.random, nat));
      } catch (e) {
        if (!(e instanceof Refusal)) throw e;
      }
    }
    // 万一きまらないときは、いちばん無難な手
    for (const c of [{ c: 'end' }, { c: 'leave' }, { c: 'reply', ok: false }, { c: 'trader', card: null }, { c: 'peek', at: null }, { c: 'work', at: null }, { c: 'heal', yes: false }, { c: 'mail', card: null }] as Cmd[]) {
      try { return this.move(i, c); } catch (e) { if (!(e instanceof Refusal)) throw e; }
    }
    return [];
  }
  /** 手番の人の手が空いたとき、CPUから話を持ちかけることがある。番ごとに1回まで */
  private idea(seat: number): void {
    const d = this.d!;
    const p = d.game?.phase;
    if (p?.t !== 'turn' || p.sub || p.seat !== seat || p.step > 2 || p.pitches.length || p.dealt.length || Math.random() > 0.8) return;
    const near = d.seats.flatMap((q, k) => (q.cpu && k !== seat && sameIsle(d.game!, k, seat) ? [k] : []));
    const i = near[Math.floor(Math.random() * near.length)];
    if (i === undefined) return;
    const c = maybePitch(look(d.game!, i), i, Math.random, FOLK[d.seats[i]!.who]!.nature);
    if (!c) return;
    try { this.push(this.move(i, c)); } catch (e) { if (!(e instanceof Refusal)) throw e; }
  }

  /** 次に起きる時刻を決める。変わったときだけ書く */
  private async plan(): Promise<void> {
    const d = this.d;
    if (!d) return;
    const keep = (d.used || Date.now()) + (d.game ? KEEP_GAME : KEEP_LOBBY);
    const x = this.next();
    const now = Date.now();
    // 動かしてよい席が残っていれば、演出を待つ上限のところで必ず起きる
    const at = Math.min(keep, this.bossDue(), !x ? Infinity : 'at' in x ? x.at : this.ready() + SLOW);
    if (!this.alarmAt) this.alarmAt = (await this.ctx.storage.getAlarm()) ?? 0;
    // もっと早く起きる予定があれば、そのときに決め直せばよい（書き込みの節約）
    if (this.alarmAt > now && this.alarmAt <= at + 400) return;
    this.alarmAt = Math.max(now + 200, at);
    await this.ctx.storage.setAlarm(this.alarmAt);
  }
  override async alarm(): Promise<void> {
    this.alarmAt = 0;
    const d = this.load();
    if (!d) return;
    const old = Date.now() - d.used > (d.game ? KEEP_GAME : KEEP_LOBBY) - 60 * S;
    if (old) {
      for (const ws of this.ctx.getWebSockets()) { this.tell(ws, { t: 'gone', why: '長く動きがなかったので、部屋を閉じました。' }); ws.close(4004, 'old'); }
      this.d = null;
      await this.ctx.storage.deleteAll();
      this.read = false;
      return;
    }
    const boss = d.host;
    this.passHost();
    if (d.host !== boss) { this.save(); this.roomToAll(); }
    this.drive();
    await this.plan();
  }
}
