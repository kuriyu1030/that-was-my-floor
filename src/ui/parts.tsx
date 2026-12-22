// 画面の小さな部品
import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { snd } from '../audio/sound.ts';
import { KINDS, TOOLS, WEATHERS } from '../rules/cards.ts';
import type { Kind, Tool, Weather } from '../rules/cards.ts';
import { KIND } from '../play/words.ts';
import atlas from '../scene/board.json' with { type: 'json' };
import icons from './icons.json' with { type: 'json' };

const COLS = 8;
const ROWS = Math.ceil(icons.length / COLS);
export function Icon({ n, size = 24, class: c }: { n: string; size?: number; class?: string }) {
  const i = icons.indexOf(n);
  const pos = `${((i % COLS) / (COLS - 1)) * 100}% ${(Math.floor(i / COLS) / Math.max(1, ROWS - 1)) * 100}%`;
  return <i class={`icon ${c ?? ''}`} aria-hidden="true" style={{ width: `${size}px`, height: `${size}px`, maskPosition: pos, WebkitMaskPosition: pos, maskSize: `${COLS * 100}% ${ROWS * 100}%`, WebkitMaskSize: `${COLS * 100}% ${ROWS * 100}%` }} />;
}

const sheet = (url: string, i: number, cols: number, rows: number): Record<string, string> => ({
  backgroundImage: `url(/art/${url}.webp)`,
  backgroundSize: `${cols * 100}% ${rows * 100}%`,
  backgroundPosition: `${cols > 1 ? ((i % cols) / (cols - 1)) * 100 : 0}% ${rows > 1 ? (Math.floor(i / cols) / (rows - 1)) * 100 : 0}%`,
});
/** 盤の床の見本 */
export function Tile({ n, k, w = 50 }: { n: string; k?: Kind; w?: number }) {
  const [x, y, W, H] = (atlas.at as unknown as Record<string, [number, number, number, number]>)[n]!;
  const z = w / W;
  return <span class="tile" style={{ width: `${w}px`, height: `${H * z}px`, backgroundSize: `${atlas.w * z}px ${atlas.h * z}px`, backgroundPosition: `${-x * z}px ${-y * z}px` }}>{k && <Pic k={k} />}</span>;
}
export const Pic = ({ k }: { k: Kind }) => <span class="pic" style={sheet('labels', KINDS.indexOf(k), 4, 3)} />;
export const ToolPic = ({ t }: { t: Tool }) => <span class="pic" style={sheet('tools', TOOLS.indexOf(t), 3, 1)} />;
export const SkyPic = ({ w }: { w: Weather }) => <span class="skypic" style={sheet('skies', WEATHERS.indexOf(w), 2, 3)} />;
export const Die = ({ n }: { n: number }) => <span class="die" style={sheet('dice', n - 1, 6, 1)} />;
export const Head = ({ who, face = 0, size }: { who: number; face?: number; size?: number }) => (
  <span class="head" style={{ ...sheet('heads', face * 8 + who, 8, 4), ...(size ? { width: `${size}px`, height: `${size}px` } : {}) }} />
);
/** 2つ以上の文は、「。」の切れ目で折り返す */
export const Lines = ({ text }: { text: string }) => <>{(text.match(/[^。]+。?/g) ?? []).map((s, i) => <span key={i} class="line">{s}</span>)}</>;
/** 席の旗。色と柄で見分ける */
export const Flag = ({ i }: { i: number }) => <span class={`flag s${i}`} aria-hidden="true" />;

type BtnProps = {
  children?: ComponentChildren; onClick?: () => void; tone?: 'shu' | 'yama' | 'kami' | 'ai' | 'matsu' | 'bare'; icon?: string; class?: string;
  off?: boolean | string | null; label?: string; small?: boolean; id?: string; pressed?: boolean;
};
/** off に理由の文を入れると、薄く表示して、押したときに理由を伝える */
export function Btn({ children, onClick, tone = 'kami', icon, class: c, off, label, small, id, pressed }: BtnProps) {
  return (
    <button type="button" id={id} class={`btn ${tone} ${small ? 'small' : ''} ${off ? 'off' : ''} ${c ?? ''}`} aria-disabled={off ? true : undefined} aria-label={label} aria-pressed={pressed}
      onClick={() => { if (!off) snd('tap'); onClick?.(); }}>
      {icon && <Icon n={icon} size={small ? 18 : 24} />}
      {children && <span>{children}</span>}
    </button>
  );
}

/** 手札1枚 */
export function Card({ k, wish, open, on, dull, onClick, small, tag, label }: { k: Kind | null; wish?: boolean; open?: boolean; on?: boolean; /** いまは使い道がない */ dull?: boolean; onClick?: () => void; small?: boolean; tag?: string; label?: string }) {
  const body = (
    <>
      {k ? <Pic k={k} /> : <span class="pic back" />}
      <b class={k && KIND[k].name.length > 4 ? 'long' : ''}>{k ? KIND[k].name : '？'}</b>
      {(k === 'G' || wish) && <em class={wish && k !== 'G' ? 'pt wish' : 'pt'}>3</em>}
      {open && <Icon n="eye" size={14} class="seen" />}
      {tag && <small>{tag}</small>}
    </>
  );
  const cls = `card ${small ? 'small' : ''} ${on ? 'on' : ''} ${dull ? 'dull' : ''}`;
  const name = label ?? (k ? KIND[k].name : '伏せた札');
  return onClick ? <button type="button" class={cls} aria-label={name} aria-pressed={on} onClick={() => { snd('card'); onClick(); }}>{body}</button> : <span class={cls} role="img" aria-label={name}>{body}</span>;
}

/** 手前に出す紙。外を押すか Esc で閉じる */
export function Paper({ title, children, onClose, wide, class: c, foot, sudden }: { title?: string; children: ComponentChildren; onClose?: (() => void) | undefined; wide?: boolean; class?: string; foot?: ComponentChildren; /** 自分で開いたのではない紙。盤を押そうとした指が当たらないように、出た直後は受け付けない */ sudden?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const born = useRef(performance.now());
  useEffect(() => {
    const was = document.activeElement as HTMLElement | null;
    ref.current?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && onClose) {
        e.stopPropagation();
        onClose();
      }
    };
    addEventListener('keydown', key);
    return () => {
      removeEventListener('keydown', key);
      was?.focus?.({ preventScroll: true });
    };
  }, []);
  return (
    <div class="veil" onClickCapture={(e) => { if (sudden && performance.now() - born.current < 450) e.stopPropagation(); }} onClick={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <div class={`sheet ${wide ? 'wide' : ''} ${c ?? ''}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref}>
        {title && <h2>{title}</h2>}
        {onClose && <button type="button" class="x" aria-label="閉じる" onClick={() => { snd('tap'); onClose(); }}><Icon n="close" size={18} /></button>}
        <div class="in">{children}</div>
        {foot && <div class="foot">{foot}</div>}
      </div>
    </div>
  );
}

/** 0〜3の目盛り。more は、これから増える分 */
export const Pips = ({ n, icon, name, more = 0 }: { n: number; icon: string; name: string; more?: number }) => (
  <span class={`pips ${icon}`} role="img" aria-label={`${name}${n}`}>
    {[0, 1, 2].map((i) => <Icon key={i} n={icon} size={20} class={i < n ? 'full' : i < n + more ? 'full soon' : 'empty'} />)}
  </span>
);
