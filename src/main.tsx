import { render } from 'preact';
import './ui/style.css';
import { Stage } from './scene/stage.ts';
import { App } from './ui/app.tsx';
import { enroll } from './ui/install.tsx';

// LINEの中の画面では置き場所も記録も別になるので、いつものブラウザで開き直す
if (/ Line\//.test(navigator.userAgent) && !location.search.includes('openExternalBrowser')) location.replace(`${location.pathname}?openExternalBrowser=1`);

// iPhone では、文字を打ち終えたあとに画面がずれたまま残ることがある
addEventListener('focusout', () => setTimeout(() => scrollTo(0, 0), 60));

const root = document.getElementById('app')!;
const stage = new Stage(document.getElementById('sea') as HTMLCanvasElement);
try {
  await Promise.all([stage.load(), document.fonts.load('20px Kanban', '床'), document.fonts.load('15px Katsuji', '床')]);
  addEventListener('resize', () => {
    stage.resize();
    stage.frame(true);
  });
  render(<App stage={stage} />, root);
  if (import.meta.env.PROD) setTimeout(() => void enroll(), 2500);
} catch (e) {
  const nogl = (e as Error).message === 'nogl';
  root.innerHTML = `<div class="veil"><div class="sheet"><h2>${nogl ? 'この画面では、海を描けません。' : '荷物が届きませんでした。'}</h2><p>${nogl ? '新しめの Safari、Chrome、Edge、Firefox で開いてください。' : '電波のよい所で、もう一度開いてください。'}</p></div></div>`;
  if (!nogl) throw e;
}
