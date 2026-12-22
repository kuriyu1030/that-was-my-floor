// 盤の置き方。左上の角に出した札の裏に、床や人を入れない
import { describe, expect, it } from 'vitest';
import { next, seedRng } from '../src/rules/state.ts';
import { fit } from '../src/scene/view.ts';
import type { Span, Spot, View } from '../src/scene/view.ts';

const STEP = 100;
const HALF = STEP / 2;
/** マスの並びから、画面に入れる範囲を作る。lip は、右か下のふちに張り出した札 */
const span = (v: number[], size: number, lip = 0): Span => ({ all: [Math.min(...v) - 110, Math.max(...v) + 110], must: lip ? [Math.min(...v) - HALF, Math.max(...v) + HALF] : null, size, lip });
/** 世界の座標が、盤に使える範囲のどこに映るか */
const seen = (v: View, X: Span, Y: Span, [x, y]: Spot): Spot => [(x - v.x) * v.z + X.size / 2, (y - v.y) * v.z + Y.size / 2];

describe('盤の置き方', () => {
  it('角に何もなければ、全部入るいちばん大きい倍率で、真ん中に置く', () => {
    const [X, Y] = [span([0, 300], 520), span([0, 100], 900)];
    expect(fit(X, Y)).toEqual({ x: 150, y: 50, z: 1 });
    expect(fit(X, Y, [[-HALF, -HALF]], null)).toEqual(fit(X, Y));
    // 使える範囲の外にある札は、よけなくていい
    expect(fit(X, Y, [[-HALF, -HALF]], [-4, 200])).toEqual(fit(X, Y));
  });

  it('空いているほうへ、いちばん少なく動かしてよける', () => {
    // 縦に長い画面。下にたっぷり空きがあるので、縮めずに下へ
    const [X, Y] = [span([0, 300], 520), span([0, 100], 900)];
    const spots: Spot[] = [[-HALF, -HALF]];
    const v = fit(X, Y, spots, [150, 420]);
    expect(v.z).toBe(1);
    expect(v.x).toBe(150);
    expect(seen(v, X, Y, spots[0]!)[1]).toBeCloseTo(420);
  });

  it('どんな島でも、角の札の裏に入れず、端も切らない。よけきれないときは、元のまま', () => {
    const rng = seedRng('view');
    const rnd = (a: number, b: number): number => a + next(rng) * (b - a);
    let [moved, shrunk, gave] = [0, 0, 0];
    for (let n = 0; n < 3000; n++) {
      const cells: [number, number][] = [[0, 0]];
      while (cells.length < 4 + n % 17) {
        const [x, y] = cells[Math.floor(rnd(0, cells.length))]!;
        const [dx, dy] = [[1, 0], [-1, 0], [0, 1], [0, -1]][Math.floor(rnd(0, 4))]!;
        if (!cells.some((c) => c[0] === x + dx! && c[1] === y + dy!)) cells.push([x + dx!, y + dy!]);
      }
      const lip = n % 3 ? 0 : rnd(4, 46);
      const X = span(cells.map((c) => c[0] * STEP), rnd(320, 1400), lip);
      const Y = span(cells.map((c) => c[1] * STEP), rnd(320, 900), lip);
      const spots = cells.map(([x, y]): Spot => [x * STEP - HALF, y * STEP - HALF]);
      const nook: Spot = [rnd(60, 180), rnd(60, 180)];
      const plain = fit(X, Y);
      const v = fit(X, Y, spots, nook);
      const under = spots.some((s) => { const [x, y] = seen(v, X, Y, s); return x < nook[0] - 0.01 && y < nook[1] - 0.01; });
      if (under) { gave++; expect(v).toEqual(plain); continue; }
      if (v.z < plain.z) shrunk++; else if (v.x !== plain.x || v.y !== plain.y) moved++;
      expect(v.z).toBeGreaterThanOrEqual(plain.z * 0.7 - 1e-9);
      for (const [a, i] of [[X, 0], [Y, 1]] as const) {
        const at = (w: number): number => (w - (i ? v.y : v.x)) * v.z + a.size / 2;
        expect(at(a.all[0])).toBeGreaterThan(-0.01);
        expect(at(a.all[1])).toBeLessThan(a.size + 0.01);
        if (a.must) expect(at(a.must[1])).toBeLessThan(a.size - a.lip + 0.01);
      }
    }
    // 動かすだけで済む、縮める、あきらめる、のどれも通っている
    expect(moved).toBeGreaterThan(100);
    expect(shrunk).toBeGreaterThan(100);
    expect(gave).toBeLessThan(300);
  });
});
