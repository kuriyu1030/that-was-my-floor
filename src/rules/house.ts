// 実際に遊ぶルール。計画書のルールをもとに、自動対戦の数字を見て決めた。
import { PLAN } from './state.ts';
import type { Rule } from './state.ts';

/** 6日の航海。標準 */
export const SIX: Rule = {
  id: 'six', days: 6, mail: 3, toolDays: [1, 4], start: 2,
  floatLast: false, wish: true, gather: 2, junk: 0,
  post: 'double', scrap: 'boxes', gale: true, tieBreak: true, brisk: true,
  isle: 'full', lay: 'plant',
};

/** 10日の航海。じっくり遊ぶ */
export const TEN: Rule = { ...SIX, id: 'ten', days: 10, mail: PLAN.mail, toolDays: PLAN.toolDays, start: PLAN.start };

export const RULES: Record<string, Rule> = { plan: PLAN, six: SIX, ten: TEN };
