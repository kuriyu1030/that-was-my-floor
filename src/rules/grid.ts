// 盤面の座標。SOS（計画書の D4）を原点に、右が +x、下が +y。
// マスは1つの整数で持つ（保存も比較も楽なので）。

export interface Floor {
  /** S=SOS、P=港、C=通常タイル */
  t: 'S' | 'P' | 'C';
  /** 港なら、そこから始めた席（色分けに使うだけで、持ち主ではない）。箱なら札の番号。中身を知らない人の画面では -1 */
  n: number;
  up: boolean;
  /** 透き通る海でのぞいた人（席のビット） */
  seen: number;
}
export type Floors = Record<number, Floor>;

export const at = (x: number, y: number): number => ((y + 128) << 8) | (x + 128);
export const cx = (c: number): number => (c & 255) - 128;
export const cy = (c: number): number => (c >> 8) - 128;
export const SOS = at(0, 0);

/** 上・右・下・左 */
export const around = (c: number): [number, number, number, number] => [c - 256, c + 1, c + 256, c - 1];
export const dist = (a: number, b: number): number =>
  Math.abs(cx(a) - cx(b)) + Math.abs(cy(a) - cy(b));

/** 縦横につながった床のまとまり */
export function island(f: Floors, from: number): Set<number> {
  const seen = new Set<number>();
  if (!f[from]) return seen;
  const todo = [from];
  seen.add(from);
  while (todo.length) {
    const c = todo.pop()!;
    for (const d of around(c)) {
      if (f[d] && !seen.has(d)) {
        seen.add(d);
        todo.push(d);
      }
    }
  }
  return seen;
}

export function islands(f: Floors): Set<number>[] {
  const out: Set<number>[] = [];
  const done = new Set<number>();
  for (const k in f) {
    const c = Number(k);
    if (done.has(c)) continue;
    const isle = island(f, c);
    for (const d of isle) done.add(d);
    out.push(isle);
  }
  return out;
}

export const linked = (f: Floors, a: number, b: number): boolean => island(f, a).has(b);

/** 歩いて行けるマスと、そこまでの道のり。出発点は含めない */
export function walks(f: Floors, from: number, steps: number): Map<number, number[]> {
  const out = new Map<number, number[]>();
  let edge: [number, number[]][] = [[from, []]];
  const seen = new Set([from]);
  for (let i = 0; i < steps; i++) {
    const next: [number, number[]][] = [];
    for (const [c, path] of edge) {
      for (const d of around(c)) {
        if (!f[d] || seen.has(d)) continue;
        seen.add(d);
        const p = [...path, d];
        out.set(d, p);
        next.push([d, p]);
      }
    }
    edge = next;
  }
  return out;
}

/** 床の上を歩いて何歩か。つながっていなければ -1 */
export function steps(f: Floors, from: number, to: number): number {
  if (from === to) return 0;
  let edge = [from];
  const seen = new Set(edge);
  for (let n = 1; edge.length; n++) {
    const next: number[] = [];
    for (const c of edge) {
      for (const d of around(c)) {
        if (!f[d] || seen.has(d)) continue;
        if (d === to) return n;
        seen.add(d);
        next.push(d);
      }
    }
    edge = next;
  }
  return -1;
}

const COLS = 'ABCDEFG';
/** 計画書と同じ呼び名（D4 が原点）。盤の外は数字で書く */
export function label(c: number): string {
  const x = cx(c) + 3;
  const col = COLS[x] ?? `(${cx(c)})`;
  return `${col}${cy(c) + 4}`;
}
/** 「D4」→ マス。試験と再現例で使う */
export const spot = (name: string): number =>
  at(COLS.indexOf(name[0]!) - 3, Number(name.slice(1)) - 4);
