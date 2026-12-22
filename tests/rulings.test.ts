// 計画書 15・16節の裁定集30例と、18節の道具の裁定。
import { describe, expect, test } from 'vitest';
import {
  boatCells, canDive, cannonCells, craneSeats, dealSeats, driftCells, harpoonCells, hookCells,
  plantCells, sameIsle, snareSeats, stormCells, supply, takeable, waiting,
} from '../src/rules/can.ts';
import { KIND_OF } from '../src/rules/cards.ts';
import { apply, choose } from '../src/rules/flow.ts';
import { islands } from '../src/rules/grid.ts';
import { look, lookEv } from '../src/rules/look.ts';
import type { State, Terms } from '../src/rules/state.ts';
import { Table, spot } from './table.ts';

const cells = (a: number[]): number[] => [...a].sort((x, y) => x - y);
const spots = (...a: string[]): number[] => cells(a.map(spot));

describe('盤面が変わる場面', () => {
  test('01 SOSとの間のD3には漂着しない。02 自分の手番なら浮かべて、つなげてよい', () => {
    const t = new Table();
    t.board({ C2: '?W' });
    t.move(1, 'D4');
    expect(driftCells(t.s, spot('D2'))).not.toContain(spot('D3'));
    expect(cells(driftCells(t.s, spot('D2')))).toEqual(spots('D1', 'E2'));
    t.turn(0);
    expect(dealSeats(t.s, 0)).toEqual([]);
    t.do(0, { c: 'float', at: [spot('D3')] });
    expect(dealSeats(t.s, 0)).toEqual([1]);
  });
  test('03 片方の港の周りが埋まっていても、もう片方の港の隣が優先', () => {
    const t = new Table();
    // 北の港の周りは全部埋まり、南の港とは SOS 経由でつながっている
    t.board({ D1: 'W', C2: 'W', E2: 'W', D3: 'W', D5: 'W', C6: 'W' });
    expect(cells(driftCells(t.s, spot('D2')))).toEqual(spots('D7', 'E6'));
  });
  test('04 難破船の1枚目で港の隣が埋まったら、2枚目は岸辺を探し直す', () => {
    const t = new Table({ n: 2, skies: ['wreck'] });
    t.board({ D1: '?W', C2: '?W', D3: '?W', D5: '?W', C6: '?W', D7: '?W', E6: '?W' });
    t.do(0, { c: 'tool', tool: 'dive' });
    t.do(1, { c: 'tool', tool: 'dive' });
    expect(driftCells(t.s, spot('D2'))).toEqual([spot('E2')]);
    t.do(0, { c: 'drift', at: spot('E2') });
    const next = driftCells(t.s, spot('D2'));
    expect(next).toContain(spot('F2'));
    expect(next.length).toBeGreaterThan(3);
  });
  test('05 港のない有人島はイベントだけ。無人の港には何も起きない', () => {
    const t = new Table({ n: 2, skies: ['rain'] });
    t.board({});
    t.move(0, 'D4').move(1, 'D4');
    const before = supply(t.s);
    t.do(0, { c: 'tool', tool: 'dive' });
    t.do(1, { c: 'tool', tool: 'dive' });
    expect(t.log.filter((e) => e.e === 'sky')).toHaveLength(1);
    expect(t.log.filter((e) => e.e === 'nodrift')).toMatchObject([{ why: 'port' }]);
    expect(supply(t.s)).toBe(before);
    expect(t.s.phase.t).toBe('turn');
  });
  test('港のない島に来た難破船には、何も流れ着かない印が付く', () => {
    const t = new Table({ n: 2, skies: ['wreck', 'wreck'] });
    t.board({ C2: '?W' });
    t.move(1, 'D4');
    t.do(0, { c: 'tool', tool: 'dive' });
    t.do(1, { c: 'tool', tool: 'dive' });
    t.toNoon();
    const wrecks = t.log.filter((e) => e.e === 'sky');
    expect(wrecks).toEqual([{ e: 'sky', seats: [0], sky: 'wreck' }, { e: 'sky', seats: [1], sky: 'wreck', dry: true }]);
    expect(t.log.filter((e) => e.e === 'nodrift')).toMatchObject([{ seats: [1], why: 'port' }]);
  });
  test('06 唯一の橋を取ったら、離れた相手とは通常取引できない', () => {
    const t = new Table();
    t.board({ D3: '?G', D5: 'W' });
    t.turn(0);
    expect(dealSeats(t.s, 0)).toEqual([1]);
    const ev = t.do(0, { c: 'take', at: spot('D3') });
    expect(ev.some((e) => e.e === 'split')).toBe(true);
    expect(dealSeats(t.s, 0)).toEqual([]);
    expect(() => t.trade(0, 1, ['G'])).toThrow('同じ島');
  });
  test('07 前の人が橋を壊して港だけになったら、次の人の被害は消える', () => {
    const t = new Table({ n: 2, dice: [6] });
    t.board({ D3: 'W', C2: 'R', D5: 'W' });
    t.idle((s) => s.phase.t !== 'night');
    expect(waiting(t.s)).toEqual([0]);
    t.do(0, { c: 'storm', at: spot('D5') });
    // 南の島には港だけ。対岸の施設は選べず、次の人にも回らない
    expect(stormCells(t.s, 1)).toEqual([]);
    expect(t.log.filter((e) => e.e === 'calm')).toMatchObject([{ seat: 1 }]);
    expect(t.log.filter((e) => e.e === 'storm')).toHaveLength(1);
  });
  test('08 人が乗っている施設も使えるが、取り外しと破壊はできない', () => {
    const t = new Table({ n: 3 });
    t.board({ E2: 'R', D3: 'W' });
    t.move(1, 'E2').move(2, 'E2');
    expect(plantCells(t.s, spot('D2'))).toEqual([spot('E2')]);
    t.turn(0);
    expect(takeable(t.s, spot('D2'))).toEqual([spot('D3')]);
    expect(cannonCells(t.s, spot('D2'))).toEqual([spot('D3')]);
    expect(stormCells(t.s, 0)).toEqual([spot('D3')]);
  });
});

