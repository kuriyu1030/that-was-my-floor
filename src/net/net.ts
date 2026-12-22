// 通信で遊ぶときの相手側。切れたら自分でつなぎ直す。
import type { Cmd } from '../rules/flow.ts';
import type { Host, Player, Push } from '../play/host.ts';
import { PING, PONG, WIRE } from './wire.ts';
import type { Down, RoomInfo, Up } from './wire.ts';

const KEY = 'yuka.key';
const ROOM = 'yuka.room';
let spare = '';
/** この端末の合鍵。同じ部屋に戻ると、同じ席に着ける */
function myKey(): string {
  try {
    let k = localStorage.getItem(KEY);
    if (!k) {
      k = [...crypto.getRandomValues(new Uint8Array(24))].map((x) => x.toString(16).padStart(2, '0')).join('');
      localStorage.setItem(KEY, k);
    }
    return k;
  } catch {
    spare ||= [...crypto.getRandomValues(new Uint8Array(24))].map((x) => x.toString(16).padStart(2, '0')).join('');
    return spare;
  }
}
/** 少し前まで遊んでいた部屋 */
export function lastRoom(): string | null {
  try {
    const x = JSON.parse(localStorage.getItem(ROOM) ?? 'null') as { code: string; at: number } | null;
    return x && Date.now() - x.at < 20 * 3600_000 ? x.code : null;
  } catch { return null; }
}
export function keepRoom(code: string | null): void {
  try {
    if (code) localStorage.setItem(ROOM, JSON.stringify({ code, at: Date.now() }));
    else localStorage.removeItem(ROOM);
  } catch { /* 残せなくても遊べる */ }
}
export async function makeRoom(): Promise<string> {
  let r: Response;
  try {
    r = await fetch('/api/room', { method: 'POST' });
  } catch {
    throw new Error('つながりません。電波を確かめてください。');
  }
  const x = (await r.json().catch(() => ({}))) as { code?: string; why?: string };
  if (!x.code) throw new Error(x.why ?? '部屋を用意できませんでした。');
  return x.code;
}

export class Net implements Host {
  me = -1;
  players: Player[] = [];
  room: RoomInfo | null = null;
  /** lost=切れてつなぎ直している、down=入る前からつながらない、gone=この部屋にはもう入れない */
  link: 'linking' | 'on' | 'lost' | 'down' | 'gone' = 'linking';
  why = '';
  /** この端末の版が古くて入れない */
  old = false;
  /** 考える時間の終わり（この端末の時計で）。なければ 0 */
  until = 0;
  /** 最後に進んで、それを見終わった時刻（この端末の時計で） */
  since = Date.now();
  onSay: (seat: number, line: number) => void = () => {};
  onChange: () => void = () => {};
  /** 部屋のようすが変わった */
  onRoom: () => void = () => {};
  onPoke: (from: number) => void = () => {};
  /** 時間切れで、自分の席をCPUが1手動かした */
  onLate: () => void = () => {};
  readonly code: string;
  private name: string;
  private who: number;
  private ws: WebSocket | null = null;
  private sink: ((p: Push) => void) | null = null;
  private box: Push[] = [];
  private n = 0;
  private told = 0;
  private nod = 0;
  private id = 0;
  private calls = new Map<number, { ok: () => void; no: (e: Error) => void; timer: number }>();
  private tries = 0;
  private again = 0;
  private beat = 0;
  private heard = 0;
  /** 最後に合図を送った時刻 */
  private asked = 0;
  private shut = false;
  private free = false;
  private wait = false;

  constructor(code: string, name: string, who: number) {
    this.code = code;
    this.name = name;
    this.who = who;
    this.open();
    document.addEventListener('visibilitychange', this.wake);
    addEventListener('online', this.wake);
    this.beat = window.setInterval(() => {
      const ws = this.ws;
      if (ws?.readyState !== 1) return;
      // 前の合図に返事がなければ、切れたとみなす。裏の窓では間隔がのびるので、経った時間だけでは決めない
      if (this.asked <= this.heard) this.ping(ws);
      else if (Date.now() - this.asked > 5000) this.lose(ws);
    }, 15_000);
  }

