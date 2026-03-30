import type { Shape, TextItem } from './types';
import { genId } from './types';
import type { GlyphAtlas } from './text/atlas';

export interface StressTestData {
  shapes: Shape[];
  textItems: TextItem[];
}

export function generateStressTest(
  atlas: GlyphAtlas,
  userCount = 2000,
): StressTestData {
  const shapes: Shape[] = [];
  const textItems: TextItem[] = [];

  const cols = 50;
  const frameW = 500;
  const frameH = 400;
  const gap = 80;
  const gridW = frameW + gap;
  const gridH = frameH + gap;

  const itemCols = 5;
  const itemRows = 4;
  const itemSize = 50;
  const titleH = 40;
  const itemGapX = (frameW - itemCols * itemSize) / (itemCols + 1);
  const itemGapY = (frameH - titleH - itemRows * itemSize) / (itemRows + 1);

  const palette: [number, number, number, number][] = [
    [0.35, 0.55, 0.90, 1],
    [0.90, 0.40, 0.40, 1],
    [0.35, 0.80, 0.50, 1],
    [0.95, 0.75, 0.25, 1],
    [0.70, 0.45, 0.90, 1],
    [0.90, 0.55, 0.30, 1],
    [0.40, 0.80, 0.85, 1],
    [0.85, 0.45, 0.70, 1],
  ];

  for (let i = 0; i < userCount; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const fx = col * gridW;
    const fy = row * gridH;

    // Frame border
    shapes.push({
      id: genId('f'),
      type: 'rounded-rect',
      x: fx + frameW / 2,
      y: fy + frameH / 2,
      width: frameW,
      height: frameH,
      color: [0.4, 0.4, 0.55, 1],
      cornerRadius: 12,
      rotation: 0,
      borderWidth: 2,
      label: `User ${i + 1} frame`,
    });

    // Title
    const title = `User ${i + 1}`;
    textItems.push({
      id: genId('t'),
      x: fx + 16,
      y: fy + 8,
      text: title,
      fontSize: 18,
      color: [0.75, 0.75, 0.85, 1],
      width: atlas.measureWidth(title, 18),
    });

    // 20 items per frame
    for (let j = 0; j < itemCols * itemRows; j++) {
      const ic = j % itemCols;
      const ir = Math.floor(j / itemCols);
      const ix = fx + itemGapX + ic * (itemSize + itemGapX) + itemSize / 2;
      const iy = fy + titleH + itemGapY + ir * (itemSize + itemGapY) + itemSize / 2;

      const cIdx = (i * 7 + j * 3) % palette.length;
      const isCircle = (i + j) % 3 === 0;

      shapes.push({
        id: genId('i'),
        type: isCircle ? 'circle' : 'rounded-rect',
        x: ix,
        y: iy,
        width: itemSize,
        height: itemSize,
        color: palette[cIdx],
        cornerRadius: isCircle ? 0 : 6,
        rotation: 0,
        borderWidth: 0,
        label: `Item ${j + 1}`,
      });

      const label = `#${j + 1}`;
      textItems.push({
        id: genId('t'),
        x: ix - itemSize / 2,
        y: iy + itemSize / 2 + 4,
        text: label,
        fontSize: 11,
        color: [0.55, 0.55, 0.65, 1],
        width: atlas.measureWidth(label, 11),
      });
    }
  }

  return { shapes, textItems };
}
