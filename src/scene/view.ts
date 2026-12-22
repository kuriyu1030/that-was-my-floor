// 盤を、画面のどこに、どの大きさで置くか。描く所とは切り離して、計算だけをする。

/** 縦か横の、画面に入れる範囲。all は島の端、must は必ず見せるマスの端（世界座標） */
export interface Span {
  all: [number, number];
  must: [number, number] | null;
  /** 盤に使える長さ（CSS画素） */
  size: number;
  /** 右と下のふちから張り出した札の厚み。must は、その内側に置く */
  lip: number;
}
/** 隠れては困る物の、左上の角（世界座標） */
export type Spot = readonly [number, number];
export interface View { x: number; y: number; z: number }

const MOST = 1.28;
const LEAST = 0.26;
/** 角の札をよけるために縮めてよいのは、ここまで。それより縮めるくらいなら、裏に入るほうを選ぶ */
const SHRINK = 0.7;

const from = (a: Span): number => Math.min(a.all[0], a.must?.[0] ?? a.all[0]);
const most = (a: Span): number => Math.min(a.size / (a.all[1] - from(a)), a.must ? (a.size - a.lip) / (a.must[1] - from(a)) : 9);
/** ふだんの真ん中 */
const mid = (a: Span, z: number): number => {
  const half = a.size / 2 / z;
  if (!a.must) return (a.all[0] + a.all[1]) / 2;
  // 小さい画面に収まりきらない島では、必ず見せるマスのほうを取る
  return Math.min(a.must[0] + half, Math.max(a.must[1] + a.lip / z - half, (from(a) + Math.max(a.all[1], a.must[1] + a.lip / z)) / 2));
};
/** 盤を右（下）いっぱいまで寄せたときの真ん中 */
const end = (a: Span, z: number): number => Math.max(a.all[1], a.must ? a.must[1] + a.lip / z : a.all[1]) - a.size / 2 / z;

/** その大きさのまま、右か下へいちばん少なく動かして、角の札をよける。よけきれなければ null */
function dodge(X: Span, Y: Span, z: number, spots: readonly Spot[], nook: Spot): View | null {
  const [x, y] = [mid(X, z), mid(Y, z)];
  const [mx, my] = [Math.max(0, x - end(X, z)), Math.max(0, y - end(Y, z))];
  // 札の裏に入る物ごとの、右へ動かすならどれだけか、下へ動かすならどれだけか
  const need = spots.map(([a, b]) => [(nook[0] - X.size / 2) / z - a + x, (nook[1] - Y.size / 2) / z - b + y] as const).filter(([a, b]) => a > 0 && b > 0);
  let best: { far: number; at: View } | null = null;
  for (const dx of [0, ...need.map((n) => n[0])]) {
    const dy = Math.max(0, ...need.filter((n) => n[0] > dx).map((n) => n[1]));
    const far = Math.hypot(dx, dy);
    if (dx <= mx && dy <= my && far < (best?.far ?? Infinity)) best = { far, at: { x: x - dx, y: y - dy, z } };
  }
  return best && best.at;
}

/**
 * 範囲が全部入る、いちばん大きい置き方。
 * nook は、左上の角に置いた札が、盤に使える範囲へ食い込む幅と高さ（CSS画素）。spots が裏に入らないように、ずらすか縮める
 */
export function fit(X: Span, Y: Span, spots: readonly Spot[] = [], nook: Spot | null = null): View {
  const z = Math.min(MOST, Math.max(LEAST, Math.min(most(X), most(Y))));
  const plain = { x: mid(X, z), y: mid(Y, z), z };
  if (!nook || nook[0] <= 0 || nook[1] <= 0) return plain;
  const same = dodge(X, Y, z, spots, nook);
  if (same) return same;
  let [low, high] = [Math.max(LEAST, z * SHRINK), z];
  let got = dodge(X, Y, low, spots, nook);
  if (!got) return plain;
  for (let i = 0; i < 9; i++) {
    const half = (low + high) / 2;
    const at = dodge(X, Y, half, spots, nook);
    if (at) { got = at; low = half; } else high = half;
  }
  return got;
}
