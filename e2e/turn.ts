// 番の段階の試験。まちがえて押しても番が終わらないか、前の段階へ戻れるかを、画面のボタンだけで確かめる。
//   npm run dev   を動かしてから
//   node e2e/turn.ts [http://localhost:5173/] [webkit]
import { chromium, webkit } from 'playwright';
import type { Browser } from 'playwright';
import { SIX } from '../src/rules/house.ts';
import { Table } from '../tests/table.ts';

const url = process.argv[2] ?? 'http://localhost:5173/';
const safari = process.argv[3] === 'webkit';
const bad: string[] = [];

/** 2日目の午前、自分の番から。ほかの人とは別の島にいて、水筒と雨水タンクと金塊を持っている */
const game = ((): string => {
  const t = new Table({ n: 4, rule: SIX, seed: 'turn' });
  t.board({ D1: '?F', C2: '?H', D5: '?L', C6: '?W', F5: '?A', G4: '?F', B5: '?X', A4: '?W' });
  t.turn(0);
  t.deal(0, 'WRG');
  Object.assign(t.s.seats[0]!, { water: 0, food: 2, tool: null });
  return JSON.stringify({ s: t.s, players: [0, 1, 2, 3].map((who) => ({ name: `人${who}`, who, cpu: who > 0, on: true })), me: 0, when: Date.now(), past: [] });
})();

async function turn(b: Browser, name: string, w: number, h: number, touch: boolean): Promise<void> {
  const c = await b.newContext({ viewport: { width: w, height: h }, ...(touch ? { hasTouch: true, isMobile: true } : {}), locale: 'ja-JP' });
  const p = await c.newPage();
  p.setDefaultTimeout(9000);
  p.on('pageerror', (e) => bad.push(`${name}: ${e.message}`));
  await p.addInitScript((x) => { localStorage.setItem('yuka.solo', x); localStorage.setItem('yuka.record', '{"learned":true}'); }, game);
  await p.goto(url);
  await p.getByRole('button', { name: /続きから/ }).click({ timeout: 25_000 });

  const now = p.locator('.road .now');
  const at = async (leg: string, what: string): Promise<void> => {
    await p.waitForFunction((x) => document.querySelector('.road .now')?.textContent?.includes(x) && !document.querySelector('.legs.wait'), leg)
      .catch(async () => bad.push(`${name} ${what}: 「${leg}」の段階のはずが「${await now.textContent({ timeout: 500 }).catch(() => 'なし')}」`));
  };
  const act = (x: string) => p.locator('.tray .acts').getByRole('button', { name: x, exact: true });
  const press = async (x: string): Promise<void> => {
    await p.waitForTimeout(420);
    await act(x).click();
  };
  const back = async (x: string): Promise<void> => {
    await p.waitForTimeout(420);
    await p.locator('.road .back button', { hasText: x }).click();
  };
  const water = (n: number, what: string): Promise<void> => p.locator(`.self .pips.water[aria-label="水${n}"]`).waitFor().catch(() => { bad.push(`${name} ${what}: 水が${n}になっていない`); });
  /** その札の紙に出ているボタン */
  const card = async (x: string): Promise<string[]> => {
    await p.locator('.fan').getByRole('button', { name: x, exact: true }).click();
    const list = await p.locator('.cardsheet .acts .btn').allInnerTexts();
    await p.locator('.cardsheet .x').click();
    await p.waitForTimeout(200);
    return list.map((s) => s.trim());
  };
  const same = (a: unknown, b: unknown, what: string): void => { if (JSON.stringify(a) !== JSON.stringify(b)) bad.push(`${name} ${what}: ${JSON.stringify(a)}`); };

  await at('歩く', '番の始まり');
  same(await card('水筒'), [], '歩く段階では、札にボタンが出ない');
  same(await p.locator('.tray .acts .btn').allInnerTexts(), ['歩かない'], '歩く段階で押せる物');
  // 続けて2度押しても、段階は1つしか進まない
  await p.waitForTimeout(420);
  const r = (await act('歩かない').boundingBox())!;
  for (let i = 0; i < 2; i++) {
    if (touch) await p.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2);
    else await p.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
    await p.waitForTimeout(60);
  }
  await p.waitForTimeout(500);
  await at('行動', '「歩かない」を2度押したあと');
  await back('歩く');
  await at('歩く', '行動から戻る');
  await press('歩かない');
  await at('行動', 'もう一度進む');
  // 行動は、確かめてから決まる
  await press('水をくむ');
  await press('やめる');
  await at('行動', '水をくむのをやめる');
  await water(0, 'やめたあと');
  await press('行動しない');
  await at('手札', '行動しない');
  await back('行動');
  await at('行動', '手札から戻る');
  await press('水をくむ');
  await press('水を2つくむ');
  await at('手札', '水をくんだあと');
  await water(2, 'くんだあと');
  if (await p.locator('.road .back').count()) bad.push(`${name}: 済んだ段階に戻れてしまう`);
  // 床として置けるのは、施設だけ
  same(await card('水筒'), ['飲む', '箱2つにばらす'], '水筒でできること');
  same(await card('雨水タンク'), ['床として置く', '箱2つにばらす'], '雨水タンクでできること');
  same(await card('金塊'), ['箱2つにばらす'], '金塊でできること');
  await p.locator('.fan').getByRole('button', { name: '水筒', exact: true }).click();
  await p.locator('.cardsheet').getByRole('button', { name: '飲む' }).click();
  await water(3, '飲んだあと');
  // することがなくなっても、自分で終えるまで番は続く
  await at('終える', '札を使ったあと');
  await p.waitForTimeout(2500);
  await at('終える', '何もしないで待ったあと');
  await press('番を終える');
  await p.waitForFunction(() => !document.querySelector('.road')).catch(() => bad.push(`${name}: 番を終えても、次の人に回らない`));
  await c.close();
}

const t0 = Date.now();
const b = await (safari ? webkit.launch() : chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] }));
const list: [string, number, number, boolean][] = [['縦の電話', 390, 844, true], ['小さい電話', 360, 560, true], ['横にした電話', 667, 331, true], ['PC', 1440, 900, false]];
await Promise.all(list.map(([n, w, h, t]) => turn(b, n, w, h, t).catch((e: Error) => { bad.push(`${n}: ${e.message.split('\n').slice(0, 3).join(' ')}`); })));
await b.close();
console.log(`番の段階、${list.length}通りの大きさで`, bad.length ? `\n問題 ${bad.length}件\n${bad.join('\n')}` : '問題なし', `(${((Date.now() - t0) / 1000).toFixed(0)}秒)`);
process.exit(bad.length ? 1 : 0);
