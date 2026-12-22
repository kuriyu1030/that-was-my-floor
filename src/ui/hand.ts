// 盤を指やマウスで動かす
import type { Stage } from '../scene/stage.ts';

/** ずらす・広げる・押す。返り値で外せる */
export function hold(stage: Stage, onTap: (cell: number) => void, active: () => boolean): () => void {
  const at = new Map<number, [number, number]>();
  let from: [number, number] = [0, 0];
  let moved = false;
  let wide = 0;
  const mine = (e: Event): boolean => {
    const t = e.target as Element;
    return t === stage.canvas || !!t.closest?.('.mark');
  };
  const down = (e: PointerEvent): void => {
    if (!mine(e) || !active()) return;
    if (!at.size) {
      moved = false;
      from = [e.clientX, e.clientY];
    }
    at.set(e.pointerId, [e.clientX, e.clientY]);
    wide = 0;
  };
  const move = (e: PointerEvent): void => {
    const was = at.get(e.pointerId);
    if (!was) return;
    const now: [number, number] = [e.clientX, e.clientY];
    if (!moved && Math.hypot(now[0] - from[0], now[1] - from[1]) < 9 && at.size < 2) return;
    if (at.size === 1) {
      if (moved) stage.pan(now[0] - was[0], now[1] - was[1]);
      moved = true;
      at.set(e.pointerId, now);
      return;
    }
    moved = true;
    at.set(e.pointerId, now);
    const [a, b] = [...at.values()] as [[number, number], [number, number]];
    const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (wide) stage.zoom(d / wide, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    stage.pan((now[0] - was[0]) / 2, (now[1] - was[1]) / 2);
    wide = d;
  };
  const up = (e: PointerEvent): void => {
    if (!at.delete(e.pointerId)) return;
    wide = 0;
    if (!at.size && !moved && e.type === 'pointerup' && e.target === stage.canvas) onTap(stage.pick(e.clientX, e.clientY));
  };
  // 動かしたあとの「押した」は、なかったことにする
  const click = (e: MouseEvent): void => {
    if (moved && mine(e)) {
      e.stopPropagation();
      e.preventDefault();
    }
    moved = false;
  };
  const wheel = (e: WheelEvent): void => {
    if (!mine(e) || !active()) return;
    e.preventDefault();
    stage.zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.011 : 0.0016)), e.clientX, e.clientY);
  };
  addEventListener('pointerdown', down);
  addEventListener('pointermove', move);
  addEventListener('pointerup', up);
  addEventListener('pointercancel', up);
  addEventListener('click', click, true);
  addEventListener('wheel', wheel, { passive: false });
  return () => {
    removeEventListener('pointerdown', down);
    removeEventListener('pointermove', move);
    removeEventListener('pointerup', up);
    removeEventListener('pointercancel', up);
    removeEventListener('click', click, true);
    removeEventListener('wheel', wheel);
  };
}
