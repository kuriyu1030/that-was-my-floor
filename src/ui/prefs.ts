// この端末に残す好みと記録
export interface Prefs { name: string; who: number; bgm: number; sfx: number; /** 見せる速さ。0=ゆっくり、1=ふつう、2=はやい */ pace: 0 | 1 | 2; /** することがなくなった番を、自動で終えるか */ autoEnd: boolean; calm: boolean }
const base: Prefs = { name: '', who: 0, bgm: 0.6, sfx: 0.8, pace: 1, autoEnd: false, calm: matchMedia('(prefers-reduced-motion: reduce)').matches };
const read = <T extends object>(key: string, init: T): T => {
  try {
    return { ...init, ...(JSON.parse(localStorage.getItem(key) ?? '{}') as Partial<T>) };
  } catch {
    return { ...init };
  }
};
const write = (key: string, v: object): void => {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch { /* 保存できない環境でも遊べる */ }
};
export const prefs: Prefs = read('yuka.prefs', base);
export const setPrefs = (p: Partial<Prefs>): void => {
  Object.assign(prefs, p);
  write('yuka.prefs', prefs);
};

export interface Record0 { plays: number; wins: number; home: number; best: number; took: number; lost: number; yuka: number; deals: number; online: number; learned: boolean }
export const record: Record0 = read('yuka.record', { plays: 0, wins: 0, home: 0, best: 0, took: 0, lost: 0, yuka: 0, deals: 0, online: 0, learned: false });
export const addRecord = (f: (r: Record0) => void): void => {
  f(record);
  write('yuka.record', record);
};
