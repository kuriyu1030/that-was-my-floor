// 対局の画面
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'preact/hooks';
import { snd } from '../audio/sound.ts';
import { KIND_OF, isPlant } from '../rules/cards.ts';
import type { Kind, Tool } from '../rules/cards.ts';
import { GAUGE_MAX, HAND_MAX, craneSeats, dealSeats, radioSeats, sameIsle, supply, toolAlive, turnOf, waiting } from '../rules/can.ts';
import { weary, worth } from '../rules/flow.ts';
import type { State } from '../rules/state.ts';
import { SPEED } from '../play/game.ts';
import type { Game, Leg, Mark, Pop } from '../play/game.ts';
import { whenOf } from '../play/past.ts';
import { KIND, SAY, SKY_NAME, TOOL, skyUse } from '../play/words.ts';
import type { Cast } from '../play/words.ts';
import { GY, wx, wy } from '../scene/stage.ts';
import type { Stage } from '../scene/stage.ts';
import { Net } from '../net/net.ts';
import { DealMaker, DealReply } from './deal.tsx';
import { Left, Nudge, lagging, useClock } from './online.tsx';
import { usePads } from './pads.ts';
import { Btn, Card, Die, Flag, Head, Icon, Lines, Paper, Pic, Pips, SkyPic, ToolPic } from './parts.tsx';
import { SkySheet, Today } from './sky.tsx';

export const useBump = (listen: (f: () => void) => () => void): void => {
  const [, tick] = useReducer((n: number) => n + 1, 0);
  useLayoutEffect(() => {
    const off = listen(() => tick(0));
    // 描いてから聞き始めるまでの間に進んでいることがある
    tick(0);
    return off;
  }, [listen]);
};

/** 盤の場所に貼りつく物。毎フレーム、位置を合わせる */
type Pin = { el: HTMLElement; x: number; y: number; seat?: number | undefined; scale?: boolean | undefined; /** 札の幅の半分と高さ */ half: number; tall: number; /** マスの高さ。札を上にも下にも出せるとき */ gap: number };
const pins = new Set<Pin>();
let stage: Stage | null = null;
function place(p: Pin): void {
  const s = stage;
  if (!s) return;
  const pad = s.edge();
  let [x, y] = [p.x, p.y];
  if (p.seat !== undefined) {
    const d = s.dolls[p.seat];
    if (!d) return;
    x += d.x;
    y += d.y - d.z;
  } else y += s.bob(x, y);
  const [a, up] = s.screen(x, y - p.gap * 0.5);
  let b = up;
  if (p.tall) {
    // 上に入らなければ、空いているほうへ。どちらも足りなければ、帯や手元に隠れない所までずらす
    const top = pad.t + 6;
    const end = s.h - pad.b - 6;
    const low = s.screen(x, y + p.gap * 0.62)[1];
    const lift = p.gap ? 10 : 0;
    const under = p.gap > 0 && up - lift - p.tall < top && end - low > up - top;
    if (under) b = low;
    const at = under ? low + 12 : up - lift - p.tall;
    const dy = Math.max(top, Math.min(end - p.tall, at)) - at;
    p.el.classList.toggle('under', under);
    p.el.classList.toggle('slid', Math.abs(dy) > 4);
    p.el.style.setProperty('--dy', `${dy.toFixed(1)}px`);
  }
  p.el.style.transform = `translate3d(${a.toFixed(1)}px,${b.toFixed(1)}px,0)${p.scale ? ` scale(${s.cam.z.toFixed(3)})` : ''}`;
  // 画面の端では、内側へずらす
  if (p.half) p.el.style.setProperty('--dx', `${(Math.max(pad.l + p.half + 8, Math.min(s.w - pad.r - p.half - 8, a)) - a).toFixed(1)}px`);
}
function Pinned({ x, y, seat, scale, gap = 0, class: c, children }: { x: number; y: number; seat?: number; scale?: boolean; gap?: number; class: string; children: ComponentChildren }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    const box = scale ? null : (el.firstElementChild as HTMLElement | null);
    const p: Pin = { el, x, y, seat, scale, gap, half: (box?.offsetWidth ?? 0) / 2, tall: box?.offsetHeight ?? 0 };
    pins.add(p);
    place(p);
    return () => void pins.delete(p);
  }, [x, y, seat, scale]);
  return <div class={`pin ${c}`} ref={ref}>{children}</div>;
}

const MARK_ICON: Record<Mark['kind'], string> = { go: 'foot', take: 'take', sea: 'float', aim: 'aim', wash: 'storm' };
function Marks({ g }: { g: Game }) {
  const list = g.targets();
  // すぐ下に人が立っているマスは、頭と重ならないよう印を上へ寄せる
  const heads = new Set(g.view.seats.map((p) => p.at - 256));
  return (
    <>
      {list.map((m) => {
        // 床の表面には何も描かない。3点の物が乗っていると知っているときだけ、目印に数を添える
        const k = m.kind === 'go' || m.kind === 'sea' || m.who !== undefined ? null : g.inside(m.cell);
        const prize = k === 'G' || (k && k === g.self.wish) ? <em class={`pt ${k === 'G' ? '' : 'wish'}`}>3</em> : null;
        return (
        <Pinned key={`${m.cell}${m.kind}`} x={wx(m.cell)} y={wy(m.cell)} scale class="markpin">
          <button type="button" class={`mark ${m.kind} ${m.on ? 'on' : ''} ${heads.has(m.cell) ? 'high' : ''}`} data-cell={m.cell} aria-label={`${g.what(m.cell)}、${m.name}`} aria-pressed={m.on} onClick={() => g.tap(m.cell)}>
            {m.kind === 'aim' ? prize : <span><Icon n={m.on ? 'check' : MARK_ICON[m.kind]} size={26} />{prize}</span>}
          </button>
        </Pinned>
        );
      })}
    </>
  );
}

function PopUp({ g, pop }: { g: Game; pop: Pop }) {
  const k = pop.title === g.what(pop.cell) ? g.inside(pop.cell) : null;
  return (
    <Pinned x={wx(pop.cell)} y={wy(pop.cell)} gap={GY} class="poppin">
      <div class="pop" role="dialog" aria-label={pop.title}>
        {k ? <div class="topic"><Pic k={k} /><div><b>{pop.title}</b>{pop.lines.map((l) => <p key={l}>{l}</p>)}</div></div> : <><b>{pop.title}</b>{pop.lines.map((l) => <p key={l}>{l}</p>)}</>}
        {pop.warn && <p class="warn"><Icon n="split" size={16} />{pop.warn}</p>}
        {pop.choices.length > 0 && <div class="row">{pop.choices.map((c) => <Btn key={c.label} tone={c.tone ?? 'kami'} {...(c.icon ? { icon: c.icon } : {})} onClick={c.run}>{c.label}</Btn>)}</div>}
      </div>
    </Pinned>
  );
}

