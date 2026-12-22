// 取引の紙。出すものと、ほしいものを並べて決める。
import { useState } from 'preact/hooks';
import { KINDS, KIND_OF } from '../rules/cards.ts';
import type { Kind } from '../rules/cards.ts';
import { fill, termsProblem } from '../rules/flow.ts';
import type { Give, Terms, Want } from '../rules/state.ts';
import type { Game } from '../play/game.ts';
import { KIND } from '../play/words.ts';
import { Btn, Card, Flag, Head, Icon, Paper, Pic } from './parts.tsx';

export const lineOf = (g: { cards: (Kind | null | '?')[]; water: number; food: number }): string => {
  const a = [...g.cards.map((k) => (k && k !== '?' ? KIND[k].name : '何か1枚')), ...(g.water ? [`水${g.water}`] : []), ...(g.food ? [`食料${g.food}`] : [])];
  return a.length ? a.join('、') : 'なし';
};

function Stock({ icon, name, n, max, set }: { icon: string; name: string; n: number; max: number; set: (n: number) => void }) {
  return (
    <div class="stock">
      <Icon n={icon} size={22} class={icon} />
      <button type="button" aria-label={`${name}を減らす`} disabled={n <= 0} onClick={() => set(n - 1)}><Icon n="minus" size={16} /></button>
      <b aria-label={`${name}${n}`}>{n}</b>
      <button type="button" aria-label={`${name}を増やす`} disabled={n >= max} onClick={() => set(n + 1)}><Icon n="plus" size={16} /></button>
    </div>
  );
}

