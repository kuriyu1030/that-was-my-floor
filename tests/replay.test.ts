// 計画書 13・14節「再現用の一局」。40手番をそのまま指し、毎日の照合値と 16対14 を確かめる。
import { expect, test } from 'vitest';
import type { Kind, Tool } from '../src/rules/cards.ts';
import { Table, spot } from './table.ts';

const N = 0;
const S = 1;

test('再現用の一局が、照合値どおりに 16対14 で終わる', () => {
  const t = new Table({
    n: 2, ports: [0, 1], first: 0,
    deck: 'GLNH NFBX' + 'XWHAG HAFGW LWFBH LTAGL RFXFH BWTGG LGWBG WFF',
    skies: ['shoal', 'wreck', 'rain', 'clear', 'trader', 'shoal', 'fog', 'clear', 'fog', 'trader', 'rain', 'wreck'],
    remix: ['shoal', 'clear', 'fog', 'shoal', 'wreck', 'fog'],
    dice: [2, 3, 2, 3, 1, 4, 2, 4, 2],
  });
  const tool = (seat: number, x: Tool) => t.do(seat, { c: 'tool', tool: x });
  const drift = (seat: number, ...to: string[]) => to.forEach((c) => t.do(seat, { c: 'drift', at: spot(c) }));
  const peek = (seat: number, c: string | null) => t.do(seat, { c: 'peek', at: c ? spot(c) : null });
  const walk = (seat: number, c: string) => t.do(seat, { c: 'walk', to: spot(c) });
  const take = (seat: number, c: string, k: Kind) => {
    const ev = t.do(seat, { c: 'take', at: spot(c) })[0]!;
    expect(ev.only?.[seat]?.kind).toBe(k);
  };
  const float = (seat: number, ...c: string[]) => t.do(seat, { c: 'float', at: c.map(spot) });
  const gather = (seat: number, what: 'water' | 'food') => t.do(seat, { c: 'gather', what });
  const lay = (seat: number, k: Kind, c: string) => t.do(seat, { c: 'lay', card: t.card(seat, k), at: spot(c) });
  const use = (seat: number, k: Kind, o: { at?: string; who?: number } = {}) =>
    t.do(seat, { c: 'use', card: t.card(seat, k), ...(o.at ? { at: spot(o.at) } : {}), ...(o.who !== undefined ? { who: o.who } : {}) });
  const end = (seat: number) => t.do(seat, { c: 'end' });
  const work = (seat: number, c: string | null) => t.do(seat, { c: 'work', at: c ? spot(c) : null });
  const storm = (seat: number, c: string) => t.do(seat, { c: 'storm', at: spot(c) });
  const crane = (seat: number, who: number, mine: Kind, theirs: Kind) => {
    t.do(seat, { c: 'crane', who });
    t.do(who, { c: 'reply', ok: true });
    for (const [i, k] of [[seat, mine], [who, theirs]] as const) {
      const p = t.s.phase;
      if (p.t !== 'turn' || p.sub?.t !== 'crane') throw new Error('クレーンの途中ではない');
      const id = p.sub.cards.find((c) => t.at0(c) === k)!;
      t.do(i, { c: 'pick', card: id });
    }
  };
  /** その日の照合値: 北の水食・手札、南の水食・手札、山の残り */
  const check = (n: string, nh: string, s: string, sh: string, deck: number) => {
    const [a, b] = t.s.seats as [typeof t.s.seats[0], typeof t.s.seats[0]];
    const sort = (x: string) => [...x].sort().join('');
    expect(`${a!.water}/${a!.food}`).toBe(n);
    expect(t.hand(N)).toBe(sort(nh));
    expect(`${b!.water}/${b!.food}`).toBe(s);
    expect(t.hand(S)).toBe(sort(sh));
    expect(a!.tired + b!.tired).toBe(0);
    // 照合値は嵐の後の値。翌朝の漂着で減る前に見る
    return deck;
  };
  // 夜が明けると続けて朝の処理に入るので、山の枚数は最後の嵐の直前に比べる
  const deckIs = (n: number) => expect(t.s.deck.length).toBe(n);

  // 1日目
  tool(N, 'crane'); tool(S, 'dive');
  drift(N, 'D7');
  take(N, 'D3', 'N'); lay(N, 'N', 'D1'); end(N);
  take(S, 'C6', 'F'); t.do(S, { c: 'dive' });
  {
    const p = t.s.phase;
    if (p.t !== 'turn' || p.sub?.t !== 'dive') throw new Error();
    expect(p.sub.cards.map((c) => t.at0(c)).join('')).toBe('WH');
    t.do(S, { c: 'pick', card: p.sub.cards[0]! });
  }
  end(S);
  take(S, 'E6', 'N'); lay(S, 'N', 'E6'); end(S);
  take(N, 'C2', 'G'); end(N);
  work(N, null); work(S, null);
  check('2/2', 'G', '2/2', 'FW', 45); deckIs(45);
  storm(N, 'E2');

  // 2日目
  drift(S, 'C6', 'C7'); drift(N, 'E2');
  take(S, 'C6', 'A'); end(S);
  take(N, 'E2', 'H'); end(N);
  float(N, 'D3', 'E2'); crane(N, S, 'G', 'W'); end(N);
  walk(S, 'D4');
  t.trade(S, N, ['F'], ['', 1]);
  take(S, 'D5', 'B'); use(S, 'B', { at: 'D6' }); end(S);
  work(S, 'E6'); work(N, 'D1');
  check('1/2', 'GHGF', '2/2', 'WAW', 37); deckIs(37);
  storm(S, 'C7'); storm(N, 'E2');

  // 3日目
  peek(N, 'D3'); drift(N, 'E2');
  t.do(S, { c: 'trader', card: null }); drift(S, 'C6');
  take(N, 'E2', 'W'); use(N, 'W'); end(N);
  take(S, 'C6', 'F'); end(S);
  gather(S, 'water'); end(S);
  float(N, 'C2', 'E2'); end(N);
  work(N, 'D1'); work(S, null);
  check('2/2', 'GHGF', '2/1', 'WAWF', 33); deckIs(33);
  storm(N, 'C2');

  // 4日目
  drift(S, 'C6');
  take(S, 'C6', 'L'); lay(S, 'L', 'C6'); end(S);
  take(N, 'E2', 'H'); lay(N, 'H', 'C2'); end(N);
  gather(N, 'food'); end(N);
  gather(S, 'water'); use(S, 'F'); end(S);
  work(S, null); work(N, null);
  check('1/2', 'GGFH', '2/2', 'WAW', 32); deckIs(32);
  storm(S, 'C6'); storm(N, 'C2');

  // 5日目
  peek(N, 'D3'); drift(N, 'E2');
  take(N, 'E2', 'T'); lay(N, 'T', 'E2'); end(N);
  take(S, 'D7', 'X'); end(S);
  float(S, 'D5'); end(S); t.do(S, { c: 'mail', card: t.card(S, 'X') });
  t.do(N, { c: 'rest' }); end(N); t.do(N, { c: 'mail', card: t.card(N, 'G') });
  work(N, 'D1'); work(S, 'E6');
  check('0/2', 'GFH', '1/2', 'WAW', 30); deckIs(30);
  storm(N, 'D3');

  // 6日目
  tool(S, 'crane'); tool(N, 'harpoon');
  t.do(S, { c: 'trader', card: null }); drift(S, 'D7');
  drift(N, 'C2');
  take(S, 'D7', 'G'); use(S, 'W'); end(S);
  take(N, 'C2', 'L');
  t.do(N, { c: 'scrap', card: t.card(N, 'L') }); t.do(N, { c: 'build', at: spot('C2') }); end(N);
  expect(t.at('C2')).toBe('R');
  gather(N, 'water'); t.do(N, { c: 'harpoon', at: spot('D5') }); end(N);
  float(S, 'C6'); end(S);
  work(S, 'E6'); work(N, 'E2');
  check('1/1', 'GFHAX', '2/2', 'AWG', 25); deckIs(25);
  storm(S, 'C6'); storm(N, 'D1');

  // 7日目
  drift(N, 'D1', 'E1'); drift(S, 'C6');
  take(N, 'D1', 'F'); use(N, 'F'); end(N);
  take(S, 'C6', 'B'); end(S);
  gather(S, 'water'); end(S);
  gather(N, 'water'); end(N);
  work(N, null); work(S, null);
  check('1/2', 'GHAXF', '2/2', 'AWGB', 22); deckIs(22);
  storm(N, 'E1');

  // 8日目
  peek(S, 'E7'); drift(S, 'D7');
  take(S, 'D7', 'W'); lay(S, 'B', 'D5'); end(S);
  float(N, 'D3'); end(N);
  gather(N, 'water'); end(N);
  gather(S, 'water'); crane(S, N, 'G', 'G'); end(S);
  t.do(N, { c: 'trim', cards: [t.card(N, 'X')] });
  work(S, 'E6'); work(N, null);
  check('1/1', 'GHAFG', '2/2', 'AWGWG', 17); deckIs(17);
  storm(S, 'D5'); storm(N, 'D3');

  // 9日目
  drift(N, 'D1'); drift(S, 'C6', 'D7');
  take(N, 'D1', 'G'); use(N, 'F'); end(N);
  take(S, 'C6', 'W'); use(S, 'W'); end(S);
  take(S, 'D7', 'B'); use(S, 'B', { at: 'D4' }); end(S);
  float(N, 'D3', 'D1'); use(N, 'A', { who: S }); end(N);
  work(N, 'C2');
  check('1/2', 'GHGG', '2/1', 'AGWGW', 12); deckIs(12);
  storm(N, 'D1');

  // 10日目
  expect(() => walk(S, 'D3')).toThrow('網');
  float(S, 'D5'); use(S, 'A', { who: N }); end(S);
  expect(() => walk(N, 'D3')).toThrow('網');
  gather(N, 'water'); end(N);
  take(N, 'C2', 'R'); end(N);
  expect(t.s.seats[N]!.booked).toBe('yes');
  take(S, 'D3', 'G'); end(S);
  expect(t.s.seats[S]!.booked).toBe('yes');
  work(N, 'E2');
  t.do(N, { c: 'trim', cards: [t.card(N, 'F')] });
  check('1/1', 'GHGGR', '1/0', 'GWGWG', 10); deckIs(10);

  const p = t.s.phase;
  if (p.t !== 'over') throw new Error('終わっていない');
  expect(p.result.lines.map((l) => [l.hand, l.mail, l.tired, l.total])).toEqual([[11, 5, -0, 16], [11, 3, -0, 14]]);
  expect(p.result.winners).toEqual([N]);
  expect(t.log.filter((e) => e.e === 'turn')).toHaveLength(40);
  expect(t.log.filter((e) => e.e === 'die')).toHaveLength(9);
});
