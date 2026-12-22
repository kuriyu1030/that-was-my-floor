// 紙が指とホイールで動くかの試験。開ける紙を順に開き、はみ出している物を実際に動かす。
//   npm run dev   を動かしてから
//   node e2e/scroll.ts [http://localhost:5173/] [webkit]
import { chromium, webkit } from 'playwright';
import type { Browser, Page } from 'playwright';
import { decide } from '../src/cpu/brain.ts';
import { recall } from '../src/play/past.ts';
import { waiting } from '../src/rules/can.ts';
import { apply, start } from '../src/rules/flow.ts';
import { SIX } from '../src/rules/house.ts';
import { look } from '../src/rules/look.ts';
import { create } from '../src/rules/state.ts';

const url = process.argv[2] ?? 'http://localhost:5173/';
const safari = process.argv[3] === 'webkit';
const bad: string[] = [];
let moved = 0;
let seen = 0;

/** 3日目の、自分の番まで進んだ対局。端末に残っている物と同じ形 */
const half = ((): string => {
  const s = create({ n: 4, rule: SIX, seed: 'scroll' });
  let past = recall([], start(s));
  while (s.day < 3 || s.phase.t !== 'turn' || s.phase.seat !== 0 || s.phase.sub) {
    const seat = waiting(s)[0]!;
    past = recall(past, apply(s, seat, decide(look(s, seat), seat, Math.random)));
  }
  return JSON.stringify({ s, players: [0, 1, 2, 3].map((who) => ({ name: `人${who}`, who, cpu: who > 0, on: true })), me: 0, when: Date.now(), past });
})();

/** いま開いている紙が、はみ出しているなら動かせるか。外を押すと閉じる物は、それも見る */
async function check(p: Page, what: string): Promise<void> {
  const box = p.locator('.veil .sheet .in').last();
  await box.waitFor({ timeout: 8000 });
  await p.waitForTimeout(320);
  seen++;
  const { over, x, y } = await box.evaluate((e) => {
    e.scrollTop = 0;
    const r = e.getBoundingClientRect();
    return { over: e.scrollHeight - e.clientHeight, x: r.x + r.width / 2, y: r.y + r.height * 0.7 };
  });
  if (over < 3) return;
  const top = (): Promise<number> => box.evaluate((e) => e.scrollTop);
  await p.mouse.move(x, y);
  await p.mouse.wheel(0, 200);
  await p.waitForTimeout(250);
  if (!(await top())) bad.push(`${what}: ホイールで動かない`);
  else moved++;
  if (await p.evaluate(() => navigator.maxTouchPoints > 0)) {
    await box.evaluate((e) => { e.scrollTop = 0; });
    const c = await p.context().newCDPSession(p);
    await c.send('Input.synthesizeScrollGesture', { x, y, yDistance: -120, speed: 1200, gestureSourceType: 'touch' });
    await p.waitForTimeout(150);
    if (!(await top())) bad.push(`${what}: 指で動かない`);
    else moved++;
    await c.detach();
  }
}
const press = (p: Page, name: string | RegExp): Promise<void> => p.getByRole('button', { name }).last().click({ timeout: 8000 });
const shut = async (p: Page): Promise<void> => { await p.locator('.sheet .x').last().click(); await p.waitForTimeout(150); };

async function tour(b: Browser, name: string, w: number, h: number, touch: boolean): Promise<void> {
  // WebKit は、指の設定にするとホイールを送れない
  const c = await b.newContext({ viewport: { width: w, height: h }, ...(touch && !safari ? { hasTouch: true, isMobile: true } : {}), locale: 'ja-JP' });
  const p = await c.newPage();
  p.on('pageerror', (e) => bad.push(`${name}: ${e.message}`));
  await p.goto(url);
  await p.getByRole('button', { name: 'ひとりで遊ぶ' }).waitFor({ timeout: 25_000 });
  const book = async (where: string): Promise<void> => {
    for (const t of ['流れ', '札', '道具と天気']) {
      await p.getByRole('tab', { name: t }).click();
      await check(p, `${name} ${where}の遊び方「${t}」`);
    }
  };
  await press(p, '遊び方');
  await book('題字');
  // 紙の外を押しても閉じる
  await p.mouse.click(4, h / 2);
  if (await p.locator('.sheet').count()) { bad.push(`${name}: 紙の外を押しても閉じない`); await shut(p); }
  for (const x of ['設定', '記録', 'みんなで遊ぶ']) {
    await press(p, x);
    await check(p, `${name} ${x}`);
    if (x === '設定') { await press(p, /この作品/); await check(p, `${name} この作品について`); }
    await shut(p);
  }
  await press(p, 'ひとりで遊ぶ');
  await p.waitForTimeout(200);
  if (await p.getByRole('button', { name: 'すぐに遊ぶ' }).count()) await press(p, 'すぐに遊ぶ');
  await check(p, `${name} ひとりで遊ぶ`);
  await press(p, '漂流する');
  await p.locator('.toolpick').waitFor({ timeout: 25_000 });
  await check(p, `${name} 道具選び`);
  await press(p, 'メニュー').catch(() => {});
  if (await p.locator('.sheet.menu').count()) {
    await press(p, '遊び方を見る');
    await book('対局中');
  }
  // 読み返す紙は、開いたときに、いちばん新しい所が見えている
  await p.evaluate((x) => localStorage.setItem('yuka.solo', x), half);
  await p.goto(url);
  await p.getByRole('button', { name: /続きから/ }).click({ timeout: 25_000 });
  await p.getByRole('button', { name: /これまでの出来事を見る/ }).click({ timeout: 25_000 });
  await p.waitForTimeout(400);
  const left = await p.locator('.sheet.log .in').evaluate((e) => [e.scrollHeight - e.clientHeight, e.scrollHeight - e.clientHeight - e.scrollTop]);
  if (left[0]! < 100 || left[1]! > 3) bad.push(`${name} これまで: 開いたときに、最新の所が見えていない ${left.join(' / ')}`);
  await check(p, `${name} これまで`);
  await shut(p);
  await c.close();
}

const t0 = Date.now();
const b = await (safari ? webkit : chromium).launch();
const list: [string, number, number, boolean][] = [['小さい電話', 320, 568, true], ['横にした電話', 667, 375, true], ['低い窓', 1100, 560, false]];
await Promise.all(list.map(([n, w, h, t]) => tour(b, n, w, h, t).catch((e: Error) => { bad.push(`${n}: ${e.message.split('\n')[0]}`); })));
await b.close();
console.log(`紙${seen}枚、動かした回数${moved}`, bad.length ? `\n問題 ${bad.length}件\n${bad.join('\n')}` : '問題なし', `(${((Date.now() - t0) / 1000).toFixed(0)}秒)`);
process.exit(bad.length ? 1 : 0);
