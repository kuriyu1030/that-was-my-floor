// リンクの見出し画像と、入れるときの紹介画像を撮る。先に npm run dev を動かしておく。
//   node tools/card.ts [http://localhost:5173/]
import { chromium } from 'playwright';
import type { Page } from 'playwright';
import { decide } from '../src/cpu/brain.ts';
import { FOLK } from '../src/cpu/folk.ts';
import { recall, skies } from '../src/play/past.ts';
import { around, island } from '../src/rules/grid.ts';
import { waiting } from '../src/rules/can.ts';
import { apply, fill, start } from '../src/rules/flow.ts';
import type { Ev } from '../src/rules/flow.ts';
import { SIX } from '../src/rules/house.ts';
import { look } from '../src/rules/look.ts';
import { create, next, seedRng } from '../src/rules/state.ts';
import type { State } from '../src/rules/state.ts';

const url = process.argv[2] ?? 'http://localhost:5173/';
const cast = [0, 5, 6, 1];

/** 対局の途中と、そこまでの出来事 */
interface Scene { s: State; past: Ev[] }
/** CPUどうしの対局から、いちばん見栄えのする場面を選ぶ。score が0なら使わない */
const games: Scene[][] = Array.from({ length: 60 }, (_, k) => {
  const s = create({ n: 4, rule: SIX, seed: `card-${k}` });
  const rng = seedRng(`card-cpu-${k}`);
  const rnd = (): number => next(rng);
  const out: Scene[] = [];
  let past = recall([], start(s));
  while (s.phase.t !== 'over') {
    if (s.phase.t === 'turn' && (s.phase.seat === 0 || s.phase.sub)) out.push({ s: structuredClone(s), past });
    const seat = waiting(s)[0]!;
    past = recall(past, apply(s, seat, decide(look(s, seat), seat, rnd, FOLK[cast[seat]!]!.nature)));
  }
  return out;
});
function find(score: (s: State, skies: number) => number): Scene {
  let best: Scene | null = null;
  let top = 0;
  for (const x of games.flat()) {
    const n = score(x.s, skies(x.past).length);
    if (n > top) { top = n; best = x; }
  }
  if (!best) throw new Error('見つかりません');
  return best;
}
const mine = (s: State): boolean => s.phase.t === 'turn' && s.phase.seat === 0 && s.phase.step === 0 && !s.phase.sub;
const crowd = (s: State): number => { const isle = island(s.floors, s.seats[0]!.at); return s.seats.filter((p) => isle.has(p.at)).length; };
/** 駒が、同じマスや真下の人に隠れていない */
const apart = (s: State): boolean => s.seats.every((p, i) => s.seats.every((q, k) => i === k || (p.at !== q.at && around(p.at)[2] !== q.at)));
const open = (s: State): number => Object.values(s.floors).filter((f) => f.up && f.t === 'C').length;

const b = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
async function shoot(name: string, w: number, h: number, k: number, scene: Scene | null, after?: (p: Page) => Promise<void>): Promise<void> {
  const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: k, locale: 'ja-JP', hasTouch: w < h, isMobile: w < h });
  const p = await c.newPage();
  if (scene) {
    const keep = { ...scene, me: 0, when: Date.now(), players: cast.map((who, i) => ({ name: FOLK[who]!.name, who, cpu: i > 0, on: true })) };
    await p.addInitScript((x) => localStorage.setItem('yuka.solo', x), JSON.stringify(keep));
  }
  await p.goto(url);
  await p.getByRole('button', { name: 'ひとりで遊ぶ' }).waitFor({ timeout: 30_000 });
  if (scene) await p.getByRole('button', { name: '続きから' }).click();
  await after?.(p);
  await p.waitForTimeout(2200);
  // 撮る前に話しかけられたら、開き直す
  for (let i = 0; i < 8 && name !== 'shot-tall-2' && await p.locator('.sheet').count(); i++) {
    await p.reload();
    await p.getByRole('button', { name: '続きから' }).click();
    await p.waitForTimeout(2200);
  }
  await p.screenshot({ path: `public/art/${name}.jpg`, type: 'jpeg', quality: 86 });
  console.log(name);
}
const size = (s: State): number => Object.keys(s.floors).length;
const busy = find((s) => (mine(s) && apart(s) && s.day >= 2 && s.day <= 4 && crowd(s) >= 3 ? size(s) + open(s) * 2 + s.seats[0]!.hand.length * 3 : 0));
const talk = find((s) => {
  const t = s.phase;
  if (t.t !== 'turn' || t.sub?.t !== 'deal' || t.sub.who !== 0 || t.sub.by !== 0) return 0;
  const { give, want } = t.sub.terms;
  const can = fill(s.seats[0]!.hand, want) && s.seats[0]!.water >= want.water && s.seats[0]!.food >= want.food;
  return can && give.cards.length && want.cards.length && give.cards.every((c) => c.up) ? 20 + size(s) + open(s) : 0;
});
// 今日の天気が、2枚重なっている日
const wide = find((s, skies) => (mine(s) && apart(s) && s.day >= 3 && s.day <= 5 && skies === 2 && crowd(s) >= 2 && crowd(s) < 4 ? size(s) + open(s) * 2 + s.seats[0]!.hand.length * 3 : 0));
await Promise.all([
  shoot('card', 1200, 630, 1, null, async (p) => {
    await p.addStyleTag({ content: '.title nav { visibility: hidden; } .title h1 { width: 500px !important; left: 52px !important; top: 118px !important; }' });
  }),
  shoot('shot-tall-1', 390, 844, 2, busy),
  shoot('shot-tall-2', 390, 844, 2, talk),
  shoot('shot-wide-1', 1280, 720, 1.5, wide),
]);
await b.close();
