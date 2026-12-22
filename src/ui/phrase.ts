// 文の折り返しを、ことばの切れ目にそろえる。
// Chrome は指定だけで文節で折れるが、Safari は「床が1」「枚」のように、どこでも折ってしまう。
import { h, options } from 'preact';
import type { ComponentChild } from 'preact';

const TAGS = new Set(['p', 'dd', 'li', 'small', 'em']);
const MARKS = new Set(['toast', 'line']);
/** 折ってよい所。かなや句読点から、漢字・カタカナ・数字・かぎかっこへ移る境目 */
const EDGE = /(?<=[ぁ-ん。、」）！？…])(?=[一-龠々ァ-ヴ0-9A-Z「（])/u;
/** 「引き揚げ」「頼まれ物」のように、ひとつながりの言葉 */
const JOIN = /[きぎしちにびみりいえけげせてねべめれ]$/u;
const TAIL = /^(揚|鉤|網|舟|物|着|直|出|込|合|替|消|道|寄|戻|落|渡|切|底|放|返|付)/u;

export function cut(text: string): ComponentChild {
  const out: string[] = [];
  for (const w of text.split(EDGE)) {
    const was = out.at(-1);
    if (was !== undefined && JOIN.test(was) && TAIL.test(w) && !/[にて]$/u.test(was)) out[out.length - 1] = was + w;
    else out.push(w);
  }
  return out.length < 2 ? text : out.flatMap((w, i) => (i ? [h('wbr', { key: i }), w] : [w]));
}
const walk = (c: unknown): unknown => (typeof c === 'string' ? cut(c) : Array.isArray(c) ? c.map(walk) : c);

export function phrase(): void {
  if (CSS.supports('word-break', 'auto-phrase')) return;
  document.documentElement.classList.add('keep');
  const old = options.vnode;
  options.vnode = (v) => {
    const p = v.props as { children?: unknown; class?: unknown };
    if (typeof v.type === 'string' && (TAGS.has(v.type) || MARKS.has(p.class as string))) p.children = walk(p.children);
    old?.(v);
  };
}
