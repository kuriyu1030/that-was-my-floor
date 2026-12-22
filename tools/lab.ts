// 盤面だけを映して見た目を確かめる。?seed=..&steps=..&hour=..&n=..
import { decide } from '../src/cpu/brain.ts';
import { waiting } from '../src/rules/can.ts';
import { apply, start } from '../src/rules/flow.ts';
import { SIX } from '../src/rules/house.ts';
import { look } from '../src/rules/look.ts';
import { create, next, seedRng } from '../src/rules/state.ts';
import { Stage } from '../src/scene/stage.ts';
import type { Hour } from '../src/scene/sea.ts';

const q = new URLSearchParams(location.search);
const n = Number(q.get('n') ?? 4);
const s = create({ n, rule: SIX, seed: q.get('seed') ?? 'lab' });
start(s);
const rng = seedRng('lab');
for (let i = 0; i < Number(q.get('steps') ?? 90) && s.phase.t !== 'over'; i++) {
  const w = waiting(s)[0]!;
  apply(s, w, decide(look(s, w), w, () => next(rng)));
}
const st = new Stage(document.querySelector('canvas')!);
await st.load();
st.sync(look(s, 0), 0, (q.get('who') ?? '0,7,4,5').split(',').map(Number));
st.pad = { t: Number(q.get('pt') ?? 0), r: 0, b: Number(q.get('pb') ?? 0), l: 0 };
st.frame(true);
const hour = (q.get('hour') ?? 'am') as Hour;
st.tw.rush = true;
await st.turnTo(hour);
if (q.get('fog')) st.fog = 1;
st.tw.rush = false;
(window as any).stage = st;
document.title = 'ready';