describe('手札使用と移動', () => {
  test('09 固定床は引き鉤で取れない。10 間が床なら引けないが、小型砲なら狙える', () => {
    const t = new Table();
    t.board({ E2: '?W', F2: '?W' });
    t.deal(0, 'HX');
    t.turn(0);
    expect(hookCells(t.s, spot('D2'))).toEqual([]);
    expect(() => t.do(0, { c: 'use', card: t.card(0, 'H'), at: spot('D4') })).toThrow();
    expect(() => t.do(0, { c: 'use', card: t.card(0, 'H'), at: spot('F2') })).toThrow();
    expect(t.hand(0)).toBe('HX');
    expect(cannonCells(t.s, spot('D2'))).toContain(spot('F2'));
  });
  test('11 同じマスの人にも投げ網をかけられる。12 網は翌日まで残り、行動と渡し舟は妨げない', () => {
    const t = new Table();
    t.board({ D3: 'W', D5: 'W' });
    t.move(1, 'D2');
    t.deal(0, 'A');
    t.deal(1, 'B');
    t.turn(0, 2, 1);
    expect(snareSeats(t.s, 0)).toEqual([1]);
    t.do(0, { c: 'use', card: t.card(0, 'A'), who: 1 });
    expect(snareSeats(t.s, 0)).toEqual([]);
    t.do(0, { c: 'end' });
    t.idle((s) => !(s.phase.t === 'turn' && s.phase.seat === 1));
    expect(t.s.day).toBe(3);
    expect(t.s.phase).toMatchObject({ net: true });
    expect(t.s.seats[1]!.snare).toBe(-1);
    const here = t.s.seats[1]!.at;
    expect(() => t.do(1, { c: 'walk', to: spot('D3') })).toThrow('網');
    t.do(1, { c: 'gather', what: 'water' });
    t.do(1, { c: 'use', card: t.card(1, 'B'), at: boatCells(t.s, here)[0]! });
    expect(t.s.seats[1]!.at).not.toBe(here);
  });
  test('13 解体で水筒が出ても床になるだけで、水は増えない', () => {
    const t = new Table();
    t.board({});
    t.deal(0, 'H');
    t.s.deck.unshift(t.grab('W'));
    t.s.seats[0]!.water = 1;
    t.turn(0);
    t.do(0, { c: 'scrap', card: t.card(0, 'H') });
    expect(() => t.do(0, { c: 'end' })).toThrow('先に');
    t.do(0, { c: 'build', at: spot('E2') });
    expect(t.at('E2')).toBe('W');
    expect(t.s.seats[0]!.water).toBe(1);
    expect(t.hand(0)).toBe('');
  });
  test('14 取った施設を同じ場所へ戻せる。間の機会だけ道が切れる', () => {
    const t = new Table();
    t.board({ D3: 'R', D5: 'W' });
    t.turn(0);
    t.do(0, { c: 'take', at: spot('D3') });
    expect(dealSeats(t.s, 0)).toEqual([]);
    t.do(0, { c: 'lay', card: t.card(0, 'R'), at: spot('D3') });
    expect(dealSeats(t.s, 0)).toEqual([1]);
  });
  test('15 引き鉤で得た無線機は、その番には使えないが、通常の取引で渡せる', () => {
    const t = new Table();
    t.board({ C2: 'W', B2: 'W', D3: 'W', F2: 'L', D5: 'W' });
    t.deal(0, 'H');
    t.turn(0);
    t.do(0, { c: 'use', card: t.card(0, 'H'), at: spot('F2') });
    expect(t.hand(0)).toBe('L');
    expect(() => t.trade(0, 1, ['', 1], [''], t.card(0, 'L'))).toThrow('もう使いました');
    t.trade(0, 1, ['L']);
    expect(t.hand(1)).toBe('L');
  });
});

