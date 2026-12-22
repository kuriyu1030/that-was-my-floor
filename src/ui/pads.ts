// 帯や手元の大きさに合わせて、盤の見える範囲を決める
import { useLayoutEffect, useRef } from 'preact/hooks';
import type { RefObject } from 'preact';
import type { Stage } from '../scene/stage.ts';

/**
 * data-pad を付けた物の --side（top/left/right/bottom）を見て、余白を決める。--lip は、そのふちから張り出す札の厚み。
 * 張り出す札が出たり消えたりするときは、tag を変えて測り直す
 */
export function usePads(root: RefObject<HTMLElement | null>, stage: Stage, key: unknown, tag?: unknown): void {
  const again = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return undefined;
    let first = true;
    const fit = (): void => {
      const pad = { t: 0, r: 0, b: 0, l: 0 };
      const lip = { r: 0, b: 0 };
      for (const x of el.querySelectorAll<HTMLElement>('[data-pad]')) {
        const r = x.getBoundingClientRect();
        if (!r.width) continue;
        const css = getComputedStyle(x);
        const side = css.getPropertyValue('--side').trim();
        const out = Number(css.getPropertyValue('--lip')) || 0;
        if (side === 'top') pad.t = Math.max(pad.t, r.bottom);
        else if (side === 'left') pad.l = Math.max(pad.l, r.right);
        else if (side === 'right') { pad.r = Math.max(pad.r, innerWidth - r.left); lip.r = out; } else if (side === 'bottom') { pad.b = Math.max(pad.b, innerHeight - r.top); lip.b = out; }
      }
      const old = stage.pad;
      if (Math.abs(old.t - pad.t) + Math.abs(old.l - pad.l) + Math.abs(old.r - pad.r) + Math.abs(old.b - pad.b) < 6 && stage.lip.r === lip.r && stage.lip.b === lip.b && !first) return;
      stage.pad = pad;
      stage.lip = lip;
      stage.frame(first);
      first = false;
    };
    again.current = fit;
    const ro = new ResizeObserver(fit);
    for (const x of el.querySelectorAll('[data-pad]')) ro.observe(x);
    fit();
    addEventListener('resize', fit);
    return () => {
      again.current = null;
      ro.disconnect();
      removeEventListener('resize', fit);
    };
  }, [stage, key]);
  useLayoutEffect(() => again.current?.(), [tag]);
}
