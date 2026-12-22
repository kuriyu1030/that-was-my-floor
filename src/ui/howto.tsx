// 遊び方: 触って覚える練習と、引くための早見
import { useState } from 'preact/hooks';
import { snd } from '../audio/sound.ts';
import { KIND, SKY_NAME, TOOL, guide } from '../play/words.ts';
import { COUNT, KINDS, KIND_OF, TOOLS, WEATHERS } from '../rules/cards.ts';
import type { Kind } from '../rules/cards.ts';
import { TEN } from '../rules/house.ts';
import type { Rule, State } from '../rules/state.ts';
import { Btn, Paper, Pic, SkyPic, Tile, ToolPic } from './parts.tsx';

/** 盤の見分け方 */
const FLOORS: [string, string, Kind?][] = [['shut0', '伏せた箱'], ['bare0', '札の床'], ['bare1', '施設', 'R'], ['port', '港'], ['sos', 'SOS']];
const TABS = [['flow', '流れ'], ['cards', '札'], ['more', '道具と天気']] as const;

/** now は、対局中ならいまの局面。山と捨て札の数を見せる */
export function Howto({ rule, now, onClose, onLesson }: { rule: Rule; now?: State | undefined; onClose: () => void; onLesson?: (() => void) | undefined }) {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('flow');
  const out = (k: string): number => now?.pile.filter((id) => KIND_OF[id] === k).length ?? 0;
  return (
    <Paper title="遊び方" onClose={onClose} class="howto">
      {onLesson && <Btn tone="yama" icon="foot" class="tall" onClick={onLesson}>2分だけ、やってみる</Btn>}
      <div class="seg" role="tablist">{TABS.map(([k, n]) => <button type="button" key={k} role="tab" aria-selected={tab === k} class={tab === k ? 'on' : ''} onClick={(e) => { snd('tap'); setTab(k); e.currentTarget.closest('.in')!.scrollTop = 0; }}>{n}</button>)}</div>
      {tab === 'flow' && <div class="floors" aria-hidden="true">{FLOORS.map(([n, name, k]) => <span key={n}><Tile n={n} {...(k ? { k } : {})} /><small>{name}</small></span>)}</div>}
      {tab === 'flow' && <dl class="flow">{guide(rule).map((x) => <div key={x.head}><dt>{x.head}</dt><dd>{x.text}</dd></div>)}</dl>}
      {tab === 'flow' && !now && rule.id === 'six' && <p>これは6日の航海のとき。10日なら、船便は{TEN.mail}日目、帰るのは{TEN.days}日目です。</p>}
      {tab === 'cards' && (
        <>
          {now && <p>山はあと{now.deck.length}枚。なくなったら、捨て札を混ぜて山に戻します。</p>}
          <ul class="book">
            {KINDS.map((k) => <li key={k}><Pic k={k} /><div><b>{KIND[k].name}<small>全部で{COUNT[k]}枚{out(k) ? `。捨て札に${out(k)}枚` : ''}</small></b><p>{KIND[k].use}</p></div></li>)}
          </ul>
        </>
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
