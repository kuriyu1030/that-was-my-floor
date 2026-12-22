// 端末とサーバーの間の取り決め
import type { Cmd, Ev } from '../rules/flow.ts';
import type { Stat } from '../play/tally.ts';
import type { State } from '../rules/state.ts';

/** 取り決めの版。中身を変えたら増やす。食い違う端末には、読み込み直してもらう */
export const WIRE = 1;
export const SEATS = 4;
export const NAME_MAX = 8;
/** 考える時間（秒）。0 は決めない */
export const LIMITS = [0, 60, 30] as const;

export interface SeatInfo { name: string; who: number; cpu: boolean; on: boolean; /** CPUが代わりに進めている */ sub: boolean }
export interface RoomInfo {
  code: string;
  /** 自分の席。見物なら -1 */
  me: number;
  host: number;
  state: 'lobby' | 'play' | 'over';
  seats: SeatInfo[];
  rule: string;
  limit: number;
  /** 何局目か */
  games: number;
  watch: number;
}

/** 端末から */
export type Up =
  | { t: 'hi'; v: number; key: string; name: string; who: number }
  | { t: 'me'; name: string; who: number }
  | { t: 'set'; rule?: string; limit?: number }
  | { t: 'cpu'; on: boolean; seat?: number; who?: number }
  | { t: 'kick'; seat: number; who: number }
  | { t: 'go' }
  | { t: 'lobby' }
  /** n は、どの知らせまで見て決めたか */
  | { t: 'do'; id: number; cmd: Cmd; n?: number }
  /** ここまで見終わった */
  | { t: 'ok'; n: number }
  | { t: 'say'; i: number }
  | { t: 'poke'; seat: number }
  /** 止まっている人の代わりに、CPUに進めてもらう */
  | { t: 'sub'; seat: number }
  | { t: 'back' }
  | { t: 'bye' };

/** サーバーから */
export type Down =
  | { t: 'room'; room: RoomInfo }
  /** whole は、途中から見直すための知らせ。tally はそれまでに数えた回数、past は直近に起きたこと */
  | { t: 'push'; n: number; evs: Ev[]; view: State; id?: number; wait: number; whole?: true; tally?: Stat[]; past?: Ev[] }
  | { t: 'no'; id: number; why: string }
  | { t: 'say'; seat: number; i: number }
  | { t: 'poke'; from: number }
  | { t: 'gone'; why: string; /** 端末の版が古い */ old?: boolean; /** 人がいっぱいで入れない。部屋はある */ full?: boolean };

/** 生きているかの確かめ。サーバーを起こさずに返る */
export const PING = 'p';
export const PONG = 'q';

/** 名前を整える。空なら null */
export function cleanName(x: unknown): string {
  if (typeof x !== 'string') return '';
  // 見えない文字や、向きを変える文字を取り除く
  const s = x.normalize('NFC').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/gu, ' ').trim();
  return [...s].slice(0, NAME_MAX).join('').trim();
}
