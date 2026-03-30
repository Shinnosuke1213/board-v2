export interface GlyphInfo {
  u0: number; v0: number;
  u1: number; v1: number;
  advance: number;
}

const CHARS = (() => {
  let s = '';
  for (let i = 32; i <= 126; i++) s += String.fromCharCode(i);
  s += 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん';
  s += 'アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲン';
  s += 'ーゃゅょっ';
  s += '一二三四五六七八九十百千万円人日月年時間前後上下左右中大小';
  return s;
})();

export class GlyphAtlas {
  readonly canvas: HTMLCanvasElement;
  readonly fontSize: number;
  readonly cellW: number;
  readonly cellH: number;
  private glyphs = new Map<string, GlyphInfo>();

  constructor(fontSize = 48) {
    this.fontSize = fontSize;
    this.canvas = document.createElement('canvas');

    const tmpCtx = this.canvas.getContext('2d')!;
    const font = `${fontSize}px system-ui, -apple-system, sans-serif`;
    tmpCtx.font = font;

    // Font metrics
    const ref = tmpCtx.measureText('M');
    const ascent = Math.ceil(ref.fontBoundingBoxAscent ?? fontSize * 0.85);
    const descent = Math.ceil(ref.fontBoundingBoxDescent ?? fontSize * 0.25);

    // Measure max glyph width
    let maxW = 0;
    const advances = new Map<string, number>();
    for (const ch of CHARS) {
      const w = tmpCtx.measureText(ch).width;
      maxW = Math.max(maxW, w);
      advances.set(ch, w);
    }

    const pad = 2;
    this.cellW = Math.ceil(maxW) + pad * 2;
    this.cellH = ascent + descent + pad * 2;

    const cols = Math.floor(1024 / this.cellW);
    const rows = Math.ceil(CHARS.length / cols);
    const atlasW = cols * this.cellW;
    const atlasH = rows * this.cellH;

    this.canvas.width = atlasW;
    this.canvas.height = atlasH;

    // Canvas resize resets context — re-configure
    const ctx = this.canvas.getContext('2d')!;
    ctx.font = font;
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'white';
    ctx.clearRect(0, 0, atlasW, atlasH);

    for (let i = 0; i < CHARS.length; i++) {
      const ch = CHARS[i];
      const col = i % cols;
      const row = Math.floor(i / cols);
      ctx.fillText(ch, col * this.cellW + pad, row * this.cellH + ascent + pad);

      this.glyphs.set(ch, {
        u0: (col * this.cellW) / atlasW,
        v0: (row * this.cellH) / atlasH,
        u1: ((col + 1) * this.cellW) / atlasW,
        v1: ((row + 1) * this.cellH) / atlasH,
        advance: advances.get(ch)!,
      });
    }
  }

  getGlyph(ch: string): GlyphInfo | undefined {
    return this.glyphs.get(ch);
  }

  /** Lay out text into glyph quads — returns flat array of 12 floats per quad */
  layoutText(
    text: string,
    x: number,
    y: number,
    fontSize: number,
    color: [number, number, number, number],
  ): number[] {
    const scale = fontSize / this.fontSize;
    const quads: number[] = [];
    let cursor = x;

    for (const ch of text) {
      const g = this.glyphs.get(ch);
      if (!g) continue;
      quads.push(
        cursor, y,
        this.cellW * scale, this.cellH * scale,
        color[0], color[1], color[2], color[3],
        g.u0, g.v0, g.u1 - g.u0, g.v1 - g.v0,
      );
      cursor += g.advance * scale;
    }

    return quads;
  }

  /** Measure text width in world units at given font size */
  measureWidth(text: string, fontSize: number): number {
    const scale = fontSize / this.fontSize;
    let w = 0;
    for (const ch of text) {
      const g = this.glyphs.get(ch);
      if (g) w += g.advance * scale;
    }
    return w;
  }
}
