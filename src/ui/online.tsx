// みんなで遊ぶ: 部屋を作る・入る・そろうのを待つ
import { useEffect, useReducer, useRef, useState } from 'preact/hooks';
import { snd } from '../audio/sound.ts';
import { FOLK } from '../cpu/folk.ts';
import { makeRoom } from '../net/net.ts';
import type { Net } from '../net/net.ts';
import { LIMITS, NAME_MAX, SEATS } from '../net/wire.ts';
import type { Game } from '../play/game.ts';
import { waiting } from '../rules/can.ts';
import { renew } from './install.tsx';
import { Btn, Flag, Head, Icon, Paper } from './parts.tsx';
import { prefs, setPrefs } from './prefs.ts';
import { qr } from './qr.ts';
import { WhoPick, span } from './setup.tsx';

/** 名前と姿を決めて、部屋を作るか、入る */
export function Enter({ code: first, onClose, onJoin }: { code: string; onClose: () => void; onJoin: (code: string) => void }) {
  const [name, setName] = useState(prefs.name);
  const [who, setWho] = useState(prefs.who);
  const [code, setCode] = useState(first);
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState('');
  const keep = (): void => setPrefs({ name: name.trim(), who });
  const join = (): void => {
    if (!/^\d{6}$/.test(code)) { setWhy('あいことばは、6けたの数字です。'); return; }
    keep();
    onJoin(code);
  };
  const make = async (): Promise<void> => {
    if (busy) return;
    keep();
    setBusy(true);
    setWhy('');
    try {
      onJoin(await makeRoom());
    } catch (e) {
      setWhy((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <Paper title={first ? 'さそわれた部屋に入る' : 'みんなで遊ぶ'} onClose={onClose} class="enter">
      <label class="name"><span>名前</span><input type="text" value={name} maxLength={NAME_MAX} placeholder={FOLK[who]!.name} autocomplete="nickname" enterkeyhint="done" onInput={(e) => setName(e.currentTarget.value)} /></label>
      <WhoPick who={who} set={setWho} />
      {first ? <Btn tone="shu" icon="next" class="tall" onClick={join}>{first.slice(0, 3)} {first.slice(3)} に入る</Btn> : (
        <div class="doors">
          <Btn tone="shu" class="tall" off={busy} onClick={() => void make()}>{busy ? '用意しています' : '部屋を作る'}</Btn>
          <p class="or">あいことばで入る</p>
          <form class="codein" onSubmit={(e) => { e.preventDefault(); join(); }}>
            <input type="text" inputMode="numeric" pattern="[0-9]*" maxLength={6} value={code} aria-label="あいことば。6けたの数字" autocomplete="off" placeholder="000000"
              onInput={(e) => { const v = e.currentTarget.value.normalize('NFKC').replace(/\D/g, '').slice(0, 6); e.currentTarget.value = v; setCode(v); setWhy(''); }} />
            <Btn tone="ai" onClick={join}>入る</Btn>
          </form>
        </div>
      )}
      {why && <p class="why" role="alert">{why}</p>}
    </Paper>
  );
}

function Code({ url }: { url: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const g = qr(url);
    const c = ref.current!;
    const k = 8;
    c.width = c.height = (g.length + 8) * k;
    const x = c.getContext('2d')!;
    x.fillStyle = '#fbf4e2';
    x.fillRect(0, 0, c.width, c.height);
    x.fillStyle = '#1f2a33';
    g.forEach((r, i) => r.forEach((on, j) => { if (on) x.fillRect((j + 4) * k, (i + 4) * k, k, k); }));
  }, [url]);
  return <canvas ref={ref} class="qr" role="img" aria-label="招待のQRコード" />;
}

/** そろうのを待つ部屋 */
export function Lobby({ net, onLeave, onHome, onBook }: { net: Net; /** 席をあけて出る */ onLeave: () => void; /** 席は残したまま題字へ */ onHome: () => void; onBook: () => void }) {
  const [face, setFace] = useState(false);
  const [note, setNote] = useState('');
  const [show, setShow] = useState(false);
  const count = useRef(0);
  const r = net.room;
  const n = r?.seats.length ?? 0;
  useEffect(() => {
    if (n > count.current && count.current) snd('join');
    count.current = n;
  }, [n]);
  if (net.link === 'gone') return <Paper title="部屋に入れません"><p>{net.why}</p><div class="acts">{net.old && <Btn tone="shu" onClick={() => void renew()}>読み込み直す</Btn>}<Btn onClick={onHome}>題字へ戻る</Btn></div></Paper>;
  if (net.link === 'down') return <Paper title="つながりません"><p>電波を確かめてください。席に着いていたなら、そのまま残っています。</p><div class="acts"><Btn tone="shu" onClick={() => net.retry()}>もう一度つなぐ</Btn><Btn onClick={onHome}>題字へ戻る</Btn></div></Paper>;
  if (!r) return <Paper title="つないでいます"><p>部屋を探しています。</p><div class="acts"><Btn onClick={onHome}>やめる</Btn></div></Paper>;
  const boss = r.me >= 0 && r.me === r.host;
  const url = `${location.origin}/r/${r.code}`;
  const share = async (): Promise<void> => {
    const text = `「それ、床なんだけど。」の部屋です。あいことばは ${r.code}`;
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      try { await navigator.share({ title: 'それ、床なんだけど。', text, url }); return; } catch (e) { if ((e as Error).name === 'AbortError') return; }
    }
    try {
      await navigator.clipboard.writeText(url);
      setNote('招待のリンクをコピーしました。');
    } catch { setNote(url); }
  };
  const mine = r.me >= 0 ? r.seats[r.me] : undefined;
  const folk = Math.max(2, r.seats.filter((x) => !x.cpu).length);
  const long = (days: number): string => span(days, Math.max(folk, n), folk);
  const foot = boss ? <Btn tone="shu" off={n < 2} onClick={() => (n < 2 ? setNote('2人から遊べます。CPUを足してもかまいません。') : net.up({ t: 'go' }))}>{n < 2 ? 'だれかを待っています' : `${n}人で漂流する`}</Btn>
    : mine ? <p class="waiting">{r.seats[r.host]?.name ?? '部屋の主'}が始めるのを待っています。</p>
      : n < SEATS ? <Btn tone="shu" onClick={() => net.sit()}>席に着く</Btn> : <p class="waiting">席がいっぱいです。始まったら、見物できます。</p>;
  return (
    <Paper title="部屋" class="lobby" foot={foot}>
      <div class="invite">
        <div class="big6"><small>あいことば</small><b>{r.code.slice(0, 3)}<i />{r.code.slice(3)}</b></div>
        <div class="ways"><Btn tone="yama" icon="share" onClick={() => void share()}>さそう</Btn><Btn small pressed={show} onClick={() => setShow(!show)}>{show ? 'QRを閉じる' : 'QRを見せる'}</Btn></div>
      </div>
      {show && <Code url={url} />}
      {(net.link === 'lost' || net.why || note) && <p class="why" role="status">{net.link === 'lost' ? 'つなぎ直しています。' : net.why || note}</p>}
      <ul class="chairs">
        {r.seats.map((s, i) => (
          <li key={`${s.who}`} class={s.on ? '' : 'away'}>
            <span class="face"><Head who={s.who} size={54} /><Flag i={i} /></span>
            <div>
              <small>{!s.on ? '離席中' : s.cpu ? 'CPU' : i === r.host ? '部屋の主' : i === r.me ? 'あなた' : ''}</small>
              <b class={[...s.name].length > 4 ? 'long' : ''}>{s.name}</b>
              {i === r.me && <button type="button" class="reface" aria-expanded={face} onClick={() => { snd('tap'); setFace(!face); }}>{face ? '決まり' : '姿を替える'}</button>}
            </div>
            {boss && i !== r.me && <button type="button" class="out" aria-label={`${s.name}を外す`} onClick={() => { snd('tap'); net.up(s.cpu ? { t: 'cpu', on: false, seat: i, who: s.who } : { t: 'kick', seat: i, who: s.who }); }}><Icon n="close" size={16} /></button>}
          </li>
        ))}
        {Array.from({ length: SEATS - n }, (_, k) => (
          <li key={`e${k}`} class="empty">{boss && k === 0 ? <Btn small icon="plus" onClick={() => net.up({ t: 'cpu', on: true })}>CPUを足す</Btn> : <span class="dim">空き</span>}</li>
        ))}
      </ul>
      {face && mine && <WhoPick who={mine.who} taken={r.seats.filter((_, i) => i !== r.me).map((s) => s.who)} set={(who) => { setPrefs({ who }); net.look(prefs.name, who); }} />}
      {r.watch > 0 && <p class="dim">見物 {r.watch}人</p>}
      <div class="rules">
        <h3>迎えが来るまで</h3>
        {boss ? (
          <div class="seg" role="radiogroup" aria-label="日数">{([['six', '6日', long(6)], ['ten', '10日', long(10)]] as const).map(([k, a, b]) => <button type="button" key={k} role="radio" aria-checked={r.rule === k} class={r.rule === k ? 'on' : ''} onClick={() => { snd('tap'); net.up({ t: 'set', rule: k }); }}>{a}<small>{b}</small></button>)}</div>
        ) : <p class="set">{r.rule === 'ten' ? `10日。${long(10)}。` : `6日。${long(6)}。`}</p>}
        <h3>1手に考える時間</h3>
        {boss ? (
          <div class="seg" role="radiogroup" aria-label="考える時間">{LIMITS.map((x) => <button type="button" key={x} role="radio" aria-checked={r.limit === x} class={r.limit === x ? 'on' : ''} onClick={() => { snd('tap'); net.up({ t: 'set', limit: x }); }}>{x ? `${x}秒` : '決めない'}</button>)}</div>
        ) : <p class="set">{r.limit ? `${r.limit}秒。過ぎると、CPUが代わりに決めます。` : '決めない'}</p>}
        {boss && r.limit > 0 && <p class="dim">過ぎると、CPUが代わりに決めます。</p>}
      </div>
      <div class="acts ends"><Btn small icon="book" onClick={onBook}>遊び方</Btn><Btn small icon="back" onClick={onLeave}>部屋を出る</Btn></div>
    </Paper>
  );
}

/** 結果の下。次をどうするかは、部屋の主が決める */
export function NextFoot({ net, onLeave }: { net: Net; onLeave: () => void }) {
  const r = net.room!;
  const boss = r.me >= 0 && r.me === r.host;
  if (boss) return <><Btn tone="shu" onClick={() => net.up({ t: 'go' })}>もう一度、漂流する</Btn><Btn icon="people" onClick={() => net.up({ t: 'lobby' })}>部屋へ戻る</Btn></>;
  return <><p class="waiting">{r.seats[r.host]?.name ?? '部屋の主'}が次を決めるのを待っています。</p><Btn icon="back" class="short" onClick={onLeave}>部屋を出る</Btn></>;
}

/** 決まった間隔でかき直す。0 なら何もしない */
export const useClock = (ms: number): void => {
  const [, tick] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (!ms) return undefined;
    const id = setInterval(() => tick(0), ms);
    return () => clearInterval(id);
  }, [ms]);
};

