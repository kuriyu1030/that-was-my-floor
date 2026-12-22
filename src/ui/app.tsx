// 画面の行き来
import { useEffect, useReducer, useRef, useState } from 'preact/hooks';
import { ambience, music, quiet, snd, volume, warm } from '../audio/sound.ts';
import { FOLK } from '../cpu/folk.ts';
import { Net, lastRoom } from '../net/net.ts';
import { Game, SPEED } from '../play/game.ts';
import { Solo, forget, saved } from '../play/host.ts';
import { Lesson } from '../play/lesson.ts';
import type { Host, Player } from '../play/host.ts';
import { RULES, SIX } from '../rules/house.ts';
import type { Stage } from '../scene/stage.ts';
import { useBack } from './back.ts';
import { hold } from './hand.ts';
import { Howto } from './howto.tsx';
import { Place, place } from './install.tsx';
import { About, Records, Settings } from './misc.tsx';
import { Enter, Lobby, NextFoot } from './online.tsx';
import { Btn, Paper } from './parts.tsx';
import { PastSheet, Play } from './play.tsx';
import { addRecord, prefs, record } from './prefs.ts';
import { ResultSheet } from './result.tsx';
import { Setup } from './setup.tsx';
import type { Plan } from './setup.tsx';
import { Title } from './title.tsx';

export type Sheet = null | 'first' | 'setup' | 'online' | 'howto' | 'records' | 'settings' | 'about' | 'place' | 'menu' | 'quit' | 'log';

const NAME = document.title;
const shuffle = <T,>(a: T[]): T[] => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
};
const cpu = (who: number): Player => ({ name: FOLK[who]!.name, who, cpu: true, on: true });
const options = () => ({ pace: prefs.pace, autoEnd: prefs.autoEnd });
/** 招待のリンク /r/123456 から来たときの番号 */
const invited = (): string => /^\/r\/(\d{6})\/?$/.exec(location.pathname)?.[1] ?? '';

