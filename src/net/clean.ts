// 外から来た操作を、形から確かめる。おかしな物はルールの本体まで通さない。
import { KINDS } from '../rules/cards.ts';
import type { Kind } from '../rules/cards.ts';
import type { Cmd } from '../rules/flow.ts';
import type { Give, Terms, Want } from '../rules/state.ts';

type Any = Record<string, unknown>;
const obj = (x: unknown): x is Any => typeof x === 'object' && x !== null && !Array.isArray(x);
const int = (x: unknown, max = 65535): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= max;
const ints = (x: unknown, n: number): x is number[] => Array.isArray(x) && x.length <= n && x.every((v) => int(v));
const nul = (x: unknown): x is number | null => x === null || int(x);
const kind = (x: unknown): x is Kind => typeof x === 'string' && (KINDS as readonly string[]).includes(x);

function give(x: unknown): Give | null {
  if (!obj(x) || !Array.isArray(x.cards) || x.cards.length > 5 || !int(x.water, 3) || !int(x.food, 3)) return null;
  const cards: Give['cards'] = [];
  for (const c of x.cards as unknown[]) {
    if (!obj(c) || !int(c.id) || typeof c.up !== 'boolean') return null;
    if (c.as !== undefined && !kind(c.as)) return null;
    cards.push({ id: c.id, up: c.up, ...(c.as && !c.up ? { as: c.as } : {}) });
  }
  return { cards, water: x.water, food: x.food };
}
function want(x: unknown): Want | null {
  if (!obj(x) || !Array.isArray(x.cards) || x.cards.length > 5 || !int(x.water, 3) || !int(x.food, 3)) return null;
  if (!(x.cards as unknown[]).every((k) => k === '?' || kind(k))) return null;
  return { cards: [...(x.cards as Want['cards'])], water: x.water, food: x.food };
}
function terms(x: unknown): Terms | null {
  if (!obj(x)) return null;
  const [g, w] = [give(x.give), want(x.want)];
  return g && w ? { give: g, want: w } : null;
}

export function cleanCmd(x: unknown): Cmd | null {
  if (!obj(x)) return null;
  switch (x.c) {
    case 'walk': return int(x.to) ? { c: 'walk', to: x.to } : null;
    case 'take': case 'harpoon': case 'drift': case 'storm': case 'build': return int(x.at) ? { c: x.c, at: x.at } : null;
    case 'peek': case 'work': return nul(x.at) ? { c: x.c, at: x.at } : null;
    case 'float': return ints(x.at, 2) ? { c: 'float', at: [...x.at] } : null;
    case 'gather': return x.what === 'water' || x.what === 'food' ? { c: 'gather', what: x.what } : null;
    case 'rest': case 'dive': case 'end': case 'leave': return { c: x.c };
    case 'use':
      if (!int(x.card) || (x.at !== undefined && !int(x.at)) || (x.who !== undefined && !int(x.who, 3))) return null;
      return { c: 'use', card: x.card, ...(x.at !== undefined ? { at: x.at } : {}), ...(x.who !== undefined ? { who: x.who } : {}) };
    case 'lay': return int(x.card) && int(x.at) ? { c: 'lay', card: x.card, at: x.at } : null;
    case 'scrap': return int(x.card) && (x.at === undefined || ints(x.at, 2)) ? { c: 'scrap', card: x.card, ...(x.at ? { at: [...x.at] } : {}) } : null;
    case 'crane': return int(x.who, 3) ? { c: 'crane', who: x.who } : null;
    case 'pick': return int(x.card) ? { c: 'pick', card: x.card } : null;
    case 'trader': case 'mail': return nul(x.card) ? { c: x.c, card: x.card } : null;
    case 'trim': return ints(x.cards, 12) ? { c: 'trim', cards: [...x.cards] } : null;
    case 'heal': return typeof x.yes === 'boolean' ? { c: 'heal', yes: x.yes } : null;
    case 'reply': return typeof x.ok === 'boolean' ? { c: 'reply', ok: x.ok } : null;
    case 'tool': return x.tool === 'crane' || x.tool === 'dive' || x.tool === 'harpoon' ? { c: 'tool', tool: x.tool } : null;
    case 'agree': return int(x.who, 3) && int(x.ver) && ints(x.cards, 5) ? { c: 'agree', who: x.who, ver: x.ver, cards: [...x.cards] } : null;
    case 'deal': {
      const t = terms(x.terms);
      return t && int(x.who, 3) && (x.radio === undefined || int(x.radio)) ? { c: 'deal', who: x.who, terms: t, ...(x.radio !== undefined ? { radio: x.radio } : {}) } : null;
    }
    case 'counter': {
      const t = terms(x.terms);
      return t ? { c: 'counter', terms: t } : null;
    }
    case 'pitch': {
      if (x.terms === null) return { c: 'pitch', terms: null };
      const t = terms(x.terms);
      return t ? { c: 'pitch', terms: t } : null;
    }
    default: return null;
  }
}
