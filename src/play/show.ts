// 出来事を、盤の上の動きとして見せる
import { ambience, music, sfx as snd } from '../audio/sound.ts';
import { KIND_OF, isPlant } from '../rules/cards.ts';
import type { Kind } from '../rules/cards.ts';
import type { Ev } from '../rules/flow.ts';
import { SOS, around, dist } from '../rules/grid.ts';
import { DECK, back, both, lin, out, wx, wy } from '../scene/stage.ts';
import type { Crate, Doll, Prop } from '../scene/stage.ts';
import type { Game } from './game.ts';
import { BOARD, read } from './pace.ts';

const idOf = (k: Kind): number => KIND_OF.indexOf(k);

/** 頭の上に物を出して、少し待って消す */
async function lift(g: Game, d: Doll, name: string, o: Partial<Prop> = {}, hold = 420): Promise<void> {
  const { stage: s } = g;
  const p = s.prop(name, d.x, d.y, 96, { k: 0, a: 1, ...o });
  const k = o.k ?? 1;
  await s.tw.go(210, (t) => { p.k = k * t; p.z = 92 + 26 * t; }, back);
  await s.tw.wait(hold);
  await s.tw.go(170, (t) => { p.k = k * (1 - t); p.z = 118 - 44 * t; }, lin);
  s.props.delete(p);
}
/** 増えたり減ったりした数だけ、しずくと缶を出す */
async function icons(g: Game, d: Doll, water: number, food: number, up: boolean, hold = 230): Promise<void> {
  const { stage: s } = g;
  const list = [...Array<string>(water).fill('drop'), ...Array<string>(food).fill('tin')];
  if (!list.length) return;
  await Promise.all(list.map(async (name, i) => {
    await s.tw.wait(i * 90);
    const x = (i - (list.length - 1) / 2) * 34;
    const p = s.prop(name, d.x + x, d.y, up ? 70 : 112, { k: 0 });
    if (up) {
      snd(name === 'drop' ? 'water' : 'food');
      await s.tw.go(300, (t) => { p.k = 0.86 * t; p.z = 84 + 36 * t; }, back);
      await s.tw.wait(hold);
      await s.tw.go(200, (t) => { p.k = 0.86 * (1 - t); p.z = 120 - 50 * t; }, lin);
    } else {
      await s.tw.go(160, (t) => { p.k = 0.8 * t; }, back);
      await s.tw.go(340, (t) => { p.z = 112 - 44 * t; p.k = 0.8 * (1 - t * 0.7); p.a = 1 - t * t; }, lin);
    }
    s.props.delete(p);
  }));
}
/** 床や箱を手元へ引き寄せて、しまう。中身が分かるときは、札に変わる */
async function fetch(g: Game, c: Crate, d: Doll, kind: Kind | null): Promise<void> {
  const { stage: s } = g;
  const [x, y, z] = [c.x, c.y, c.z];
  await s.tw.go(330, (t) => {
    c.x = x + (d.x - x) * t;
    c.y = y + (d.y - 4 - y) * t;
    c.z = z + (128 - z) * t + Math.sin(t * Math.PI) * 26;
    c.k = 1 - 0.36 * t;
  }, both);
  if (kind) {
    const p = s.prop('card', c.x, c.y, c.z, { kind, k: 0.4 });
    if (!c.kind) snd('reveal');
    s.crates.delete(c.cell);
    // 自分が取った物は、いっそう大きく見せる
    const big = d === s.dolls[g.host.me] ? 1.15 : 0.94;
    await s.tw.go(220, (t) => { p.k = 0.4 + (big - 0.4) * t; p.z = 128 + 34 * big * t; }, back);
    await s.tw.wait(g.brief ? 380 : 850);
    const z = p.z;
    await s.tw.go(190, (t) => { p.k = big * (1 - t); p.z = z - (z - 78) * t; }, lin);
    s.props.delete(p);
    return;
  }
  await s.tw.wait(320);
  await s.tw.go(190, (t) => { c.k = 0.64 * (1 - t); c.z = 128 - 52 * t; }, lin);
  s.crates.delete(c.cell);
}
/** 物が弧を描いて飛ぶ */
async function toss(g: Game, name: string, from: [number, number, number], to: [number, number, number], ms: number, high: number, o: Partial<Prop> = {}, spin = 0): Promise<void> {
  const { stage: s } = g;
  const p = s.prop(name, from[0], from[1], from[2], o);
  const k0 = o.k ?? 1;
  await s.tw.go(ms, (t) => {
    p.x = from[0] + (to[0] - from[0]) * t;
    p.y = from[1] + (to[1] - from[1]) * t;
    p.z = from[2] + (to[2] - from[2]) * t + Math.sin(t * Math.PI) * high;
    p.rot = spin * t;
    p.k = k0;
  }, lin);
  s.props.delete(p);
}
const cardProp = (k: Kind | null): [string, Partial<Prop>] => (k ? ['card', { kind: k, k: 0.42 }] : ['shut0', { k: 0.34 }]);

