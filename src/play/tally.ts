// 対局の間に数えておくこと。結果の表彰と、端末の記録に使う。
// 途中でつなぎ直した人にも同じ数を渡せるように、画面も進行役も、ここで数える。
import type { Ev } from '../rules/flow.ts';
import { island } from '../rules/grid.ts';
import type { State } from '../rules/state.ts';

export interface Stat { took: number; lost: number; floors: number; deals: number; yuka: number; shot: number; walk: number }
export const blank = (): Stat => ({ took: 0, lost: 0, floors: 0, deals: 0, yuka: 0, shot: 0, walk: 0 });

/** floors と at（みんなの居場所）は、その手の直前のもの */
export function count(s: Stat[], ev: Ev, floors: State['floors'], at: readonly number[]): void {
  if (ev.e === 'take' || ev.e === 'harpoon' || (ev.e === 'use' && (ev.kind === 'H' || ev.kind === 'X'))) {
    s[ev.seat]!.took++;
    if (ev.e === 'use' && ev.kind === 'X') s[ev.seat]!.shot++;
    const isle = island(floors, ev.at!);
    at.forEach((c, i) => { if (i !== ev.seat && isle.has(c)) s[i]!.lost++; });
  } else if (ev.e === 'float') s[ev.seat]!.floors += ev.at.length;
  else if (ev.e === 'lay') s[ev.seat]!.floors++;
  else if (ev.e === 'deal') { s[ev.seat]!.deals++; s[ev.who]!.deals++; }
  else if (ev.e === 'walk') s[ev.seat]!.walk += ev.path.length;
}

/** どの番の間か。番が変わったあとに届いた古い操作を、見分けるのに使う */
export function turnKey(s: State): string {
  const p = s.phase;
  return `${s.day}${p.t}${p.t === 'turn' ? `${p.half}${p.i}` : ''}`;
}
export const LATE = '番が変わりました。もう一度、選んでください。';
