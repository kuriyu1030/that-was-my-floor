// art/ の絵を headless Chromium で描いて画像にする。
//   node tools/bake.ts               … 全部を public/art へ
//   node tools/bake.ts --look 名前,…  … 見本だけを shots/ へ（--scale で倍率）
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { rolldown } from 'rolldown';

const arg = (k: string, d = ''): string => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1]! : d;
};

const bundle = await rolldown({ input: 'art/main.ts' });
const { output } = await bundle.generate({ format: 'iife', name: 'Art' });
const code = output[0].code;
const browser = await chromium.launch();

const open = async () => {
  const page = await browser.newPage();
  page.on('pageerror', (e) => { console.error(String(e)); process.exitCode = 1; });
  await page.setContent('<!doctype html><meta charset="utf-8"><body></body>');
  await page.evaluate(async (list) => {
    for (const [name, data] of list) {
      const f = new FontFace(name!, `url(data:font/ttf;base64,${data})`);
      document.fonts.add(await f.load());
    }
  }, (['Kanban', 'Katsuji'] as const).map((n) => [n, readFileSync(`.cache/fonts/${n === 'Kanban' ? 'head' : 'body'}.ttf`).toString('base64')]));
  await page.addScriptTag({ content: code });
  return page;
};
type Out = { name: string; data: string }[];
const save = (dir: string, out: Out): void => {
  mkdirSync(dir, { recursive: true });
  for (const o of out) {
    const buf = Buffer.from(o.data.slice(o.data.indexOf(',') + 1), 'base64');
    // 位置の一覧は、画面側のコードが読む
    const to = o.name === 'icons.json' ? 'src/ui' : o.name.endsWith('.json') ? 'src/scene' : dir;
    writeFileSync(`${to}/${o.name}`, buf);
    console.log(`${to}/${o.name} ${(buf.length / 1024).toFixed(0)}KB`);
  }
};

const look = arg('look');
if (look) {
  const page = await open();
  const out = await page.evaluate(([n, s]) => (globalThis as any).Art.look(n!.split(','), Number(s)), [look, arg('scale', '3')]) as Out;
  save('shots', out);
} else {
  // 仕事を分けて、いくつかの窓で同時に焼く
  const first = await open();
  const jobs = (arg('only') ? arg('only').split(',') : await first.evaluate(() => (globalThis as any).Art.jobs())) as string[];
  const pages = [first, ...(await Promise.all(Array.from({ length: Math.min(5, jobs.length) - 1 }, open)))];
  await Promise.all(pages.map(async (page) => {
    for (let j = jobs.shift(); j; j = jobs.shift()) {
      save('public/art', await page.evaluate((x) => (globalThis as any).Art.bake(x), j) as Out);
    }
  }));
}
await browser.close();