async function gone(g: Game, c: number, how: 'smash' | 'wash', kind: Kind | null = null): Promise<void> {
  const { stage: s } = g;
  const b = s.crates.get(c);
  if (!b) return;
  if (how === 'smash') {
    s.burst('bang', b.x, b.y, 10, 1, 0, 2.2);
    s.burst('splint', b.x, b.y, 14, 13, 1.35, 0.72);
    s.puff(b.x, b.y, 10, 5, 1);
    s.spray(b.x, b.y + 20, 12, 1.2);
    s.shake(12);
    s.crates.delete(c);
    await s.tw.wait(g.brief ? 380 : 700);
    return;
  }
  // 島の外側へ流す
  const all = [...s.crates.values()];
  const dir = b.x < all.reduce((n, q) => n + q.x, 0) / all.length ? -1 : 1;
  s.spray(b.x, b.y + 20, 14, 1.15);
  s.shake(7);
  await s.tw.go(300, (t) => { b.rot = Math.sin(t * 13) * 0.12; b.z = 3 + Math.sin(t * Math.PI) * 14; b.p = 1 - t; }, lin);
  // 伏せた箱は、流されながらふたが開いて、中身が知れる
  const shut = !!kind && !b.kind;
  const [x, y] = [b.x, b.y];
  const p = shut ? s.prop('card', x, y, 30, { kind, k: 0 }) : null;
  if (p) snd('reveal');
  await s.tw.go(shut ? 1150 : 620, (t) => {
    b.x = x + dir * 210 * t; b.y = y + 46 * t; b.rot = dir * 0.95 * t; b.z = 3 - 3 * t; b.sink = 34 * t * t; b.a = 1 - t ** 3;
    if (p) { p.x = b.x; p.y = b.y; p.z = 30 + 44 * t; p.k = 0.86 * Math.min(1, t * 6); p.a = b.a; }
  }, lin);
  if (p) s.props.delete(p);
  s.crates.delete(c);
}

/** 場面が変わる前の、ひと呼吸 */
const rest = (g: Game): Promise<void> => g.stage.tw.wait(g.brief ? 0 : 420);
/** まん中の札をしまう。しまい終わってから、次へ */
async function clear(g: Game): Promise<void> {
  g.banner(null);
  await g.stage.tw.wait(g.brief ? 0 : 300);
}

/** 自分の足場を取られた・壊された人が驚く */
function startle(g: Game, cell: number, by: number): void {
  const isle = g.before(cell);
  g.disp.seats.forEach((p, i) => {
    if (i === by || !isle.has(p.at)) return;
    const near = around(cell).includes(p.at);
    g.stage.mood(g.stage.dolls[i], near ? 2 : 0, 1700);
    if (near) void g.stage.shiver(g.stage.dolls[i]!);
    g.robbed(i, by, cell, near);
  });
}

