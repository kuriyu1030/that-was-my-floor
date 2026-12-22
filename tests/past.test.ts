// 読み返すための、これまでの出来事
import { describe, expect, it } from 'vitest';
import { decide } from '../src/cpu/brain.ts';
import { bundles } from '../src/play/pace.ts';
import { Past, recall, whenOf } from '../src/play/past.ts';
import { waiting } from '../src/rules/can.ts';
import { apply, start } from '../src/rules/flow.ts';
import type { Ev } from '../src/rules/flow.ts';
import { SIX, TEN } from '../src/rules/house.ts';
import { look } from '../src/rules/look.ts';
import { create, next, seedRng } from '../src/rules/state.ts';

const NAMES = ['あなた', '板前', '大工', '歌手'];
const name = (i: number): string => NAMES[i]!;
const E = (x: object): Ev => x as Ev;

describe('これまで', () => {
  it('いつ、だれが、何をしたかを、時分ごとに綴じる', () => {
    const evs = [
      E({ e: 'day', day: 2, first: 1 }), E({ e: 'sky', sky: 'rain', seats: [0, 1] }), E({ e: 'gain', seat: 0, water: 1, food: 0, why: 'sky' }), E({ e: 'gain', seat: 1, water: 1, food: 0, why: 'sky' }),
      E({ e: 'turn', seat: 1, half: 0 }), E({ e: 'take', seat: 1, at: 5, up: false, kind: null }), E({ e: 'split', at: 5, parts: [[0], [1]] }),
      E({ e: 'turn', seat: 0, half: 0 }), E({ e: 'float', seat: 0, at: [5] }), E({ e: 'join', at: 5, seats: [0, 1] }),
      E({ e: 'turn', seat: 0, half: 1 }), E({ e: 'lay', seat: 0, at: 9, kind: 'R' }), E({ e: 'join', at: 9, seats: [0] }), E({ e: 'dusk' }), E({ e: 'work', seat: 0, plant: 'R', at: 9, kind: null }),
      E({ e: 'die', n: 1, seats: [1] }), E({ e: 'storm', seat: 1, at: 7, kind: 'G', up: false }),
    ];
    const p = new Past(1, '朝');
    for (const same of bundles(evs)) p.add(same, name, 2);
    expect(p.parts.filter((x) => x.lines.length).map((x) => [x.day, x.when, ...x.lines.map((l) => l.text)])).toEqual([
      [2, '朝', 'みんなの島に、雨が降った。', 'みんなの水が1増えた。'],
      [2, '午前', '板前が伏せた箱を取った。島が分かれた。', 'あなたが箱を1つ浮かべた。島がつながった。'],
      [2, '午後', 'あなたが雨水タンクを床にした。'],
      [2, '夕方', 'あなたが雨水タンクを使った。'],
      [2, '嵐', '嵐。サイコロは1。板前の島が壊れる。', '板前の島の箱が流された。中身は金塊。'],
    ]);
    expect(p.parts.at(-1)!.lines.map((l) => [l.seats, l.kind])).toEqual([[[1], undefined], [[1], 'G']]);
  });

  it('開き直した人に渡す分は、おとといの朝から。1手ずつ足しても、まとめて足しても同じ', () => {
    for (const rule of [SIX, TEN]) {
      const s = create({ n: 4, rule, seed: `past-${rule.id}` });
      const rng = seedRng('past');
      const rnd = (): number => next(rng);
      const all: Ev[] = [...start(s)];
      let kept = recall([], all);
      while (s.phase.t !== 'over') {
        const seat = waiting(s)[0]!;
        const evs = apply(s, seat, decide(look(s, seat), seat, rnd));
        all.push(...evs);
        kept = recall(kept, evs);
        const days = kept.flatMap((e) => (e.e === 'day' ? [e.day] : []));
        expect(kept[0]!.e).toBe('day');
        expect(days).toEqual([s.day - 2, s.day - 1, s.day].filter((d) => d > 0));
      }
      expect(kept).toEqual(recall([], all));
      expect(whenOf(s)).toBe('帰る日');
    }
  });

  it('朝を見ていない間は、何も渡さない', () => {
    expect(recall([], [E({ e: 'turn', seat: 0, half: 0 }), E({ e: 'rest', seat: 0 })])).toEqual([]);
  });
});