describe('受け渡しと山札', () => {
  const together = (n = 2): Table => {
    const t = new Table({ n });
    t.board({ D3: 'W', D5: 'W', E4: 'W' });
    return t;
  };
  test('16 手番の人が加わらない取引はできない', () => {
    const t = together(3);
    t.turn(0);
    t.s.seats[1]!.water = 1;
    expect(() => t.trade(1, 2, ['', 0, 1], ['', 1])).toThrow('ほかの人の番');
    // 手番の人になら、持ちかけることはできる
    expect(() => t.do(1, { c: 'pitch', terms: t.terms(1, ['', 0, 1], ['', 1]) })).toThrow('食料が3');
    t.s.seats[0]!.food = 1;
    t.do(1, { c: 'pitch', terms: t.terms(1, ['', 0, 1], ['', 1]) });
    t.agree(0, 1);
    expect([t.s.seats[0]!.food, t.s.seats[1]!.water]).toEqual([2, 2]);
    expect(() => t.trade(0, 1, ['', 0, 1])).toThrow('次の行動');
  });
  test('17 受け取ると水が4になる取引は成立せず、何も動かない', () => {
    const t = together();
    t.deal(0, 'G');
    t.s.seats[1]!.water = 3;
    t.turn(0);
    expect(() => t.trade(0, 1, ['G', 1])).toThrow('水が3');
    expect(t.hand(0)).toBe('G');
    // 相手も水を出せば、差し引きで考える
    t.trade(0, 1, ['G', 1], ['', 1]);
    expect([t.hand(0), t.hand(1), t.s.seats[0]!.water, t.s.seats[1]!.water]).toEqual(['', 'G', 3, 3]);
  });
  test('18 裏で渡した札が約束と違っても有効。同じ相手とは次の機会まで取引できない', () => {
    const t = together();
    t.deal(0, 'H');
    t.turn(0);
    t.do(0, { c: 'walk', to: spot('D3') });
    t.do(0, { c: 'deal', who: 1, terms: t.terms(0, ['H'], [''], 'F') });
    // 相手の画面では、伏せた札の中身は分からず、言い分だけが見える
    const seen = look(t.s, 1).phase;
    expect(seen.t === 'turn' && seen.sub?.t === 'deal' && seen.sub.terms.give.cards).toEqual([{ id: -1, up: false, as: 'F' }]);
    t.agree(1, 0);
    expect(t.hand(1)).toBe('H');
    expect(() => t.trade(0, 1, ['', 1])).toThrow('次の行動');
    // 取引をしたら、もう歩き直しはできない
    expect(() => t.do(0, { c: 'walk', to: spot('D4') })).toThrow();
    t.s.seats[1]!.water = 0;
    t.do(0, { c: 'rest' });
    t.trade(0, 1, ['', 1]);
  });
  test('19 無線機を断られても札も枠も残る', () => {
    const t = new Table();
    t.board({});
    t.deal(0, 'LW');
    t.s.seats[0]!.food = 2;
    t.turn(0);
    expect(() => t.trade(0, 1, ['L'], [''], t.card(0, 'L'))).toThrow('無線機');
    t.do(0, { c: 'deal', who: 1, radio: t.card(0, 'L'), terms: t.terms(0, ['W'], ['', 0, 1]) });
    expect(() => t.do(0, { c: 'agree', who: 1, ver: 1, cards: [] })).toThrow('待っています');
    t.do(1, { c: 'leave' });
    expect(t.hand(0)).toBe('LW');
    t.do(0, { c: 'use', card: t.card(0, 'W') });
    expect(t.hand(0)).toBe('L');
  });
  test('19b 無線機の取引が成立すると、島を越えて渡り、枠を使う', () => {
    const t = new Table();
    t.board({});
    t.deal(0, 'LG');
    t.turn(0);
    t.trade(0, 1, ['G'], [''], t.card(0, 'L'));
    expect([t.hand(0), t.hand(1)]).toEqual(['', 'G']);
    expect(sameIsle(t.s, 0, 1)).toBe(false);
    expect(t.s.phase).toMatchObject({ step: 3, sub: null });
  });
  test('20 6枚から1枚を預けると5枚。見送ると1枚捨てる', () => {
    for (const post of [true, false]) {
      const t = together();
      t.deal(0, 'GGWWF');
      t.turn(0, 5, 1);
      t.do(0, { c: 'take', at: spot('D3') });
      // 道を戻してから受付へ
      t.do(0, { c: 'lay', card: t.card(0, 'F'), at: spot('D3') });
      t.deal(0, 'H');
      t.do(0, { c: 'end' });
      expect(t.s.phase).toMatchObject({ t: 'turn', sub: { t: 'mail' } });
      t.do(0, { c: 'mail', card: post ? t.card(0, 'G') : null });
      expect(t.s.phase.t === 'trim').toBe(!post);
      expect(t.s.seats[0]!.mail >= 0).toBe(post);
    }
  });
  test('21 山0・捨て札1なら、箱は1枚だけ浮かぶ', () => {
    const t = together();
    t.s.pile = [t.s.deck.pop()!];
    t.s.seats[1]!.hand.push(...t.s.deck.splice(0));
    t.turn(0);
    t.do(0, { c: 'float', at: [spot('D1'), spot('E2')] });
    expect([t.at('D1') !== null, t.at('E2')]).toEqual([true, null]);
    expect(supply(t.s)).toBe(0);
  });
  test('22 山も捨て札もなければ解体できない。そのまま置くことはできる', () => {
    const t = together();
    t.deal(0, 'H');
    t.s.seats[1]!.hand.push(...t.s.deck.splice(0));
    t.turn(0);
    expect(() => t.do(0, { c: 'scrap', card: t.card(0, 'H') })).toThrow('山に札がありません');
    expect(() => t.do(0, { c: 'float', at: [spot('D1')] })).toThrow();
    t.do(0, { c: 'lay', card: t.card(0, 'H'), at: spot('D1') });
    expect(t.at('D1')).toBe('H');
  });
  test('23 最終日に引いた6枚目は、整理してから食事になる', () => {
    const t = new Table();
    t.board({ E2: 'T' });
    t.deal(0, 'GGGGG');
    t.s.deck.unshift(t.grab('W'));
    t.s.seats[0]!.water = 0;
    t.turn(0, 10, 1);
    t.do(0, { c: 'end' });
    t.do(0, { c: 'work', at: spot('E2') });
    expect(waiting(t.s)).toEqual([0]);
    t.do(0, { c: 'trim', cards: [t.card(0, 'W')] });
    expect(t.hand(0)).toBe('GGGGG');
    expect(t.s.seats[0]!.tired).toBe(1);
  });
});