  // -------------------------------------------------------------- 対局から

  get onPush(): (p: Push) => void {
    return this.sink ?? (() => {});
  }
  /** 対局の画面ができるまでに届いた分も、順に渡す */
  set onPush(f: (p: Push) => void) {
    this.sink = f;
    for (const p of this.box.splice(0)) f(p);
  }
  send(cmd: Cmd, n?: number): Promise<void> {
    if (this.ws?.readyState !== 1) return Promise.reject(new Error('つなぎ直しています。少し待ってください。'));
    const id = ++this.id;
    return new Promise((ok, no) => {
      const timer = window.setTimeout(() => {
        this.calls.delete(id);
        no(new Error('返事がありません。もう一度ためしてください。'));
        if (this.ws) this.lose(this.ws);
      }, 9000);
      this.calls.set(id, { ok, no, timer });
      this.up({ t: 'do', id, cmd, ...(n !== undefined ? { n } : {}) });
    });
  }
  say(line: number): void {
    this.up({ t: 'say', i: line });
  }
  /** 見終わったと伝える。ひと呼吸おくのは、CPUの返しが早すぎないように */
  idle(): void {
    clearTimeout(this.nod);
    if (!this.free) this.since = Date.now();
    this.free = true;
    if (this.wait) return;
    this.nod = window.setTimeout(() => {
      if (this.n <= this.told) return;
      this.told = this.n;
      this.up({ t: 'ok', n: this.n });
    }, 360);
  }
  /** 見終わったと伝えなければ、CPUはしばらく待つ */
  hold(on: boolean): void {
    this.wait = on;
    if (on) clearTimeout(this.nod);
    else if (this.free) this.idle();
  }
  /** 対局だけを片づける。線はつないだまま */
  close(): void {
    this.sink = null;
    this.wait = false;
    this.onSay = this.onChange = () => {};
  }

  // -------------------------------------------------------------- 部屋から

