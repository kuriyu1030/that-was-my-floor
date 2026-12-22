// 画面を撮る。 node tools/shot.ts 名前=幅x高さ[@倍率]:URL …
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

mkdirSync('shots', { recursive: true });
const b = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
await Promise.all(process.argv.slice(2).map(async (a) => {
  const [, name, w, h, k, url] = /^([\w-]+)=(\d+)x(\d+)(?:@([\d.]+))?:(.+)$/.exec(a)!;
  const p = await b.newPage({ viewport: { width: Number(w), height: Number(h) }, deviceScaleFactor: Number(k ?? 1) });
  p.on('pageerror', (e) => console.error(name, String(e)));
  p.on('console', (m) => m.type() === 'error' && console.error(name, m.text()));
  await p.goto(url!);
  await p.waitForFunction(() => document.title === 'ready', null, { timeout: 20_000 }).catch(() => console.error(name, '準備が終わりません'));
  await p.waitForTimeout(900);
  await p.screenshot({ path: `shots/${name}.png` });
}));
await b.close();
