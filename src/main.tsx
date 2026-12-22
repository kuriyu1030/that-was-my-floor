import { render } from 'preact';
import './ui/style.css';
import { Stage } from './scene/stage.ts';
import { App } from './ui/app.tsx';
import { enroll } from './ui/install.tsx';
import { phrase } from './ui/phrase.ts';

// LINEの中の画面では置き場所も記録も別になるので、いつものブラウザで開き直す
if (/ Line\//.test(navigator.userAgent) && !location.search.includes('openExternalBrowser')) location.replace(`${location.pathname}?openExternalBrowser=1`);

phrase();

// iPhone では、文字を打ち終えたあとに画面がずれたまま残ることがある
addEventListener('focusout', () => setTimeout(() => scrollTo(0, 0), 60));

/** 最初の画面に出る絵。そろってから見せる */
const art = (name: string): Promise<void> => new Promise((ok) => {
  const i = new Image();
  i.onload = i.onerror = () => ok();
  // 記号はマスクとして使う。取り方をそろえないと、同じ絵を2度取りに行く
  if (name === 'icons') i.crossOrigin = 'anonymous';
  i.src = `/art/${name}.webp`;
});

const root = document.getElementById('app')!;
const stage = new Stage(document.getElementById('sea') as HTMLCanvasElement);
try {
  await Promise.all([...['title', 'title-crate', 'icons', 'f-shu', 'f-ai', 'f-kami'].map(art), stage.load(), document.fonts.load('20px Kanban', '床'), document.fonts.load('15px Katsuji', '床')]);
  addEventListener('resize', () => {
    stage.resize();
    stage.frame(true);
  });
  document.getElementById('wait')?.remove();
  render(<App stage={stage} />, root);
  // 描き直した字は別の書体に分けてある。紙を開いたときに遅れて出ないよう、先に取っておく
  void document.fonts.load('20px Kanban', '入');
  if (import.meta.env.PROD) setTimeout(() => void enroll(), 2500);
} catch (e) {
  document.getElementById('wait')?.remove();
  const nogl = (e as Error).message === 'nogl';
  root.innerHTML = `<div class="veil"><div class="sheet"><h2>${nogl ? 'この画面では、海を描けません。' : '荷物が届きませんでした。'}</h2><p>${nogl ? '新しめの Safari、Chrome、Edge、Firefox で開いてください。' : '電波のよい所で、もう一度ためしてください。'}</p>${nogl ? '' : '<div class="acts"><button type="button" class="btn shu"><span>もう一度</span></button></div>'}</div></div>`;
  root.querySelector('button')?.addEventListener('click', () => location.reload());
  if (!nogl) throw e;
}
