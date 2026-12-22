// 画面の行き来
import { useEffect, useRef, useState } from 'preact/hooks';
import { ambience, music, quiet, volume, warm } from '../audio/sound.ts';
import { FOLK } from '../cpu/folk.ts';
import { Game, SPEED } from '../play/game.ts';
import { Solo, forget, saved } from '../play/host.ts';
import type { Player } from '../play/host.ts';
import { RULES, SIX } from '../rules/house.ts';
import type { Stage } from '../scene/stage.ts';
import { hold } from './hand.ts';
import { About, Records, Settings } from './misc.tsx';
import { Btn, Paper } from './parts.tsx';
import { Play } from './play.tsx';
import { addRecord, prefs, setPrefs } from './prefs.ts';
import { ResultSheet } from './result.tsx';
import { Setup } from './setup.tsx';
import type { Plan } from './setup.tsx';
import { Title } from './title.tsx';

export type Sheet = null | 'setup' | 'online' | 'howto' | 'records' | 'settings' | 'about' | 'menu' | 'quit';

const shuffle = <T,>(a: T[]): T[] => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
};
const cpu = (who: number): Player => ({ name: FOLK[who]!.name, who, cpu: true, on: true });
const options = () => ({ fast: prefs.fast, askEnd: prefs.askEnd });

export function App({ stage }: { stage: Stage }) {
  const [game, setGame] = useState<Game | null>(null);
  const [demo, setDemo] = useState<Game | null>(null);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [done, setDone] = useState(false);
  const live = useRef<Game | null>(null);
  live.current = game;
  if (import.meta.env.DEV) Object.assign(window, { game });

  // 題字の裏では、CPUだけの対局を流しておく
  const runDemo = (): void => {
    stage.clear();
    quiet(true);
    music('title');
    ambience('sea');
    const h = Solo.fresh(SIX, shuffle(FOLK.map((_, i) => i)).slice(0, 4).map(cpu), -1, undefined, false);
    h.pause = 900;
    const g = new Game(stage, h, { fast: false, askEnd: true });
    g.brief = true;
    setDemo(g);
    h.open();
  };
  useEffect(() => {
    volume(prefs.bgm, prefs.sfx);
    warm();
    runDemo();
    return hold(stage, (c) => live.current?.tap(c), () => !!live.current);
  }, []);
  useEffect(() => {
    if (!demo) return undefined;
    let t = 0;
    const off = demo.listen(() => {
      if (demo.over && !demo.busy && !t) t = window.setTimeout(() => { demo.close(); runDemo(); }, 2500);
    });
    return () => { off(); clearTimeout(t); };
  }, [demo]);

  const begin = (h: Solo, resume = false): void => {
    demo?.close();
    setDemo(null);
    game?.close();
    stage.clear();
    quiet(false);
    setDone(false);
    setSheet(null);
    h.pause /= SPEED;
    const g = new Game(stage, h, options());
    setGame(g);
    h.open(resume);
  };
  const solo = (p: Plan): void => {
    const me: Player = { name: prefs.name || FOLK[p.who]!.name, who: p.who, cpu: false, on: true };
    begin(Solo.fresh(RULES[p.rule]!, [me, ...p.mates.map(cpu)], 0));
  };
  const resume = (): void => {
    const x = saved();
    if (x) begin(new Solo(x.s, x.players, x.me), true);
  };
  const home = (): void => {
    game?.close();
    setGame(null);
    setDone(false);
    setSheet(null);
    runDemo();
  };
  const over = (): void => {
    if (done || !game) return;
    setDone(true);
    const p = game.view.phase;
    if (p.t !== 'over' || game.host.me < 0) return;
    const me = game.host.me;
    const mine = p.result.lines[me]!;
    const s = game.stats[me]!;
    addRecord((r) => {
      r.plays++;
      if (p.result.winners.includes(me)) r.wins++;
      if (mine.saved) { r.home++; r.best = Math.max(r.best, mine.total); }
      r.took += s.took; r.lost += s.lost; r.yuka += s.yuka; r.deals += s.deals;
    });
  };
  useEffect(() => {
    document.documentElement.classList.toggle('calm', prefs.calm);
    stage.calm = prefs.calm;
  }, [sheet]);
  const close = (): void => setSheet(null);

  return (
    <>
      {game && <Play key="play" g={game} onMenu={() => setSheet('menu')} onOver={over} />}
      {game && done && <ResultSheet g={game} again={() => { const h = game.host; begin(Solo.fresh(game.view.rule, h.players, h.me)); }} home={home} />}
      {!game && <Title stage={stage} saved={saved()} onResume={resume} onSolo={() => setSheet('setup')} onSheet={setSheet} />}
      {sheet === 'setup' && <Setup onClose={close} onStart={solo} warn={!!saved()} />}
      {sheet === 'settings' && <Settings onClose={close} onChange={() => { if (game) game.opts = options(); document.documentElement.classList.toggle('calm', prefs.calm); stage.calm = prefs.calm; }} onAbout={() => setSheet('about')} />}
      {sheet === 'records' && <Records onClose={close} />}
      {sheet === 'about' && <About onClose={close} />}
      {sheet === 'menu' && (
        <Paper title="ひとやすみ" onClose={close} class="menu">
          <div class="acts col">
            <Btn icon="book" onClick={() => setSheet('howto')}>遊び方を見る</Btn>
            <Btn icon="gear" onClick={() => setSheet('settings')}>設定</Btn>
            <Btn icon="back" onClick={home}>題字へ戻る</Btn>
          </div>
          <p class="dim">対局は、この端末に自動で残ります。題字の「続きから」で戻れます。</p>
          <Btn tone="bare" small class="give" onClick={() => setSheet('quit')}>この対局をやめる</Btn>
        </Paper>
      )}
      {sheet === 'quit' && (
        <Paper title="この対局を捨てますか" onClose={close}>
          <p>続きからは遊べなくなります。</p>
          <div class="acts"><Btn tone="shu" onClick={() => { forget(); home(); forget(); }}>捨てて題字へ</Btn><Btn onClick={close}>続ける</Btn></div>
        </Paper>
      )}
    </>
  );
}
export { setPrefs };