export async function show(g: Game, ev: Ev): Promise<void> {
  const { stage: s, disp } = g;
  const tw = s.tw;
  const seat = 'seat' in ev ? ev.seat : -1;
  const d = s.dolls[seat];
  const p = disp.seats[seat];
  // 自分の手は手早く、ほかの人の手は、何を使ったかが読めるだけ間を取る
  const by = (own: number, other: number): number => (g.own(seat) ? own : other);
  switch (ev.e) {
    case 'day': {
      disp.day = ev.day;
      disp.first = ev.first;
      disp.phase = { t: 'dawn', isles: [], i: 0, ev: -1, ask: null, need: [], ans: [], left: 0 };
      s.point(-1);
      void s.mist(false);
      await rest(g);
      // きのうの天気は、ここでしまう
      g.skies = [];
      g.banner({ t: 'day', day: ev.day });
      snd('day');
      const { days, mail } = disp.rule;
      await Promise.all([s.turnTo('dawn', 1100), tw.wait(g.brief ? 900 : BOARD.day(ev.day === mail || ev.day >= days - 1))]);
      await clear(g);
      return;
    }
    case 'toolset': if (d) { snd('tap'); await s.nudge(d); } return;
    case 'sky': {
      const card = { sky: ev.sky, seats: ev.seats, dry: !!ev.dry };
      g.banner({ t: 'sky', ...card });
      snd(ev.sky === 'fog' ? 'fog' : ev.sky === 'rain' ? 'rainy' : 'sky');
      if (ev.sky === 'fog') void s.mist(true);
      else void s.mist(false);
      for (const i of ev.seats) void s.nudge(s.dolls[i]!, 0.07);
      await tw.wait(g.brief ? 700 : BOARD.sky(ev.seats.includes(g.host.me)));
      // まん中の札は、そのまま左へ移して、今日いっぱい出しておく
      g.skies = [...g.skies, card];
      await clear(g);
      if (!g.brief) snd('card');
      return;
    }
    case 'gain': {
      if (!d || !p) return;
      if (ev.why === 'gather') void s.nudge(d, 0.16);
      p.water = Math.min(3, p.water + ev.water);
      p.food = Math.min(3, p.food + ev.food);
      await icons(g, d, ev.water, ev.food, true, by(260, 620));
      g.bump();
      return;
    }
    case 'trader': {
      if (!d || !ev.lost) return;
      snd('card');
      const [n, o] = cardProp(ev.lost);
      await toss(g, n, [d.x, d.y, 80], [d.x + 90, d.y, 0], 480, 50, o, 1.4);
      const [m, q] = cardProp(ev.got);
      await toss(g, m, [d.x + 90, d.y, 0], [d.x, d.y, 80], 480, 60, q, -0.4);
      await lift(g, d, m, { ...q, k: ev.got ? 0.9 : 0.44 }, by(700, 700));
      return;
    }
    case 'peek': {
      if (ev.at === null) return;
      const c = s.crates.get(ev.at);
      if (!c) return;
      snd('peek');
      await tw.go(170, (t) => { c.z = 9 * t; c.rot = 0.06 * t; });
      if (ev.kind) {
        // のぞいた本人にだけ、中身の札が見える
        const p = s.prop('card', c.x, c.y, 14, { kind: ev.kind, k: 0 });
        await tw.go(220, (t) => { p.k = 1.1 * t; p.z = 14 + 62 * t; }, back);
        await tw.wait(950);
        await tw.go(180, (t) => { p.k = 1.1 * (1 - t); p.z = 76 - 62 * t; }, lin);
        s.props.delete(p);
      } else await tw.wait(200);
      await tw.go(200, (t) => { c.z = 9 * (1 - t); c.rot = 0.06 * (1 - t); });
      return;
    }
    case 'drift': {
      const c = s.crate(ev.at, { t: 'C', n: -1, up: false, seen: 0 });
      const side = wx(ev.at) >= s.cam.x ? 1 : -1;
      s.crates.set(ev.at, c);
      c.p = 0;
      snd('drift');
      const x = c.x;
      await tw.go(780, (t) => { c.x = x + side * 330 * (1 - t); c.rot = side * 0.35 * (1 - t) + Math.sin(t * 10) * 0.05 * (1 - t); c.a = Math.min(1, t * 2.4); }, out);
      c.rot = 0;
      s.ripple(c.x, c.y);
      await tw.go(200, (t) => { c.p = t; });
      s.frame();
      return;
    }
    case 'nodrift':
      if (ev.why !== 'fog' && ev.seats.includes(g.host.me)) g.note(ev.why === 'port' ? '港がないので、箱は流れ着かない' : 'もう、箱の流れ着く場所がない', 'float');
      return;
    case 'turn': {
      disp.phase = { t: 'turn', half: ev.half, i: 0, seat: ev.seat, step: 0, from: p!.at, net: ev.net, dealt: [], sub: null, pitches: [], refused: [] };
      void s.mist(false);
      void s.turnTo(ev.half ? 'pm' : 'am');
      s.whole();
      s.point(ev.seat);
      g.bump();
      if (ev.seat === g.host.me) snd('turn');
      if (d) await s.nudge(d, 0.15);
      if (ev.net && d) { snd('net'); await s.shiver(d); await tw.go(260, (t) => { d.net = 1 - t; }); p!.snare = -1; }
      return;
    }
    case 'walk': {
      if (!d || !p) return;
      for (const c of ev.path) {
        d.cell = c;
        p.at = c;
        const [x, y] = s.stand(seat, c);
        snd('hop');
        await s.hop(d, x, y);
      }
      await s.settle();
      return;
    }
    case 'take': {
      const c = s.crates.get(ev.at);
      if (!c || !d || !p) return;
      startle(g, ev.at, seat);
      snd('take');
      await s.pull(c, by(110, 420));
      await Promise.all([fetch(g, c, d, ev.kind), s.nudge(d, 0.18)]);
      if (ev.kind === 'G' || (ev.kind && ev.kind === p.wish)) { snd('gold'); s.burst('spark', d.x, d.y, 100, 7, 0.7, 0.55); s.mood(d, 1); }
      p.hand.push(ev.kind ? idOf(ev.kind) : -1);
      g.bump();
      s.frame();
      return;
    }
    case 'float': {
      if (d) void s.nudge(d, 0.14);
      void giveWay(g, ev.at);
      await Promise.all(ev.at.map(async (c, i) => {
        await tw.wait(i * by(130, 420));
        const b = s.crate(c, { t: 'C', n: -1, up: false, seen: 0 });
        void tw.wait(250).then(() => snd('splash'));
        await s.land(b, 120);
      }));
      s.frame();
      return;
    }
    case 'use': {
      if (!d || !p) return;
      p.hand.pop();
      g.bump();
      const k = ev.kind;
      if (k === 'W' || k === 'F') { snd('card'); await lift(g, d, 'card', { kind: k, k: by(0.7, 0.94) }, by(300, 800)); return; }
      if (k === 'X' && ev.at !== undefined) {
        snd('card');
        await lift(g, d, 'card', { kind: k, k: by(0.7, 0.94) }, by(300, 800));
        snd('cannon');
        s.puff(d.x, d.y, 60, 6, 0.9);
        void s.nudge(d, 0.24);
        startle(g, ev.at, seat);
        await toss(g, 'ball', [d.x, d.y, 60], [wx(ev.at), wy(ev.at), 8], 620, 130, { k: 0.8 });
        snd('boom');
        await gone(g, ev.at, 'smash');
        s.frame();
        return;
      }
      if (k === 'A' && ev.who !== undefined) {
        const e = s.dolls[ev.who]!;
        snd('card');
        await lift(g, d, 'card', { kind: k, k: by(0.7, 0.94) }, by(120, 700));
        snd('throw');
        void s.nudge(d, 0.2);
        const n = s.prop('net', d.x, d.y, 60, { k: 0.12 });
        const [x, y] = [d.x, d.y];
        await tw.go(560, (t) => { n.x = x + (e.x - x) * t; n.y = y + (e.y - y) * t; n.z = 60 + Math.sin(t * Math.PI) * 90 - 14 * t; n.k = 0.12 + 0.5 * t; n.rot = t * 3; }, lin);
        s.props.delete(n);
        e.net = 1;
        disp.seats[ev.who]!.snare = 1;
        snd('net');
        s.mood(e, 2, 1900);
        await s.shiver(e);
        return;
      }
      if (k === 'B' && ev.at !== undefined) {
        snd('card');
        await lift(g, d, 'card', { kind: k, k: by(0.7, 0.94) }, by(120, 700));
        const [x, y] = [d.x, d.y];
        const b = s.prop('boat', x, y + 8, 6, { k: 0, front: false });
        snd('boat');
        await tw.go(220, (t) => { b.k = 0.9 * t; d.z = 26 * t; }, back);
        d.cell = p.at = ev.at;
        const [X, Y] = s.stand(seat, ev.at);
        b.kx = X < x ? 1 : -1;
        await tw.go(760, (t) => { d.x = b.x = x + (X - x) * t; d.y = y + (Y - y) * t; b.y = d.y + 8; d.tilt = b.rot = Math.sin(t * 12) * 0.06; }, both);
        d.tilt = 0;
        s.spray(X, Y, 6, 0.6);
        await tw.go(200, (t) => { b.k = 0.9 * (1 - t); d.z = 26 * (1 - t); });
        s.props.delete(b);
        await s.settle();
        return;
      }
      if (k === 'H' && ev.at !== undefined) {
        snd('card');
        await lift(g, d, 'card', { kind: k, k: by(0.7, 0.94) }, by(120, 700));
        startle(g, ev.at, seat);
        await haul(g, d, ev.at, ev.got ?? null, 'hook');
        p.hand.push(ev.got ? idOf(ev.got) : -1);
        s.frame();
        return;
      }
      return;
    }
    case 'harpoon': {
      if (!d || !p) return;
      p.toolUsed = true;
      startle(g, ev.at, seat);
      await haul(g, d, ev.at, ev.kind, 'harpoon');
      p.hand.push(ev.kind ? idOf(ev.kind) : -1);
      s.frame();
      return;
    }
    case 'lay': {
      if (!d || !p) return;
      p.hand.pop();
      snd('card');
      void giveWay(g, [ev.at]);
      await toss(g, 'card', [d.x, d.y, 90], [wx(ev.at), wy(ev.at), 40], 380, 40, { kind: ev.kind, k: by(0.6, 0.9) });
      // 何を置いたのかが読めるだけ、間を取る。床になったら、絵は残らない
      const p2 = s.prop('card', wx(ev.at), wy(ev.at), 40, { kind: ev.kind, k: by(0.6, 0.9) });
      await tw.wait(by(isPlant(ev.kind) ? 60 : 260, 760));
      s.props.delete(p2);
      void tw.wait(200).then(() => snd('splash'));
      await s.land(s.crate(ev.at, { t: 'C', n: idOf(ev.kind), up: true, seen: 0 }), 40);
      s.frame();
      return;
    }
    case 'scrap': {
      if (!d || !p) return;
      p.hand.pop();
      snd('scrap');
      const c = s.prop('card', d.x, d.y, 118, { kind: ev.stuff, k: by(0.6, 0.9) });
      await tw.wait(by(60, 560));
      await tw.go(260, (t) => { c.rot = Math.sin(t * 30) * 0.16; }, lin);
      s.props.delete(c);
      s.burst('splint', d.x, d.y, 118, 9, 0.8, 0.6);
      await tw.wait(120);
      return;
    }
    case 'crane': {
      snd('crane');
      const e = s.dolls[ev.who]!;
      if (!d) return;
      const x = (d.x + e.x) / 2;
      const y = Math.min(d.y, e.y);
      const cards = ev.kinds.map((k, i) => s.prop('card', x + (i - 1) * 62, y, 40, { kind: k, k: 0 }));
      await Promise.all([s.nudge(d, 0.2), s.nudge(e, 0.2), ...cards.map((c, i) => tw.wait(i * 130).then(() => tw.go(380, (t) => { c.k = 0.72 * t; c.z = 40 + 100 * t; }, back)))]);
      await tw.wait(g.brief ? 700 : 1500);
      await tw.go(200, (t) => { for (const c of cards) c.k = 0.72 * (1 - t); });
      for (const c of cards) s.props.delete(c);
      return;
    }
    case 'cranePick': {
      if (!d || !p) return;
      snd('card');
      p.hand.push(idOf(ev.kind));
      p.toolUsed = p.toolUsed || false;
      await lift(g, d, 'card', { kind: ev.kind, k: by(0.8, 0.94) }, by(420, 700));
      g.bump();
      return;
    }
    case 'craneEnd': return;
    case 'dive': {
      if (!d || !p) return;
      p.toolUsed = true;
      const side = around(p.at).find((c) => !disp.floors[c]) ?? p.at;
      snd('hop');
      await s.hop(d, wx(side), wy(side) + 16, 60, 320);
      d.off = true;
      snd('splash');
      s.spray(wx(side), wy(side) + 10, 16, 1.2);
      await tw.wait(300);
      s.ripple(wx(side), wy(side));
      await tw.wait(420);
      return;
    }
    case 'divePick': {
      if (!d || !p) return;
      d.off = false;
      snd('splash');
      s.spray(d.x, d.y - 6, 12, 1);
      const [x, y] = s.stand(seat, p.at);
      await s.hop(d, x, y, 70, 320);
      p.hand.push(ev.kind ? idOf(ev.kind) : -1);
      g.bump();
      const [n, o] = cardProp(ev.kind);
      await lift(g, d, n, { ...o, k: ev.kind ? 0.9 : 0.44 }, by(520, 700));
      return;
    }
    case 'craneAsk': case 'dealOpen': case 'pitch': {
      if (!d) return;
      snd('talk');
      g.hush(seat, ev.e === 'craneAsk' ? 'いっしょに揚げないか。' : ev.e === 'pitch' ? 'いい話がある。' : '取引しないか。');
      await s.nudge(d, 0.1);
      return;
    }
    case 'craneNo': g.chat(ev.who, 'refuse'); snd('no'); return;
    case 'dealTurn': return;
    case 'dealShut': if (ev.by !== g.host.me) g.chat(ev.by, 'refuse'); snd('no'); return;
    case 'deal': {
      const e = s.dolls[ev.who]!;
      if (!d) return;
      snd('deal');
      const throwAll = async (from: Doll, to: Doll, x: { cards: (Kind | null)[]; water: number; food: number }): Promise<void> => {
        const list: [string, Partial<Prop>][] = [...x.cards.map(cardProp), ...Array<[string, Partial<Prop>]>(x.water).fill(['drop', { k: 0.8 }]), ...Array<[string, Partial<Prop>]>(x.food).fill(['tin', { k: 0.8 }])];
        await Promise.all(list.map(async ([n, o], i) => {
          await tw.wait(i * 160);
          await toss(g, n, [from.x, from.y, 84], [to.x, to.y, 84], 760, 80, o, 0.6);
        }));
      };
      await Promise.all([throwAll(d, e, ev.gave), throwAll(e, d, ev.got)]);
      const q = disp.seats[ev.who]!;
      p!.water += ev.got.water - ev.gave.water;
      p!.food += ev.got.food - ev.gave.food;
      q.water += ev.gave.water - ev.got.water;
      q.food += ev.gave.food - ev.got.food;
      g.bump();
      s.mood(d, 1, 1200);
      s.mood(e, 1, 1200);
      g.chat(ev.who, 'deal');
      return;
    }
    case 'mail': {
      if (!d || !p) return;
      const b = await boatIn(g);
      if (p.hand.length && (ev.kind || seat !== g.host.me)) {
        snd('card');
        await toss(g, 'note', [d.x, d.y, 80], [b.x, b.y, 30], 620, 90, { k: 0.9 }, 0.5);
        p.hand.pop();
        p.mail = ev.kind ? idOf(ev.kind) : 0;
        snd('stamp');
      }
      g.bump();
      return;
    }
    case 'nomail': if (d) { s.mood(d, 3, 1600); snd('no'); await s.shiver(d); } return;
    case 'book': {
      if (!d || !p) return;
      p.booked = ev.ok ? 'yes' : 'no';
      g.bump();
      if (ev.ok) {
        snd('stamp');
        const f = s.flag(seat);
        await tw.go(260, (t) => { f.k = 0.8 * t; f.z = 60 - 36 * t; }, back);
      } else {
        snd('no');
        s.mood(d, 2, 2200);
        await s.shiver(d, 600);
      }
      return;
    }
    case 'trim': {
      if (!d || !p) return;
      snd('splash');
      await Promise.all(ev.kinds.map((k, i) => tw.wait(i * 90).then(() => toss(g, 'card', [d.x, d.y, 84], [d.x + 70, d.y + 30, 0], 420, 50, { kind: k, k: 0.42 }, 2))));
      p.hand.length = Math.max(0, p.hand.length - ev.kinds.length);
      s.spray(d.x + 70, d.y + 30, 5, 0.6);
      g.bump();
      return;
    }
    case 'dusk': {
      disp.phase = { t: 'dusk', step: 'work', need: [], ans: [] };
      s.point(-1);
      void boatOut(g);
      await rest(g);
      g.banner({ t: 'dusk' });
      snd('dusk');
      s.whole();
      await Promise.all([s.turnTo('dusk', 1100), tw.wait(g.brief ? 1050 : BOARD.dusk)]);
      await clear(g);
      return;
    }
    case 'work': {
      const c = s.crates.get(ev.at);
      if (!d || !c) return;
      snd('work');
      await tw.go(by(300, 560), (t) => { c.glow = Math.sin(t * Math.PI); c.z = Math.sin(t * Math.PI) * 8; }, lin);
      c.glow = c.z = 0;
      if (ev.plant === 'T') {
        const [n, o] = cardProp(ev.kind);
        await toss(g, n, [c.x, c.y, 10], [d.x, d.y, 96], 420, 40, o);
        p!.hand.push(ev.kind ? idOf(ev.kind) : -1);
        g.bump();
      }
      return;
    }
    case 'meal': {
      if (!d || !p) return;
      const [w, f] = [p.water - ev.water, p.food - ev.food];
      p.water = ev.water;
      p.food = ev.food;
      p.tired = ev.tired;
      g.bump();
      snd('eat');
      await Promise.all([icons(g, d, Math.max(0, w), Math.max(0, f), false), s.nudge(d, 0.08)]);
      if (ev.lack) {
        d.base = ev.tired >= 2 ? 3 : 0;
        s.mood(d, 3, 1900);
        snd('tired');
        g.hush(seat, ev.lack > 1 ? '水も、食べ物もない。' : w > 0 ? '食べ物がない。' : '水がない。');
        await s.shiver(d);
      }
      return;
    }
    case 'heal': {
      if (!d || !p) return;
      p.water--; p.food--; p.tired--;
      g.bump();
      snd('heal');
      s.burst('spark', d.x, d.y, 80, 5, 0.6, 0.5);
      s.mood(d, 1, 1000);
      await s.nudge(d, 0.1);
      return;
    }
    case 'die': {
      disp.phase = { t: 'night', die: ev.n, need: ev.seats };
      g.bump();
      await rest(g);
      await s.turnTo('storm', 900);
      snd('thunder');
      void s.lightning();
      g.banner({ t: 'die', n: ev.n, seats: ev.seats });
      snd('dice');
      // 目が止まってから、だれの島かを読めるだけ待つ
      await tw.wait(g.brief ? 1900 : ev.n ? BOARD.die : BOARD.die - 800);
      await clear(g);
      const i = ev.seats[Math.floor(Math.random() * ev.seats.length)];
      if (i !== undefined) g.chat(i, 'storm');
      return;
    }
    case 'storm': {
      snd('wash');
      if (Math.random() < 0.5) void s.lightning();
      g.disp.seats.forEach((q, i) => { if (around(ev.at).includes(q.at)) s.mood(s.dolls[i], 2, 1200); });
      await gone(g, ev.at, 'wash', ev.kind);
      s.frame();
      return;
    }
    case 'split': case 'join': {
      s.ripple(wx(ev.at), wy(ev.at));
      snd(ev.e);
      const text = g.told() ? null : g.isle(ev);
      if (text) g.note(text, ev.e === 'split' ? 'split' : 'link');
      return;
    }
    case 'over': await finale(g, ev.result); return;
    default: return;
  }
}

