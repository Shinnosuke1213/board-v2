import type { Shape, TextItem, Widget } from './types';
import { genId, shapeToGPUData } from './types';
import { SpatialGrid } from './spatial';

const GRID_CELL = 600;
const MARGIN = 300; // half the largest expected item size

export class Scene {
  shapes: Shape[] = [];
  widgets: Widget[] = [];
  textItems: TextItem[] = [];
  selectedId: string | null = null;

  private shapeGrid = new SpatialGrid<Shape>(GRID_CELL);
  private textGrid = new SpatialGrid<TextItem>(GRID_CELL);

  addShape(shape: Shape) {
    this.shapes.push(shape);
    this.shapeGrid.insert(shape.x, shape.y, shape);
  }

  removeShape(id: string) {
    this.shapes = this.shapes.filter(s => s.id !== id);
    if (this.selectedId === id) this.selectedId = null;
    this.rebuildShapeGrid();
  }

  addWidget(widget: Widget) {
    this.widgets.push(widget);
  }

  removeWidget(id: string) {
    this.widgets = this.widgets.filter(w => w.id !== id);
  }

  addTextItem(item: TextItem) {
    this.textItems.push(item);
    this.textGrid.insert(item.x, item.y, item);
  }

  clear() {
    this.shapes = [];
    this.widgets = [];
    this.textItems = [];
    this.selectedId = null;
    this.shapeGrid.clear();
    this.textGrid.clear();
  }

  /** Find topmost shape at world point */
  hitTestShape(wx: number, wy: number): Shape | null {
    // For large scenes, use spatial grid
    const candidates = this.shapes.length > 500
      ? this.queryShapes(wx, wy, MARGIN, MARGIN)
      : this.shapes;

    for (let i = candidates.length - 1; i >= 0; i--) {
      const s = candidates[i];
      const dx = wx - s.x;
      const dy = wy - s.y;
      const hw = s.width / 2;
      const hh = s.height / 2;
      if (s.type === 'circle') {
        const nx = dx / hw;
        const ny = dy / hh;
        if (nx * nx + ny * ny <= 1) return s;
      } else {
        if (Math.abs(dx) <= hw && Math.abs(dy) <= hh) return s;
      }
    }
    return null;
  }

  hitTestWidget(wx: number, wy: number): Widget | null {
    for (let i = this.widgets.length - 1; i >= 0; i--) {
      const w = this.widgets[i];
      if (wx >= w.x && wx <= w.x + w.width && wy >= w.y && wy <= w.y + w.height) return w;
    }
    return null;
  }

  /** Query visible shapes via spatial grid */
  queryShapes(camX: number, camY: number, halfW: number, halfH: number): Shape[] {
    if (this.shapes.length <= 500) return this.shapes;
    const out: Shape[] = [];
    this.shapeGrid.query(
      camX - halfW - MARGIN, camY - halfH - MARGIN,
      camX + halfW + MARGIN, camY + halfH + MARGIN,
      out,
    );
    return out;
  }

  /** Query visible text items via spatial grid */
  queryTextItems(camX: number, camY: number, halfW: number, halfH: number): TextItem[] {
    if (this.textItems.length <= 500) return this.textItems;
    const out: TextItem[] = [];
    this.textGrid.query(
      camX - halfW - MARGIN, camY - halfH - MARGIN,
      camX + halfW + MARGIN, camY + halfH + MARGIN,
      out,
    );
    return out;
  }

  /** Build GPU buffer for visible shapes */
  buildShapeBuffer(
    camX: number, camY: number, halfW: number, halfH: number,
  ): { data: Float32Array; count: number } {
    const visible = this.queryShapes(camX, camY, halfW, halfH);
    const entries: number[][] = [];

    for (const s of visible) {
      // Fine-grained AABB cull
      const shw = s.width / 2;
      const shh = s.height / 2;
      if (
        s.x + shw < camX - halfW || s.x - shw > camX + halfW ||
        s.y + shh < camY - halfH || s.y - shh > camY + halfH
      ) continue;

      if (s.id === this.selectedId) {
        entries.push(shapeToGPUData({
          ...s,
          id: '__sel__',
          width: s.width + 8,
          height: s.height + 8,
          color: [0.29, 0.62, 1.0, 0.8],
          cornerRadius: s.type === 'circle' ? 0 : s.cornerRadius + 4,
          borderWidth: 3,
        }));
      }
      entries.push(shapeToGPUData(s));
    }

    const count = entries.length;
    const data = new Float32Array(count * 12);
    for (let i = 0; i < count; i++) data.set(entries[i], i * 12);
    return { data, count };
  }

  private rebuildShapeGrid() {
    this.shapeGrid.clear();
    for (const s of this.shapes) this.shapeGrid.insert(s.x, s.y, s);
  }

  static createDemo(): Scene {
    const scene = new Scene();

    scene.addShape({
      id: genId(), type: 'rounded-rect',
      x: -200, y: -100, width: 180, height: 120,
      color: [0.25, 0.48, 0.85, 1], cornerRadius: 12, rotation: 0,
      borderWidth: 0, label: '青い矩形',
    });
    scene.addShape({
      id: genId(), type: 'circle',
      x: 100, y: -80, width: 140, height: 140,
      color: [0.85, 0.35, 0.45, 1], cornerRadius: 0, rotation: 0,
      borderWidth: 0, label: '赤い円',
    });
    scene.addShape({
      id: genId(), type: 'rounded-rect',
      x: 0, y: 120, width: 260, height: 80,
      color: [0.3, 0.75, 0.45, 1], cornerRadius: 8, rotation: 0,
      borderWidth: 0, label: '緑の矩形',
    });
    scene.addShape({
      id: genId(), type: 'rect',
      x: 300, y: 50, width: 100, height: 160,
      color: [0.9, 0.7, 0.2, 1], cornerRadius: 0, rotation: 0,
      borderWidth: 0, label: '黄色い矩形',
    });
    scene.addShape({
      id: genId(), type: 'circle',
      x: -250, y: 150, width: 100, height: 100,
      color: [0.7, 0.4, 0.9, 1], cornerRadius: 0, rotation: 0,
      borderWidth: 0, label: '紫の円',
    });

    scene.addWidget({
      id: genId('w'),
      x: -100, y: -300, width: 240, height: 100,
      html: 'HTMLウィジェットです。<br><b>リッチテキスト</b>が使えます。',
    });

    return scene;
  }
}
