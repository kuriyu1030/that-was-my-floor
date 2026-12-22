// CPU がいつも決まりどおりの手を選び、最後まで遊べること
import { expect, test } from 'vitest';
import { decide, maybePitch } from '../src/cpu/brain.ts';
import { FOLK } from '../src/cpu/folk.ts';
import { waiting } from '../src/rules/can.ts';
import { apply, start } from '../src/rules/flow.ts';
import { SIX, TEN } from '../src/rules/house.ts';
import { look } from '../src/rules/look.ts';
import { PLAN, create, next, seedRng } from '../src/rules/state.ts';

test('どの性格のCPUも、断られる手を選ばない', () => {
  let saved = 0;
  let all = 0;
  for (let g = 0; g < 48; g++) {
    const n = 2 + (g % 3);
    const rule = [SIX, SIX, TEN, PLAN][g % 4]!;
    const s = create({ n, rule, seed: `cpu-${g}` });
    const rng = seedRng(`cpu-moves-${g}`);
    const rnd = (): number => next(rng);
    const nat = Array.from({ length: n }, (_, i) => FOLK[(g + i * 3) % FOLK.length]!.nature);
    start(s);
    let steps = 0;
    while (s.phase.t !== 'over') {
      if (++steps > 5000) throw new Error(`終わらない ${g}`);
      const asker = Math.floor(rnd() * n);
      if (rnd() < 0.2) {
        const c = maybePitch(look(s, asker), asker, rnd, nat[asker]);
        if (c) apply(s, asker, c);
      }
      const seat = waiting(s)[0]!;
      const cmd = decide(look(s, seat), seat, rnd, nat[seat]);
      try {
        apply(s, seat, cmd);
      } catch (e) {
        throw new Error(`${g}局目 席${seat} ${JSON.stringify(cmd)} → ${(e as Error).message}`);
      }
    }
    all += n;
    saved += s.phase.result.lines.filter((l) => l.saved).length;
  }
  expect(saved / all).toBeGreaterThan(0.8);
});
