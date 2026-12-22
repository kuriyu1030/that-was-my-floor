// 遊び方: 触って覚える練習と、引くための早見
import { useState } from 'preact/hooks';
import { snd } from '../audio/sound.ts';
import { KIND, SKY_NAME, TOOL, guide } from '../play/words.ts';
import { COUNT, KINDS, TOOLS, WEATHERS } from '../rules/cards.ts';
import type { Rule } from '../rules/state.ts';
import { Btn, Paper, Pic, SkyPic, ToolPic } from './parts.tsx';

const TABS = [['flow', '流れ'], ['cards', '札'], ['more', '道具と天気']] as const;

export function Howto({ rule, onClose, onLesson }: { rule: Rule; onClose: () => void; onLesson?: (() => void) | undefined }) {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('flow');
  return (
    <Paper title="遊び方" onClose={onClose} class="howto">
      {onLesson && <Btn tone="yama" icon="foot" class="tall" onClick={onLesson}>2分だけ、やってみる</Btn>}
      <div class="seg" role="tablist">{TABS.map(([k, n]) => <button type="button" key={k} role="tab" aria-selected={tab === k} class={tab === k ? 'on' : ''} onClick={(e) => { snd('tap'); setTab(k); e.currentTarget.closest('.in')!.scrollTop = 0; }}>{n}</button>)}</div>
      {tab === 'flow' && <dl class="flow">{guide(rule).map((x) => <div key={x.head}><dt>{x.head}</dt><dd>{x.text}</dd></div>)}</dl>}
      {tab === 'cards' && (
        <ul class="book">
          {KINDS.map((k) => <li key={k}><Pic k={k} /><div><b>{KIND[k].name}<small>{COUNT[k]}枚</small></b><p>{KIND[k].use}</p></div></li>)}
        </ul>
      )}
      {tab === 'more' && (
        <>
          <p>道具は{rule.toolDays.join('日目と')}日目に1つ選びます。使えるのは1回だけ。手札を使う代わりに使います。</p>
          <ul class="book">{TOOLS.map((t) => <li key={t}><ToolPic t={t} /><div><b>{TOOL[t].name}</b><p>{TOOL[t].use}</p><small>{TOOL[t].when}</small></div></li>)}</ul>
          <p>天気は、朝、島ごとにめくります。</p>
          <ul class="book sky">{WEATHERS.map((w) => <li key={w}><SkyPic w={w} /><div><b>{SKY_NAME[w].name}</b><p>{SKY_NAME[w].use}</p></div></li>)}</ul>
        </>
      )}
    </Paper>
  );
}