export function App({ stage }: { stage: Stage }) {
  const [, tick] = useReducer((n: number) => n + 1, 0);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [done, setDone] = useState(false);
  const [code, setCode] = useState('');
  // 通信の知らせは描き直しを待たずに届くので、いまの対局と線は ref で持つ
  const live = useRef<Game | null>(null);
  const demo = useRef<Game | null>(null);
  const line = useRef<Net | null>(null);
  const round = useRef(0);
  const game = live.current;
  const net = line.current;
  if (import.meta.env.DEV) Object.assign(window, { game, net });

  // 題字の裏では、CPUだけの対局を流しておく
  const runDemo = (): void => {
    demo.current?.close();
    stage.clear();
    stage.plain = true;
    quiet(true);
    music('title');
    ambience('sea');
    const h = Solo.fresh(SIX, shuffle(FOLK.map((_, i) => i)).slice(0, 4).map(cpu), -1, undefined, false);
    h.pause = 900;
    const g = new Game(stage, h, { pace: 1, autoEnd: false });
    g.brief = true;
    demo.current = g;
    let t = 0;
    g.listen(() => {
      if (g.over && !g.busy && !t) t = window.setTimeout(() => { if (demo.current === g) runDemo(); }, 2500);
    });
    h.open();
  };

  const begin = (h: Host): Game => {
    demo.current?.close();
    demo.current = null;
    live.current?.close();
    stage.clear();
    stage.plain = false;
    quiet(false);
    setDone(false);
    setSheet(null);
    const g = new Game(stage, h, options());
    live.current = g;
    tick(0);
    return g;
  };
  /** 対局の画面をたたんで、題字か部屋へ */
  const fold = (): void => {
    live.current?.close();
    live.current = null;
    setDone(false);
    setSheet(null);
    runDemo();
    tick(0);
  };

  // ---- ひとりで
  const alone = (h: Solo, resume = false): void => {
    h.pause /= SPEED;
    begin(h);
    h.open(resume);
  };
  const solo = (p: Plan): void => {
    const me: Player = { name: prefs.name || FOLK[p.who]!.name, who: p.who, cpu: false, on: true };
    alone(Solo.fresh(RULES[p.rule]!, [me, ...p.mates.map(cpu)], 0));
  };
  const resume = (): void => {
    const x = saved();
    if (x) alone(new Solo(x.s, x.players, x.me, true, x.tally, x.past), true);
  };
  const lesson = (): void => {
    const h = new Lesson(prefs.name || FOLK[prefs.who]!.name, prefs.who);
    h.rate = SPEED;
    h.game = begin(h);
    h.open();
  };
  const home = (): void => {
    line.current?.end();
    line.current = null;
    if (live.current) fold();
    setSheet(null);
    tick(0);
  };

  // ---- みんなで
  const follow = (n: Net): void => {
    if (line.current !== n) return;
    const r = n.room;
    if (r && n.link === 'on') {
      if (r.state === 'lobby') {
        // 待つ間に練習しているだけなら、そのまま続けさせる
        if (live.current?.host === n) fold();
      } else if (live.current?.host !== n || round.current !== r.games) {
        round.current = r.games;
        begin(n);
      }
    }
    tick(0);
  };
  const join = (to: string): void => {
    line.current?.end();
    const n = new Net(to, prefs.name, prefs.who);
    line.current = n;
    round.current = 0;
    n.onRoom = () => follow(n);
    n.onPoke = (from) => {
      snd('poke');
      navigator.vibrate?.([40, 60, 40]);
      live.current?.note(`${n.players[from]?.name ?? 'だれか'}が、肩をつついた。`, 'bell');
    };
    n.onLate = () => { snd('no'); live.current?.note('時間切れ。CPUが、1手だけ動かした。', 'clock'); };
    setSheet(null);
    tick(0);
  };
  const leave = (): void => {
    line.current?.leave();
    line.current = null;
    if (live.current) fold();
    setSheet(null);
    tick(0);
  };

  useEffect(() => {
    volume(prefs.bgm, prefs.sfx);
    warm();
    runDemo();
    const c = invited();
    if (c) {
      history.replaceState(null, '', '/');
      // 席があるはずの部屋なら、そのまま戻る
      if (lastRoom() === c) join(c);
      else { setCode(c); setSheet('online'); }
    }
    return hold(stage, (cell) => live.current?.tap(cell), () => !!live.current);
  }, []);

  const over = (): void => {
    const g = live.current;
    if (done || !g) return;
    setDone(true);
    if (g.host.lock) { addRecord((r) => { r.learned = true; }); return; }
    const p = g.view.phase;
    const me = g.host.me;
    // 終わったあとに見に来ただけなら、数えない
    if (p.t !== 'over' || me < 0 || !g.said) return;
    const mine = p.result.lines[me]!;
    const s = g.stats[me]!;
    addRecord((r) => {
      r.plays++;
      if (g.host instanceof Net) r.online++;
      if (p.result.winners.includes(me)) r.wins++;
      if (mine.saved) { r.home++; r.best = Math.max(r.best, mine.total); }
      r.took += s.took; r.lost += s.lost; r.yuka += s.yuka; r.deals += s.deals;
    });
  };
  useEffect(() => {
    document.documentElement.classList.toggle('calm', prefs.calm);
    stage.calm = prefs.calm;
  }, [sheet]);
  // 番が来たことを、ほかの窓を見ている人にも伝える
  useEffect(() => {
    if (!game) return undefined;
    const say = (): void => { document.title = game.asked() ? `あなたの番です｜${NAME}` : NAME; };
    const off = game.listen(say);
    return () => { off(); document.title = NAME; };
  }, [game]);
  useAwake(!!game && !done);
  // 「戻る」は、まず開いている紙を閉じる。対局中なら、ひとやすみの紙を出す
  useBack(!!sheet || !!game || !!net, () => {
    if (document.querySelector('.sheet .x') || (live.current && live.current.mode.m !== 'idle')) dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    else if (live.current?.host.lock) fold();
    else if (live.current && !done) setSheet('menu');
    else if (live.current && !line.current) home();
  });
  const close = (): void => setSheet(null);
  // ひとり用では、紙を開いている間、CPUに待ってもらう
  useEffect(() => { game?.paper('menu', !!sheet); }, [game, sheet]);
  const far = !!net && game?.host === net;
  const drill = !!game?.host.lock;

  return (
    <>
      {game && <Play key={`p${game.id}`} g={game} onMenu={() => (drill ? fold() : setSheet('menu'))} onOver={over} />}
      {game && done && (
        <ResultSheet g={game} foot={drill ? (
          <><Btn tone="shu" onClick={() => { fold(); if (!net) setSheet('setup'); }}>{net ? '部屋へ戻る' : 'ひとりで遊ぶ'}</Btn>{!net && <Btn icon="back" onClick={fold}>題字へ</Btn>}</>
        ) : far && net.room ? <NextFoot net={net} onLeave={leave} /> : (
          <><Btn tone="shu" onClick={() => { const h = game.host; alone(Solo.fresh(game.view.rule, h.players, h.me)); }}>もう一度、漂流する</Btn><Btn icon="back" onClick={home}>題字へ</Btn></>
        )} />
      )}
      {!game && <Title stage={stage} saved={saved()} room={net ? null : lastRoom()} onResume={resume} onRoom={join} onSolo={() => setSheet(record.learned || record.plays ? 'setup' : 'first')} onSheet={(s) => { setCode(''); setSheet(s); }} />}
      {net && (!game || net.link === 'gone') && <Lobby net={net} onLeave={leave} onHome={home} onBook={() => setSheet('howto')} />}
      {sheet === 'first' && (
        <Paper title="はじめてですか" onClose={close}>
          <p>2分ほどの練習があります。歩いて、取って、取られて、帰るまで。</p>
          <div class="acts"><Btn tone="shu" onClick={lesson}>練習する</Btn><Btn onClick={() => setSheet('setup')}>すぐに遊ぶ</Btn></div>
        </Paper>
      )}
      {sheet === 'howto' && <Howto rule={game && !drill ? game.view.rule : RULES[net?.room?.rule ?? 'six']!} now={game && !drill ? game.view : undefined} onClose={close} onLesson={game ? undefined : lesson} />}
      {sheet === 'online' && <Enter code={code} onClose={() => { setCode(''); close(); }} onJoin={join} />}
      {sheet === 'setup' && <Setup onClose={close} onStart={solo} warn={!!saved()} />}
      {sheet === 'settings' && <Settings onClose={close} onChange={() => { if (game) game.opts = options(); document.documentElement.classList.toggle('calm', prefs.calm); stage.calm = prefs.calm; }} onAbout={() => setSheet('about')} onPlace={() => void place(() => setSheet('place'))} />}
      {sheet === 'records' && <Records onClose={close} />}
      {sheet === 'about' && <About onClose={close} />}
      {sheet === 'place' && <Place onClose={close} />}
      {sheet === 'menu' && (
        <Paper title="ひとやすみ" onClose={close} class="menu">
          <div class="acts col">
            <Btn icon="past" onClick={() => setSheet('log')}>これまでの出来事</Btn>
            <Btn icon="book" onClick={() => setSheet('howto')}>遊び方を見る</Btn>
            <Btn icon="gear" onClick={() => setSheet('settings')}>設定</Btn>
            <Btn icon="back" onClick={home}>題字へ戻る</Btn>
          </div>
          <p class="dim">{far ? '席はそのまま残ります。しばらく戻らないと、CPUが代わりに進めます。' : '対局は、この端末に自動で残ります。題字の「続きから」で戻れます。'}</p>
          <Btn tone="bare" small class="give" onClick={() => setSheet('quit')}>{far ? '部屋を出る' : 'この対局をやめる'}</Btn>
        </Paper>
      )}
      {sheet === 'log' && game && <PastSheet g={game} onClose={close} />}
      {sheet === 'quit' && (far ? (
        <Paper title="部屋を出ますか" onClose={close}>
          <p>あなたの続きは、CPUが引き受けます。</p>
          <div class="acts"><Btn tone="shu" onClick={leave}>部屋を出る</Btn><Btn onClick={close}>続ける</Btn></div>
        </Paper>
      ) : (
        <Paper title="この対局を捨てますか" onClose={close}>
          <p>続きからは遊べなくなります。</p>
          <div class="acts"><Btn tone="shu" onClick={() => { forget(); home(); forget(); }}>捨てて題字へ</Btn><Btn onClick={close}>続ける</Btn></div>
        </Paper>
      ))}
    </>
  );
}

/** 相手を待っている間に、画面が消えないようにする */
function useAwake(on: boolean): void {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return undefined;
    let lock: WakeLockSentinel | null = null;
    let dead = false;
    const ask = (): void => {
      if (document.hidden || dead) return;
      navigator.wakeLock.request('screen').then((x) => { if (dead) void x.release(); else lock = x; }, () => { /* 電池が少ないときなど */ });
    };
    ask();
    document.addEventListener('visibilitychange', ask);
    return () => {
      dead = true;
      document.removeEventListener('visibilitychange', ask);
      void lock?.release();
    };
  }, [on]);
}