/** 条件を作る。open=自分の番の提案、pitch=持ちかけ、reply=返す条件 */
export function DealMaker({ g }: { g: Game }) {
  const m = g.mode;
  if (m.m !== 'deal') return null;
  return <Maker g={g} who={m.who} radio={m.radio} how={m.how} from={m.from} />;
}
function Maker({ g, who, radio, how, from }: { g: Game; who: number; radio: number; how: 'open' | 'pitch' | 'reply'; from?: Terms | undefined }) {
  const v = g.view;
  const me = g.self;
  const them = v.seats[who]!;
  // 相手の条件に返すときは、向きを入れ替えて始める
  const [give, setGive] = useState<Give>(() => {
    if (!from) return { cards: [], water: 0, food: 0 };
    const ids = fill(me.hand, from.want, radio) ?? [];
    return { cards: ids.map((id) => ({ id, up: true })), water: Math.min(me.water, from.want.water), food: Math.min(me.food, from.want.food) };
  });
  const [want, setWant] = useState<Want>(() => (from ? { cards: from.give.cards.map((c) => (c.id >= 0 ? KIND_OF[c.id]! : '?')), water: from.give.water, food: from.give.food } : { cards: [], water: 0, food: 0 }));
  const [book, setBook] = useState(false);
  const terms: Terms = { give, want };
  const why = termsProblem(v, g.host.me, who, terms, radio);
  const empty = !give.cards.length && !give.water && !give.food && !want.cards.length && !want.water && !want.food;
  const known = them.hand.filter((id) => id >= 0).map((id) => KIND_OF[id]!);
  const room = them.hand.length;
  const send = (): void => {
    if (how === 'open') void g.act({ c: 'deal', who, terms, ...(radio >= 0 ? { radio } : {}) });
    else if (how === 'pitch') void g.act({ c: 'pitch', terms });
    else void g.act({ c: 'counter', terms });
  };
  const flip = (id: number): void => {
    const i = give.cards.findIndex((c) => c.id === id);
    if (i < 0) setGive({ ...give, cards: [...give.cards, { id, up: true }] });
    else if (give.cards[i]!.up) setGive({ ...give, cards: give.cards.map((c) => (c.id === id ? { id, up: false } : c)) });
    else setGive({ ...give, cards: give.cards.filter((c) => c.id !== id) });
  };
  const addWant = (k: Kind | '?'): void => {
    if (want.cards.length < room) setWant({ ...want, cards: [...want.cards, k] });
    setBook(false);
  };
  return (
    <Paper title={how === 'reply' ? '条件を変えて返す' : how === 'pitch' ? '話を持ちかける' : radio >= 0 ? '無線で取引' : '取引'} wide class="deal" onClose={() => g.cancel()}
      foot={<Btn tone="shu" icon="deal" off={empty ? '何も選んでいません' : why} onClick={() => (empty || why ? g.note(empty ? '出すものか、ほしいものを選んでください' : why!) : send())}>{how === 'reply' ? 'この条件で返す' : 'この条件で聞いてみる'}</Btn>}>
      <div class="side">
        <h3>出すもの</h3>
        <div class="row cards">
          {me.hand.filter((id) => id !== radio).map((id) => {
            const c = give.cards.find((x) => x.id === id);
            const k = KIND_OF[id]!;
            return <Card key={id} k={k} small wish={k === me.wish} on={!!c} {...(c ? { tag: c.up ? '見せて出す' : '伏せて出す' } : {})} onClick={() => flip(id)} />;
          })}
          {!me.hand.length && <p class="dim">手札がありません</p>}
        </div>
        <div class="row">
          <Stock icon="water" name="出す水" n={give.water} max={me.water} set={(n) => setGive({ ...give, water: n })} />
          <Stock icon="food" name="出す食料" n={give.food} max={me.food} set={(n) => setGive({ ...give, food: n })} />
        </div>
      </div>
      <div class="side">
        <h3><Head who={g.host.players[who]!.who} size={30} /><Flag i={who} />{g.name(who)}からほしいもの</h3>
        <div class="row cards">
          {want.cards.map((k, i) => <Card key={i} k={k === '?' ? null : k} small tag={k === '?' ? '何でも1枚' : 'やめる'} label={`${k === '?' ? '何でも1枚' : KIND[k].name}をやめる`} onClick={() => setWant({ ...want, cards: want.cards.filter((_, j) => j !== i) })} />)}
          {want.cards.length < room && <button type="button" class="card small add" aria-label="ほしい札を選ぶ" onClick={() => setBook(!book)}><Icon n="plus" size={26} /><b>札</b></button>}
          {!room && <p class="dim">相手に手札はありません</p>}
        </div>
        {book && (
          <div class="pickkind">
            <button type="button" onClick={() => addWant('?')}><span class="pic back" /><small>何でも</small></button>
            {KINDS.map((k) => <button type="button" key={k} class={known.includes(k) ? 'known' : ''} onClick={() => addWant(k)} aria-label={`${KIND[k].name}${known.includes(k) ? '。持っている' : ''}`}><Pic k={k} /><small>{KIND[k].name}</small></button>)}
          </div>
        )}
        <div class="row">
          <Stock icon="water" name="ほしい水" n={want.water} max={them.water} set={(n) => setWant({ ...want, water: n })} />
          <Stock icon="food" name="ほしい食料" n={want.food} max={them.food} set={(n) => setWant({ ...want, food: n })} />
        </div>
      </div>
    </Paper>
  );
}

