// 通常タイル55枚、島イベント12枚、持ち出し道具3種の定義。
// 文字の記号は計画書の再現例と同じもの（W=水筒、F=缶詰、…）。

export type Kind = 'W' | 'F' | 'R' | 'N' | 'T' | 'G' | 'X' | 'A' | 'B' | 'H' | 'L';
export type Tool = 'crane' | 'dive' | 'harpoon';
export type Weather = 'rain' | 'shoal' | 'wreck' | 'fog' | 'trader' | 'clear';

export const KINDS: readonly Kind[] = ['W', 'F', 'R', 'N', 'T', 'G', 'X', 'A', 'B', 'H', 'L'];
export const TOOLS: readonly Tool[] = ['crane', 'dive', 'harpoon'];
export const WEATHERS: readonly Weather[] = ['rain', 'shoal', 'wreck', 'fog', 'trader', 'clear'];

export const COUNT: Readonly<Record<Kind, number>> = {
  W: 9, F: 9, R: 2, N: 2, T: 2, G: 8, X: 4, A: 4, B: 5, H: 5, L: 5,
};

/** 札の番号 → 種類。番号は種類が分かってしまうので、中身を知らない人には絶対に送らない */
export const KIND_OF: readonly Kind[] = KINDS.flatMap((k) => Array<Kind>(COUNT[k]).fill(k));
export const CARD_TOTAL = KIND_OF.length;

/** イベント札の番号 → 種類（各2枚） */
export const WEATHER_OF: readonly Weather[] = WEATHERS.flatMap((w) => [w, w]);
export const WEATHER_TOTAL = WEATHER_OF.length;

export type Group = 'use' | 'plant' | 'gold';
export const GROUP: Readonly<Record<Kind, Group>> = {
  W: 'use', F: 'use', R: 'plant', N: 'plant', T: 'plant', G: 'gold',
  X: 'use', A: 'use', B: 'use', H: 'use', L: 'use',
};

/** 頼まれ物になりうる種類。食料と水は毎日使うので外し、2枚しかない施設も外す */
export const WISHES: readonly Kind[] = ['X', 'A', 'B', 'H', 'L'];

export const isPlant = (k: Kind): boolean => GROUP[k] === 'plant';
export const canUse = (k: Kind): boolean => GROUP[k] === 'use';
