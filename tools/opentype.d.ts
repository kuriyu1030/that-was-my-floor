// tools/glyphs.ts で使う分だけの型
declare module 'opentype.js' {
  type Command = { type: 'M' | 'L' | 'Q' | 'C' | 'Z'; x?: number; y?: number; x1?: number; y1?: number; x2?: number; y2?: number };
  class Path {
    commands: Command[];
    moveTo(x: number, y: number): void;
    lineTo(x: number, y: number): void;
    quadraticCurveTo(x1: number, y1: number, x: number, y: number): void;
    close(): void;
  }
  class Glyph {
    constructor(o: { name: string; unicode: number; advanceWidth: number; path: Path });
    path: Path;
    advanceWidth?: number;
  }
  class Font {
    constructor(o: { familyName: string; styleName: string; unitsPerEm: number; ascender: number; descender: number; glyphs: Glyph[] });
    unitsPerEm: number;
    ascender: number;
    descender: number;
    charToGlyph(c: string): Glyph;
    toArrayBuffer(): ArrayBuffer;
  }
  const opentype: { Path: typeof Path; Glyph: typeof Glyph; Font: typeof Font; parse(b: ArrayBufferLike): Font };
  export default opentype;
}
