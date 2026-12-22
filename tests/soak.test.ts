// 無作為な対局を大量に流し、どの時点でも壊れていないことを確かめる
import { expect, test } from 'vitest';
import { CARD_TOTAL, WEATHER_TOTAL } from '../src/rules/cards.ts';
import { waiting } from '../src/rules/can.ts';
import { Refusal, apply, start } from '../src/rules/flow.ts';
import type { Cmd, Ev } from '../src/rules/flow.ts';
import { look, lookEv } from '../src/rules/look.ts';
import { PLAN, create, next, seedRng, shuffle } from '../src/rules/state.ts';
import type { Rule, State } from '../src/rules/state.ts';
import { randomCmd, randomPitch } from './random.ts';

function cardsOf(s: State): number[] {
  const p = s.phase;
  const u = p.t === 'turn' ? p.sub : null;
  return [
    ...s.deck, ...s.pile,
    ...Object.values(s.floors).filter((f) => f.t === 'C').map((f) => f.n),
    ...s.seats.flatMap((q) => [...q.hand, ...(q.snare >= 0 ? [q.snare] : []), ...(q.mail >= 0 ? [q.mail] : [])]),
    ...(u?.t === 'scrap' ? [u.stuff, u.got] : u?.t === 'crane' || u?.t === 'dive' ? u.cards : []),
  ];
}

function sound(s: State): void {
  const c = cardsOf(s);
  expect(c.length).toBe(CARD_TOTAL);
  expect(new Set(c).size).toBe(CARD_TOTAL);
  const p = s.phase;
  const sk = [...s.skies, ...s.skyPile, ...(p.t === 'dawn' && p.ev >= 0 ? [p.ev] : [])];
  expect(new Set(sk).size).toBe(WEATHER_TOTAL);
  expect(sk.length).toBe(WEATHER_TOTAL);
  expect(Object.values(s.floors).filter((f) => f.t !== 'C').length).toBe(s.n + 1);
  for (const q of s.seats) {
    expect(s.floors[q.at]).toBeTruthy();
    expect(q.water >= 0 && q.water <= 3 && q.food >= 0 && q.food <= 3 && q.tired >= 0).toBe(true);
  }
  if (p.t !== 'over') expect(waiting(s).length).toBeGreaterThan(0);
}

/** seat に見えないはずの札を入れ替えても、seat の画面はまったく変わらないこと */
function sealed(s: State, seat: number, rng: [number, number, number, number]): void {
  const t = structuredClone(s);
  const p = t.phase;
  const u = p.t === 'turn' ? p.sub : null;
  const shown = new Set<number>();
  // 表で出している札と、使おうとしている無線機は公開されている
  const gives = [
    ...(u?.t === 'deal' ? [{ who: p.t === 'turn' && u.by === 0 ? p.seat : u.who, terms: u.terms }] : []),
    ...(p.t === 'turn' ? p.pitches : []),
  ];
  for (const x of gives) for (const c of x.terms.give.cards) if (c.up) shown.add(c.id);
  if (u?.t === 'deal' && u.radio >= 0) shown.add(u.radio);
  const spots: { get: () => number; set: (n: number) => void }[] = [];
  const list = (a: number[]): void => a.forEach((id, i) => {
    if (!shown.has(id)) spots.push({ get: () => a[i]!, set: (n) => { a[i] = n; } });
  });
  list(t.deck);
  t.seats.forEach((q, i) => i !== seat && list(q.hand));
  for (const f of Object.values(t.floors)) {
    if (f.t === 'C' && !f.up && !(f.seen & (1 << seat))) spots.push({ get: () => f.n, set: (n) => { f.n = n; } });
  }
  if (u?.t === 'dive' && p.t === 'turn' && p.seat !== seat) list(u.cards);
  const ids = spots.map((x) => x.get());
  const map = new Map<number, number>();
  shuffle(rng, [...ids]).forEach((id, i) => {
    map.set(ids[i]!, id);
    spots[i]!.set(id);
  });
  for (const x of gives) {
    if (x.who !== seat) for (const c of x.terms.give.cards) if (!c.up) c.id = map.get(c.id) ?? c.id;
  }
  shuffle(rng, t.skies);
  t.rng = [1, 2, 3, 4];
  t.seats.forEach((q, i) => {
    if (i === seat) return;
    if (!q.toolUsed && q.tool) q.tool = 'dive';
    if (q.wish) q.wish = 'X';
  });
  if (p.t === 'tools') p.pick = p.pick.map((x, i) => (i === seat ? x : null));
  if (p.t === 'dawn' || p.t === 'dusk') p.ans = p.ans.map((x, i) => (i === seat ? x : null));
  expect(look(t, seat)).toEqual(look(s, seat));
}

/** 終わったら全員の手札を公開するので、秘密の検査はしない */
const done = (s: State): boolean => s.phase.t === 'over';

const SHORT: Rule = { ...PLAN, id: 'short', days: 6, mail: 3, toolDays: [1, 4], start: 2, floatLast: false, wish: true, brisk: true };

test.each([
  ['計画書どおり', PLAN, 260],
  ['短い航海・頼まれ物あり', SHORT, 260],
])('%s のルールで無作為に指し切る', (_name, rule, games) => {
  for (let g = 0; g < games; g++) {
    const n = 2 + (g % 3);
    const s = create({ n, rule, seed: `soak-${rule.id}-${g}` });
    const rng = seedRng(`moves-${g}`);
    const rnd = (): number => next(rng);
    const log: Ev[] = [...start(s)];
    let steps = 0;
    while (s.phase.t !== 'over') {
      if (++steps > 20_000) throw new Error(`終わらない: ${g}`);
      if (rnd() < 0.1) {
        const from = Math.floor(rnd() * n);
        const pitch = randomPitch(look(s, from), from, rnd);
        if (pitch) apply(s, from, pitch);
      }
      const w = waiting(s);
      const seat = w[Math.floor(rnd() * w.length)]!;
      const cmd: Cmd = randomCmd(look(s, seat), seat, rnd);
      try {
        log.push(...apply(s, seat, cmd));
      } catch (e) {
        throw new Error(`${g}局目 ${steps}手: 席${seat} ${JSON.stringify(cmd)} → ${(e as Error).message}`);
      }
      sound(s);
      if (steps % 7 === 0 && !done(s)) sealed(s, Math.floor(rnd() * n), rng);
    }
    expect(log.filter((e) => e.e === 'turn')).toHaveLength(rule.days * 2 * n);
    expect(log.filter((e) => e.e === 'die')).toHaveLength(rule.days - 1);
    expect(log.filter((e) => e.e === 'book')).toHaveLength(n);
    // 本人にだけ見せる中身が、ほかの席の記録に混ざらない
    for (const e of log) {
      if (!e.only) continue;
      for (let i = 0; i < n; i++) {
        const v = lookEv(e, i);
        expect('only' in v).toBe(false);
      }
      expect('only' in lookEv(e, -1)).toBe(false);
    }
  }
});

test('断られた操作は、状態を1つも変えない', () => {
  let refused = 0;
  for (let g = 0; g < 60; g++) {
    const n = 2 + (g % 3);
    const s = create({ n, rule: PLAN, seed: `refuse-${g}` });
    const other = create({ n, rule: PLAN, seed: `other-${g}` });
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
