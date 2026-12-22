// 見せる間。文を読み終わるまで、次の出来事へは進まない。画面と、考える時間を計るサーバーの両方で使う。
import type { Ev } from '../rules/flow.ts';
import { gist } from './words.ts';

/** 設定の「見せる速さ」。ゆっくり、ふつう、はやい */
export const PACE = [0.7, 1, 1.7] as const;
/** ほかの人の動きは、自分の手よりゆっくり見せる */
export const OTHERS = 0.8;
/** 動きが終わってから、次の文に替わるまで */
export const AFTER = 420;

/** 1文字を読むのにかかる時間 */
export const EACH = 85;
/** 文に気づいて、読み終わるまで */
export const read = (text: string): number => 650 + text.length * EACH;

/** 動き出す前に、どこで起きるのかを枠で示しておく時間 */
export const LEAD: Partial<Record<Ev['e'], number>> = {
  take: 560, harpoon: 560, storm: 700, float: 480, lay: 420, use: 420, drift: 260, scrap: 260, work: 380, deal: 260, peek: 260, crane: 260, trader: 260,
};

/** 天気や嵐の札。盤のまん中に出して、読み終わるまで待つ */
export const BOARD = {
  day: (note: boolean): number => (note ? 2500 : 1700),
  sky: (mine: boolean): number => (mine ? 2700 : 2000),
  dusk: 1800,
  die: 3200,
  ship: 2600,
};

/** 同時に見せる出来事 */
export const TOGETHER: ReadonlySet<Ev['e']> = new Set(['meal', 'gain', 'heal', 'work', 'toolset']);
/** 続けて起きた同じ出来事を、ひとまとめにする */
export function* bundles(evs: readonly Ev[]): Generator<Ev[]> {
  for (let i = 0; i < evs.length; i++) {
    const same = [evs[i]!];
    // 夕方の施設は、みんなが使ってから、みんなの分が増える
    if (same[0]!.e === 'work') {
      const got: Ev[] = [];
      for (let n; (n = evs[i + 1]) && (n.e === 'work' || n.e === 'gain'); i++) (n.e === 'work' ? same : got).push(n);
      yield same;
      if (got.length) yield got;
      continue;
    }
    if (TOGETHER.has(same[0]!.e)) while (evs[i + 1]?.e === same[0]!.e) same.push(evs[++i]!);
    yield same;
  }
}

/** 動きにかかる時間の目安（ほかの人の手として見たとき） */
const MOVE: Partial<Record<Ev['e'], number>> = {
  day: 4000, sky: 3500, dusk: 3200, die: 6500, turn: 500, walk: 1100, take: 2100, float: 1100, lay: 2300, use: 2500, harpoon: 2300, storm: 2200, drift: 1300, split: 600, join: 600,
  gain: 2000, meal: 1700, crane: 3400, cranePick: 1400, dive: 2000, divePick: 2500, deal: 2300, trader: 2900, work: 1200, scrap: 1200, mail: 1500, over: 15000,
};
/** この知らせを見終わるまでの、おおよその時間 */
export function span(evs: readonly Ev[], name: (i: number) => string, all: number): number {
  let ms = 0;
  for (const same of bundles(evs)) {
    const e = same[0]!;
    const text = gist(same, name, all)?.text;
    ms += Math.max((LEAD[e.e] ?? 0) + (MOVE[e.e] ?? 0) + (text ? AFTER : 0), text ? read(text) : 0);
  }
  return ms;
}
