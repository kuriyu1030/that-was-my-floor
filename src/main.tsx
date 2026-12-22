import { render } from 'preact';
import './ui/style.css';
import { Stage } from './scene/stage.ts';
import { App } from './ui/app.tsx';

const root = document.getElementById('app')!;
const stage = new Stage(document.getElementById('sea') as HTMLCanvasElement);
try {
  await Promise.all([stage.load(), document.fonts.load('20px Kanban', '床'), document.fonts.load('15px Katsuji', '床')]);
  addEventListener('resize', () => {
    stage.resize();
    stage.frame(true);
  });
  render(<App stage={stage} />, root);
} catch (e) {
  const nogl = (e as Error).message === 'nogl';
  root.innerHTML = `<div class="veil"><div class="sheet"><h2>${nogl ? 'この画面では、海を描けません。' : '荷物が届きませんでした。'}</h2><p>${nogl ? '新しめの Safari、Chrome、Edge、Firefox で開いてください。' : '電波のよい所で、もう一度開いてください。'}</p></div></div>`;
  if (!nogl) throw e;
}