describe('食事と船', () => {
  const last = (o: { water?: number; food?: number; tired?: number } = {}): Table => {
    const t = new Table();
    t.board({ D3: 'W', D5: 'W' });
    Object.assign(t.s.seats[0]!, o);
    return t.turn(0, 10, 1);
  };
  test('24 食事の前に両方0なら疲労2。予約があっても助からない', () => {
    const t = last({ water: 0, food: 0 });
    t.do(0, { c: 'end' });
    const p = t.s.phase;
    expect(t.s.seats[0]).toMatchObject({ booked: 'yes', tired: 2 });
    expect(p.t === 'over' && p.result.lines[0]!.saved).toBe(false);
  });
  test('25 食後にもう1組払って疲労1に戻せば助かる', () => {
    const t = last({ water: 2, food: 2, tired: 2 });
    t.do(0, { c: 'end' });
    expect(t.s.phase).toMatchObject({ t: 'dusk', step: 'heal', need: [0] });
    t.do(0, { c: 'heal', yes: true });
    const p = t.s.phase;
    expect(p.t === 'over' && p.result.lines[0]).toMatchObject({ saved: true, tired: -2 });
  });
  test('26 予約した後に橋を壊されても有効。27 孤立したまま受付を過ぎたら取り直せない', () => {
    const t = new Table();
    t.board({ D3: 'W' });
    t.deal(1, 'X');
    t.s.first = 1;
    t.turn(0, 10, 1);
    // 午後は北→南の順にする
    t.s.first = 1;
    t.s.phase = { ...(t.s.phase as Extract<State['phase'], { t: 'turn' }>), i: 0 };
    t.do(0, { c: 'end' });
    expect(t.s.seats[0]!.booked).toBe('yes');
    expect(t.s.phase).toMatchObject({ t: 'turn', seat: 1 });
    t.do(1, { c: 'use', card: t.card(1, 'X'), at: spot('D3') });
    t.do(1, { c: 'end' });
    expect(t.s.seats.map((x) => x.booked)).toEqual(['yes', 'no']);
    expect(t.winners()).toEqual([0]);
  });
  test('28 予約済みの人も、後の番の人から食料を受け取れる', () => {
    const t = new Table();
    t.board({ D3: 'W', D5: 'W' });
    t.s.seats[0]!.food = 0;
    t.s.seats[1]!.food = 3;
    t.turn(0, 10, 1);
    t.s.first = 1;
    t.s.phase = { ...(t.s.phase as Extract<State['phase'], { t: 'turn' }>), i: 0 };
    t.do(0, { c: 'end' });
    t.trade(1, 0, ['', 0, 1]);
    expect(t.s.seats[0]!.food).toBe(1);
  });
  test('29 同点で疲労も同じなら、2人とも勝ち。30 誰も助からなければ勝者なし', () => {
    const t = last();
    t.s.seats.forEach((p) => Object.assign(p, { water: 1, food: 0 }));
    t.s.seats[1]!.booked = 'yes';
    t.do(0, { c: 'end' });
    expect(t.winners()).toEqual([0, 1]);
    const u = last({ water: 0, food: 0 });
    u.s.seats[1]!.booked = 'no';
    u.deal(1, 'GGGGG');
    u.do(0, { c: 'end' });
    expect(u.winners()).toEqual([]);
  });
  test('決め手を使う決まりでは、点も疲労も水と食料も同じなら、SOSに近い人の勝ち', () => {
    const t = last();
    t.s.rule = { ...t.s.rule, tieBreak: true };
    t.s.seats.forEach((p) => Object.assign(p, { water: 1, food: 0 }));
    t.s.seats[1]!.booked = 'yes';
    t.s.seats[1]!.at = spot('D4');
    t.do(0, { c: 'end' });
    expect(t.winners()).toEqual([1]);
  });
});

