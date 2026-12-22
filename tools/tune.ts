// CPU の評価の重みを自動対戦で鍛える（交差エントロピー法）。
//   node tools/tune.ts --rule six --gens 8 --pop 20 --games 48
// 候補1人 対 いまの王者3人 で戦わせ、上位の候補の平均へ寄せていく。
import { readFileSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { WEIGHTS, decide } from '../src/cpu/brain.ts';
import type { Nature, Weights } from '../src/cpu/brain.ts';
import { waiting } from '../src/rules/can.ts';
import { apply, start } from '../src/rules/flow.ts';
import { RULES } from '../src/rules/house.ts';
import { look } from '../src/rules/look.ts';
import { create, next, seedRng } from '../src/rules/state.ts';
import type { Rule } from '../src/rules/state.ts';

const KEYS = Object.keys(WEIGHTS) as (keyof Weights)[];

/** 候補の成績。勝ち分に、点差をわずかに足して差を見やすくする */
function duel(rule: Rule, n: number, seed: string, mine: Nature, champ: Nature, seat: number): number {
  const s = create({ n, rule, seed });
  const rng = seedRng(`t-${seed}`);
  const rnd = (): number => next(rng);
  start(s);
  while (s.phase.t !== 'over') {
    const i = waiting(s)[0]!;
    apply(s, i, decide(look(s, i), i, rnd, i === seat ? mine : champ));
  }
  const { lines, winners } = s.phase.result;
  const pts = (l: typeof lines[0]): number => (l.saved ? l.total : -4);
  const me = pts(lines[seat]!);
  const rest = lines.filter((l) => l.seat !== seat).reduce((a, l) => a + pts(l), 0) / (n - 1);
  return (winners.includes(seat) ? 1 / winners.length : 0) * n + (me - rest) * 0.08;
}

if (!isMainThread) {
  const { rule } = workerData as { rule: Rule };
  parentPort!.on('message', (job: { id: number; mine: Nature; champ: Nature; from: number; to: number; tag: string }) => {
    let sum = 0;
    for (let g = job.from; g < job.to; g++) {
      const n = [4, 4, 3, 2][g % 4]!;
      sum += duel(rule, n, `${job.tag}-${g}`, job.mine, job.champ, g % n);
    }
    parentPort!.postMessage({ id: job.id, sum });
  });
} else {
  const arg = (k: string, d: string): string => {
    const i = process.argv.indexOf(`--${k}`);
    return i > 0 ? process.argv[i + 1]! : d;
  };
  const rule = RULES[arg('rule', 'six')]!;
  const gens = Number(arg('gens', '6'));
  const pop = Number(arg('pop', '20'));
  const games = Number(arg('games', '48'));
  const out = arg('out', 'sim-out/weights.json');
  const base: Nature = { spite: 0.35, warmth: 0.5, care: 1, noise: 0.02 };
  let mean: Weights = { ...WEIGHTS };
  try {
    if (arg('from', '')) mean = { ...mean, ...JSON.parse(readFileSync(arg('from', ''), 'utf8')) };
  } catch { /* なければ初期値から */ }
  const sd = Object.fromEntries(KEYS.map((k) => [k, Math.max(0.05, Math.abs(mean[k]) * Number(arg('sd', '0.35')))])) as Weights;
  const pool = Array.from({ length: Math.min(8, cpus().length - 2) }, () => new Worker(new URL(import.meta.url), { workerData: { rule } }));
  const jobs: { id: number; msg: object; ok: (n: number) => void }[] = [];
  const idle = [...pool];
  const pump = (): void => {
    while (idle.length && jobs.length) {
      const w = idle.pop()!;
      const j = jobs.shift()!;
      w.once('message', (m: { sum: number }) => { idle.push(w); j.ok(m.sum); pump(); });
      w.postMessage({ id: j.id, ...j.msg });
    }
  };
  const score = async (mine: Weights, champ: Weights, tag: string, total: number): Promise<number> => {
    const parts = Math.ceil(total / 12);
    const got = await Promise.all(Array.from({ length: parts }, (_, i) => new Promise<number>((ok) => {
      jobs.push({ id: i, ok, msg: { mine: { ...base, w: mine }, champ: { ...base, w: champ }, tag, from: i * 12, to: Math.min(total, (i + 1) * 12) } });
      pump();
    })));
    return got.reduce((a, b) => a + b, 0) / total;
  };
  const gauss = (): number => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
  let champ = { ...mean };
  for (let g = 0; g < gens; g++) {
    const t0 = Date.now();
    const cand = Array.from({ length: pop }, (_, i) => {
      const w = { ...mean };
      if (i) for (const k of KEYS) w[k] = Math.max(0, mean[k] + gauss() * sd[k]);
      return w;
    });
    const got = await Promise.all(cand.map((w) => score(w, champ, `g${g}`, games)));
    const rank = cand.map((w, i) => ({ w, q: got[i]! })).sort((a, b) => b.q - a.q).slice(0, Math.max(3, Math.round(pop / 4)));
    for (const k of KEYS) {
      const m = rank.reduce((a, r) => a + r.w[k], 0) / rank.length;
      const v = Math.sqrt(rank.reduce((a, r) => a + (r.w[k] - m) ** 2, 0) / rank.length);
      mean[k] = mean[k] * 0.3 + m * 0.7;
      sd[k] = Math.max(sd[k] * 0.5, sd[k] * 0.4 + v * 0.6);
    }
    const check = await score(mean, champ, `check${g}`, games * 4);
    console.log(`第${g + 1}世代 最良 ${rank[0]!.q.toFixed(3)} 平均どうし ${check.toFixed(3)}（1.0で互角） ${((Date.now() - t0) / 1000).toFixed(0)}秒`);
    if (check > 1.03) champ = { ...mean };
    writeFileSync(out, JSON.stringify(Object.fromEntries(KEYS.map((k) => [k, Number(mean[k].toFixed(3))])), null, 1));
  }
  const final = await score(mean, WEIGHTS, 'final', games * 8);
  console.log(`初期値に対して ${final.toFixed(3)}`);
  console.log(readFileSync(out, 'utf8').replace(/\n/g, ''));
  for (const w of pool) void w.terminate();
}
