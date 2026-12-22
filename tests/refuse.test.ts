import { expect, test } from 'vitest';
import { waiting } from '../src/rules/can.ts';
import { Refusal, apply, start } from '../src/rules/flow.ts';
import type { Cmd } from '../src/rules/flow.ts';
import { SIX } from '../src/rules/house.ts';
import { look } from '../src/rules/look.ts';
import { PLAN, create, next, seedRng } from '../src/rules/state.ts';
import type { State } from '../src/rules/state.ts';
import { randomCmd } from './random.ts';

test('断られた操作は、状態を1つも変えない', () => {
  let refused = 0;
  for (let g = 0; g < 60; g++) {
    const n = 2 + (g % 3);
    const rule = g % 2 ? SIX : PLAN;
    const s = create({ n, rule, seed: `refuse-${g}` });
    const other = create({ n, rule, seed: `other-${g}` });
    start(s);
    start(other);
    const rng = seedRng(`refuse-moves-${g}`);
    const rnd = (): number => next(rng);
    const step = (t: State): [number, Cmd] | null => {
      if (t.phase.t === 'over') return null;
      const seat = waiting(t)[0]!;
      const cmd = randomCmd(look(t, seat), seat, rnd);
      return [seat, cmd];
    };
    for (let i = 0; i < 400 && s.phase.t !== 'over'; i++) {
      // 別の卓で通った操作を、そのままこちらに送りつける
      const alien = step(other);
      if (alien) {
        apply(other, ...alien);
        const seat = Math.floor(rnd() * n);
        const before = structuredClone(s);
        try {
          apply(structuredClone(s), seat, alien[1]);
        } catch (e) {
          expect(e).toBeInstanceOf(Refusal);
          refused++;
          expect(() => apply(s, seat, alien[1])).toThrow();
          expect(s).toEqual(before);
        }
      }
      const mine = step(s);
      if (mine) apply(s, ...mine);
    }
  }
  expect(refused).toBeGreaterThan(1000);
});