// ---------------------------------------------------------------- 上の帯

/** 今日の先手の印。午前の順と、嵐に当たる順の目安になる */
const First = () => <em class="first" aria-hidden="true">先</em>;

function Days({ g, onMenu, onLog }: { g: Game; onMenu: () => void; onLog: () => void }) {
  const v = g.disp;
  const r = v.rule;
  const when = whenOf(v);
  const mark = (d: number): string | null => (d === r.days ? 'flag' : d === r.mail ? 'mail' : null);
  return (
    <header class="days">
      <button type="button" class="round" aria-label="メニュー" onClick={onMenu}><Icon n="menu" size={20} /></button>
      <button type="button" class="strip" data-pad onClick={onLog} aria-label={`${v.day}日目、${when}。これまでの出来事を見る`}>
        <b>{v.day}<small>日目</small></b>
        <span class="when">{when}</span>
        <span class={`track ${r.days > 7 ? 'many' : ''}`} aria-hidden="true">
          {Array.from({ length: r.days }, (_, i) => i + 1).map((d) => (
            <i key={d} class={`${d < v.day ? 'past' : d === v.day ? 'now' : ''} ${mark(d) ? 'key' : ''}`}>{mark(d) ? <Icon n={mark(d)!} size={13} /> : d}</i>
          ))}
        </span>
        <Icon n="past" size={15} class="more" />
      </button>
      <button type="button" class="round" aria-label="盤全体を見る" onClick={() => g.stage.whole()}><Icon n="whole" size={20} /></button>
    </header>
  );
}

function Mate({ g, i, onClick }: { g: Game; i: number; onClick: () => void }) {
  const p = g.disp.seats[i]!;
  const who = g.host.players[i]!;
  const t = g.disp.phase;
  const now = t.t === 'turn' && t.seat === i;
  const face = p.tired >= 2 ? 3 : 0;
  return (
    <button type="button" class={`mate s${i} ${now ? 'now' : ''} ${who.on ? '' : 'away'}`} onClick={onClick}
      aria-label={`${g.name(i)}。水${p.water}、食料${p.food}、手札${p.hand.length}枚${p.tired ? `、疲れ${p.tired}` : ''}${g.disp.first === i ? '、今日の先手' : ''}${now ? '。いまの番' : ''}${who.on ? '' : '。席を外しています'}`}>
      <span class="face"><Head who={who.who} face={face} /><Flag i={i} />{g.disp.first === i && <First />}</span>
      <span class="info">
        <b>{who.name}</b>
        <span class="nums">
          <i class={p.water ? '' : 'zero'}><Icon n="water" size={13} class="water" />{p.water}</i>
          <i class={p.food ? '' : 'zero'}><Icon n="food" size={13} class="food" />{p.food}</i>
          <i><Icon n="card" size={13} />{p.hand.length}</i>
          {p.tired > 0 && <i class="bad"><Icon n="tired" size={13} />{p.tired}</i>}
        </span>
      </span>
      <span class="badges">
        {p.snare >= 0 && <Icon n="net" size={15} />}
        {p.mail >= 0 && <Icon n="mail" size={15} />}
        {p.booked === 'yes' && <Icon n="check" size={15} />}
      </span>
    </button>
  );
}

// ---------------------------------------------------------------- 手元

/** いま何をすればよいかの1行 */
function hint(g: Game): string {
  const v = g.view;
  const me = g.host.me;
  if (!v) return '';
  const p = v.phase;
  if (p.t === 'over') return '';
  if (me < 0) return p.t === 'turn' ? `${g.name(p.seat)}の番。` : '見物しています。';
  const wait = (list: number[]): string => {
    const o = list.filter((i) => i !== me).map((i) => g.name(i));
    return o.length ? `${o.join('、')}を待っています。` : '';
  };
  if (p.t === 'tools') return p.need.includes(me) ? '持ち出す道具を1つ。ほかの人には見えません。' : wait(p.need);
  if (p.t === 'dawn') {
    if (!p.need.includes(me)) return wait(p.need);
    return p.ask === 'trader' ? '漂流商人が来ました。渡す札を1枚選んでください。' : p.ask === 'peek' ? '海が透き通っています。のぞく箱を1つ押してください。' : `箱が流れ着きます。${p.left > 1 ? `あと${p.left}つ。` : ''}`;
  }
  if (p.t === 'trim') return p.need.includes(me) ? `手札は${HAND_MAX}枚まで。${v.seats[me]!.hand.length - HAND_MAX}枚捨ててください。` : wait(p.need);
  if (p.t === 'dusk') {
    if (!p.need.includes(me)) return wait(p.need);
    return p.step === 'work' ? '使う施設を1つ押してください。' : '水と食料を1つずつ使えば、疲れが1つとれます。';
  }
  if (p.t === 'night') return p.need[0] === me ? 'あなたの島が、嵐にのまれます。' : wait(p.need.slice(0, 1));
  if (g.disp.phase.t !== 'turn') return '';
  const t = p;
  if (t.sub) {
    const u = t.sub;
    if (g.asked() && (u.t === 'deal' || u.t === 'craneAsk')) return '返事をどうぞ。';
    if (u.t === 'deal') return t.seat === me || u.who === me ? `${g.name(t.seat === me ? u.who : t.seat)}の返事を待っています。` : `${g.name(t.seat)}と${g.name(u.who)}が話しています。`;
    if (u.t === 'craneAsk') return `${g.name(u.who)}の返事を待っています。`;
    if (u.t === 'mail') return t.seat === me ? '迎えの前に、船へ札を1枚預けられます。点は倍です。' : `${g.name(t.seat)}が荷を預けています。`;
    const who = u.t === 'crane' && !u.mine ? u.who : t.seat;
    return who === me ? '荷を1つ選んでください。' : `${g.name(who)}が荷を選んでいます。`;
  }
  return t.seat === me ? lead(g, g.leg()) : `${g.name(t.seat)}の番。${g.host.players[t.seat]?.on ? '' : '席を外しています。'}`;
}
/** 自分の番の、段階ごとの案内 */
function lead(g: Game, leg: Leg): string {
  const v = g.view;
  const t = v.phase;
  const m = g.mode;
  if (t.t !== 'turn') return '';
  const max = Math.min(2, supply(v));
  if (m.m === 'take') return '取る箱を押してください。';
  if (m.m === 'gather') return `${m.what === 'water' ? '水をくむ' : '魚をとる'}と、この番の行動は終わりです。`;
  if (m.m === 'float' || (m.m === 'aim' && m.how === 'scrap')) return m.cells.length ? 'よければ、下の赤いボタンを。' : `浮かべる場所を${max > 1 ? `、${max}つまで` : '1つ'}押してください。`;
  if (m.m === 'harpoon') return '銛を撃つ床を押してください。';
  if (m.m === 'aim') return m.how === 'use' ? AIM[KIND_OF[m.id]!] ?? '使う先を押してください。' : '置く場所を押してください。';
  // 帰れるか、船便に間に合うかは、どの段階でも先に知らせる
  if (v.day === v.rule.days && t.half === 1) return !g.home() ? 'SOSとつながっていません。このままでは帰れません。' : g.worn() ? 'つながっていますが、夕食で疲れが2つになり、船に乗れません。' : 'SOSとつながっています。このまま終えれば帰れます。';
  if (v.day === v.rule.mail && t.half === 1 && leg > 1) return g.home() ? '番の終わりに、船へ札を1枚預けられます。' : 'SOSとつなげば、船へ札を1枚預けられます。';
  if (leg === 1) return '2マスまで歩けます。';
  if (leg === 2) return t.net ? '網がからまって、歩けません。' : '行動を1つ、選んでください。';
  if (leg === 3) return g.why('tool') ? '札を押すと、1枚だけ使えます。' : '札か道具を、1つだけ使えます。';
  const none = t.step > 2 ? '' : v.seats[g.host.me]!.hand.length ? '使える札はありません。' : '';
  return `${none}${g.why('deal') ? 'この番は、ここまで。' : none ? '取引はできます。' : 'あとは、取引だけできます。'}`;
}
/** 札を使う先を選ぶときの案内 */
const AIM: Partial<Record<Kind, string>> = { X: '小型砲で壊す床を押してください。', A: '網を投げる相手を押してください。', B: '渡し舟で渡る先を押してください。', H: '引き寄せる箱を押してください。' };

