// 席ごとの見え方。サーバーから外へ出すのは、必ずここを通したものだけにする。
// 形は State と同じで、知らないはずのものを -1 や null に置き換える。

import type { Ev } from './flow.ts';
import type { Phase, State, Terms } from './state.ts';

/** seat が -1 なら、誰の秘密も見せない（観戦用） */
export function look(s: State, seat: number): State {
  const bit = seat >= 0 ? 1 << seat : 0;
  const over = s.phase.t === 'over';
  const floors: State['floors'] = {};
  for (const k in s.floors) {
    const f = s.floors[k]!;
    const known = f.t !== 'C' || f.up || (f.seen & bit) !== 0;
    floors[k] = known ? { ...f } : { ...f, n: -1 };
  }
  // 使おうとしている無線機は、札を示して宣言しているので全員に見える
  const u = s.phase.t === 'turn' ? s.phase.sub : null;
  const radio = u?.t === 'deal' ? u.radio : -1;
  const { dice: _dice, remix: _remix, ...rest } = s;
  return {
    ...rest,
    rng: [0, 0, 0, 0],
    seats: s.seats.map((p, i) => {
      const mine = i === seat || over;
      return {
        ...p,
        // 見えている札を先に並べる。並び順から中身を推測できないようにするため
        hand: mine ? [...p.hand] : known(p.hand, p.shown, radio),
        shown: [...p.shown],
        // 使った道具は公開。未使用なら、選んだことだけが分かる
        tool: mine || p.toolUsed ? p.tool : null,
        wish: mine ? p.wish : null,
      };
    }),
    floors,
    deck: s.deck.map(() => -1),
    pile: [...s.pile],
    skies: s.skies.map(() => -1),
    skyPile: [...s.skyPile],
    phase: lookPhase(s.phase, seat),
  };
}

function known(hand: number[], shown: number[], radio: number): number[] {
  const open = hand.filter((id) => shown.includes(id) || id === radio).sort((a, b) => a - b);
  return [...open, ...Array<number>(hand.length - open.length).fill(-1)];
}

function lookPhase(p: Phase, seat: number): Phase {
  switch (p.t) {
    case 'tools':
      return { ...p, need: [...p.need], pick: p.pick.map((t, i) => (i === seat ? t : null)) };
    case 'dawn':
      return { ...p, isles: p.isles.map((a) => [...a]), need: [...p.need], ans: p.ans.map((a, i) => (i === seat ? a : null)) };
    case 'dusk':
      return { ...p, need: [...p.need], ans: p.ans.map((a, i) => (i === seat ? a : null)) };
    case 'turn': {
      const u = p.sub;
      const base = {
        ...p,
        dealt: [...p.dealt],
        refused: [...p.refused],
        pitches: p.pitches.map((x) => ({ ...x, terms: lookTerms(x.terms, x.who === seat) })),
      };
      if (!u) return base;
      if (u.t === 'dive') return { ...base, sub: { t: 'dive', cards: seat === p.seat ? [...u.cards] : u.cards.map(() => -1) } };
      if (u.t === 'deal') {
        const giver = u.by === 0 ? p.seat : u.who;
        return { ...base, sub: { ...u, terms: lookTerms(u.terms, giver === seat) } };
      }
      if (u.t === 'crane') return { ...base, sub: { ...u, cards: [...u.cards] } };
      return { ...base, sub: { ...u } };
    }
    case 'trim':
      return { ...p, need: [...p.need], turn: p.turn ? { ...p.turn, dealt: [...p.turn.dealt], sub: null, pitches: [] } : null };
    case 'night':
      return { ...p, need: [...p.need] };
    case 'over':
      return p;
  }
}

/** 伏せて出した札は、出した本人にしか中身を見せない */
const lookTerms = (x: Terms, mine: boolean): Terms => ({
  give: { ...x.give, cards: x.give.cards.map((c) => (c.up || mine ? { ...c } : { ...c, id: -1 })) },
  want: { ...x.want, cards: [...x.want.cards] },
});

/** 出来事を、その席から見た形にする */
export function lookEv(ev: Ev, seat: number): Ev {
  if (!ev.only) return ev;
  const { only, ...pub } = ev;
  const mine = only[seat];
  return (mine ? { ...pub, ...mine } : pub) as Ev;
}
