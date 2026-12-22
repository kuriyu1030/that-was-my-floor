// 結果
import { KIND_OF } from '../rules/cards.ts';
import type { Game } from '../play/game.ts';
import type { ComponentChildren } from 'preact';
import { Card, Flag, Head, Icon, Paper } from './parts.tsx';

/** 対局をふり返る、ひとこと表彰 */
function prizes(g: Game): { text: string; who: number }[] {
  const s = g.stats;
  const top = (f: (x: (typeof s)[number]) => number, min: number): number | null => {
    const v = s.map(f);
    const m = Math.max(...v);
    return m >= min && v.filter((x) => x === m).length === 1 ? v.indexOf(m) : null;
  };
  const list: [number | null, (n: number) => string][] = [
    [top((x) => x.took, 3), (i) => `いちばん床をはがした。${s[i]!.took}枚。`],
    [top((x) => x.lost, 3), (i) => `いちばん足元を持っていかれた。${s[i]!.lost}回。`],
    [top((x) => x.floors, 4), (i) => `いちばん床を張った。${s[i]!.floors}枚。`],
    [top((x) => x.yuka, 2), (i) => `「それ、床なんだけど。」と${s[i]!.yuka}回言った。`],
    [top((x) => x.deals, 2), (i) => `いちばん話をまとめた。${s[i]!.deals}回。`],
    [top((x) => x.shot, 1), () => '人の床を、大砲で撃った。'],
    [top((x) => x.walk, 8), (i) => `いちばん歩いた。${s[i]!.walk}歩。`],
  ];
  const seen = new Set<number>();
  return list.flatMap(([i, f]) => (i === null || seen.has(i) ? [] : (seen.add(i), [{ who: i, text: f(i) }])));
}

/** 点が同じ人がいるのに勝ちが決まった、その決め手 */
function decider(g: Game): string {
  const p = g.view.phase;
  if (p.t !== 'over' || !p.result.winners.length) return '';
  const { lines, winners } = p.result;
  const top = lines[winners[0]!]!;
  const level = lines.filter((l) => l.saved && l.total === top.total);
  if (level.length === winners.length) return '';
  const who = winners.map((i) => g.name(i)).join('と');
  const left = (l: { seat: number }): number => g.view.seats[l.seat]!.water + g.view.seats[l.seat]!.food;
  const fresh = level.filter((l) => l.tired === top.tired);
  const full = fresh.filter((l) => left(l) === left(top));
  const why = full.length > winners.length ? 'SOSの近くにいて、先に船に乗った' : fresh.length === level.length ? '水と食料が多く残った' : fresh.length > winners.length ? '疲れが少なく、水と食料も多い' : '疲れの少ない';
  return `点は同じ。${why}${who}の勝ち。`;
}

export function ResultSheet({ g, foot }: { g: Game; foot: ComponentChildren }) {
  const p = g.view.phase;
  if (p.t !== 'over') return null;
  const me = g.host.me;
  const { lines, winners } = p.result;
  const order = [...lines].sort((a, b) => Number(winners.includes(b.seat)) - Number(winners.includes(a.seat)) || Number(b.saved) - Number(a.saved) || b.total - a.total);
  const mine = me >= 0 ? lines[me] : undefined;
  const drill = !!g.host.lock;
  const head = !winners.length ? 'だれも、帰れなかった。' : winners.includes(me) ? (winners.length > 1 ? '帰れた。引き分け。' : '帰れた。いちばんで。') : mine?.saved ? '帰れた。' : mine ? '船は、行ってしまった。' : '船が出た。';
  return (
    <Paper title={head} wide class="result" foot={foot}>
      {drill && <p class="after">これで、だいたい全部です。あとは、道具と取引と、恨みを買う間合いだけ。細かいことは「遊び方」に載っています。</p>}
      {decider(g) && <p class="after">{decider(g)}</p>}
      <ol class="tops">
        {order.map((l) => (
          <li key={l.seat} class={`${l.saved ? '' : 'lost'} ${winners.includes(l.seat) ? 'win' : ''}`}>
            <Head who={g.host.players[l.seat]!.who} face={winners.includes(l.seat) ? 1 : l.saved ? 0 : 3} size={44} />
            <b><Flag i={l.seat} /><span>{g.host.players[l.seat]!.name}</span>{winners.includes(l.seat) && <Icon n="crown" size={20} class="crown" />}</b>
            {l.seat === me && <small>あなた</small>}
            <strong>{l.saved ? <>{l.total}<small>点</small></> : <small class="no">乗れず</small>}</strong>
          </li>
        ))}
      </ol>
      <ol class="ranks">
        {order.map((l) => {
          const s = g.view.seats[l.seat]!;
          const who = g.host.players[l.seat]!;
          return (
            <li key={l.seat} class={`${l.saved ? '' : 'lost'} ${winners.includes(l.seat) ? 'win' : ''}`}>
              <Head who={who.who} face={winners.includes(l.seat) ? 1 : l.saved ? 0 : 3} size={58} />
              <div class="what">
                <b><Flag i={l.seat} /><span>{who.name}</span>{l.seat === me && <small>あなた</small>}{winners.includes(l.seat) && <Icon n="crown" size={22} class="crown" />}</b>
                <div class="loot">
                  {s.mail >= 0 && <span class="sent"><Card k={KIND_OF[s.mail]!} small wish={KIND_OF[s.mail] === s.wish} /><small>船便 ×2</small></span>}
                  {s.hand.map((id) => <Card key={id} k={id >= 0 ? KIND_OF[id]! : null} small wish={id >= 0 && KIND_OF[id] === s.wish} />)}
                  {!s.hand.length && s.mail < 0 && <small class="dim">手ぶら</small>}
                </div>
                <small class="dim">{!l.saved ? (s.booked === 'yes' ? '疲れがたまって、船に乗れなかった' : 'SOSまで、床がつながっていなかった') : [l.mail ? `船便${l.mail}` : '', l.hand ? `手札${l.hand}` : '', l.tired ? `疲れ${l.tired}` : ''].filter(Boolean).join('、') || (s.hand.length || s.mail >= 0 ? '点になる札はなかった' : '身ひとつで帰った')}</small>
              </div>
              <strong>{l.saved ? <>{l.total}<small>点</small></> : <small class="no">乗れず</small>}</strong>
            </li>
          );
        })}
      </ol>
      <ul class="prizes">{(g.partial || drill ? [] : prizes(g)).slice(0, 4).map((x) => <li key={x.text}><Head who={g.host.players[x.who]!.who} size={34} /><span>{x.text}</span></li>)}</ul>
    </Paper>
  );
}
