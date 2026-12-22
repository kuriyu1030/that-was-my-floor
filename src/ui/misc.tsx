// 設定・記録・この作品について
import { useReducer } from 'preact/hooks';
import { snd, volume } from '../audio/sound.ts';
import { useApp } from './install.tsx';
import { Btn, Paper } from './parts.tsx';
import { prefs, record, setPrefs } from './prefs.ts';
import type { Prefs } from './prefs.ts';

export function Settings({ onClose, onChange, onAbout, onPlace }: { onClose: () => void; onChange: () => void; onAbout: () => void; onPlace: () => void }) {
  const app = useApp();
  const [, tick] = useReducer((n: number) => n + 1, 0);
  const put = (p: Partial<Prefs>): void => {
    setPrefs(p);
    volume(prefs.bgm, prefs.sfx);
    onChange();
    tick(0);
  };
  const Slide = ({ k, name }: { k: 'bgm' | 'sfx'; name: string }) => (
    <label class="slide"><span>{name}</span><input type="range" min="0" max="1" step="0.1" value={prefs[k]} onInput={(e) => put({ [k]: Number(e.currentTarget.value) })} onChange={() => snd('coin')} /></label>
  );
  const Flip = ({ k, name, note }: { k: 'autoEnd' | 'calm'; name: string; note: string }) => (
    <button type="button" class="flip" role="switch" aria-checked={prefs[k]} onClick={() => { snd('tap'); put({ [k]: !prefs[k] }); }}><span><b>{name}</b><small>{note}</small></span><i class={prefs[k] ? 'on' : ''} aria-hidden="true">{prefs[k] ? '入' : '切'}</i></button>
  );
  return (
    <Paper title="設定" onClose={onClose} class="settings">
      <Slide k="bgm" name="音楽" />
      <Slide k="sfx" name="効果音" />
      <div class="speed">
        <p><b>見せる速さ</b><small>待ちきれないときは、海を押すと先へ進みます。</small></p>
        <div class="seg" role="radiogroup" aria-label="見せる速さ">{(['ゆっくり', 'ふつう', 'はやい'] as const).map((n, i) => <button type="button" key={n} role="radio" aria-checked={prefs.pace === i} class={prefs.pace === i ? 'on' : ''} onClick={() => { snd('tap'); put({ pace: i as Prefs['pace'] }); }}>{n}</button>)}</div>
      </div>
      <Flip k="autoEnd" name="番を自動で終える" note="することがなくなったら、押さなくても次の人へ回します。" />
      <Flip k="calm" name="動きを減らす" note="波や揺れ、稲光を止めます。" />
      {app.way && <button type="button" class="flip" onClick={() => { snd('tap'); onPlace(); }}><span><b>{app.way === 'mac' ? 'Dockに置く' : 'ホーム画面に置く'}</b><small>アイコンから、画面いっぱいで遊べます。</small></span><i aria-hidden="true">置く</i></button>}
      <Btn tone="bare" small class="give" onClick={onAbout}>この作品と、使っている書体</Btn>
    </Paper>
  );
}

export function Records({ onClose }: { onClose: () => void }) {
  const r = record;
  const rows: [string, string][] = [
    ['漂流した回数', `${r.plays}回`], ['帰れた回数', `${r.home}回`], ['いちばんだった回数', `${r.wins}回`], ['最高点', `${r.best}点`],
    ['取った床', `${r.took}枚`], ['取られた床', `${r.lost}枚`], ['まとまった取引', `${r.deals}回`], ['「それ、床なんだけど。」', `${r.yuka}回`],
  ];
  return (
    <Paper title="記録" onClose={onClose}>
      {r.plays ? <dl class="recs">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl> : <p>まだ、いちども流されていません。</p>}
      <p class="dim">記録は、この端末にだけ残ります。</p>
    </Paper>
  );
}

export function About({ onClose }: { onClose: () => void }) {
  return (
    <Paper title="この作品について" onClose={onClose}>
      <p>「それ、床なんだけど。」は、海に浮かぶ箱を足場にして帰りの船を待つ、2人から4人のボードゲームです。</p>
      <h3>書体</h3>
      <p>見出しに WDXL Lubrifont JP N、本文に Shippori Antique を使っています。どちらも SIL Open Font License 1.1 の書体です。</p>
      <p><a href="/licenses.txt" target="_blank" rel="noopener">使用条件の全文</a></p>
      <p class="dim">絵と音は、この作品のために作りました。</p>
    </Paper>
  );
}
