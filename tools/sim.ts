// CPU 同士を大量に対戦させ、ルールの具合を数字で見る。
//   node tools/sim.ts --games 400 --n 4 --rule six
//   一部だけ変えて比べる: --set '{"gale":false}'
import { cpus } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { decide, maybePitch } from '../src/cpu/brain.ts';
import type { Nature } from '../src/cpu/brain.ts';
import { linkedToSos, supply, waiting } from '../src/rules/can.ts';
import { apply, start } from '../src/rules/flow.ts';
import type { Ev } from '../src/rules/flow.ts';
import { islands } from '../src/rules/grid.ts';
import { look } from '../src/rules/look.ts';
import { create, next, seedRng } from '../src/rules/state.ts';
import type { Rule } from '../src/rules/state.ts';
import { RULES } from '../src/rules/house.ts';

export interface Tally { [k: string]: number }

export function play(rule: Rule, n: number, seed: string, natures: Nature[], sum: Tally): number[] {
  const add = (k: string, v = 1): void => { sum[k] = (sum[k] ?? 0) + v; };
  const s = create({ n, rule, seed });
  const rng = seedRng(`cpu-${seed}`);
  const rnd = (): number => next(rng);
  const see = (evs: Ev[]): void => {
    for (const e of evs) {
      add(`ev.${e.e}`);
      if (e.e === 'use') add(`use.${e.kind}`);
      if (e.e === 'toolset') add(`tool.${e.only ? Object.values(e.only)[0]!.tool : ''}`);
      if (e.e === 'meal' && e.lack) add('lack', e.lack);
      if (e.e === 'gain' && e.why === 'gather') add('gather');
      if (s.day === rule.days && (e.e === 'lay' || e.e === 'scrap' || (e.e === 'use' && e.kind === 'B'))) add(`last.${e.e}`);
      if (e.e === 'turn') {
        const isles = islands(s.floors).filter((i) => s.seats.some((p) => i.has(p.at)));
        add('isles', isles.length);
        add('floors', Object.keys(s.floors).length);
        add('hand', s.seats.reduce((a, p) => a + p.hand.length, 0) / n);
        if (supply(s) < 2) add('dry');
        if (s.day === rule.days && e.half === 0) {
          add('eve');
          if (!linkedToSos(s, e.seat)) add('cut');
        }
      }
    }
  };
  see(start(s));
  let steps = 0;
  while (s.phase.t !== 'over') {
    if (++steps > 30000) throw new Error(`終わらない ${seed}`);
    if (s.phase.t === 'turn' && !s.phase.sub && s.phase.step < 3) {
      for (let i = 0; i < n; i++) {
        if (i === s.phase.seat || rnd() > 0.12 * natures[i]!.warmth) continue;
        const c = maybePitch(look(s, i), i, rnd, natures[i]);
        if (c) see(apply(s, i, c));
      }
    }
    const seat = waiting(s)[0]!;
    const t0 = performance.now();
    const cmd = decide(look(s, seat), seat, rnd, natures[seat]);
    const dt = performance.now() - t0;
    add('ms', dt);
    add('think');
    if (dt > (sum.msMax ?? 0)) sum.msMax = dt;
    try {
      see(apply(s, seat, cmd));
    } catch (e) {
      throw new Error(`${seed} 席${seat} ${JSON.stringify(cmd)}: ${(e as Error).message}\n${JSON.stringify(s.phase)}`);
    }
  }
  const { lines, winners } = s.phase.result;
  add('games');
  add('players', n);
  add('saved', lines.filter((l) => l.saved).length);
  if (!winners.length) add('allLost');
  if (winners.length > 1) add('draw');
  add('nobook', s.seats.filter((p) => p.booked === 'no').length);
  add('weak', s.seats.filter((p) => p.tired > 1).length);
  add('mailed', s.seats.filter((p) => p.mail >= 0).length);
  add('score', lines.reduce((a, l) => a + l.total, 0));
  for (const l of lines) add('zero', l.hand + l.mail <= 2 ? 1 : 0);
  const alive = lines.filter((l) => l.saved).map((l) => l.total).sort((a, b) => b - a);
  if (alive.length > 1) {
    add('margin', alive[0]! - alive[1]!);
    add('spread', alive[0]! - alive[alive.length - 1]!);
    add('spreadN');
  }
  add('steps', steps);
  // 初日の先手から数えた順番ごとの勝ち
  const first = (s.first - (rule.days - 1) % n + n * 10) % n;
  return winners.map((w) => (w - first + n) % n).concat(winners.map((w) => 100 + w));
}

const arg = (k: string, d: string): string => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1]! : d;
};

