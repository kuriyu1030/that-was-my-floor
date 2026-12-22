// 今日の天気の札の試験。左に出たまま、盤や手元を隠さず、次の朝に替わり、開き直しても残るかを確かめる。
//   npm run dev   を動かしてから
//   node e2e/sky.ts [http://localhost:5173/] [webkit]
import { chromium, webkit } from 'playwright';
import type { Browser } from 'playwright';
import type { Ev } from '../src/rules/flow.ts';
import type { Weather } from '../src/rules/cards.ts';
import { SIX } from '../src/rules/house.ts';
import { Table } from '../tests/table.ts';

const url = process.argv[2] ?? 'http://localhost:5173/';
const safari = process.argv[3] === 'webkit';
const bad: string[] = [];

/** 4人が、別々の島にいる2日目。朝の札は、島ごとに1枚。seat の番から始める */
const game = (seat: number, half: 0 | 1): string => {
  // 次の朝は、2、3、0、1の順にめくる。自分の島は濃霧なので、何も聞かれない
  const t = new Table({ n: 4, rule: SIX, seed: 'sky', dice: [1], skies: ['rain', 'shoal', 'fog', 'shoal'] });
  t.board({ D1: '?F', C2: '?H', D5: '?L', C6: '?W', F5: '?A', G4: '?F', B5: '?X', A4: '?W' });
  t.turn(seat, 2, half);
  for (const p of t.s.seats) Object.assign(p, { water: 3, food: 3, tool: null });
  const sky = (n: number, w: Weather): Ev => ({ e: 'sky', seats: [n], sky: w });
  const past: Ev[] = [{ e: 'day', day: 2, first: 1 }, sky(1, 'wreck'), sky(2, 'rain'), sky(3, 'clear'), sky(0, 'trader')];
  return JSON.stringify({ s: t.s, players: [0, 1, 2, 3].map((who) => ({ name: `人${who}`, who, cpu: who > 0, on: true })), me: 0, when: Date.now(), past });
};

async function sky(b: Browser, name: string, w: number, h: number, touch: boolean): Promise<void> {
  const c = await b.newContext({ viewport: { width: w, height: h }, ...(touch ? { hasTouch: true, isMobile: true } : {}), locale: 'ja-JP' });
  const p = await c.newPage();
  p.setDefaultTimeout(9000);
  p.on('pageerror', (e) => bad.push(`${name}: ${e.message}`));
  const box = p.locator('.today .skies');
  const say = (): Promise<string | null> => box.getAttribute('aria-label', { timeout: 25_000 });
  const same = (a: unknown, b: unknown, what: string): void => { if (JSON.stringify(a) !== JSON.stringify(b)) bad.push(`${name} ${what}: ${JSON.stringify(a)}`); };
  const open = async (save?: string): Promise<void> => {
    if (save) await p.evaluate((x) => { localStorage.setItem('yuka.solo', x); localStorage.setItem('yuka.record', '{"learned":true}'); }, save);
    await p.goto(url);
    await p.getByRole('button', { name: /続きから/ }).click({ timeout: 25_000 });
  };
  await p.goto(url);

  // 自分の番。歩ける先の目印が出ている
  await open(game(0, 0));
  same(await say(), '今日の天気。あなたの島は漂流商人、人1の島は難破船、人2の島は天の恵み、人3の島は透き通る海。', '自分の島の札が先頭');
  await p.locator('.mark').first().waitFor();
  await p.waitForTimeout(700);
  bad.push(...(await p.evaluate(() => {
    const list = [...document.querySelectorAll('.today .body')].map((e) => e.getBoundingClientRect());
    const T = { l: Math.min(...list.map((r) => r.left)), r: Math.max(...list.map((r) => r.right)), t: Math.min(...list.map((r) => r.top)), b: Math.max(...list.map((r) => r.bottom)) };
    const out: string[] = [];
    if (T.l < 0 || T.t < 0 || T.b > innerHeight || T.r > innerWidth / 2) out.push(`左に収まっていない ${JSON.stringify(T)}`);
    for (const [q, what] of [['.tray', '手元'], ['.cue', '「あなたの番」'], ['.days > *', '日付の帯'], ['.mate', '仲間の札'], ['.mark', '歩く先の目印']] as const) {
      for (const e of document.querySelectorAll(q)) {
        const r = e.getBoundingClientRect();
        if (r.left < T.r - 1 && r.right > T.l + 1 && r.top < T.b - 1 && r.bottom > T.t + 1) { out.push(`${what}と重なる`); break; }
      }
    }
    return out;
  })).map((x) => `${name}: ${x}`));
  // 押すと、大きな絵と効き目が読める
  await box.click();
  const li = p.locator('.skysheet li');
  same(await li.count(), 4, '紙に並ぶ札');
  same((await li.first().innerText()).split(/\s*\n\s*/), ['あなたの島', '漂流商人', '手札を1枚、中身の分からない札と替えてくれます。'], '紙の1枚目');
  await p.locator('.skysheet .x').click();
  await p.locator('.skysheet').waitFor({ state: 'detached' });

  // その日の最後の番から、次の朝まで。見終わるのを待たずに進める
  await open(game(1, 1));
  await say();
  await p.evaluate(() => { document.querySelector('.today .skies')!.setAttribute('data-old', ''); });
  const skip = setInterval(() => { void p.evaluate(() => document.querySelector<HTMLElement>('.cast .skip')?.click()).catch(() => {}); }, 300);
  await p.waitForFunction(() => document.querySelectorAll('.today .skies:not([data-old]) .slip').length === 4, null, { timeout: 50_000 }).catch(() => { bad.push(`${name}: 次の朝になっても、札が替わらない`); });
  clearInterval(skip);
  const fresh = await say();
  same(fresh, '今日の天気。あなたの島は濃霧、人2の島は天の恵み、人3の島は魚群、人1の島は魚群。', '次の朝の札');
  await p.waitForTimeout(500);
  // 開き直しても、同じ札が並ぶ
  await open();
  same(await say(), fresh, '開き直したあとの札');
  await c.close();
}

const t0 = Date.now();
const b = await (safari ? webkit.launch() : chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] }));
const list: [string, number, number, boolean][] = [['縦の電話', 390, 844, true], ['小さい電話', 360, 560, true], ['横にした電話', 667, 331, true], ['PC', 1440, 900, false], ['低い窓', 1100, 600, false]];
await Promise.all(list.map(([n, w, h, t]) => sky(b, n, w, h, t).catch((e: Error) => { bad.push(`${n}: ${e.message.split('\n').slice(0, 3).join(' ')}`); })));
await b.close();
console.log(`今日の天気の札、${list.length}通りの大きさで`, bad.length ? `\n問題 ${bad.length}件\n${bad.join('\n')}` : '問題なし', `(${((Date.now() - t0) / 1000).toFixed(0)}秒)`);
process.exit(bad.length ? 1 : 0);
