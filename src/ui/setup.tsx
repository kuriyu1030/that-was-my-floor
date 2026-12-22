// ひとりで遊ぶときの準備
import { useState } from 'preact/hooks';
import { FOLK } from '../cpu/folk.ts';
import { Btn, Head, Icon, Paper } from './parts.tsx';
import { prefs, setPrefs } from './prefs.ts';

/** 1局の長さの目安。席の数だけ見る番がふえ、人の数だけ考える時間がのびる */
export const span = (days: number, seats: number, people: number): string => `${Math.round((days * (0.17 + 0.375 * seats + 0.5 * people)) / 5) * 5}分ほど`;

export interface Plan { who: number; mates: number[]; rule: string }
const draw = (who: number, n: number, not: number[] = []): number[] => {
  const rest = FOLK.map((_, i) => i).filter((i) => i !== who);
  rest.sort((a, b) => (not.includes(a) ? 1 : 0) - (not.includes(b) ? 1 : 0) + (Math.random() - 0.5) * 0.9);
  return rest.slice(0, n);
};

export function WhoPick({ who, set, taken = [] }: { who: number; set: (i: number) => void; taken?: number[] }) {
  return (
    <>
      <div class="whos" role="radiogroup" aria-label="だれになるか">
        {FOLK.map((f, i) => (
          <button type="button" key={f.id} role="radio" aria-checked={who === i} aria-label={f.name} class={who === i ? 'on' : ''} disabled={taken.includes(i)} onClick={() => set(i)}><Head who={i} face={who === i ? 1 : 0} /></button>
        ))}
      </div>
      <p class="whonote"><b>{FOLK[who]!.name}</b>{FOLK[who]!.note}</p>
    </>
  );
}

export function Setup({ onClose, onStart, warn }: { onClose: () => void; onStart: (p: Plan) => void; warn: boolean }) {
  const [who, setWho] = useState(prefs.who);
  const [mates, setMates] = useState(() => draw(prefs.who, 3));
  const [rule, setRule] = useState('six');
  const pick = (i: number): void => {
    setWho(i);
    setPrefs({ who: i });
    setMates((m) => (m.includes(i) ? m.map((x) => (x === i ? who : x)) : m));
  };
  return (
    <Paper title="ひとりで遊ぶ" onClose={onClose} class="setup" foot={<Btn tone="shu" onClick={() => onStart({ who, mates, rule })}>漂流する</Btn>}>
      <h3>だれになる</h3>
      <WhoPick who={who} set={pick} />
      <h3>いっしょに流される人</h3>
      <div class="mix">
        <div class="heads">{mates.map((i) => <span key={i}><Head who={i} size={58} /><small>{FOLK[i]!.name}</small></span>)}</div>
        <button type="button" class="redo" aria-label="入れ替える" onClick={() => setMates(draw(who, mates.length, mates))}><Icon n="swap" size={22} /><small>入れ替え</small></button>
      </div>
      <div class="seg" role="radiogroup" aria-label="人数">
        {[1, 2, 3].map((n) => <button type="button" key={n} role="radio" aria-checked={mates.length === n} class={mates.length === n ? 'on' : ''} onClick={() => setMates(n < mates.length ? mates.slice(0, n) : [...mates, ...draw(who, 7).filter((i) => !mates.includes(i))].slice(0, n))}>{n + 1}人</button>)}
      </div>
      <h3>迎えが来るまで</h3>
      <div class="seg" role="radiogroup" aria-label="日数">
        <button type="button" role="radio" aria-checked={rule === 'six'} class={rule === 'six' ? 'on' : ''} onClick={() => setRule('six')}>6日<small>{span(6, mates.length + 1, 1)}</small></button>
        <button type="button" role="radio" aria-checked={rule === 'ten'} class={rule === 'ten' ? 'on' : ''} onClick={() => setRule('ten')}>10日<small>{span(10, mates.length + 1, 1)}</small></button>
      </div>
      {warn && <p class="dim">途中の対局は、新しく始めると消えます。</p>}
    </Paper>
  );
}
