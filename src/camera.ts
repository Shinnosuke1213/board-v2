import type { Viewport } from './types';

export class Camera {
  /** World-space position of viewport center */
  x = 0;
  y = 0;
  /** CSS pixels per world unit (1 = no zoom) */
  zoom = 1;

  private viewport: Viewport = { width: 1, height: 1 };

  setViewport(w: number, h: number) {
    this.viewport.width = w;
    this.viewport.height = h;
  }

  getViewport(): Viewport {
    return this.viewport;
  }

  /** World coords → screen coords (CSS pixels, origin = canvas top-left) */
  worldToScreen(wx: number, wy: number): [number, number] {
    const sx = (wx - this.x) * this.zoom + this.viewport.width / 2;
    const sy = (wy - this.y) * this.zoom + this.viewport.height / 2;
    return [sx, sy];
  }

  /** Screen coords (CSS pixels) → world coords */
  screenToWorld(sx: number, sy: number): [number, number] {
    const wx = (sx - this.viewport.width / 2) / this.zoom + this.x;
    const wy = (sy - this.viewport.height / 2) / this.zoom + this.y;
    return [wx, wy];
  }

  /** Pan by screen-space delta (CSS pixels) */
  pan(dsx: number, dsy: number) {
    this.x -= dsx / this.zoom;
    this.y -= dsy / this.zoom;
  }

  /** Zoom toward a screen-space point */
  zoomAt(sx: number, sy: number, factor: number) {
    const [wx, wy] = this.screenToWorld(sx, sy);
    this.zoom = Math.max(0.02, Math.min(100, this.zoom * factor));
    // Adjust offset so (wx, wy) stays under the cursor
    this.x = wx - (sx - this.viewport.width / 2) / this.zoom;
    this.y = wy - (sy - this.viewport.height / 2) / this.zoom;
  }

  /** Build the GPU uniform data (8 floats, 32 bytes, 2×vec4 aligned) */
  toGPUData(dpr: number): Float32Array {
    return new Float32Array([
      this.x, this.y, this.zoom * dpr, 0,
      this.viewport.width * dpr, this.viewport.height * dpr, 0, 0,
    ]);
  }
}
