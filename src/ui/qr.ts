// 招待のリンクをQRコードにする。英数字のURL向けに、型番1〜6・訂正M だけを扱う。
const SPEC: [ec: number, blocks: number, data: number][] = [[10, 1, 16], [16, 1, 28], [26, 1, 44], [18, 2, 32], [24, 2, 43], [16, 4, 27]];

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = EXP[i + 255] = x;
  LOG[x] = i;
  x = (x << 1) ^ (x & 128 ? 0x11d : 0);
}
const mul = (a: number, b: number): number => (a && b ? EXP[LOG[a]! + LOG[b]!]! : 0);

function parity(data: number[], n: number): number[] {
  let gen = [1];
  for (let i = 0; i < n; i++) {
    const next = Array<number>(gen.length + 1).fill(0);
    gen.forEach((g, j) => { next[j]! ^= g; next[j + 1]! ^= mul(g, EXP[i]!); });
    gen = next;
  }
  const r = [...data, ...Array<number>(n).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const k = r[i]!;
    if (k) gen.forEach((g, j) => { r[i + j]! ^= mul(g, k); });
  }
  return r.slice(data.length);
}

/** true が黒 */
export function qr(text: string): boolean[][] {
  const bytes = [...new TextEncoder().encode(text)];
  const v = SPEC.findIndex(([, b, d]) => b * d - 2 >= bytes.length) + 1;
  if (!v) throw new Error('長すぎる');
  const [ec, blocks, per] = SPEC[v - 1]!;
  const bits: number[] = [];
  const push = (x: number, n: number): void => { for (let i = n - 1; i >= 0; i--) bits.push((x >> i) & 1); };
  push(4, 4);
  push(bytes.length, 8);
  for (const b of bytes) push(b, 8);
  const cap = blocks * per * 8;
  push(0, Math.min(4, cap - bits.length));
  while (bits.length % 8) bits.push(0);
  for (let i = 0; bits.length < cap; i++) push(i % 2 ? 0x11 : 0xec, 8);
  const code = Array.from({ length: cap / 8 }, (_, i) => bits.slice(i * 8, i * 8 + 8).reduce((a, b) => a * 2 + b, 0));
  const parts = Array.from({ length: blocks }, (_, i) => code.slice(i * per, (i + 1) * per));
  const pars = parts.map((p) => parity(p, ec));
  const all: number[] = [];
  for (let i = 0; i < per; i++) for (const p of parts) all.push(p[i]!);
  for (let i = 0; i < ec; i++) for (const p of pars) all.push(p[i]!);

  const n = 17 + v * 4;
  const m: (boolean | null)[][] = Array.from({ length: n }, () => Array<boolean | null>(n).fill(null));
  const set = (x: number, y: number, on: boolean): void => { if (x >= 0 && y >= 0 && x < n && y < n) m[y]![x] = on; };
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]] as const) {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const r = Math.max(Math.abs(dx), Math.abs(dy));
      set(cx + dx, cy + dy, r !== 2 && r !== 4);
    }
  }
  if (v > 1) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(n - 7 + dx, n - 7 + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  for (let i = 8; i < n - 8; i++) { set(i, 6, i % 2 === 0); set(6, i, i % 2 === 0); }
  // 形式を書く場所を空けておく
  const spots: [number, number][][] = [[], []];
  for (let i = 0; i < 15; i++) {
    spots[0]!.push(i < 6 ? [8, i] : i < 8 ? [8, i + 1] : i === 8 ? [7, 8] : [14 - i, 8]);
    spots[1]!.push(i < 8 ? [n - 1 - i, 8] : [8, n - 15 + i]);
  }
  for (const s of spots) for (const [x, y] of s) set(x, y, false);
  set(8, n - 8, true);
  const fixed = m.map((r) => r.map((c) => c !== null));

  const flat = all.flatMap((b) => Array.from({ length: 8 }, (_, i) => (b >> (7 - i)) & 1));
  let k = 0;
  for (let x = n - 1, up = true; x > 0; x -= 2, up = !up) {
    if (x === 6) x--;
    for (let i = 0; i < n; i++) {
      const y = up ? n - 1 - i : i;
      for (const c of [x, x - 1]) if (!fixed[y]![c]) m[y]![c] = !!flat[k++];
    }
  }
  const MASK: ((x: number, y: number) => boolean)[] = [
    (x, y) => (x + y) % 2 === 0, (_, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
    (x, y) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
    (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
  ];
  let best: boolean[][] = [];
  let low = Infinity;
  MASK.forEach((f, id) => {
    const g = m.map((r, y) => r.map((c, x) => (fixed[y]![x] ? !!c : !!c !== f(x, y))));
    // 訂正M は 00。15桁の形式に、誤り訂正と目隠しをかける
    let r = id << 10;
    for (let i = 14; i >= 10; i--) if ((r >> i) & 1) r ^= 0x537 << (i - 10);
    const fmt = ((id << 10) | r) ^ 0x5412;
    for (const s of spots) s.forEach(([x, y], i) => { g[y]![x] = !!((fmt >> i) & 1); });
    const p = ugly(g);
    if (p < low) { low = p; best = g; }
  });
  return best;
}
/** 読みにくい並びほど点が高い */
function ugly(g: boolean[][]): number {
  const n = g.length;
  let p = 0;
  let dark = 0;
  for (const turn of [false, true]) {
    for (let i = 0; i < n; i++) {
      let run = 0;
      let last: boolean | null = null;
      let line = '';
      for (let j = 0; j < n; j++) {
        const c = turn ? g[j]![i]! : g[i]![j]!;
        line += c ? '1' : '0';
        if (!turn && c) dark++;
        if (c === last) run++;
        else { if (run >= 5) p += run - 2; run = 1; last = c; }
      }
      if (run >= 5) p += run - 2;
      for (const w of ['10111010000', '00001011101']) for (let j = line.indexOf(w); j >= 0; j = line.indexOf(w, j + 1)) p += 40;
    }
  }
  for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) if (g[y]![x] === g[y]![x + 1] && g[y]![x] === g[y + 1]![x] && g[y]![x] === g[y + 1]![x + 1]) p += 3;
  return p + Math.floor(Math.abs((dark * 100) / (n * n) - 50) / 5) * 10;
}
