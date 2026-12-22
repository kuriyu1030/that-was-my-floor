// 実際に遊ぶルール（6日と10日の航海）で決めたこと
import { describe, expect, test } from 'vitest';
import { canFloat, canLay, dealSeats, linkedToSos, sameIsle, seaBeside, supply, takeable, walkable } from '../src/rules/can.ts';
import { KINDS } from '../src/rules/cards.ts';
import { SOS, at, cx, cy, islands, linked } from '../src/rules/grid.ts';
import { SIX, TEN } from '../src/rules/house.ts';
import { Table, spot } from './table.ts';

const table = (): Table => new Table({ rule: { ...SIX, toolDays: [] } });

describe.each([['6日', SIX], ['10日', TEN]])('%sの航海', (_, rule) => {
  test.each([2, 3, 4])('%i人の始まりは、どの港も欠けのない2×3の島と、SOSへの橋', (n) => {
    const { s } = new Table({ n, rule });
    const boxes = Object.values(s.floors).filter((f) => f.t === 'C');
    expect(boxes).toHaveLength(n * 6);
    expect(boxes.every((f) => !f.up)).toBe(true);
    for (const p of s.seats) {
      const [x, y] = [Math.sign(cx(p.at)), Math.sign(cy(p.at))];
      expect(s.floors[at(x, y)]?.t).toBe('C');
      for (const far of [2, 3]) for (const side of [-1, 0, 1]) {
        const c = at(x * far + y * side, y * far + x * side);
        expect(s.floors[c]?.t, `SOSから${far}マス、横に${side}`).toBe(c === p.at ? 'P' : 'C');
      }
      expect(linked(s.floors, p.at, SOS)).toBe(true);
    }
  });
});

describe('床として置く', () => {
  test('できるのは、施設の札だけ', () => {
    const t = table();
    t.board({});
    t.turn(0);
    expect(KINDS.filter((k) => canLay(t.s, k)).sort()).toEqual(['N', 'R', 'T']);
    t.deal(0, 'WFGXABHLR');
    for (const k of 'WFGXABHL') expect(() => t.do(0, { c: 'lay', card: t.card(0, k as 'W'), at: spot('D3') })).toThrow('施設の札だけ');
    expect(t.s.phase).toMatchObject({ step: 0 });
    t.do(0, { c: 'lay', card: t.card(0, 'R'), at: spot('D3') });
    expect(t.at('D3')).toBe('R');
    expect(linkedToSos(t.s, 0)).toBe(true);
  });
});

describe('最後の日', () => {
  test('箱は浮かべられないが、手札をばらせば橋になる', () => {
    const t = table();
    t.board({});
    t.turn(0, SIX.days, 1);
    t.deal(0, 'F');
    expect(canFloat(t.s)).toBe(false);
    expect(() => t.do(0, { c: 'float', at: [spot('D3')] })).toThrow('最後の日');
    const left = supply(t.s);
    t.do(0, { c: 'scrap', card: t.card(0, 'F'), at: [spot('D3'), spot('C2')] });
    expect([t.at('D3')?.[0], t.at('C2')?.[0]]).toEqual(['?', '?']);
    // ばらした札は捨て札へ、浮かべた2枚は山から
    expect(supply(t.s)).toBe(left + 1 - 2);
    expect(linkedToSos(t.s, 0)).toBe(true);
  });
});

describe('斜めは、となりではない', () => {
  // C3 と D4（SOS）は斜め。あいだの D3 と C4 は海
  const corner = (): Table => {
    const t = table();
    t.board({ C3: '?W' });
    t.move(0, 'C3').move(1, 'D4').turn(0);
    return t;
  };
  test('別の島で、取引もできない', () => {
    const { s } = corner();
    expect(linked(s.floors, spot('C3'), SOS)).toBe(false);
    expect(islands(s.floors).filter((x) => x.has(spot('C3')) || x.has(SOS))).toHaveLength(2);
    expect(sameIsle(s, 0, 1)).toBe(false);
    expect(dealSeats(s, 0)).toEqual([]);
    expect(linkedToSos(s, 0)).toBe(false);
  });
  test('歩けず、取れず、浮かべられない', () => {
    const t = corner();
    expect([...walkable(t.s, 0).keys()]).toEqual([]);
    expect(() => t.do(0, { c: 'walk', to: SOS })).toThrow();
    t.move(0, 'D4').move(1, 'D2').turn(0);
    expect(takeable(t.s, SOS)).toEqual([]);
    expect(() => t.do(0, { c: 'take', at: spot('C3') })).toThrow();
    expect(seaBeside(t.s, SOS)).not.toContain(spot('E5'));
    expect(() => t.do(0, { c: 'float', at: [spot('E5')] })).toThrow();
  });
  test('あいだに1枚浮かべると、つながる', () => {
    const t = corner();
    t.do(0, { c: 'float', at: [spot('D3')] });
    expect(sameIsle(t.s, 0, 1)).toBe(true);
    expect(linkedToSos(t.s, 0)).toBe(true);
  });
});
