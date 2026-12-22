// 題字
import { useRef } from 'preact/hooks';
import type { Saved } from '../play/host.ts';
import type { Stage } from '../scene/stage.ts';
import type { Sheet } from './app.tsx';
import { place, renew, useApp } from './install.tsx';
import { usePads } from './pads.ts';
import { Btn, Icon } from './parts.tsx';

export function Title({ stage, saved, room, onResume, onRoom, onSolo, onSheet }: { stage: Stage; saved: Saved | null; room: string | null; onResume: () => void; onRoom: (code: string) => void; onSolo: () => void; onSheet: (s: Sheet) => void }) {
  const root = useRef<HTMLDivElement>(null);
  const app = useApp();
  const put = !!app.way && matchMedia('(pointer: coarse)').matches;
  usePads(root, stage, `${!!saved}${room}${app.fresh}${put}`);
  const p = saved?.s.phase;
  const when = saved ? `${saved.s.day}日目${p?.t === 'turn' ? (p.half ? 'の午後' : 'の午前') : ''}` : '';
  return (
    <main class="title" ref={root}>
      <h1 data-pad aria-label="それ、床なんだけど。"><img src="/art/title.webp" alt="" width="420" height="316" /><img class="crate" src="/art/title-crate.webp" alt="" width="170" height="190" /></h1>
      <nav data-pad>
        {app.fresh && <button type="button" class="again new" onClick={() => void renew()}><Icon n="end" size={22} /><b>新しい版に入れ替える</b></button>}
        {(saved || room) && (
          <div class="backs">
            {room && <button type="button" class="again" onClick={() => onRoom(room)}><Icon n="people" size={22} /><b>部屋へ戻る</b><small>{room.slice(0, 3)} {room.slice(3)}</small></button>}
            {saved && <button type="button" class="again" onClick={onResume}><Icon n="next" size={22} /><b>続きから</b><small>{when}</small></button>}
          </div>
        )}
        <div class="two">
          <Btn tone="shu" icon="person" onClick={onSolo}>ひとりで遊ぶ</Btn>
          <Btn tone="ai" icon="people" onClick={() => onSheet('online')}>みんなで遊ぶ</Btn>
        </div>
        <div class="few">
          <Btn small icon="book" onClick={() => onSheet('howto')}>遊び方</Btn>
          <Btn small icon="flag" onClick={() => onSheet('records')}>記録</Btn>
          <Btn small icon="gear" onClick={() => onSheet('settings')}>設定</Btn>
        </div>
        {put && <button type="button" class="give" onClick={() => void place(() => onSheet('place'))}>ホーム画面に置く</button>}
      </nav>
    </main>
  );
}
