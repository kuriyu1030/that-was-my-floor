// 木の人形たち。胴は席の色、頭は人物ごと。4つの表情を持つ。
import { INK, PAPER, Sheet, at, box, boxLine, circ, cut, fade, line, oval, ovalLine, path, poly, ring } from './ink.ts';
import type { G, Plate } from './ink.ts';
import { SEAT, flag } from './things.ts';

const K = INK.sumi;
const SKIN = '#f1cf9d';
const SHADE: Plate = { dots: { cell: 1.9, angle: 45 }, wear: 0, rough: 0.05, tone: 0.42 };

/** 胴 60×70。足元の中央が (30, 64) */
export const BODY = { w: 60, h: 70, fx: 30, fy: 64 };
const torso = 'M17 14 C17 8 43 8 43 14 C45 27 48 42 49.5 57 C50 65 10 65 10.5 57 C12 42 15 27 17 14Z';
export function body(s: Sheet, seat: number): void {
  const c = SEAT[seat]!;
  s.base(PAPER, (g) => { path(g, torso); line(g, torso, 2.6); }, { rough: 0.1 });
  s.ink(c, (g) => {
    path(g, torso);
    cut(g, () => {
      g.save();
      g.beginPath();
      g.rect(8, 27, 44, 22);
      g.clip();
      flag(g, seat, 13, 27, 34, 22);
      g.restore();
      line(g, 'M14 25.4 Q30 28.8 46 25.4 M12 50.6 Q30 54.4 48 50.6', 1.5);
    });
  }, { wear: 0.3 });
  s.ink(K, (g) => { fade(g, 27, 0, 50, 0, 0, 1); path(g, torso); }, SHADE);
  s.ink(K, (g) => { line(g, torso, 2.3); line(g, 'M11.4 55 C16 61 44 61 48.6 55', 1.2); });
}

/** 頭 84×84。首の付け根が (42, 66) */
export const HEAD = { w: 84, h: 84, fx: 42, fy: 66 };
export type Face = 0 | 1 | 2 | 3;
const CX = 42;
const CY = 47;

function skull(s: Sheet, skin = SKIN): void {
  s.base(PAPER, (g) => { oval(g, CX, CY, 24.2, 22.2); }, { rough: 0.1 });
  s.base(skin, (g) => oval(g, CX, CY, 23, 21), { rough: 0.1 });
  s.ink(K, (g) => { fade(g, 44, 34, 66, 58, 0, 0.9); oval(g, CX, CY, 23, 21); }, SHADE);
  s.ink(K, (g) => ovalLine(g, CX, CY, 23, 21, 2.3));
}

interface FaceOpt { dx?: number; y?: number; brow?: number; browY?: number; lash?: boolean; mouth?: boolean; cheek?: boolean; tilt?: number }
/** 目鼻立ち。0 ふつう / 1 にこり / 2 びっくり / 3 ぐったり */
function face(s: Sheet, f: Face, o: FaceOpt = {}): void {
  const dx = o.dx ?? 8.4;
  const y = o.y ?? 49;
  const by = o.browY ?? y - 8.4;
  if (o.cheek !== false) s.ink(INK.shu, (g) => { oval(g, CX - dx - 5.2, y + 6, 3.6, 2.5); oval(g, CX + dx + 5.2, y + 6, 3.6, 2.5); }, { tone: f === 3 ? 0.22 : 0.55, wear: 0.4 });
  s.ink(K, (g) => {
    const b = o.brow ?? 1.7;
    const t = o.tilt ?? 0;
    const lift = f === 2 ? -3.4 : f === 3 ? 1 : 0;
    if (b) {
      const s0 = f === 3 ? 1.9 : t;
      line(g, `M${CX - dx - 3.6} ${by + lift + s0} L${CX - dx + 3.4} ${by + lift - s0 + (f === 2 ? 0.6 : 0)}`, b);
      line(g, `M${CX + dx + 3.6} ${by + lift + s0} L${CX + dx - 3.4} ${by + lift - s0 + (f === 2 ? 0.6 : 0)}`, b);
    }
    for (const x of [CX - dx, CX + dx]) {
      if (f === 0) oval(g, x, y, 1.9, 2.8);
      else if (f === 1) line(g, `M${x - 3.2} ${y + 1} Q${x} ${y - 3.4} ${x + 3.2} ${y + 1}`, 1.9);
      else if (f === 2) { ring(g, x, y, 3.9, 1.5); circ(g, x, y, 1.4); }
      else line(g, `M${x - 3.2} ${y} L${x + 3.2} ${y}`, 2);
      if (o.lash && f !== 2) line(g, `M${x - 3} ${y - 2.6} l-1.8 -1.5 M${x + 3} ${y - 2.6} l1.8 -1.5`, 1.2);
    }
    if (o.mouth !== false) {
      const m = y + 9;
      if (f === 0) line(g, `M${CX - 2.8} ${m} Q${CX} ${m + 1.1} ${CX + 2.8} ${m}`, 1.7);
      else if (f === 1) line(g, `M${CX - 4} ${m - 0.6} Q${CX} ${m + 3.6} ${CX + 4} ${m - 0.6}`, 1.8);
      else if (f === 2) oval(g, CX, m + 1.4, 3, 3.8);
      else line(g, `M${CX - 4.4} ${m + 1} q1.5 -2 2.9 0 t2.9 0 t2.9 0`, 1.6);
    }
  }, { rough: 0.1 });
}

