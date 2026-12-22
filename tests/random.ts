// 画面用の状態だけを見て、でたらめに合法な手を選ぶ
import { KIND_OF, TOOLS, canUse } from '../src/rules/cards.ts';
import {
  boatCells, boxesOn, canDive, canFloat, canLay, cannonCells, craneSeats, dealSeats, driftCells, harpoonCells,
  hookCells, plantCells, radioSeats, seaBeside, snareSeats, stormCells, supply, takeable, toolAlive, walkable,
} from '../src/rules/can.ts';
import { termsProblem, weary } from '../src/rules/flow.ts';
import type { Cmd } from '../src/rules/flow.ts';
import type { State, Terms } from '../src/rules/state.ts';

export function randomCmd(v: State, seat: number, rnd: () => number): Cmd {
  const any = <T>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)]!;
  const some = (n: number, a: number[]): number[] => [...a].sort(() => rnd() - 0.5).slice(0, n);
  const p = v.phase;
  const me = v.seats[seat]!;
  switch (p.t) {
    case 'tools': return { c: 'tool', tool: any(TOOLS) };
    case 'dawn':
      if (p.ask === 'drift') return { c: 'drift', at: any(driftCells(v, me.at)) };
      if (p.ask === 'trader') return { c: 'trader', card: rnd() < 0.5 ? any(me.hand) : null };
      return { c: 'peek', at: rnd() < 0.8 ? any(boxesOn(v, me.at)) : null };
    case 'trim': return { c: 'trim', cards: some(me.hand.length - 5, me.hand) };
    case 'dusk':
      return p.step === 'work' ? { c: 'work', at: any([null, ...plantCells(v, me.at)]) } : { c: 'heal', yes: rnd() < 0.5 };
    case 'night': return { c: 'storm', at: any(stormCells(v, seat)) };
    case 'over': throw new Error('終わっている');
    case 'turn': break;
  }
  const u = p.sub;
  if (u) {
    switch (u.t) {
      case 'scrap': return { c: 'build', at: any(seaBeside(v, me.at)) };
      case 'craneAsk': return { c: 'reply', ok: rnd() < 0.7 };
      case 'crane': case 'dive': return { c: 'pick', card: any(u.cards) };
      case 'mail': return { c: 'mail', card: rnd() < 0.8 ? any(me.hand) : null };
      case 'deal': {
        const giver = u.by === 0 ? p.seat : u.who;
        const cards = answer(me.hand.filter((id) => id !== u.radio), u.terms, rnd);
        if (rnd() < 0.5 && cards && !termsProblem2(v, giver, seat, u.terms)) return { c: 'agree', who: giver, ver: u.ver, cards };
        if (rnd() < 0.5) return { c: 'leave' };
        const x = randomTerms(v, seat, giver, rnd, u.radio);
        return x ? { c: 'counter', terms: x } : { c: 'leave' };
      }
    }
  }
  const out: Cmd[] = [{ c: 'end' }];
  const w = [...walkable(v, seat).keys()];
  if (w.length) out.push({ c: 'walk', to: any(w) }, { c: 'walk', to: any(w) });
  const d = dealSeats(v, seat).filter((i) => !weary(p, i));
  if (d.length) {
    const who = any(d);
    const x = randomTerms(v, seat, who, rnd);
    if (x) out.push({ c: 'deal', who, terms: x });
    for (const q of p.pitches) {
      const cards = answer(me.hand, q.terms, rnd);
      if (d.includes(q.who) && cards && !termsProblem2(v, q.who, seat, q.terms)) {
        out.push(...Array(6).fill({ c: 'agree', who: q.who, ver: q.ver, cards }));
      }
    }
  }
  const sea = seaBeside(v, me.at);
  if (p.step <= 1) {
    out.push({ c: 'rest' }, { c: 'gather', what: any(['water', 'food'] as const) });
    const t = takeable(v, me.at);
    if (t.length) out.push(...Array(4).fill({ c: 'take', at: any(t) }));
    if (sea.length && canFloat(v)) out.push(...Array(3).fill({ c: 'float', at: some(1 + Math.floor(rnd() * 2), sea) }));
  }
  if (p.step <= 2) {
    for (const id of me.hand) {
      const k = KIND_OF[id]!;
      if (sea.length) {
        if (canLay(v, k)) out.push({ c: 'lay', card: id, at: any(sea) });
        if (supply(v)) {
          if (v.rule.scrap === 'build') out.push({ c: 'scrap', card: id });
          else out.push({ c: 'scrap', card: id, at: some(1 + Math.floor(rnd() * 2), sea) });
        }
      }
      if (!canUse(k)) continue;
      if (k === 'W' || k === 'F') out.push({ c: 'use', card: id });
      const cells = k === 'X' ? cannonCells(v, me.at) : k === 'B' ? boatCells(v, me.at) : k === 'H' ? hookCells(v, me.at) : [];
      if (cells.length) out.push({ c: 'use', card: id, at: any(cells) });
      const who = k === 'A' ? snareSeats(v, seat) : [];
      if (who.length) out.push({ c: 'use', card: id, who: any(who) });
      const far = k === 'L' ? radioSeats(v, seat).filter((i) => !weary(p, i)) : [];
      if (far.length) {
        const to = any(far);
        const x = randomTerms(v, seat, to, rnd, id);
        if (x) out.push({ c: 'deal', who: to, radio: id, terms: x });
      }
    }
    if (me.tool && !me.toolUsed && toolAlive(v, p.half)) {
      const crew = craneSeats(v, seat).filter((i) => !weary(p, i));
      if (me.tool === 'crane' && crew.length) out.push({ c: 'crane', who: any(crew) });
      if (me.tool === 'dive' && canDive(v, seat)) out.push({ c: 'dive' });
      if (me.tool === 'harpoon' && harpoonCells(v, seat).length) out.push({ c: 'harpoon', at: any(harpoonCells(v, seat)) });
    }
  }
  return any(out);
}