if (!isMainThread && workerData?.sim) {
  const { rule, n, from, to, natures, tag } = workerData as { rule: Rule; n: number; from: number; to: number; natures: Nature[]; tag: string };
  const sum: Tally = {};
  for (let g = from; g < to; g++) {
    // 席の有利不利と性格を混ぜないよう、性格の並びを1つずつずらす
    const nat = natures.map((_, i) => natures[(i + g) % n]!);
    for (const w of play(rule, n, `${tag}-${g}`, nat, sum)) {
      if (w < 100) sum[`win.${w}`] = (sum[`win.${w}`] ?? 0) + 1;
      else {
        const k = `nat.${(w - 100 + g) % n}`;
        sum[k] = (sum[k] ?? 0) + 1;
      }
    }
  }
  parentPort!.postMessage(sum);
}

export async function run(rule: Rule, n: number, games: number, natures: Nature[], tag = 'g', most = 4): Promise<Tally> {
  const k = Math.min(cpus().length - 2, most, Math.max(1, Math.ceil(games / 10)));
  const jobs = Array.from({ length: k }, (_, i) => new Promise<Tally>((ok, ng) => {
    const w = new Worker(new URL(import.meta.url), {
      workerData: { sim: true, rule, n, natures, tag, from: Math.floor((games * i) / k), to: Math.floor((games * (i + 1)) / k) },
    });
    w.on('message', ok);
    w.on('error', ng);
  }));
  const sum: Tally = {};
  for (const t of await Promise.all(jobs)) {
    for (const key in t) sum[key] = key === 'msMax' ? Math.max(sum[key] ?? 0, t[key]!) : (sum[key] ?? 0) + t[key]!;
  }
  return sum;
}

if (isMainThread && process.argv[1]?.endsWith('sim.ts')) {
  const n = Number(arg('n', '4'));
  const games = Number(arg('games', '200'));
  const rule: Rule = { ...RULES[arg('rule', 'six')]!, ...(JSON.parse(arg('set', '{}')) as Partial<Rule>) };
  const base: Nature = { spite: 0.35, warmth: 0.5, care: 1, noise: 0.05 };
  const natures = Array.from({ length: n }, () => ({ ...base }));
  const t = await run(rule, n, games, natures, 'g', Number(arg('jobs', '4')));
  const g = t.games!;
  const turns = t['ev.turn']!;
  const f = (x: number | undefined, d = 2): string => ((x ?? 0)).toFixed(d);
  const per = (key: string): string => f((t[key] ?? 0) / g, 1);
  console.log(`ルール ${rule.id} / ${n}人 / ${g}局`);
  console.log(`救助 ${f((100 * t.saved!) / t.players!, 1)}%  道なし ${f((100 * (t.nobook ?? 0)) / t.players!, 1)}%  衰弱 ${f((100 * (t.weak ?? 0)) / t.players!, 1)}%  全滅 ${f((100 * (t.allLost ?? 0)) / g, 1)}%  同点 ${f((100 * (t.draw ?? 0)) / g, 1)}%`);
  console.log(`平均点 ${f(t.score! / t.players!)}  1位と2位の差 ${f(t.margin! / t.spreadN!)}  1位と最下位の差 ${f(t.spread! / t.spreadN!)}  中間便 ${f((100 * (t.mailed ?? 0)) / t.players!, 1)}%  宝なし ${f((100 * (t.zero ?? 0)) / t.players!, 1)}%`);
  console.log(`順番ごとの勝ち ${Array.from({ length: n }, (_, i) => f((100 * (t[`win.${i}`] ?? 0)) / g, 1)).join(' / ')} %`);
  console.log(`有人島 ${f(t.isles! / turns)}  床 ${f(t.floors! / turns, 1)}  手札 ${f(t.hand! / turns)}`);
  console.log(`1局あたり: 取る ${per('ev.take')} 浮かべる ${per('ev.float')} 調達 ${per('gather')} 見送り ${per('ev.rest')} / 分断 ${per('ev.split')} 接続 ${per('ev.join')} / 取引 ${per('ev.deal')}（提案 ${per('ev.dealOpen')} 持ちかけ ${per('ev.pitch')} 断り ${per('ev.dealShut')}）`);
  console.log(`手札: ${['W', 'F', 'X', 'A', 'B', 'H'].map((k) => `${k}${per(`use.${k}`)}`).join(' ')} 置く ${per('ev.lay')} 解体 ${per('ev.scrap')} / 道具: クレーン ${per('ev.crane')} 潜水 ${per('ev.dive')} 銛 ${per('ev.harpoon')}`);
  console.log(`施設 ${per('ev.work')} 回復 ${per('ev.heal')} 欠乏 ${per('lack')} 嵐 ${per('ev.storm')} 山切れの番 ${f((100 * (t.dry ?? 0)) / turns, 1)}%`);
  console.log(`最後の日: 午前の番のはじめに道なし ${f((100 * (t.cut ?? 0)) / t.eve!, 1)}% / 置く ${per('last.lay')} 解体 ${per('last.scrap')} 渡し舟 ${per('last.use')}`);
  console.log(`思考 平均 ${f(t.ms! / t.think!, 3)}ms 最大 ${f(t.msMax, 1)}ms  1局 ${f(t.steps! / g, 0)}手`);
}