/** 綱で引き寄せる */
async function haul(g: Game, d: Doll, at: number, kind: Kind | null, how: 'hook' | 'harpoon'): Promise<void> {
  const { stage: s } = g;
  const c = s.crates.get(at);
  if (!c) return;
  snd(how === 'hook' ? 'throw' : 'harpoon');
  void s.nudge(d, 0.2);
  const r = { x0: d.x, y0: d.y - 52, x1: d.x, y1: d.y - 52, a: 1 };
  s.ropes.add(r);
  await s.tw.go(260, (t) => { r.x1 = d.x + (c.x - d.x) * t; r.y1 = d.y - 52 + (c.y - d.y + 52) * t; }, lin);
  snd('take');
  await s.pull(c);
  const [x, y] = [c.x, c.y];
  await s.tw.go(420, (t) => { c.x = x + (d.x - x) * t * 0.72; c.y = y + (d.y - y) * t * 0.72; c.z = 6; r.x1 = c.x; r.y1 = c.y - 6; }, both);
  s.ropes.delete(r);
  await fetch(g, c, d, kind);
}

/** 荷を預かる小舟と、つないだマス */
const BOAT = new WeakMap<Game, { b: Prop; cell: number }>();
/** 小舟をつなぐ所。SOSから数えて、いちばん近い空いた海 */
function berth(g: Game, not: number[] = []): number {
  const seen = new Set([SOS]);
  for (const c of seen) {
    for (const n of [c + 1, c - 1, c + 256, c - 256]) {
      if (seen.has(n)) continue;
      if (!g.disp.floors[n] && !g.stage.crates.has(n) && !not.includes(n)) return n;
      seen.add(n);
    }
  }
  return SOS + 1;
}
/** 島の外側の向き */
const away = (cell: number): number => (wx(cell) < wx(SOS) ? -1 : 1);
async function boatIn(g: Game): Promise<Prop> {
  const was = BOAT.get(g);
  if (was) return was.b;
  const { stage: s } = g;
  const cell = berth(g);
  const [x, y, dir] = [wx(cell), wy(cell) + 6, away(cell)];
  const b = s.prop('boat', x + dir * 430, y, 0, { k: 1, kx: dir, front: false, keep: true });
  BOAT.set(g, { b, cell });
  snd('bell');
  await s.tw.go(1100, (t) => { b.x = x + dir * 430 * (1 - t); b.rot = Math.sin(t * 14) * 0.05 * (1 - t); }, out);
  return b;
}
/** つないだ所に箱が来るなら、よける */
async function giveWay(g: Game, cells: number[]): Promise<void> {
  const o = BOAT.get(g);
  if (!o || !cells.includes(o.cell)) return;
  const { b } = o;
  o.cell = berth(g, cells);
  const [x0, y0, x1, y1] = [b.x, b.y, wx(o.cell), wy(o.cell) + 6];
  await g.stage.tw.go(620, (t) => { b.x = x0 + (x1 - x0) * t; b.y = y0 + (y1 - y0) * t; b.rot = Math.sin(t * 12) * 0.05 * (1 - t); }, both);
}
async function boatOut(g: Game): Promise<void> {
  const o = BOAT.get(g);
  if (!o) return;
  BOAT.delete(g);
  const { stage: s } = g;
  const { b } = o;
  const dir = away(o.cell);
  s.props.add(b);
  const x = b.x;
  b.kx = -dir;
  await s.tw.go(1500, (t) => { b.x = x + dir * 620 * t; b.rot = Math.sin(t * 16) * 0.04; }, (t) => t * t);
  s.props.delete(b);
}