type Draw = (s: Sheet, f: Face) => void;
export const HEADS: Record<string, Draw> = {
  captain(s, f) {
    skull(s);
    face(s, f, { y: 46.5, mouth: false, brow: 0, dx: 8 });
    // ひげ
    const beard = 'M19.6 49 C22 52 26 54 30 53.4 C34 50.4 39 51 42 53.4 C45 51 50 50.4 54 53.4 C58 54 62 52 64.4 49 C66 64 56 75 42 75 C28 75 18 64 19.6 49Z';
    s.base('#f7f0de', (g) => path(g, beard), { rough: 0.15 });
    s.ink(K, (g) => {
      line(g, beard, 2.1);
      line(g, 'M31 62 q1 5 3.4 8 M42 63 l0 8 M53 62 q-1 5 -3.4 8', 1.2);
      if (f === 2) oval(g, 42, 59, 3.4, 3.8);
      else line(g, f === 1 ? 'M37 57.4 Q42 62 47 57.4' : f === 3 ? 'M37 60 q2.5 -2.6 5 0 t5 0' : 'M38.4 58.6 L45.6 58.6', 1.7);
    });
    s.base('#f7f0de', (g) => { line(g, 'M29.6 38.8 l8 0.4 M46.4 39.2 l8 -0.4', 3.4); });
    s.ink(K, (g) => { boxLine(g, 28, 37, 10, 4, 2, 1); boxLine(g, 46, 37, 10, 4, 2, 1); });
    // 帽子
    const top = 'M15 27 C10 13 26 7 42 7 C58 7 74 13 69 27 C60 23 24 23 15 27Z';
    s.base('#fbf4e2', (g) => path(g, top), { rough: 0.15 });
    s.base('#24507f', (g) => path(g, 'M19 25.4 C28 22 56 22 65 25.4 L64 34.5 C54 31 30 31 20 34.5Z'), { rough: 0.12 });
    s.base('#1f2a33', (g) => path(g, 'M20 34.4 C30 30.6 54 30.6 64 34.4 C60 42 24 42 20 34.4Z'), { rough: 0.12 });
    s.ink(K, (g) => { line(g, top, 2.2); line(g, 'M19 25.4 C28 22 56 22 65 25.4 L64 34.5 M19 25.4 L20 34.5', 1.9); fade(g, 45, 0, 72, 0, 0, 0.4); }, {});
    s.base(INK.yama, (g) => { circ(g, 42, 21.6, 5.4); });
    s.ink(K, (g) => { ring(g, 42, 21.6, 5.4, 1.4); line(g, 'M42 18.6 L42 24.8 M39.4 20 L44.6 20 M39 22.6 Q39.6 25 42 25 Q44.4 25 45 22.6', 1.2); });
  },

  cook(s, f) {
    skull(s);
    face(s, f, { brow: 3.4, tilt: -0.8, browY: 41 });
    const cap = 'M22 33 L23.6 12.6 C32 9 52 9 60.4 12.6 L62 33 C52 29 32 29 22 33Z';
    s.base('#fbf4e2', (g) => path(g, cap), { rough: 0.15 });
    s.ink(K, (g) => { fade(g, 44, 0, 64, 0, 0, 0.8); path(g, cap); }, SHADE);
    s.ink(K, (g) => { line(g, cap, 2.2); line(g, 'M22.6 27.4 C32 23.4 52 23.4 61.6 27.4', 1.4); line(g, 'M23.6 12.6 C32 16 52 16 60.4 12.6', 1.4); });
    s.ink(INK.shu, (g) => { g.font = '10px Kanban'; g.textAlign = 'center'; g.fillText('板', 42, 24); }, { rough: 0.1 });
    // もみあげ
    s.ink(K, (g) => { path(g, 'M20 36 L24 34 L23.4 46 L20.4 44Z'); path(g, 'M64 36 L60 34 L60.6 46 L63.6 44Z'); });
  },

  post(s, f) {
    skull(s);
    face(s, f, { brow: 1.8 });
    s.ink(K, (g) => { path(g, 'M19.6 40 C18.4 33 24 28 24 28 L30 33 C25 36 23.4 41 22.6 45Z'); path(g, 'M64.4 40 C65.6 33 60 28 60 28 L54 33 C59 36 60.6 41 61.4 45Z'); });
    const cap = 'M18 28 C15 15 27 9 42 9 C57 9 69 15 66 28 C56 24 28 24 18 28Z';
    s.base(INK.matsu, (g) => { path(g, cap); path(g, 'M18.6 27 C28 23 56 23 65.4 27 L64.6 33.6 C55 30 29 30 19.4 33.6Z'); }, { rough: 0.12 });
    s.base('#1f2a33', (g) => path(g, 'M22 33 C32 29.6 52 29.6 62 33 C59 40.4 25 40.4 22 33Z'), { rough: 0.12 });
    s.ink(K, (g) => { line(g, cap, 2.2); line(g, 'M18.6 27 C28 23 56 23 65.4 27 L64.6 33.6 M18.6 27 L19.4 33.6', 1.8); });
    s.base(PAPER, (g) => box(g, 35.6, 14.4, 12.8, 8.8, 1));
    s.ink(INK.shu, (g) => { boxLine(g, 35.6, 14.4, 12.8, 8.8, 1, 1.4); line(g, 'M36 15.4 L42 19.8 L48 15.4', 1.3); }, { rough: 0.1 });
  },

  tax(s, f) {
    skull(s);
    face(s, f, { brow: 1.6, tilt: 0.8, browY: 38.6 });
    // 七三分け
    const hair = 'M19 45 C16 26 28 18 42 18 C58 18 68 27 65 45 C64 41 63 38 61 35.6 C52 35.6 38 33 31.6 26.6 C30 32 25 37 22.4 38.4 C21 40 20 42.4 19 45Z';
    s.base('#33444f', (g) => path(g, hair), { rough: 0.15 });
    s.ink(K, (g) => { line(g, hair, 2); line(g, 'M36 24 C42 28.6 52 31 60 31.4 M38 20.6 C46 24.6 54 26 61 26.6', 1.1); });
    // 丸めがね
    s.base('#ffffff', (g) => { circ(g, 33.4, 49, 6.6); circ(g, 50.6, 49, 6.6); }, { tone: 0.28, rough: 0.05 });
    s.ink(K, (g) => { ring(g, 33.4, 49, 6.8, 1.7); ring(g, 50.6, 49, 6.8, 1.7); line(g, 'M40.2 48 Q42 46.6 43.8 48 M26.6 48 L20 46 M57.4 48 L64 46', 1.5); }, { rough: 0.1 });
  },

  carpenter(s, f) {
    skull(s, '#e8b981');
    face(s, f, { brow: 3, tilt: 1.4, browY: 41.6 });
    s.ink(K, (g) => { for (const [x, y] of [[33, 60], [36, 62.6], [39.6, 63.8], [44.4, 63.8], [48, 62.6], [51, 60], [42, 65.4]] as const) circ(g, x, y, 0.75); });
    const hair = 'M21 36 L19 22 L27 25 L27 14 L35 20 L40 9.6 L46 19 L54 12.6 L55.6 23 L65 20.6 L63 36 C52 31 32 31 21 36Z';
    s.base('#33444f', (g) => path(g, hair), { rough: 0.15 });
    s.ink(K, (g) => line(g, hair, 2));
    const band = 'M18.6 37 C28 30 56 30 65.4 37 L64.6 30.4 C55 24 29 24 19.4 30.4Z';
    s.base('#fbf4e2', (g) => { path(g, band); path(g, 'M63 31 L76 24.6 L74.6 32.6 L79 38.6 L65 35.6Z'); }, { rough: 0.12 });
    s.ink(INK.ai, (g) => { for (let i = 0; i < 6; i++) { const x = 23 + i * 7; const y = 32.6 - Math.sin(((i + 0.5) / 6) * Math.PI) * 4.4; line(g, `M${x} ${y + 3.4} L${x + 3.4} ${y - 3.4}`, 2.6); } }, { rough: 0.1 });
    s.ink(K, (g) => { line(g, band, 1.9); line(g, 'M63 31 L76 24.6 L74.6 32.6 L79 38.6 L65 35.6', 1.9); });
    // 耳の鉛筆
    s.base(INK.yama, (g) => at(g, 21, 44, -62, 1, () => box(g, -9, -1.8, 18, 3.6, 0.6)));
    s.ink(K, (g) => at(g, 21, 44, -62, 1, () => { boxLine(g, -9, -1.8, 18, 3.6, 0.6, 1.2); path(g, 'M9 -1.8 L13.4 0 L9 1.8Z'); }));
  },

  singer(s, f) {
    const hair = 'M14 52 C6 44 9 32 16 30 C13 18 25 10 33 13 C38 5 52 5 55 13 C65 10 74 20 69 31 C77 34 77 46 70 52 C72 60 64 66 58 62 L26 62 C20 66 12 60 14 52Z';
    s.base('#7b2f3a', (g) => path(g, hair), { rough: 0.15 });
    s.ink(K, (g) => { fade(g, 40, 0, 76, 0, 0, 0.8); path(g, hair); }, SHADE);
    s.ink(K, (g) => { line(g, hair, 2.2); });
    skull(s);
    s.base('#7b2f3a', (g) => path(g, 'M19.4 46 C18 32 30 24.6 42 24.6 C54 24.6 66 32 64.6 46 C60 40 55 36 50 32.6 C44 38 28 38 19.4 46Z'), { rough: 0.12 });
    s.ink(K, (g) => { line(g, 'M19.4 46 C28 38 44 38 50 32.6 C55 36 60 40 64.6 46', 1.9); line(g, 'M25 24 C28 19 34 19 36 23 M46 21 C50 16 57 18 58 24 M16 38 C19 34 22 35 23 38', 1.2); });
    face(s, f, { lash: true, brow: 1.3, mouth: false, browY: 42.4, y: 50 });
    s.ink(INK.shu, (g) => {
      if (f === 2) { oval(g, 42, 60.4, 3.4, 4); cut(g, () => oval(g, 42, 60.4, 1.5, 2)); }
      else if (f === 3) line(g, 'M38 60.6 q2 -2.2 4 0 t4 0', 2.4);
      else path(g, f === 1 ? 'M36.6 57.6 C39 56.4 41 57.6 42 58.2 C43 57.6 45 56.4 47.4 57.6 C46 63.6 38 63.6 36.6 57.6Z' : 'M38 58.8 C39.6 57 41 58 42 58.6 C43 58 44.4 57 46 58.8 C44.6 61.8 39.4 61.8 38 58.8Z');
    }, { rough: 0.1 });
    // 花飾り
    s.base(INK.yama, (g) => { for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2 - 1.57; circ(g, 63 + Math.cos(a) * 5, 24 + Math.sin(a) * 5, 3.9); } });
    s.ink(K, (g) => { for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2 - 1.57; ring(g, 63 + Math.cos(a) * 5, 24 + Math.sin(a) * 5, 3.9, 1.2); } });
    s.base(PAPER, (g) => circ(g, 63, 24, 3.2));
    s.ink(K, (g) => ring(g, 63, 24, 3.2, 1.2));
  },

  diver(s, f) {
    const brass = '#d29a3a';
    s.base(PAPER, (g) => { circ(g, 42, 42, 29.6); }, { rough: 0.1 });
    s.base(brass, (g) => { circ(g, 42, 42, 28); box(g, 26, 62, 32, 8, 2); box(g, 6.6, 37, 9, 12, 2); box(g, 68.4, 37, 9, 12, 2); box(g, 37, 8, 10, 8, 2); }, { rough: 0.12 });
    s.ink(K, (g) => { fade(g, 40, 30, 70, 62, 0, 1); circ(g, 42, 42, 28); }, SHADE);
    s.base(SKIN, (g) => oval(g, 42, 45, 18.6, 16.6), { rough: 0.1 });
    s.ink(K, (g) => { ring(g, 42, 42, 28, 2.3); boxLine(g, 26, 63, 32, 7, 2, 2); boxLine(g, 6.6, 37, 9, 12, 2, 1.9); boxLine(g, 68.4, 37, 9, 12, 2, 1.9); boxLine(g, 37, 8, 10, 8, 2, 1.9); });
    face(s, f, { dx: 6.8, y: 45, brow: 1.8, browY: 37.4, cheek: true });
    s.ink(INK.mizu, (g) => oval(g, 42, 45, 18.6, 16.6), { tone: 0.42, wear: 0 });
    s.base(brass, (g) => { ovalLine(g, 42, 45, 20.4, 18.4, 4.2); });
    s.ink(K, (g) => {
      ovalLine(g, 42, 45, 18.3, 16.3, 1.5);
      ovalLine(g, 42, 45, 22.6, 20.6, 1.7);
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + 0.39; circ(g, 42 + Math.cos(a) * 20.4, 45 + Math.sin(a) * 18.4, 1.1); }
    });
    s.base('#ffffff', (g) => line(g, 'M29 40 C30 36 33 33 37 31.6', 2.4), { tone: 0.85 });
    s.base('#f0c878', (g) => line(g, 'M20 30 C23 24 28 19 34 17', 2.2));
  },

  cat(s, f) {
    const ears = (g: G): void => { path(g, 'M20.6 40 L19 15.6 L36 28Z'); path(g, 'M63.4 40 L65 15.6 L48 28Z'); };
    s.base(PAPER, (g) => { ears(g); line(g, 'M20.6 40 L19 15.6 L36 28 M63.4 40 L65 15.6 L48 28', 3); });
    s.base('#e8923a', (g) => path(g, 'M20.6 40 L19 15.6 L36 28Z'), { rough: 0.12 });
    s.base('#33444f', (g) => path(g, 'M63.4 40 L65 15.6 L48 28Z'), { rough: 0.12 });
    s.ink(INK.momo, (g) => { path(g, 'M22.6 33 L22 21 L31 28Z'); });
    s.ink(K, (g) => line(g, 'M20.6 40 L19 15.6 L36 28 M63.4 40 L65 15.6 L48 28', 2.2));
    skull(s, '#fbf0d9');
    s.base('#e8923a', (g) => { g.save(); g.beginPath(); g.ellipse(CX, CY, 21.8, 19.8, 0, 0, 7); g.clip(); path(g, 'M16 24 L40 24 C40 33 35 41 28 43 C22 44 18 42 16 40Z'); g.restore(); }, { rough: 0.12 });
    s.base('#33444f', (g) => { g.save(); g.beginPath(); g.ellipse(CX, CY, 21.8, 19.8, 0, 0, 7); g.clip(); path(g, 'M46 24 L70 24 L70 42 C62 46 52 40 46 24Z'); g.restore(); }, { rough: 0.12 });
    s.ink(K, (g) => ovalLine(g, CX, CY, 23, 21, 2.3));
    const y = 49;
    s.base(f === 0 || f === 3 ? '#f3d060' : PAPER, (g) => { if (f === 0 || f === 3) { oval(g, 32.6, y, 4.2, f === 3 ? 2.2 : 3.8); oval(g, 51.4, y, 4.2, f === 3 ? 2.2 : 3.8); } else if (f === 2) { circ(g, 32.6, y, 5.4); circ(g, 51.4, y, 5.4); } }, { rough: 0.05 });
    s.ink(K, (g) => {
      for (const x of [32.6, 51.4]) {
        if (f === 0) { ovalLine(g, x, y, 4.2, 3.8, 1.4); oval(g, x, y, 1.1, 3); }
        else if (f === 1) line(g, `M${x - 4} ${y - 1} Q${x} ${y + 3.6} ${x + 4} ${y - 1}`, 1.9);
        else if (f === 2) { ring(g, x, y, 5.4, 1.5); circ(g, x, y, 3.4); }
        else { ovalLine(g, x, y, 4.2, 2.2, 1.2); line(g, `M${x - 5} ${y - 2} L${x + 5} ${y - 2}`, 1.9); oval(g, x, y + 0.3, 1.1, 1.6); }
      }
      path(g, 'M39.6 54.4 L44.4 54.4 L42 57.2Z');
      if (f === 2) oval(g, 42, 61, 3, 3.2);
      else line(g, 'M42 57 L42 58.6 M36.8 58.6 Q39.4 62 42 58.8 Q44.6 62 47.2 58.6', 1.5);
      line(g, 'M25.4 54.6 L13.4 52 M25.4 57.6 L13.8 59.4 M58.6 54.6 L70.6 52 M58.6 57.6 L70.2 59.4', 1.2);
    }, { rough: 0.1 });
  },
};

