// 使う文字だけを抜き出した書体を public/fonts に作る。元の書体は .cache/fonts に置く。
//   node tools/fonts.ts
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import subsetFont from 'subset-font';
import { redraw } from './glyphs.ts';

const FROM = 'https://raw.githubusercontent.com/google/fonts/main/ofl';
const FONTS = {
  head: { ttf: 'wdxllubrifontjpn/WDXLLubrifontJPN-Regular.ttf', ofl: 'wdxllubrifontjpn/OFL.txt', name: 'WDXL Lubrifont JP N' },
  body: { ttf: 'shipporiantique/ShipporiAntique-Regular.ttf', ofl: 'shipporiantique/OFL.txt', name: 'Shippori Antique' },
} as const;

mkdirSync('.cache/fonts', { recursive: true });
mkdirSync('public/fonts', { recursive: true });
const fetchTo = async (path: string, to: string): Promise<void> => {
  if (existsSync(to)) return;
  const r = await fetch(`${FROM}/${path}`);
  if (!r.ok) throw new Error(`${path} ${r.status}`);
  writeFileSync(to, Buffer.from(await r.arrayBuffer()));
};
await Promise.all(Object.entries(FONTS).flatMap(([k, f]) => [fetchTo(f.ttf, `.cache/fonts/${k}.ttf`), fetchTo(f.ofl, `.cache/fonts/${k}-OFL.txt`)]));

// 画面に出る文字を、ソースから拾う
const used = new Set<string>();
const scan = (path: string): void => {
  for (const ch of readFileSync(path, 'utf8')) if (ch >= ' ') used.add(ch);
};
for (const dir of ['src', 'worker']) {
  for (const f of readdirSync(dir, { recursive: true }) as string[]) if (/\.(tsx?|css)$/.test(f)) scan(`${dir}/${f}`);
}
if (existsSync('index.html')) scan('index.html');
for (let c = 0x20; c < 0x7f; c++) used.add(String.fromCharCode(c));
for (let c = 0x3041; c <= 0x30ff; c++) used.add(String.fromCharCode(c));
for (const c of '。、「」『』（）・ー〜…！？々〇○●△▲□■◇◆×＋－→←↑↓％　：／') used.add(c);
const text = [...used].join('');

// 名前に使われそうな漢字（JIS第一水準）。必要になったときだけ読み込まれる
const dec = new TextDecoder('euc-jp');
let more = '';
for (let r = 0xb0; r <= 0xcf; r++) for (let c = 0xa1; c <= 0xfe; c++) {
  const ch = dec.decode(new Uint8Array([r, c]));
  if (ch.length === 1 && ch !== '\ufffd' && !used.has(ch)) more += ch;
}

const make = async (k: keyof typeof FONTS, chars: string, out: string): Promise<void> => {
  const buf = await subsetFont(readFileSync(`.cache/fonts/${k}.ttf`), chars, { targetFormat: 'woff2' });
  writeFileSync(`public/fonts/${out}.woff2`, buf);
  console.log(`${out}.woff2 ${[...chars].length}字 ${(buf.length / 1024).toFixed(0)}KB`);
};
await Promise.all([make('head', text, 'head'), make('body', text, 'body'), make('body', more, 'body-more')]);
const ours = redraw('.cache/fonts/head.ttf');
writeFileSync('public/fonts/head-ours.woff2', await subsetFont(ours.font, ours.chars, { targetFormat: 'woff2' }));

const ranges = (s: string): string => {
  const a = [...s].map((c) => c.codePointAt(0)!).sort((x, y) => x - y);
  const out: string[] = [];
  for (let i = 0; i < a.length; i++) {
    const from = a[i]!;
    while (a[i + 1] === a[i]! + 1) i++;
    out.push(from === a[i] ? `U+${from.toString(16)}` : `U+${from.toString(16)}-${a[i]!.toString(16)}`);
  }
  return out.join(',');
};
writeFileSync('src/ui/fonts.css', `/* tools/fonts.ts が作る。手で直さない */
@font-face { font-family: Kanban; src: url(/fonts/head.woff2) format('woff2'); font-display: block; }
@font-face { font-family: Kanban; src: url(/fonts/head-ours.woff2) format('woff2'); font-display: block; unicode-range: ${ranges(ours.chars)}; }
@font-face { font-family: Katsuji; src: url(/fonts/body.woff2) format('woff2'); font-display: block; unicode-range: ${ranges(text)}; }
@font-face { font-family: Katsuji; src: url(/fonts/body-more.woff2) format('woff2'); font-display: swap; unicode-range: ${ranges(more)}; }
`);
const lic = Object.entries(FONTS).map(([k, f]) => `${f.name}\n${'='.repeat(40)}\n${readFileSync(`.cache/fonts/${k}-OFL.txt`, 'utf8')}`).join('\n\n');
writeFileSync('public/licenses.txt', `この遊びで使っている書体と、その許諾書です。配布のために、使う文字だけを抜き出しています。\nWDXL Lubrifont JP N の「${[...ours.chars].join('」「')}」は、読みやすいように形を描き直しました。描き直した字の書体も、同じ許諾書のもとで配布します。\n\n${lic}`);