/** 番の段階。見出しの下に、いまの段階ですることを書く */
const LEGS = ['歩く', '行動', '手札', '終える'];
function Road({ g, leg, line }: { g: Game; leg: Leg; line: string }) {
  const p = g.view.phase;
  const net = p.t === 'turn' && p.net;
  return (
    <div class={`road ${line ? '' : 'bare'}`}>
      <ol aria-label="番の進み具合">
        {LEGS.map((n, i) => {
          const at = i + 1;
          if ((at === 1 || at === 2) && g.canBack(at)) return <li key={n} class="back"><button type="button" onClick={() => { snd('tap'); g.back(at); }}><Icon n="back" size={16} />{at === 1 && p.t === 'turn' && p.step ? '歩き直す' : n}</button></li>;
          return <li key={n} class={at === leg ? 'now' : at < leg && (!g.host.lock || (p.t === 'turn' && p.step >= at)) ? 'done' : ''} aria-current={at === leg ? 'step' : undefined} aria-label={at < leg ? `${n}、済み` : n}><i>{at}</i>{at === 1 && net ? <s>{n}</s> : n}</li>;
        })}
      </ol>
      {line && <p role="status" aria-live="polite"><span key={line}>{line}</span></p>}
    </div>
  );
}

/** 出た直後は押せないボタンの列。続けて2度押した指が、次の段階まで飛ばさないように */
let byKey = false;
function Fresh({ children }: { children: ComponentChildren }) {
  const ref = useRef<HTMLDivElement>(null);
  const born = useRef(performance.now());
  // キーで進めている人には、次のボタンに合わせておく
  useLayoutEffect(() => { if (byKey) ref.current?.querySelector('button')?.focus({ preventScroll: true }); }, []);
  return <div class="acts fresh" ref={ref} onClickCapture={(e) => { byKey = e.detail === 0; if (performance.now() - born.current < 360 / SPEED) e.stopPropagation(); }}>{children}</div>;
}

/** 自分の番に押せる物。段階ごとに、いま選べる物だけを出す */
function Choices({ g, leg, ask }: { g: Game; leg: Leg; ask: (what: 'tool') => void }) {
  const v = g.view;
  const me = g.host.me;
  const m = g.mode;
  const L = g.host.lock;
  const say = (w: string | null, f: () => void) => (): void => (w ? g.note(w) : f());
  const end = (): void => void g.act({ c: 'end' });
  if (m.m === 'float' || (m.m === 'aim' && m.how === 'scrap')) {
    const n = m.cells.length;
    const go = (): void => { if (n) void g.act(m.m === 'float' ? { c: 'float', at: m.cells } : { c: 'scrap', card: m.id, at: m.cells }); };
    return <><Btn tone="shu" class="wide" icon="float" off={!n} onClick={go}>{n ? `箱を${n}つ浮かべる` : '場所を選ぶ'}</Btn><Btn icon="back" onClick={() => g.cancel()}>やめる</Btn></>;
  }
  if (m.m === 'gather') {
    const n = gain(v, me, m.what);
    return <><Btn tone="shu" class="wide" icon={m.what} onClick={() => void g.act({ c: 'gather', what: m.what })}>{m.what === 'water' ? `水を${n}つくむ` : `魚を${n}つとる`}</Btn><Btn icon="back" onClick={() => g.cancel()}>やめる</Btn></>;
  }
  if (m.m !== 'idle' && m.m !== 'card' && m.m !== 'tool' && m.m !== 'deal') return <Btn class="wide" icon="back" onClick={() => g.cancel()}>やめる</Btn>;
  if (L) {
    return (
      <>
        {L.acts.has('float') && <Btn tone="yama" icon="float" class="wide" onClick={() => g.set({ m: 'float', cells: [] })}>浮かべる</Btn>}
        {L.acts.has('end') && <Btn tone="ai" icon="end" class="wide" onClick={end}>{leg === 3 ? '使わずに終える' : '番を終える'}</Btn>}
      </>
    );
  }
  if (leg === 1) return <><p class="ask"><i class="go"><Icon n="foot" size={17} /></i>行き先を押す</p><Btn icon="next" class="pass" onClick={() => g.pass()}>{v.phase.t === 'turn' && v.phase.step ? 'ここでいい' : '歩かない'}</Btn></>;
  if (leg === 2) {
    const [take, float, gather] = [g.why('take'), g.why('float'), g.why('gather')];
    const water = gather ?? (gain(v, me, 'water') ? null : '水はもういっぱいです');
    const food = gather ?? (gain(v, me, 'food') ? null : '食料はもういっぱいです');
    return (
      <>
        <Btn tone="yama" icon="take" class="big" off={take} onClick={say(take, () => g.set({ m: 'take' }))}>取る</Btn>
        <Btn tone="yama" icon="float" class="big" off={float} onClick={say(float, () => g.set({ m: 'float', cells: [] }))}>浮かべる</Btn>
        <Btn tone="yama" icon="water" class="big" off={water} onClick={say(water, () => g.set({ m: 'gather', what: 'water' }))}>水をくむ</Btn>
        <Btn tone="yama" icon="food" class="big" off={food} onClick={say(food, () => g.set({ m: 'gather', what: 'food' }))}>魚をとる</Btn>
        <Btn icon="next" class="big sub" label="行動しない" onClick={() => g.pass()}><u>行動</u>しない</Btn>
      </>
    );
  }
  if (leg === 3) return <>{!g.why('tool') && <Btn tone="yama" icon="tool" onClick={() => ask('tool')}>道具</Btn>}<Btn tone="ai" icon="end" class="wide" onClick={end}>使わずに終える</Btn></>;
  return <Btn tone="ai" icon="end" class="wide" onClick={end}>番を終える</Btn>;
}
/** 水か食料が、行動1回でいくつ増えるか */
const gain = (v: State, i: number, what: 'water' | 'food'): number => Math.min(GAUGE_MAX - v.seats[i]![what], v.rule.gather);