/** 考える時間の残り */
export function Left({ net, mine }: { net: Net; mine: boolean }) {
  useClock(250);
  // 届いたときの残りには、演出を見る分が足してある。考える時間より多くは見せない
  const s = net.until ? Math.min(net.room?.limit ?? 0, Math.max(0, Math.ceil((net.until - Date.now()) / 1000))) : -1;
  const hot = mine && s >= 0 && s <= 5;
  useEffect(() => { if (hot && s) snd('tap', 0.7); }, [hot, s]);
  if (s < 0) return null;
  return <span class={`left ${s <= 10 ? 'hot' : ''}`} role="timer" aria-label={`残り${s}秒`}><Icon n="clock" size={15} />{s}</span>;
}

/** 待たせている人。しばらくしたらつつけて、長くかかるときや席を外しているときは、CPUに代わってもらえる */
export interface Late { i: number; name: string; how: 'poke' | 'cover' }
export function lagging(g: Game, net: Net): Late | null {
  const r = net.room;
  if (g.busy || !r || r.me < 0) return null;
  const i = waiting(g.view).find((x) => x !== r.me && r.seats[x] && !r.seats[x]!.cpu && !r.seats[x]!.sub);
  if (i === undefined) return null;
  const s = r.seats[i]!;
  const t = Date.now() - net.since;
  return !s.on || t > 57_000 ? { i, name: s.name, how: 'cover' } : t < 12_000 ? null : { i, name: s.name, how: 'poke' };
}
export function Nudge({ net, late }: { net: Net; late: Late }) {
  const [poked, setPoked] = useState(0);
  if (late.how === 'cover') return <Btn icon="next" class="mid" label={`${late.name}の代わりを、CPUに頼む`} onClick={() => net.cover(late.i)}>CPUに代わってもらう</Btn>;
  const rest = Date.now() - poked < 9000;
  return <Btn icon="bell" class="mid" off={rest} label={`${late.name}をつつく`} onClick={() => { if (!rest) { setPoked(Date.now()); net.poke(late.i); } }}>つつく</Btn>;
}