describe('持ち出し道具', () => {
  test('クレーンの相手には回数の上限がなく、減るのは持ち主の道具だけ', () => {
    const t = new Table({ n: 3 });
    t.board({ D3: 'W', D5: 'W', E4: 'W' });
    t.s.seats.forEach((p) => { p.tool = 'crane'; });
    for (const seat of [0, 2]) {
      t.turn(seat);
      t.do(seat, { c: 'crane', who: 1 });
      t.do(1, { c: 'reply', ok: true });
      for (const i of [seat, 1]) {
        const p = t.s.phase;
        if (p.t !== 'turn' || p.sub?.t !== 'crane') throw new Error();
        t.do(i, { c: 'pick', card: p.sub.cards[0]! });
      }
    }
    expect(t.s.seats[1]!.hand).toHaveLength(2);
    expect(t.s.seats.map((p) => p.toolUsed)).toEqual([true, false, true]);
  });
  test('クレーンを断られたら何も減らない', () => {
    const t = new Table();
    t.board({ D3: 'W', D5: 'W' });
    t.s.seats[0]!.tool = 'crane';
    t.turn(0);
    const n = supply(t.s);
    t.do(0, { c: 'crane', who: 1 });
    t.do(1, { c: 'reply', ok: false });
    expect([supply(t.s), t.s.seats[0]!.toolUsed]).toEqual([n, false]);
    t.do(0, { c: 'gather', what: 'water' });
  });
  test('潜水服は島に一人のときだけ。港がなくてもよい', () => {
    const t = new Table({ n: 3 });
    t.board({ D3: 'W' });
    t.move(2, 'D2');
    expect(canDive(t.s, 0)).toBe(false);
    t.move(2, 'D6').move(0, 'D4');
    t.s.floors[spot('D2')] = { t: 'P', n: 0, up: true, seen: 0 };
    expect(canDive(t.s, 0)).toBe(true);
  });
  test('回収銛は、人の乗った床と無人島の床を狙えない', () => {
    const t = new Table();
    t.board({ E2: 'W', D5: 'W', G2: 'W' });
    // 南は D5 の上。G2 は誰もいない島
    t.move(1, 'D5');
    expect(harpoonCells(t.s, 0)).toEqual([]);
    t.move(1, 'D6');
    expect(harpoonCells(t.s, 0)).toEqual([spot('D5')]);
  });
  test('銛で橋を抜くと、分かれた相手とは取引できない', () => {
    const t = new Table();
    t.board({ D3: '?G', D5: 'W' });
    t.s.seats[0]!.tool = 'harpoon';
    t.turn(0);
    t.do(0, { c: 'harpoon', at: spot('D3') });
    expect(t.hand(0)).toBe('G');
    expect(dealSeats(t.s, 0)).toEqual([]);
    expect(islands(t.s.floors)).toHaveLength(2);
  });
  test('山1・捨て札1なら、潜水服は使えてクレーンは使えない', () => {
    const t = new Table();
    t.board({ D3: 'W', D5: 'W' });
    t.s.pile = [t.s.deck.pop()!];
    t.s.seats[1]!.hand.push(...t.s.deck.splice(1));
    expect(craneSeats(t.s, 0)).toEqual([]);
    expect(canDive(t.s, 0)).toBe(false);
    delete t.s.floors[spot('D3')];
    expect(canDive(t.s, 0)).toBe(true);
    t.s.seats[0]!.tool = 'dive';
    t.turn(0);
    t.do(0, { c: 'dive' });
    const p = t.s.phase;
    if (p.t !== 'turn' || p.sub?.t !== 'dive') throw new Error();
    t.do(0, { c: 'pick', card: p.sub.cards[0]! });
    expect([t.s.deck.length, t.s.pile.length]).toEqual([1, 0]);
  });
  test('道具は5日目と10日目の午前まで。手札の小型砲は午後も使える', () => {
    const t = new Table();
    t.board({ D3: 'W', D5: 'W' });
    t.deal(0, 'X');
    t.s.seats[0]!.tool = 'harpoon';
    t.turn(0, 10, 0);
    apply(structuredClone(t.s), 0, { c: 'harpoon', at: spot('D5') });
    for (const day of [5, 10]) {
      t.turn(0, day, 1);
      expect(() => t.do(0, { c: 'harpoon', at: spot('D5') })).toThrow('期限');
    }
    t.do(0, { c: 'take', at: spot('D3') });
    t.do(0, { c: 'use', card: t.card(0, 'X'), at: spot('D5') });
    expect(t.at('D5')).toBe(null);
  });
});