/** 胴に重ねる持ち物 60×70 */
export const WEAR: Record<string, (s: Sheet) => void> = {
  captain(s) {
    s.base(INK.yama, (g) => { for (const y of [32, 39, 46]) { circ(g, 25, y, 1.7); circ(g, 35, y, 1.7); } });
    s.ink(K, (g) => { for (const y of [32, 39, 46]) { ring(g, 25, y, 1.7, 0.8); ring(g, 35, y, 1.7, 0.8); } });
  },
  cook(s) {
    s.base('#fbf4e2', (g) => path(g, 'M15.6 36 Q30 41 44.4 36 L47 57 Q30 63 13 57Z'));
    s.ink(K, (g) => { line(g, 'M15.6 36 Q30 41 44.4 36 L47 57 Q30 63 13 57Z', 1.5); boxLine(g, 24, 45, 12, 8, 1, 1); });
  },
  post(s) {
    s.base('#8a5a35', (g) => { line(g, 'M18 16 L42 42', 2.6); box(g, 34, 39, 16, 13, 2); });
    s.ink(K, (g) => { line(g, 'M17 16.6 L41 42 M19.4 15 L43.4 40', 0.8); boxLine(g, 34, 39, 16, 13, 2, 1.6); line(g, 'M34.4 40.6 L42 46.6 L49.6 40.6', 1.3); });
  },
  tax(s) {
    s.base('#fbf4e2', (g) => path(g, 'M22 11.6 L38 11.6 L30 29Z'));
    s.base(INK.shu, (g) => path(g, 'M28.4 13 L31.6 13 L33.4 27 L30 31 L26.6 27Z'));
    s.ink(K, (g) => { line(g, 'M22 11.6 L30 29 L38 11.6', 1.4); line(g, 'M28.4 13 L31.6 13 L33.4 27 L30 31 L26.6 27Z', 1.1); });
  },
  carpenter(s) {
    s.base('#8a5a35', (g) => { path(g, 'M12.8 43 Q30 48 47.2 43 L47.8 48.6 Q30 53.6 12.2 48.6Z'); box(g, 34, 45, 9, 11, 1.4); });
    s.ink(K, (g) => { line(g, 'M12.8 43 Q30 48 47.2 43 M47.8 48.6 Q30 53.6 12.2 48.6', 1.4); boxLine(g, 34, 45, 9, 11, 1.4, 1.4); line(g, 'M38.6 45 L38.6 36 M35.4 36.4 L42 36.4', 2.2); });
  },
  singer(s) {
    s.base(INK.yama, (g) => { for (let i = 0; i < 7; i++) circ(g, 19 + i * 3.7, 14.8 + Math.sin(((i + 0.5) / 7) * Math.PI) * 4.6, 1.9); });
    s.ink(K, (g) => { for (let i = 0; i < 7; i++) ring(g, 19 + i * 3.7, 14.8 + Math.sin(((i + 0.5) / 7) * Math.PI) * 4.6, 1.9, 0.8); });
  },
  diver(s) {
    s.base('#d29a3a', (g) => path(g, 'M14 14 C18 7 42 7 46 14 L46 21 Q30 27 14 21Z'));
    s.ink(K, (g) => { line(g, 'M14 14 C18 7 42 7 46 14 L46 21 Q30 27 14 21Z', 1.8); for (const x of [18, 26, 34, 42]) circ(g, x, 19 + Math.sin(((x - 14) / 32) * Math.PI) * 2.4, 1.1); });
  },
  cat(s) {
    s.base(INK.shu, (g) => path(g, 'M16.4 13 Q30 18.6 43.6 13 L44 17 Q30 22.6 16 17Z'));
    s.base(INK.yama, (g) => circ(g, 30, 21, 3.6));
    s.ink(K, (g) => { line(g, 'M16.4 13 Q30 18.6 43.6 13 M44 17 Q30 22.6 16 17', 1.2); ring(g, 30, 21, 3.6, 1.3); line(g, 'M30 21 L30 24', 1.1); });
  },
};
export { poly };