/** 乗った人が立つ間隔と、船の大きさ */
const SEATS = 74;
const BIG = 1.5;
/** 迎えの船が来て、乗れる人だけを乗せて帰る。船は、いちばん手前の箱より、さらに手前に着ける */
async function finale(g: Game, result: { lines: { seat: number; saved: boolean }[] }): Promise<void> {
  const { stage: s } = g;
  const { tw } = s;
  if (!g.brief) { music(null); ambience('sea'); }
  const xs = [...s.crates.values()].map((c) => c.x);
  const X = (Math.min(...xs) + Math.max(...xs)) / 2;
  const Y = Math.max(...[...s.crates.values()].map((c) => c.y)) + 264;
  s.point(-1);
  s.berth = { x0: X - 262, x1: X + 262, y0: Y - 180, y1: Y + 108 };
  if (g.brief) s.whole();
  else {
    // 手元はもう使わない。画面いっぱいで見せる
    g.finale = true;
    s.open();
  }
  const from = s.reach() + 290;
  const ship = s.prop('ship', X + from, Y, 0, { k: BIG, front: false, keep: true });
  const hull = s.prop('hull', X + from, Y, 0, { k: BIG, keep: true });
  /** 船を動かす。煙をはき、水をけたてる */
  let puff = 0;
  const sail = (x: number, rot = 0): void => {
    ship.x = hull.x = x;
    ship.rot = hull.rot = rot;
    if (tw.clock - puff < 190) return;
    puff = tw.clock;
    s.puff(x + 40, Y, 176, 1, 0.9);
    s.puff(x + 106, Y, 176, 1, 0.9);
    s.ripple(x - 150, Y + 30);
  };
  const gold = s.turnTo('dawn', 2000);
  g.caption('迎えの船が来た。');
  snd('horn');
  await Promise.all([gold, tw.go(BOARD.ship, (t) => sail(X + from * (1 - t), Math.sin(t * 9) * 0.01), out)]);
  if (g.gone) return;
  snd('bell');
  // 停まっている間は、船べりに波が寄せる
  let moored = true;
  void (async () => { for (let n = 0; moored && !g.gone && !tw.rush; n++) { s.ripple(X + [-120, 70, -30, 150][n % 4]!, Y + 88); await tw.wait(760); } })();
  await tw.wait(500);
  // SOSに近い人から順に、左から乗る。船べりに足がかくれる高さに立たせる
  const far = (i: number): number => dist(g.disp.seats[i]!.at, SOS);
  const crew = result.lines.filter((l) => l.saved).map((l) => l.seat).sort((a, b) => far(a) - far(b) || s.dolls[a]!.x - s.dolls[b]!.x);
  for (const [n, i] of crew.entries()) {
    // 見終わる前に、次の対局が始まることがある
    if (g.gone) return;
    const d = s.dolls[i]!;
    const [dx, dy] = [16 + (n - (crew.length - 1) / 2) * SEATS, (DECK - 130) * BIG + 17];
    g.caption(`${g.name(i)}が乗った。`, [i]);
    s.mood(d, 1, 60_000);
    snd('hop');
    void tw.go(700, (t) => { d.k = 1 - 0.12 * t; }, lin);
    await s.hop(d, X + dx, Y + dy, 170, 700);
    d.on = { p: ship, dx, dy };
    snd('gold');
    s.burst('spark', X + dx, Y + dy, 90, 6, 0.6, 0.5);
    if (n === crew.length - 1) g.chat(crew.find((k) => k !== g.host.me) ?? i, 'ship');
    await tw.wait(g.brief ? 100 : 560);
  }
  const left = result.lines.filter((l) => !l.saved).map((l) => l.seat);
  if (left.length && !g.gone) {
    const worn = left.filter((i) => g.disp.seats[i]!.booked === 'yes');
    const text = `${crew.length ? `${left.map((i) => g.name(i)).join('と')}は` : 'だれも'}乗れなかった。${!worn.length ? 'SOSまで床がつながっていない。' : worn.length === left.length ? '疲れがたまっている。' : ''}`;
    g.caption(text, left);
    snd('no');
    for (const i of left) { s.mood(s.dolls[i], 2, 60_000); void s.shiver(s.dolls[i]!); g.chat(i, 'left'); }
    await tw.wait(g.brief ? 700 : read(text) + 300);
  }
  if (g.gone) return;
  g.caption(crew.length ? '船が出る。' : '船は、だれも乗せずに帰っていく。', crew);
  snd('horn');
  moored = false;
  await tw.go(3200, (t) => sail(X - from * t, Math.sin(t * 12) * 0.008), (t) => t * t);
  for (const i of crew) { const d = s.dolls[i]!; d.off = true; d.on = null; }
  s.props.delete(ship);
  s.props.delete(hull);
  await tw.wait(g.brief ? 200 : 700);
  if (!g.brief && !g.gone) music(g.host.me < 0 || crew.includes(g.host.me) ? 'win' : 'lose');
}