/** だれのことか。3人からは2段に積む */
const Heads = ({ g, seats, size, flag }: { g: Game; seats: number[]; size: number; flag?: boolean }) => (
  <span class={`who n${Math.min(4, seats.length)}`}>{seats.slice(0, 4).map((i) => <span key={i}><Head who={g.host.players[i]!.who} size={size} />{flag && <Flag i={i} />}</span>)}</span>
);

/** 実況の札。だれが何をしたかを、顔と札の絵つきで伝える。押すと、待たずに次へ */
function CastBar({ g, c, wide }: { g: Game; c: Cast & { key: number }; wide?: boolean }) {
  return (
    <div class={`cast ${wide ? 'wide' : ''} ${c.text.length > 24 ? 'long' : ''}`}>
      <div class="in" key={c.key}>
        {c.seats.length > 0 && <Heads g={g} seats={c.seats} size={42} flag />}
        <p role="status" aria-live="polite"><Lines text={c.text} /></p>
        {c.kind && <Pic k={c.kind} />}
      </div>
      <button type="button" class="skip" aria-label="待たずに次へ" onClick={() => g.hurry()}>{g.busy && <Icon n="skip" size={20} />}</button>
    </div>
  );
}

function Tray({ g, ask }: { g: Game; ask: (what: 'deal' | 'say' | 'tool' | 'wish' | 'log') => void }) {
  useClock(g.host instanceof Net ? 1000 : 0);
  const me = g.host.me;
  const v = g.view;
  const d = g.disp.seats[me];
  if (!d || !v) return <section class="tray thin" data-pad>{v && !g.scene && !g.finale && <CastBar g={g} c={g.cast ?? { seats: v.phase.t === 'over' ? [] : waiting(v), text: hint(g), key: 0 }} />}<p class="hint gone" aria-hidden="true">{hint(g)}</p></section>;
  const p = v.phase;
  const t = g.mine();
  const m = g.mode;
  const mine = v.seats[me]!;
  const [drop, setDrop] = useState<number[]>([]);
  const trimming = p.t === 'trim' && p.need.includes(me) && !g.busy;
  const over = trimming ? mine.hand.length - HAND_MAX : 0;
  const trading = p.t === 'dawn' && p.ask === 'trader' && p.need.includes(me) && !g.busy;
  const mailing = p.t === 'turn' && p.seat === me && p.sub?.t === 'mail' && !g.busy;
  const healing = p.t === 'dusk' && p.step === 'heal' && p.need.includes(me) && !g.busy;
  const working = p.t === 'dusk' && p.step === 'work' && p.need.includes(me) && !g.busy;
  // 用事が変わったら、選びかけの札は忘れる
  useEffect(() => setDrop([]), [trimming, trading, mailing]);
  const hot = g.yuka && g.yuka.until > Date.now();
  const net = g.host instanceof Net ? g.host : null;
  const covered = !!net?.room?.seats[me]?.sub;
  const L = g.host.lock;
  const now = g.disp.phase;
  // 自分の番。手を見せている間も、段階の帯とボタンは動かさない
  const own = p.t === 'turn' && p.seat === me && !p.sub && now.t === 'turn' && now.seat === me && !covered;
  const leg = own ? g.leg() : 0;
  const kept = useRef<ComponentChildren>(null);

  const onCard = (id: number): void => {
    if (trimming) { setDrop(drop.includes(id) ? drop.filter((x) => x !== id) : [...drop, id].slice(-over)); return; }
    if (trading) { setDrop(drop[0] === id ? [] : [id]); return; }
    if (mailing) { setDrop(drop[0] === id ? [] : [id]); return; }
    g.set(m.m === 'card' && m.id === id ? { m: 'idle' } : { m: 'card', id });
  };

  let acts: ComponentChildren;
  if (covered) acts = <Btn tone="shu" class="wide" onClick={() => net!.up({ t: 'back' })}>自分で進める</Btn>;
  else if (trimming) acts = <Btn tone="shu" class="wide" off={drop.length !== over} onClick={() => drop.length === over && void g.act({ c: 'trim', cards: drop })}>{drop.length === over ? `${drop.map((x) => KIND[KIND_OF[x]!].name).join('、')}を捨てる` : `あと${over - drop.length}枚選ぶ`}</Btn>;
  else if (trading) acts = <><Btn tone="shu" class="wide" off={!drop.length} onClick={() => drop.length && void g.act({ c: 'trader', card: drop[0]! })}>{drop.length ? `${KIND[KIND_OF[drop[0]!]!].name}を替えてもらう` : '札を選ぶ'}</Btn><Btn onClick={() => void g.act({ c: 'trader', card: null })}>替えない</Btn></>;
  else if (mailing) acts = <><Btn tone="shu" class="wide" icon="mail" off={!drop.length} onClick={() => drop.length && void g.act({ c: 'mail', card: drop[0]! })}>{drop.length ? `${KIND[KIND_OF[drop[0]!]!].name}を預ける` : '札を選ぶ'}</Btn><Btn onClick={() => void g.act({ c: 'mail', card: null })}>預けない</Btn></>;
  else if (healing) acts = <><Btn tone="shu" class="wide" onClick={() => void g.act({ c: 'heal', yes: true })}>疲れをとる</Btn><Btn onClick={() => void g.act({ c: 'heal', yes: false })}>水と食料を残す</Btn></>;
  else if (working) acts = <Btn class="wide" onClick={() => void g.act({ c: 'work', at: null })}>今日は使わない</Btn>;
  else if (p.t === 'dawn' && p.ask === 'peek' && p.need.includes(me) && !g.busy) acts = <Btn class="wide" onClick={() => void g.act({ c: 'peek', at: null })}>のぞかない</Btn>;
  else if (own && leg) {
    const what = m.m === 'aim' ? m.how : m.m === 'card' || m.m === 'deal' ? 'idle' : m.m;
    if (t || !kept.current) kept.current = <Fresh key={`${leg}${what}`}><Choices g={g} leg={leg} ask={ask} /></Fresh>;
  } else if (g.asked() && p.t === 'dawn' && p.ask === 'drift') acts = <p class="ask">白い枠を1つ、押してください</p>;
  else if (g.asked() && p.t === 'night') acts = <p class="ask">流す床を1枚、押してください</p>;
  else if (p.t !== 'over' && !L && !g.asked()) {
    const to = g.pitchTo();
    const late = net ? lagging(g, net) : null;
    acts = (
      <>
        {to !== null && <Btn icon="deal" label={`${g.name(to)}に話を持ちかける`} onClick={() => g.set({ m: 'deal', who: to, radio: -1, how: 'pitch' })}>話を持ちかける</Btn>}
        {late && <Nudge net={net!} late={late} />}
        {late?.how !== 'cover' && <Btn icon="bubble" class="mid" onClick={() => ask('say')}>ひとこと</Btn>}
      </>
    );
  }
  if (!own) kept.current = null;
  // 取引は、どの段階でもできる。同じ島にだれかいるときだけ出す
  const deal = own && !L && v.seats.some((_, i) => i !== me && sameIsle(v, me, i)) ? g.why('deal') : undefined;
  // 動いている間は、何が起きたかを文でも伝える
  const lost = net?.link === 'lost' ? '通信が切れました。つなぎ直しています。' : covered && !g.busy ? 'CPUが代わりに進めています。' : '';
  const line = lost || (g.busy && g.last) || (mailing && drop.length && !worth(v.rule, KIND_OF[drop[0]!]!, mine.wish) ? `${KIND[KIND_OF[drop[0]!]!].name}は0点。倍にしても0点です。` : hint(g));
  const cue = L || covered ? '' : now.t === 'turn' && now.seat === me ? 'あなたの番' : g.asked() && p.t !== 'turn' ? 'あなたが選ぶ' : '';
  // ほかの人の番や、夜と朝の出来事は、手元のふちに掛けた札で伝える
  const cast = L || cue || g.scene || g.finale ? null : lost ? { seats: [], text: lost, key: -1 } : g.cast ?? (line ? { seats: p.t === 'over' ? [] : waiting(v).filter((i) => i !== me), text: line, key: 0 } : null);
  const kit = !L && mine.tool && !mine.toolUsed && live(v) ? mine.tool : null;
  return (
    <section class={`tray ${leg || g.asked() ? 'mine' : ''}`} data-pad>
      {cast && <CastBar g={g} c={cast} />}
      {cue && <p class={`cue ${g.pop ? 'back' : ''}`} key={cue}>{cue}{net && net.until > 0 && <Left net={net} mine />}</p>}
      {hot && t && <button type="button" class="yuka side" onClick={() => g.sayYuka()}>それ、床なんだけど。</button>}
      {leg ? <Road g={g} leg={leg} line={L ? '' : line} /> : !L && <p class={`hint ${cast || g.scene ? 'gone' : ''}`} aria-live={cast ? 'off' : 'polite'} aria-hidden={!!cast || g.scene}>{line}</p>}
      <div class="self">
        <button type="button" class="meface" aria-label="ひとこと言う" disabled={!!L} onClick={() => ask('say')}><Head who={g.host.players[me]!.who} face={d.tired >= 2 ? 3 : 0} size={40} /><Flag i={me} />{!L && g.disp.first === me && <First />}{!L && <Icon n="bubble" size={15} class="tip" />}</button>
        <Pips n={d.water} icon="water" name="水" more={m.m === 'gather' && m.what === 'water' ? gain(v, me, 'water') : 0} />
        <Pips n={d.food} icon="food" name="食料" more={m.m === 'gather' && m.what === 'food' ? gain(v, me, 'food') : 0} />
        {!L && g.disp.first === me && <span class="sr">今日の先手</span>}
        {d.tired > 0 && <span class="tired" aria-label={`疲れ${d.tired}`}><Icon n="tired" size={18} />{d.tired}</span>}
        {net && net.until > 0 && !cue && <Left net={net} mine={false} />}
        {!L && <button type="button" class="pastbtn" aria-label="これまでの出来事" onClick={() => ask('log')}><Icon n="past" size={17} /><span>これまで</span></button>}
        {deal !== undefined && <Btn small icon="deal" class="trade" tone={leg === 4 && !deal ? 'yama' : 'kami'} off={deal} onClick={() => (deal ? t && g.note(deal) : ask('deal'))}>取引</Btn>}
      </div>
      {leg ? <div class={`legs ${t ? '' : 'wait'}`}>{kept.current}</div> : <div class="acts">{hot && !t ? <button type="button" class="yuka" onClick={() => g.sayYuka()}>それ、床なんだけど。</button> : acts}</div>}
      <div class={`hand ${leg === 3 && t ? 'open' : ''}`}>
        {mine.wish && <button type="button" class="wish" aria-label={`頼まれ物は${KIND[mine.wish].name}。自分だけ3点`} onClick={() => ask('wish')}><small>頼まれ物</small><Pic k={mine.wish} /></button>}
        {kit && <button type="button" class={`kit ${leg === 3 && !g.why('tool') ? 'on' : ''}`} aria-label={`持ち出した道具は${TOOL[kit].name}`} onClick={() => ask('tool')}><small>道具</small><ToolPic t={kit} /></button>}
        <div class="fan" style={{ '--n': mine.hand.length }}>
          {mine.hand.map((id) => {
            const k = KIND_OF[id]!;
            const on = (m.m === 'card' || m.m === 'aim') && m.id === id;
            return <span key={id} class="slot"><Card k={k} wish={k === mine.wish} open={mine.shown.includes(id)} on={on || drop.includes(id)} dull={leg === 3 && !!t && !g.can(id)} onClick={() => onCard(id)} /></span>;
          })}
          {!mine.hand.length && <p class="dim">手札なし</p>}
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- 手前に出る紙

/** 手札と道具を使うのは、行動のあと。まだなら、いつ使えるのかを伝える */
const later = (g: Game): string | null => {
  const t = g.mine();
  if (!t) return '使うのは、自分の番の、行動のあとです。';
  return g.leg() < 3 ? '使うのは、行動のあとです。' : t.step > 2 ? 'この番の手札か道具は、もう使いました。' : null;
};

function CardSheet({ g, id }: { g: Game; id: number }) {
  const k = KIND_OF[id]!;
  const wait = later(g);
  const [use, lay, scrap] = [g.useWhy(id), g.layWhy(id), g.scrapWhy()];
  const say = (w: string | null, f: () => void) => (): void => (w ? g.note(w) : f());
  const wish = k === g.self.wish;
  const plant = isPlant(k);
  // 押せないボタンがあれば、そのわけも書いておく
  const why = g.host.lock ? null : (KIND[k].do && use) || (g.layable(id) && lay) || scrap;
  return (
    <Paper class="cardsheet" onClose={() => g.cancel()}>
      <div class="big"><Pic k={k} /></div>
      <div class="desc">
        <h2>{KIND[k].name}</h2>
        {wish && <p class="wishnote"><Icon n="wish" size={18} />頼まれ物。持って帰れば3点。</p>}
        <p>{KIND[k].use}</p>
        {wait ? <p class="wait">{wait}</p> : (
          <>
            <div class="acts col">
              {KIND[k].do && <Btn tone="shu" off={use} onClick={say(use, () => {
                if (k === 'W' || k === 'F') void g.act({ c: 'use', card: id });
                else if (k === 'L') g.set({ m: 'deal', who: radioSeats(g.view, g.host.me).find((i) => !weary(g.mine()!, i))!, radio: id, how: 'open' });
                else g.set({ m: 'aim', id, how: 'use', cells: [] });
              })}>{KIND[k].do}</Btn>}
              {g.layable(id) && <Btn icon="float" tone={plant ? 'shu' : 'kami'} off={lay} onClick={say(lay, () => g.set({ m: 'aim', id, how: 'lay', cells: [] }))}>床として置く</Btn>}
              <Btn icon="scrap" off={scrap} onClick={say(scrap, () => g.set({ m: 'aim', id, how: 'scrap', cells: [] }))}>箱2つにばらす</Btn>
            </div>
            {why && <p class="dim">{why}</p>}
          </>
        )}
      </div>
    </Paper>
  );
}

function ToolPick({ g }: { g: Game }) {
  const [on, setOn] = useState<Tool | null>(null);
  const v = g.view;
  const until = v.day <= v.rule.mail ? v.rule.mail : v.rule.days;
  return (
    <Paper title="持ち出す道具を1つ" wide class="toolpick" foot={<Btn tone="shu" off={!on} onClick={() => on && void g.act({ c: 'tool', tool: on })}>{on ? `${TOOL[on].name}にする` : '選んでください'}</Btn>}>
      <p>{until}日目の午前までに、1回だけ使えます。何を選んだかは、使うまで秘密です。</p>
      <div class="three">
        {(['crane', 'dive', 'harpoon'] as const).map((t) => (
          <button type="button" key={t} class={`toolcard ${on === t ? 'on' : ''}`} aria-pressed={on === t} onClick={() => setOn(t)}>
            <ToolPic t={t} />
            <span><b>{TOOL[t].name}</b><small>{TOOL[t].use}</small><em>{TOOL[t].when}</em></span>
          </button>
        ))}
      </div>
    </Paper>
  );
}

function ToolSheet({ g, close }: { g: Game; close: () => void }) {
  const t = g.self.tool;
  const why = g.why('tool');
  const wait = later(g);
  const turn = g.mine();
  if (!t) return <Paper title="道具" onClose={close}><p>いまは持っていません。</p></Paper>;
  const go = (): void => {
    if (why) { g.note(why); return; }
    if (t === 'dive') { close(); void g.act({ c: 'dive' }); }
    else if (t === 'harpoon') { close(); g.set({ m: 'harpoon' }); }
  };
  const mates = t === 'crane' && turn && !why ? craneSeats(g.view, g.host.me).filter((i) => !weary(turn, i)) : [];
  const until = g.view.day <= g.view.rule.mail ? g.view.rule.mail : g.view.rule.days;
  return (
    <Paper class="cardsheet" onClose={close}>
      <div class="big"><ToolPic t={t} /></div>
      <div class="desc">
        <h2>{TOOL[t].name}</h2>
        <p>{TOOL[t].use}</p>
        <p class="dim">{g.self.toolUsed ? 'もう使いました。' : `${TOOL[t].when}。${until}日目の午前まで。`}</p>
        {wait ? <p class="wait">{wait}</p> : (
          <>
            <div class="acts col">
              {mates.length ? mates.map((i) => <Btn key={i} tone="shu" onClick={() => { close(); void g.act({ c: 'crane', who: i }); }}>{g.name(i)}を誘う</Btn>) : <Btn tone="shu" off={why} onClick={go}>{t === 'dive' ? '潜る' : t === 'harpoon' ? '構える' : '誘う'}</Btn>}
            </div>
            {why && !g.self.toolUsed && <p class="dim">{why}</p>}
          </>
        )}
      </div>
    </Paper>
  );
}

function Prompts({ g }: { g: Game }) {
  const v = g.view;
  const me = g.host.me;
  const [skip, setSkip] = useState('');
  if (!v || me < 0) return null;
  // 条件を組んでいる間に、ほかの人の知らせが届いても、紙はそのまま
  if (g.mode.m === 'deal') return <DealMaker key={`${g.mode.who}${g.mode.how}`} g={g} />;
  if (g.busy) return null;
  const p = v.phase;
  if (p.t === 'tools' && p.need.includes(me)) return <ToolPick g={g} />;
  if (g.mode.m === 'card') return <CardSheet g={g} id={g.mode.id} />;
  if (p.t !== 'turn') return null;
  const u = p.sub;
  if (u?.t === 'deal') {
    const other = p.seat === me ? u.who : u.who === me ? p.seat : -1;
    const from = u.by === 0 ? p.seat : u.who;
    if (other >= 0 && from !== me) return <DealReply key={u.ver} g={g} who={other} terms={u.terms} ver={u.ver} onLeave={() => void g.act({ c: 'leave' })} />;
  }
  if (u?.t === 'craneAsk' && u.who === me) {
    return (
      <Paper title={`${g.name(p.seat)}からの誘い`} class="reply" sudden>
        <div class="offer"><Head who={g.host.players[p.seat]!.who} size={64} /><p>二人用クレーンで荷を3つ揚げます。{g.name(p.seat)}が先に1つ、あなたが次に1つ取ります。</p></div>
        <div class="acts"><Btn tone="shu" icon="check" onClick={() => void g.act({ c: 'reply', ok: true })}>手伝う</Btn><Btn icon="close" onClick={() => void g.act({ c: 'reply', ok: false })}>断る</Btn></div>
      </Paper>
    );
  }
  const pick = u?.t === 'crane' && (u.mine ? p.seat : u.who) === me ? u.cards : u?.t === 'dive' && p.seat === me ? u.cards : null;
  if (pick) {
    return (
      <Paper title={u!.t === 'dive' ? '海の底で見つけた荷' : 'クレーンで揚げた荷'} class="reply" sudden>
        <p>1つ取ります。</p>
        <div class="row cards mid">{pick.map((id) => <Card key={id} k={KIND_OF[id]!} wish={KIND_OF[id] === g.self.wish} onClick={() => void g.act({ c: 'pick', card: id })} />)}</div>
        <div class="dim list">{[...new Set(pick.map((id) => KIND_OF[id]!))].map((k) => <p key={k}><b>{KIND[k].name}</b>{g.gist(k)}</p>)}</div>
      </Paper>
    );
  }
  // 持ちかけられた話
  if (p.seat === me && !u) {
    const x = p.pitches.find((q) => `${q.who}-${q.ver}` !== skip && !p.dealt.includes(q.who));
    if (x && g.mode.m === 'idle') return <DealReply key={`p${x.who}${x.ver}`} g={g} who={x.who} terms={x.terms} ver={x.ver} pitch onLeave={() => setSkip(`${x.who}-${x.ver}`)} />;
  }
  return null;
}

/** 持ち出した道具が、まだ使える時期か */
const live = (v: State): boolean => v.phase.t !== 'tools' && v.phase.t !== 'over' && toolAlive(v, v.phase.t === 'dawn' ? 0 : turnOf(v)?.half ?? 1);

function Person({ g, i, close }: { g: Game; i: number; close: () => void }) {
  const p = g.view.seats[i]!;
  const who = g.host.players[i]!;
  const known = p.hand.filter((id) => id >= 0);
  const t = g.mine();
  const can = t && !t.sub && dealSeats(g.view, g.host.me).includes(i) && !weary(t, i);
  const pitch = g.pitchTo() === i;
  return (
    <Paper onClose={close} class="person">
      <div class="offer">
        <Head who={who.who} size={84} />
        <div>
          <h2><Flag i={i} />{who.name}</h2>
          <p>水{p.water}　食料{p.food}　疲れ{p.tired}</p>
          <p class="dim">{p.toolUsed ? `${p.tool ? TOOL[p.tool].name : '道具'}は使った` : !live(g.view) ? '' : p.tool ? `${TOOL[p.tool].name}を持っている` : '道具を1つ持っている'}</p>
          {p.mail >= 0 && <p class="dim">船に札を1枚預けた</p>}
        </div>
      </div>
      <p><small>手札{p.hand.length}枚{i !== g.host.me && known.length ? '。見えているのはこれだけ' : ''}</small></p>
      <div class="row cards">
        {known.map((id) => <Card key={id} k={KIND_OF[id]!} small />)}
        {i !== g.host.me && Array.from({ length: p.hand.length - known.length }, (_, n) => <Card key={n} k={null} small />)}
      </div>
      {(can || pitch) && <div class="acts"><Btn tone="shu" icon="deal" onClick={() => { close(); g.set({ m: 'deal', who: i, radio: -1, how: can ? 'open' : 'pitch' }); }}>{can ? '取引する' : '話を持ちかける'}</Btn></div>}
    </Paper>
  );
}

function Banner({ g }: { g: Game }) {
  const b = g.ban;
  const [face, setFace] = useState(1);
  const [still, setStill] = useState(false);
  useLayoutEffect(() => {
    setStill(b?.t === 'die' && !b.n);
    if (b?.t !== 'die' || !b.n) return;
    let n = 0;
    const id = setInterval(() => {
      n++;
      setFace(n > 9 ? b.n : 1 + Math.floor(Math.random() * 6));
      if (n > 9) { clearInterval(id); setStill(true); }
    }, 85);
    return () => clearInterval(id);
  }, [b]);
  // しまうときも、ぱっと消さずに下げる
  const [last, setLast] = useState(b);
  useEffect(() => {
    if (b) { setLast(b); return undefined; }
    const id = setTimeout(() => setLast(null), 240);
    return () => clearTimeout(id);
  }, [b]);
  const x = b ?? last;
  return x && <Board g={g} b={x} face={face} still={still} bye={!b} />;
}
function Board({ g, b, face, still, bye }: { g: Game; b: NonNullable<Game['ban']>; face: number; still: boolean; bye: boolean }) {
  const out = bye ? 'bye' : '';
  if (b.t === 'day') {
    const r = g.disp.rule;
    const sub = b.day === r.days ? '帰る日。海が荒れて、箱は浮かべられない。橋は、手札をばらして架ける。' : b.day === r.mail ? '午後、船が荷を1つ預かってくれる。' : b.day === r.days - 1 ? '今夜は大嵐になる。' : '';
    return <div class={`ban day ${out}`} role="status"><b>{b.day}</b><span>日目</span>{sub && <p>{sub}</p>}</div>;
  }
  if (b.t === 'sky') return <div class={`ban sky ${out}`} role="status"><SkyPic w={b.sky} /><div><span class="who">{b.seats.map((i) => <Head key={i} who={g.host.players[i]!.who} size={30} />)}</span><b>{SKY_NAME[b.sky].name}</b><p>{skyUse(b)}</p></div></div>;
  if (b.t === 'dusk') return <div class={`ban plain ${out}`} role="status"><b>夕方</b><p>水と食料を1つずつ使う。</p></div>;
  return <div class={`ban storm ${out}`} role="status">{b.n > 0 && <Die n={face} />}<div class={still ? '' : 'roll'}><b>{b.n ? '嵐' : '大嵐'}</b><p class="who">{b.seats.map((i) => <Head key={i} who={g.host.players[i]!.who} face={2} size={36} />)}</p><p>{!b.n ? '全員の島から、床が1枚ずつ流される。' : b.seats.length > 1 ? `この${b.seats.length}人の島から、床が1枚ずつ流される。` : 'この人の島から、床が1枚流される。'}</p></div></div>;
}

/** 練習の案内。紙が出ている間も読めるように、いちばん手前に置く */
function Teach({ g, onQuit }: { g: Game; onQuit: () => void }) {
  const L = g.host.lock!;
  if (g.over && !L.acts.size) return null;
  return (
    <>
      <header class="teach" data-pad>
        <p class="at" aria-hidden="true">{L.n}<small>/{L.of}</small></p>
        <div aria-live="polite">
          <h2>{L.head}</h2>
          <p>{L.text}</p>
        </div>
        <button type="button" class="quit" onClick={onQuit}>やめる</button>
      </header>
      {L.cut && <div class="cut"><p>{L.cut}</p></div>}
    </>
  );
}

/** これまでの出来事。いつ、だれが、何をしたか。いちばん下が、いま */
export function PastSheet({ g, onClose }: { g: Game; onClose: () => void }) {
  useBump(useRef((f: () => void) => g.listen(f)).current);
  const parts = g.past.parts.filter((p) => p.lines.length);
  const end = useRef(true);
  // 開いたときは、いちばん新しい所を見せる。さかのぼって読んでいる間は、動かさない
  useLayoutEffect(() => {
    const box = document.querySelector('.sheet.log .in');
    if (box && end.current) box.scrollTop = box.scrollHeight;
  });
  useEffect(() => {
    const box = document.querySelector('.sheet.log .in');
    const move = (): void => { end.current = box!.scrollHeight - box!.scrollTop - box!.clientHeight < 30; };
    box?.addEventListener('scroll', move, { passive: true });
    return () => box?.removeEventListener('scroll', move);
  }, []);
  return (
    <Paper title="これまで" onClose={onClose} class="log">
      {!parts.length && <p class="dim">まだ、何も起きていません。</p>}
      {parts.map((p) => (
        <section key={`${p.day}${p.when}`}>
          <h3>{p.day}<small>日目</small><em>{p.when}</em></h3>
          <ol>{p.lines.map((l, i) => (
            <li key={i}><Heads g={g} seats={l.seats} size={34} /><p><Lines text={l.text} /></p>{l.kind && <Pic k={l.kind} />}</li>
          ))}</ol>
        </section>
      ))}
    </Paper>
  );
}

export function Play({ g, onMenu, onOver }: { g: Game; onMenu: () => void; onOver: () => void }) {
  stage = g.stage;
  useBump(useRef((f: () => void) => g.listen(f)).current);
  const [open, setOpen] = useState<null | 'say' | 'log' | 'tool' | 'deal' | 'wish' | 'sky' | number>(null);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    g.stage.after = () => { for (const p of pins) place(p); };
    return () => { g.stage.after = null; };
  }, [g]);
  usePads(root, g.stage, g.ready, !!g.mine() && !!g.yuka && g.yuka.until > Date.now());
  useEffect(() => {
    const key = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && (g.mode.m !== 'idle' || g.pop)) g.cancel();
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [g]);
  useEffect(() => { if (g.over && !g.busy) onOver(); }, [g.over, g.busy]);
  // 返事が要るときは、開いていた紙をたたんで気づけるようにする
  const q = g.ready && g.asked() ? g.view.phase : null;
  const need = !q ? '' : q.t !== 'turn' ? q.t : q.sub ? `${q.sub.t}${q.sub.t === 'deal' ? q.sub.ver : ''}` : '';
  useEffect(() => { if (need) setOpen(null); }, [need]);
  useEffect(() => { g.paper('play', open !== null); }, [g, open]);
  if (!g.ready) return <div class="play" ref={root} />;
  const mates = g.disp.seats.map((_, i) => (i + Math.max(0, g.host.me)) % g.disp.n).filter((i) => i !== g.host.me);
  const t = g.mine();
  return (
    <div class={`play ${g.host.lock ? 'lesson' : ''} ${g.finale ? 'finale' : ''}`} ref={root}>
      <div class="pins">
        {!g.pop && <Marks g={g} />}
        {g.focus?.cells.map((c) => <Pinned key={`f${g.focus!.key}-${c}`} x={wx(c)} y={wy(c)} scale class="focuspin"><i class={`focus ${g.focus!.kind}`} /></Pinned>)}
        {g.disp.seats.map((_, i) => (g.bubbles.has(i) ? <Pinned key={`b${i}${g.bubbles.get(i)!.key}`} x={0} y={-106} seat={i} class="bubblepin"><div class={`bubble ${g.bubbles.get(i)!.loud ? 'loud' : ''}`}>{g.bubbles.get(i)!.text}</div></Pinned> : null))}
        {g.pop && <PopUp key={`${g.pop.cell}${g.pop.title}${g.pop.choices.length}`} g={g} pop={g.pop} />}
      </div>
      {g.host.lock ? <Teach g={g} onQuit={onMenu} /> : (
        <>
          <Days g={g} onMenu={onMenu} onLog={() => setOpen('log')} />
          <div class={`rail m${mates.length}`} style={{ '--m': mates.length, '--n': g.disp.n }}>
            <aside class="mates" data-pad>{mates.map((i) => <Mate key={i} g={g} i={i} onClick={() => setOpen(i)} />)}</aside>
            <Today g={g} onOpen={() => setOpen('sky')} />
          </div>
        </>
      )}
      <Banner g={g} />
      {g.finale && !g.over && g.cast && <CastBar g={g} c={g.cast} wide />}
      {g.toast && !(g.over && !g.busy) && <div class="toast" role="status" key={g.toast.key}>{g.toast.icon && <Icon n={g.toast.icon} size={20} />}{g.toast.text}</div>}
      <Tray g={g} ask={setOpen} />
      <Prompts g={g} />
      {typeof open === 'number' && <Person g={g} i={open} close={() => setOpen(null)} />}
      {open === 'tool' && <ToolSheet g={g} close={() => setOpen(null)} />}
      {open === 'wish' && g.self.wish && (
        <Paper class="cardsheet" onClose={() => setOpen(null)}>
          <div class="big"><Pic k={g.self.wish} /></div>
          <div class="desc"><h2>頼まれ物</h2><p>{KIND[g.self.wish].name}を持って帰ると、あなただけ3点。ほかの人には0点の札なので、安く譲ってもらえるかもしれません。</p><p class="dim">何を頼まれたかは、ほかの人には見えません。</p></div>
        </Paper>
      )}
      {open === 'deal' && t && (
        <Paper title="だれと取引しますか" onClose={() => setOpen(null)}>
          <div class="people">{dealSeats(g.view, g.host.me).filter((i) => !weary(t, i)).map((i) => <button type="button" key={i} class="who" onClick={() => { setOpen(null); g.set({ m: 'deal', who: i, radio: -1, how: 'open' }); }}><Head who={g.host.players[i]!.who} size={64} /><b><Flag i={i} />{g.name(i)}</b><small>水{g.view.seats[i]!.water} 食料{g.view.seats[i]!.food} 手札{g.view.seats[i]!.hand.length}</small></button>)}</div>
        </Paper>
      )}
      {open === 'say' && <Paper title="ひとこと" onClose={() => setOpen(null)}><div class="says">{SAY.map((x, i) => <button type="button" key={x} class={i === 0 ? 'main' : ''} onClick={() => { setOpen(null); g.host.say(i); }}>{x}</button>)}</div></Paper>}
      {open === 'log' && <PastSheet g={g} onClose={() => setOpen(null)} />}
      {open === 'sky' && <SkySheet g={g} onClose={() => setOpen(null)} />}
    </div>
  );
}