/** 届いた条件に答える */
export function DealReply({ g, who, terms, ver, onLeave, pitch }: { g: Game; who: number; terms: Terms; ver: number; onLeave: () => void; pitch?: boolean }) {
  const me = g.self;
  const radio = -1;
  const auto = fill(me.hand, terms.want, radio);
  const [pick, setPick] = useState<number[] | null>(auto);
  const loose = terms.want.cards.filter((k) => k === '?').length;
  const need = terms.want.cards.length;
  // 差し出された札は、相手の手札にあるものとして確かめる（人の手札は見えないので）。伏せた札には仮の番号を振る
  const offer: Terms = { ...terms, give: { ...terms.give, cards: terms.give.cards.map((c, i) => ({ ...c, id: c.id < 0 ? 1000 + i : c.id })) } };
  const why = termsProblem({ ...g.view, seats: g.view.seats.map((p, i) => (i === who ? { ...p, hand: offer.give.cards.map((c) => c.id) } : p)) }, who, g.host.me, offer);
  const short = !auto || me.water < terms.want.water || me.food < terms.want.food;
  // 「何でも1枚」に出す札は、自分で選び直せる
  const swap = (id: number): void => {
    if (!pick) return;
    const fixed = terms.want.cards.filter((k): k is Kind => k !== '?');
    const rest = pick.filter((x) => x !== id);
    if (pick.includes(id)) return;
    for (let i = 0; i < pick.length; i++) {
      const next = [...pick];
      next[i] = id;
      const kinds = next.map((x) => KIND_OF[x]!);
      const left = [...fixed];
      for (const k of kinds) { const j = left.indexOf(k); if (j >= 0) left.splice(j, 1); }
      if (!left.length && terms.want.cards[i] === '?') { setPick(next); return; }
    }
    void rest;
  };
  return (
    <Paper title={`${g.name(who)}からの話`} class="deal reply" sudden>
      <div class="offer">
        <Head who={g.host.players[who]!.who} size={56} />
        <div class="swap">
          <div><p><small>くれるもの</small></p>
          <div class="row cards">
            {terms.give.cards.map((c, i) => { const k = c.id >= 0 ? KIND_OF[c.id]! : null; return <Card key={i} k={k} small wish={k !== null && k === me.wish} tag={k ? undefined : c.as ? `自称 ${KIND[c.as].name}` : '伏せた札'} />; })}
            {terms.give.water > 0 && <span class="lot"><Icon n="water" size={30} class="water" />{terms.give.water}</span>}
            {terms.give.food > 0 && <span class="lot"><Icon n="food" size={30} class="food" />{terms.give.food}</span>}
            {!terms.give.cards.length && !terms.give.water && !terms.give.food && <p class="dim">何もくれない</p>}
          </div></div>
          <div><p><small>ほしいもの</small></p>
          <div class="row cards">
            {terms.want.cards.map((k, i) => <Card key={i} k={k === '?' ? null : k} small wish={k === me.wish} tag={k === '?' ? '何でも1枚' : undefined} />)}
            {terms.want.water > 0 && <span class="lot"><Icon n="water" size={30} class="water" />{terms.want.water}</span>}
            {terms.want.food > 0 && <span class="lot"><Icon n="food" size={30} class="food" />{terms.want.food}</span>}
            {!terms.want.cards.length && !terms.want.water && !terms.want.food && <p class="dim">何もいらない</p>}
          </div></div>
        </div>
      </div>
      {loose > 0 && need > 0 && pick && (
        <>
          <p><small>渡す札を選ぶ</small></p>
          <div class="row cards">{me.hand.map((id) => <Card key={id} k={KIND_OF[id]!} small wish={KIND_OF[id] === me.wish} on={pick.includes(id)} onClick={() => swap(id)} />)}</div>
        </>
      )}
      <div class="acts">
        <Btn tone="shu" icon="check" off={short ? '足りないものがあります' : why} onClick={() => (short || why ? g.note(short ? '求められたものを持っていません' : why!) : void g.act({ c: 'agree', who, ver, cards: pick ?? [] }))}>応じる</Btn>
        <Btn icon="deal" off={g.host.lock?.no} onClick={() => (g.host.lock ? g.note(g.host.lock.no) : g.set({ m: 'deal', who, radio: -1, how: pitch ? 'open' : 'reply', from: terms }))}>条件を変える</Btn>
        <Btn icon="close" off={g.host.lock?.no} onClick={() => (g.host.lock ? g.note(g.host.lock.no) : onLeave())}>断る</Btn>
      </div>
    </Paper>
  );
}