/** 応じるための札を、でたらめにそろえる */
function answer(hand: number[], x: Terms, rnd: () => number): number[] | null {
  const rest = [...hand].sort(() => rnd() - 0.5);
  const out: number[] = [];
  for (const k of x.want.cards) {
    const i = rest.findIndex((id) => k === '?' || KIND_OF[id] === k);
    if (i < 0) return null;
    out.push(rest.splice(i, 1)[0]!);
  }
  return out;
}
/** 相手の手札は枚数しか分からないので、枚数と水・食料だけで確かめる */
const termsProblem2 = (v: State, from: number, to: number, x: Terms): string | null =>
  termsProblem(v, from, to, { ...x, give: { ...x.give, cards: [] }, want: { ...x.want, water: x.want.water } }) === 'まだ何も選んでいません'
    ? null
    : termsProblem(v, from, to, { ...x, give: { ...x.give, cards: [] } });

export function randomTerms(v: State, seat: number, to: number, rnd: () => number, radio = -1): Terms | null {
  const me = v.seats[seat]!;
  const mine = me.hand.filter((id) => id !== radio).sort(() => rnd() - 0.5);
  const n = (max: number): number => Math.floor(rnd() * (max + 1));
  const pickKind = (): Terms['want']['cards'][number] => (rnd() < 0.6 ? '?' : (['W', 'F', 'G', 'H'] as const)[n(3)]!);
  const x: Terms = {
    give: { cards: mine.slice(0, n(2)).map((id) => ({ id, up: rnd() < 0.5, as: 'G' as const })), water: n(me.water), food: n(me.food) },
    want: { cards: Array.from({ length: n(1) }, pickKind), water: n(v.seats[to]!.water), food: n(v.seats[to]!.food) },
  };
  return termsProblem(v, seat, to, x, radio) ? null : x;
}

/** 手番でない席から、たまに取引を持ちかける */
export function randomPitch(v: State, seat: number, rnd: () => number): Cmd | null {
  const p = v.phase;
  if (p.t !== 'turn' || p.seat === seat) return null;
  const x = rnd() < 0.2 ? null : randomTerms(v, seat, p.seat, rnd);
  return { c: 'pitch', terms: x };
}
