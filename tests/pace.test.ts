// 実況の文と、見せる長さ
import { describe, expect, it } from 'vitest';
import { bundles, read, span } from '../src/play/pace.ts';
import { gist } from '../src/play/words.ts';
import type { Ev } from '../src/rules/flow.ts';

const NAMES = ['あなた', '板前', '大工', '歌手'];
const name = (i: number): string => NAMES[i]!;
const text = (evs: Ev[]): (string | undefined)[] => [...bundles(evs)].map((b) => gist(b, name, 4)?.text);
const work = (seat: number, plant: 'R' | 'N' | 'T', kind: 'X' | null = null): Ev => ({ e: 'work', seat, plant, at: 0, kind }) as Ev;
const gain = (seat: number, water: number, food: number): Ev => ({ e: 'gain', seat, water, food, why: 'net' }) as unknown as Ev;

describe('実況の文', () => {
  it('夕方の施設は、みんなの分をまとめて言う', () => {
    expect(text([work(0, 'N'), gain(0, 0, 1), work(1, 'R'), gain(1, 1, 0), work(2, 'N'), gain(2, 0, 1)])).toEqual([
      'あなたと大工が漁網、板前が雨水タンクを使った。', 'あなたと大工の食料が1、板前の水が1増えた。',
    ]);
  });
  it('1人だけなら、使った物と中身を言う', () => {
    expect(text([work(0, 'T', 'X')])).toEqual(['あなたが引き揚げ機を使った。小型砲が揚がった。']);
    expect(text([work(0, 'T', 'X'), work(2, 'T')])).toEqual(['あなたと大工が引き揚げ機を使った。あなたの荷は小型砲。']);
  });
  it('全員が同じなら「みんな」と言う', () => {
    expect(text([0, 1, 2, 3].flatMap((i) => [work(i, 'R'), gain(i, 1, 0)]))).toEqual(['みんなが雨水タンクを使った。', 'みんなの水が1増えた。']);
  });
  it('まん中に札の出る出来事には、実況を出さない', () => {
    expect(text([{ e: 'dusk' } as Ev, { e: 'day', day: 2, first: 1 } as Ev])).toEqual([undefined, undefined]);
  });
});

describe('見せる長さ', () => {
  it('文を読み終わるより短くはならない', () => {
    const evs = [{ e: 'nodrift', why: 'port', seats: [1, 2] } as Ev];
    expect(span(evs, name, 4)).toBeGreaterThanOrEqual(read(text(evs)[0]!));
  });
  it('まとめて見せる分は、1つ分の長さで済む', () => {
    const one = span([work(0, 'R'), gain(0, 1, 0)], name, 4);
    const all = span([0, 1, 2, 3].flatMap((i) => [work(i, 'R'), gain(i, 1, 0)]), name, 4);
    expect(all).toBeLessThan(one * 1.5);
  });
});
