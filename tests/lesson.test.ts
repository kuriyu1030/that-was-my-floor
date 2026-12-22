// 練習の台本が、いまのルールで最後まで進むか
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { Lesson } from '../src/play/lesson.ts';
import type { Push } from '../src/play/host.ts';
import { KIND_OF } from '../src/rules/cards.ts';
import type { Cmd } from '../src/rules/flow.ts';
import { SOS, at } from '../src/rules/grid.ts';

const make = (): Lesson => new Lesson('わたし', 0);
beforeAll(() => {
  vi.useFakeTimers();
  vi.stubGlobal('window', globalThis);
});
afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** 台本どおりに押す人 */
async function walk(l: Lesson, answer: (head: string, last: Push) => Cmd | null): Promise<Push> {
  let last!: Push;
  l.onPush = (p) => { last = p; };
  l.open();
  for (let i = 0; i < 60 && last.view.phase.t !== 'over'; i++) {
    l.idle();
    await vi.advanceTimersByTimeAsync(3500);
    if (!l.lock.acts.size) continue;
    const c = answer(l.lock.head, last);
    if (c) await l.send(c);
    else l.say(0);
  }
  l.close();
  return last;
}
const terms = (p: Push): Cmd => {
  const t = p.view.phase;
  if (t.t !== 'turn' || t.sub?.t !== 'deal') throw new Error('話が来ていない');
  return { c: 'agree', who: 1, ver: t.sub.ver, cards: [] };
};
const right = (float: number[], storm: number) => (head: string, p: Push): Cmd | null => {
  switch (head) {
    case '歩く': return { c: 'walk', to: at(0, -2) };
    case '取る': return { c: 'take', at: at(1, -2) };
    case '取引': return terms(p);
    case '取られる': return null;
    case '浮かべる': return { c: 'float', at: float };
    case '嵐': return { c: 'storm', at: storm };
    case '最後の日': return { c: 'scrap', card: KIND_OF.indexOf('F'), at: [at(0, -1)] };
    default: return { c: 'end' };
  }
};

test.each([
  ['2つ浮かべて、端を流す', [at(0, -1), at(1, -2)], at(1, -2)],
  ['1つだけ浮かべて、道を流す', [at(0, -1)], at(0, -1)],
  ['相手の側を流す', [at(0, -1)], at(1, 1)],
])('練習は最後まで進み、自分だけが帰れる: %s', async (_, float, storm) => {
  const end = await walk(make(), right(float, storm));
  const p = end.view.phase;
  if (p.t !== 'over') throw new Error(`終わらない: ${JSON.stringify(p)}`);
  expect(p.result.winners).toEqual([0]);
  expect(p.result.lines.map((l) => [l.saved, l.total])).toEqual([[true, 6], [false, -2]]);
});

test('台本とちがう操作は、理由を言って断る', async () => {
  const l = make();
  l.open();
  l.idle();
  await expect(l.send({ c: 'end' })).rejects.toThrow('光っている床');
  await l.send({ c: 'walk', to: at(0, -2) });
  await expect(l.send({ c: 'walk', to: SOS })).rejects.toThrow('となりの箱');
  l.close();
});