  up(u: Up): void {
    if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(u));
  }
  look(name: string, who: number): void {
    this.name = name;
    this.who = who;
    this.up({ t: 'me', name, who });
  }
  /** 見ていた人が、あいた席に着く */
  sit(): void {
    this.up({ t: 'hi', v: WIRE, key: myKey(), name: this.name, who: this.who });
  }
  poke(seat: number): void {
    this.up({ t: 'poke', seat });
  }
  /** いない人の代わりを、CPUに頼む */
  cover(seat: number): void {
    this.up({ t: 'sub', seat });
  }
  /** 部屋を出る */
  leave(): void {
    keepRoom(null);
    this.shut = true;
    this.up({ t: 'bye' });
    this.end();
  }
  /** 席は残したまま、線だけを切る */
  end(): void {
    this.shut = true;
    clearInterval(this.beat);
    clearTimeout(this.again);
    clearTimeout(this.nod);
    document.removeEventListener('visibilitychange', this.wake);
    removeEventListener('online', this.wake);
    const ws = this.ws;
    this.ws = null;
    window.setTimeout(() => ws?.close(), 60);
  }

  // -------------------------------------------------------------- 線

  private wake = (): void => {
    if (document.hidden || this.shut || this.link === 'gone') return;
    if (this.link === 'down') { this.retry(); return; }
    const ws = this.ws;
    if (!ws || ws.readyState > 1) {
      clearTimeout(this.again);
      this.open();
    } else if (ws.readyState === 1) {
      // 眠っていた間に切れていないかを、すぐ確かめる
      this.ping(ws);
      const t = this.asked;
      window.setTimeout(() => { if (this.heard < t) this.lose(ws); }, 3500);
    }
  };
  private ping(ws: WebSocket): void {
    this.asked = Date.now();
    ws.send(PING);
  }
  /** もう一度、はじめからつなぐ */
  retry(): void {
    if (this.shut || this.ws) return;
    clearTimeout(this.again);
    this.tries = 0;
    this.link = 'linking';
    this.open();
    this.onRoom();
  }
  private open(): void {
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/room/${this.code}`);
    this.ws = ws;
    const slow = window.setTimeout(() => { if (ws.readyState === 0) this.lose(ws); }, 9000);
    ws.onopen = () => {
      clearTimeout(slow);
      this.heard = Date.now();
      ws.send(JSON.stringify({ t: 'hi', v: WIRE, key: myKey(), name: this.name, who: this.who } satisfies Up));
    };
    ws.onmessage = (e) => {
      this.heard = Date.now();
      if (e.data === PONG || this.ws !== ws) return;
      this.got(JSON.parse(String(e.data)) as Down);
    };
    ws.onclose = () => {
      clearTimeout(slow);
      this.lose(ws);
    };
  }
  /** 線が切れた。返事のない線は、閉じ終わるまで1分近くかかることがあるので、待たずに次をつなぐ */
  private lose(ws: WebSocket): void {
    if (this.ws !== ws || this.shut) return;
    this.ws = null;
    ws.close();
    for (const c of this.calls.values()) { clearTimeout(c.timer); c.no(new Error('通信が切れました。つなぎ直しています。')); }
    this.calls.clear();
    if (this.link === 'gone') return;
    this.link = this.room ? 'lost' : 'linking';
    this.tries++;
    if (!this.room && this.tries > 4) this.link = 'down';
    else this.again = window.setTimeout(() => this.open(), Math.min(8000, 300 * 2 ** this.tries) * (0.8 + Math.random() * 0.4));
    this.onRoom();
    this.onChange();
  }
  private got(m: Down): void {
    switch (m.t) {
      case 'room': {
        const was = this.room;
        this.room = m.room;
        this.me = m.room.me;
        this.players = m.room.seats.map((s) => ({ name: s.name, who: s.who, cpu: s.cpu, on: s.on && !s.sub }));
        this.link = 'on';
        this.tries = 0;
        keepRoom(m.room.code);
        // 新しい対局。前の画面には渡さず、次の画面ができるまで取っておく
        if (was && was.games !== m.room.games) { this.sink = null; this.box = []; }
        if (m.room.state !== 'play') this.until = 0;
        this.onRoom();
        this.onChange();
        return;
      }
      case 'push': {
        this.n = m.n;
        this.free = false;
        // 見直しの知らせは、もう見終わったものとして返す
        if (m.whole) this.told = 0;
        if (this.until && Date.now() > this.until + 2500 && m.id === undefined && !m.whole && m.evs.some((e) => 'seat' in e && e.seat === this.me)) this.onLate();
        this.since = Date.now();
        this.until = m.wait ? Date.now() + m.wait : 0;
        const p: Push = { evs: m.evs, view: m.view, n: m.n, ...(m.whole ? { whole: true } : {}), ...(m.tally ? { tally: m.tally } : {}), ...(m.past ? { past: m.past } : {}) };
        if (this.sink) this.sink(p);
        else this.box.push(p);
        const c = m.id !== undefined ? this.calls.get(m.id) : undefined;
        if (c) {
          this.calls.delete(m.id!);
          clearTimeout(c.timer);
          c.ok();
        }
        return;
      }
      case 'no': {
        const c = this.calls.get(m.id);
        if (c) {
          this.calls.delete(m.id);
          clearTimeout(c.timer);
          c.no(new Error(m.why));
        } else { this.why = m.why; this.onRoom(); }
        return;
      }
      case 'say': this.onSay(m.seat, m.i); return;
      case 'poke': this.onPoke(m.from); return;
      case 'gone':
        this.link = 'gone';
        this.why = m.why;
        this.old = !!m.old;
        if (!m.old && !m.full) keepRoom(null);
        this.onRoom();
        this.onChange();
    }
  }
}
