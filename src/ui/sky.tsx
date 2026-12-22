// 今日の天気。朝にまん中でめくった札を、その日いっぱい、左に出しておく
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Game } from '../play/game.ts';
import { SKY_NAME, isleOf, skyUse } from '../play/words.ts';
import type { Sky } from '../play/words.ts';
import { snd } from '../audio/sound.ts';
import { Head, Paper, SkyPic } from './parts.tsx';

/** 自分のいる島の札を、いちばん手前に。あとは、めくった順 */
const mineFirst = (list: readonly Sky[], me: number): Sky[] => [...list.filter((x) => x.seats.includes(me)), ...list.filter((x) => !x.seats.includes(me))];

/** まん中に出ている札の所から、置き場所まで飛んでくる */
function fly(el: HTMLElement, ms: number): void {
  const box = el.closest('.today')!;
  const from = document.querySelector('.ban.sky .skypic')?.getBoundingClientRect();
  const to = el.querySelector('.skypic')!.getBoundingClientRect();
  if (!from?.width || !to.width) return;
  const k = from.width / to.width;
  const [dx, dy] = [from.x + from.width / 2 - to.x - to.width / 2, from.y + from.height / 2 - to.y - to.height / 2];
  const own = el.getBoundingClientRect();
  el.style.transformOrigin = `${to.x + to.width / 2 - own.x}px ${to.y + to.height / 2 - own.y}px`;
  // 飛んでいる間だけ、帯や目印より手前に
  box.classList.add('fly');
  const run = el.animate([
    { transform: `translate(${dx}px, ${dy}px) scale(${k})`, easing: 'cubic-bezier(.45, 0, .35, 1)' },
    { transform: 'rotate(-3deg) scale(1.07)', offset: 0.8, easing: 'ease-out' },
    { transform: 'none' },
  ], { duration: ms });
  const down = (): void => { box.classList.remove('fly'); };
  run.finished.then(down, down);
}

function Slip({ g, x, i, face }: { g: Game; x: Sky; i: number; face: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const was = useRef<number | null>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    const { tw, calm } = g.stage;
    const at = el.offsetTop + (el.offsetParent as HTMLElement).offsetTop;
    const ms = (n: number): number => Math.max(120, n / tw.rate / tw.haste);
    if (!calm && !tw.rush) {
      if (was.current === null) fly(el, ms(460));
      // 手前に札が加わったら、その分だけ下へ
      else if (was.current !== at) el.animate([{ transform: `translateY(${was.current - at}px)` }, { transform: 'none' }], { duration: ms(260), easing: 'cubic-bezier(.3, 1.3, .5, 1)' });
    }
    was.current = at;
  }, [i]);
  return (
    <span class={`slip ${x.sky}`} style={{ '--z': 9 - i }}>
      <span class="body" ref={ref}>
        <SkyPic w={x.sky} />
        <span class="tag">{face && <span class="faces">{x.seats.map((s) => <Head key={s} who={g.host.players[s]!.who} />)}</span>}<b class={SKY_NAME[x.sky].name.length > 4 ? 'long' : ''}>{SKY_NAME[x.sky].name}</b></span>
        <small class="use">{skyUse(x)}</small>
      </span>
    </span>
  );
}

/** 島ごとの札を重ねて置く。自分の島のほかは、だれの島の、何の天気かだけを、裏からのぞかせる */
export function Today({ g, onOpen }: { g: Game; onOpen: () => void }) {
  const { skies } = g;
  // きのうの札は、ぱっと消さずに、画面の外へ下げる
  const [last, setLast] = useState(skies);
  useEffect(() => {
    if (skies.length) { setLast(skies); return undefined; }
    const id = setTimeout(() => setLast(skies), 280);
    return () => clearTimeout(id);
  }, [skies]);
  const bye = !skies.length;
  const me = g.host.me;
  const list = mineFirst(bye ? last : skies, me);
  const say = list.map((x) => `${isleOf(x.seats, (n) => g.name(n), g.disp.n)}は${SKY_NAME[x.sky].name}`).join('、');
  return (
    <div class="today" data-nook>
      {list.length > 0 && (
        <button type="button" class={`skies ${bye ? 'bye' : ''}`} aria-label={`今日の天気。${say}。`} disabled={bye} onClick={() => { snd('card'); onOpen(); }}>
          {list.map((x, i) => <Slip key={x.seats.join()} g={g} x={x} i={i} face={list.length > 1 && !x.seats.includes(me)} />)}
        </button>
      )}
    </div>
  );
}

/** 札を押すと、大きな絵で読める */
export function SkySheet({ g, onClose }: { g: Game; onClose: () => void }) {
  const list = mineFirst(g.skies, g.host.me);
  useEffect(() => { if (!list.length) onClose(); }, [list.length]);
  return (
    <Paper title={`${g.disp.day}日目の天気`} class="skysheet" onClose={onClose}>
      <ul>
        {list.map((x) => (
          <li key={x.seats.join()}>
            <SkyPic w={x.sky} />
            <div>
              <p class="isle">{x.seats.map((i) => <Head key={i} who={g.host.players[i]!.who} size={30} />)}<span>{isleOf(x.seats, (n) => g.name(n), g.disp.n)}</span></p>
              <h3>{SKY_NAME[x.sky].name}</h3>
              <p>{skyUse(x)}</p>
            </div>
          </li>
        ))}
      </ul>
      <p class="dim">天気は、朝、人のいる島ごとに1枚めくります。</p>
    </Paper>
  );
}
