// 見出しの書体で読みちがえやすい字を、線の太さと角の丸みをそろえて描き直す。
// 「入」が「几」、「つ」が「コ」、「夕」が「日」に見えていた。設定の「切」も、つぶれて読めなかった。
import { readFileSync } from 'node:fs';
import opentype from 'opentype.js';

type P = [number, number];
type Pen = InstanceType<typeof opentype.Path>;
/** 線の太さと、端の角の丸み。元の書体に合わせてある */
const W = 92;
const R = 34;

/** 線をたどる点の並び。[制御点, 制御点, 終点] の組は曲線 */
const line = (from: P, ...legs: (P | [P, P, P])[]): P[] => {
  const out: P[] = [from];
  for (const l of legs) {
    if (typeof l[0] === 'number') { out.push(l as P); continue; }
    const a = out.at(-1)!;
    const [b, c, d] = l as [P, P, P];
    for (let i = 1; i <= 24; i++) {
      const t = i / 24;
      const u = 1 - t;
      const at = (k: 0 | 1): number => u ** 3 * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t ** 3 * d[k];
      out.push([at(0), at(1)]);
    }
  }
  return out;
};

/** 線に太さをつけて輪郭にする。左回りで、端は角だけ丸める */
function stroke(pen: Pen, pts: P[], w = W): void {
  const r = Math.min(R, w / 2);
  const dir = (a: P, b: P): P => {
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [(b[0] - a[0]) / d, (b[1] - a[1]) / d];
  };
  const step = (a: P, b: P): P => { const e = dir(a, b); return [a[0] + e[0] * r, a[1] + e[1] * r]; };
  // s = 1 で左側、-1 で右側へ、太さの半分だけ離れた線
  const side = (s: 1 | -1): P[] => pts.map((p, i) => {
    const u = dir(pts[Math.max(0, i - 1)]!, pts[Math.max(1, i)]!);
    const v = dir(pts[Math.min(i, pts.length - 2)]!, pts[Math.min(i + 1, pts.length - 1)]!);
    const [x, y] = [-(u[1] + v[1]) / 2, (u[0] + v[0]) / 2];
    const k = (w / 2) * s / Math.max(0.3, x * x + y * y);
    return [p[0] + x * k, p[1] + y * k];
  });
  const right = side(-1);
  const left = side(1).reverse();
  const ring = [right, left];
  pen.moveTo(...step(right[0]!, right[1]!));
  ring.forEach((a, i) => {
    const b = ring[1 - i]!;
    for (const p of a.slice(1, -1)) pen.lineTo(...p);
    const end = a.at(-1)!;
    pen.lineTo(...step(end, a.at(-2)!));
    pen.quadraticCurveTo(...end, ...step(end, b[0]!));
    pen.lineTo(...step(b[0]!, end));
    pen.quadraticCurveTo(...b[0]!, ...step(b[0]!, b[1]!));
  });
  pen.close();
}

/** 描き直した字だけの小さな書体を作る */
export function redraw(ttf: string): { chars: string; font: Buffer } {
  const raw = readFileSync(ttf);
  const base = opentype.parse(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  const copy = (pen: Pen, from: string): void => { for (const c of base.charToGlyph(from).path.commands) pen.commands.push({ ...c }); };
  const tsu = (pen: Pen, z: number, x: number, y: number): void => {
    const at = (a: number, b: number): P => [x + a * z, y + b * z];
    stroke(pen, line(at(98, 566), at(330, 662), [at(486, 726), at(628, 612), at(628, 408)], [at(628, 178), at(486, 24), at(250, -40)]));
  };
  const draw: Record<string, (pen: Pen) => void> = {
    入: (pen) => { copy(pen, '人'); stroke(pen, line([150, 768], [392, 768])); },
    夕: (pen) => copy(pen, 'タ'),
    つ: (pen) => tsu(pen, 1, 0, 0),
    っ: (pen) => tsu(pen, 0.76, 8, -34),
    水: (pen) => {
      stroke(pen, line([383, 814], [383, 20], [[383, -36], [350, -58], [270, -58]]));
      stroke(pen, line([92, 560], [250, 560], [[290, 560], [298, 540], [286, 500]], [[240, 330], [170, 170], [84, 62]]));
      stroke(pen, line([650, 690], [470, 486]));
      stroke(pen, line([430, 520], [[500, 330], [580, 180], [686, 66]]));
    },
    切: (pen) => {
      stroke(pen, line([70, 480], [360, 548]), 86);
      stroke(pen, line([188, 772], [188, 190], [[188, 128], [208, 110], [262, 110]], [350, 110]), 86);
      stroke(pen, line([408, 690], [674, 690], [674, 60], [[674, -36], [640, -58], [540, -58]]), 86);
      stroke(pen, line([520, 690], [516, 440], [[508, 250], [450, 70], [366, -50]]), 86);
    },
  };
  const { Font, Glyph, Path } = opentype;
  const glyphs = [new Glyph({ name: '.notdef', unicode: 0, advanceWidth: 765, path: new Path() })];
  for (const [c, f] of Object.entries(draw)) {
    const path = new Path();
    f(path);
    glyphs.push(new Glyph({ name: `u${c.codePointAt(0)!.toString(16)}`, unicode: c.codePointAt(0)!, advanceWidth: base.charToGlyph(c).advanceWidth!, path }));
  }
  const font = new Font({ familyName: 'Yuka Kanban Hoi', styleName: 'Regular', unitsPerEm: base.unitsPerEm, ascender: base.ascender, descender: base.descender, glyphs });
  return { chars: Object.keys(draw).join(''), font: Buffer.from(font.toArrayBuffer()) };
}
