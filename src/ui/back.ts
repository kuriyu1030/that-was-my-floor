// 端末の「戻る」で、対局がいきなり閉じてしまわないようにする
import { useEffect, useRef } from 'preact/hooks';

const inside = (): boolean => (history.state as { deep?: number } | null)?.deep === 1;

/** deep の間は履歴を1つ余分に積んでおき、「戻る」を step に回す */
export function useBack(deep: boolean, step: () => void): void {
  const now = useRef({ deep, step, mute: false });
  now.current.deep = deep;
  now.current.step = step;
  useEffect(() => {
    const pop = (): void => {
      const n = now.current;
      if (n.mute) { n.mute = false; return; }
      if (!n.deep || inside()) return;
      history.pushState({ deep: 1 }, '');
      n.step();
    };
    addEventListener('popstate', pop);
    return () => removeEventListener('popstate', pop);
  }, []);
  useEffect(() => {
    if (deep && !inside()) history.pushState({ deep: 1 }, '');
    if (!deep && inside()) {
      now.current.mute = true;
      history.back();
    }
  }, [deep]);
}