describe('提案と返事', () => {
  const pair = (): Table => {
    const t = new Table();
    t.board({ D3: 'W', D5: 'W' });
    t.deal(0, 'GF');
    t.deal(1, 'HX');
    return t.turn(0);
  };
  test('空の提案と、相手が持っていない量の要求は出せない', () => {
    const t = pair();
    expect(() => t.trade(0, 1, [''])).toThrow('まだ何も');
    t.s.seats[1]!.water = 0;
    t.s.seats[0]!.water = 0;
    expect(() => t.trade(0, 1, ['F'], ['', 1])).toThrow('相手の水は0');
    expect(() => t.trade(0, 1, ['F'], ['???'])).toThrow('2枚');
  });
  test('条件を変えて返すと、返事をする側が入れ替わる', () => {
    const t = pair();
    t.do(0, { c: 'deal', who: 1, terms: t.terms(0, ['F'], ['H']) });
    expect(waiting(t.s)).toEqual([1]);
    t.do(1, { c: 'counter', terms: t.terms(1, ['H'], ['G']) });
    expect(waiting(t.s)).toEqual([0]);
    expect(() => t.do(0, { c: 'agree', who: 1, ver: 1, cards: [t.card(0, 'G')] })).toThrow('条件が変わりました');
    expect(() => t.do(0, { c: 'agree', who: 1, ver: 2, cards: [t.card(0, 'F')] })).toThrow('違います');
    t.agree(0, 1);
    expect([t.hand(0), t.hand(1)]).toEqual(['FH', 'GX']);
    const ev = t.log.find((e) => e.e === 'deal')!;
    expect(ev).toMatchObject({ seat: 0, who: 1, gave: { cards: ['G'] }, got: { cards: ['H'] } });
  });
  test('「どれでも」を求められたら、点にならない札から先にあてる', () => {
    const t = pair();
    t.deal(1, 'GW');
    const { hand } = t.s.seats[1]!;
    const pick = (want: string): string | null => {
      const x = choose(hand, { cards: [...want] as Terms['want']['cards'], water: 0, food: 0 }, 'H');
      return x && x.map((id) => KIND_OF[id]).join('');
    };
    expect([pick('?'), pick('??'), pick('W?'), pick('?G'), pick('???')]).toEqual(['X', 'XW', 'WX', 'XG', 'XWH']);
    expect([pick('?????'), pick('B?')]).toEqual([null, null]);
    // 選んだ札で、そのまま応じられる
    t.do(0, { c: 'deal', who: 1, terms: t.terms(0, ['F'], ['?W']) });
    t.do(1, { c: 'agree', who: 0, ver: 1, cards: choose(hand, { cards: ['?', 'W'], water: 0, food: 0 }, 'H')! });
    expect([t.hand(0), t.hand(1)]).toEqual(['GWX', 'FGH']);
  });
  test('使っている無線機は、求められても渡す札に入れない', () => {
    const t = pair();
    t.deal(0, 'L');
    const x = choose(t.s.seats[0]!.hand, { cards: ['?', '?'], water: 0, food: 0 }, null, t.card(0, 'L'));
    expect(x!.map((id) => KIND_OF[id])).toEqual(['F', 'G']);
    expect(choose(t.s.seats[0]!.hand, { cards: ['L'], water: 0, food: 0 }, null, t.card(0, 'L'))).toBeNull();
  });
  test('島が分かれたら、持ちかけられていた話も終わる', () => {
    const t = pair();
    t.do(1, { c: 'pitch', terms: t.terms(1, ['H'], ['F']) });
    expect(t.s.phase).toMatchObject({ pitches: [{ who: 1 }] });
    t.do(0, { c: 'take', at: spot('D3') });
    expect(t.s.phase).toMatchObject({ pitches: [] });
  });
  test('断りの文は、読む人から見て「自分」「相手」を使い分ける', () => {
    const t = pair();
    t.s.seats[1]!.water = 3;
    expect(() => t.trade(0, 1, ['', 1])).toThrow('相手の水が3');
    t.s.seats[0]!.water = 3;
    t.s.seats[1]!.water = 2;
    expect(() => t.trade(0, 1, ['F'], ['', 1])).toThrow('自分の水が3');
    t.s.seats[0]!.water = 1;
    t.do(0, { c: 'deal', who: 1, terms: t.terms(0, ['F'], ['', 1]) });
    t.s.seats[1]!.water = 0;
    expect(() => t.agree(1, 0)).toThrow('自分の水は0');
  });
  test('「どれでも1枚」は、何が渡ったか当人どうしにしか見えない', () => {
    const t = pair();
    t.do(0, { c: 'deal', who: 1, terms: t.terms(0, ['F'], ['?']) });
    t.do(1, { c: 'agree', who: 0, ver: 1, cards: [t.card(1, 'X')] });
    const ev = t.log.find((e) => e.e === 'deal')!;
    expect(lookEv(ev, 0)).toMatchObject({ got: { cards: ['X'] } });
    expect(lookEv(ev, 2)).toMatchObject({ gave: { cards: ['F'] }, got: { cards: [null] } });
  });
});
