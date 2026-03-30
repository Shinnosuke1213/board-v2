import type { Renderer } from './interface';
import type { Camera } from '../camera';
import type { Scene } from '../scene';
import type { Shape } from '../types';
import type { GlyphAtlas } from '../text/atlas';

export class Canvas2DRenderer implements Renderer {
  readonly name = 'Canvas2D';

  private ctx!: CanvasRenderingContext2D;
  private canvas!: HTMLCanvasElement;
  private dpr = 1;

  async init(canvas: HTMLCanvasElement): Promise<boolean> {
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;
    this.ctx = ctx;
    this.canvas = canvas;
    this.dpr = window.devicePixelRatio || 1;
    this.resize(canvas.clientWidth, canvas.clientHeight);
    return true;
  }

  initText(_atlas: GlyphAtlas) {
    // Canvas2D renders text natively — no atlas needed
  }

  resize(width: number, height: number) {
    this.dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.floor(width * this.dpr);
    this.canvas.height = Math.floor(height * this.dpr);
  }

  render(scene: Scene, camera: Camera) {
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const dpr = this.dpr;

    ctx.fillStyle = '#0f0f1a';
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(camera.zoom * dpr, camera.zoom * dpr);
    ctx.translate(-camera.x, -camera.y);

    // Viewport bounds
    const halfW = w / (2 * camera.zoom * dpr) + 200;
    const halfH = h / (2 * camera.zoom * dpr) + 200;

    this.drawGrid(ctx, camera, w, h, dpr);
    this.drawShapes(ctx, scene, camera, halfW, halfH);
    this.drawText(ctx, scene, camera, halfW, halfH);

    ctx.restore();
  }

  private drawGrid(ctx: CanvasRenderingContext2D, camera: Camera, cw: number, ch: number, dpr: number) {
    const grid = 50;
    const halfW = cw / (2 * camera.zoom * dpr);
    const halfH = ch / (2 * camera.zoom * dpr);
    const left = camera.x - halfW;
    const right = camera.x + halfW;
    const top = camera.y - halfH;
    const bottom = camera.y + halfH;

    ctx.lineWidth = 1 / (camera.zoom * dpr);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.beginPath();
    const startX = Math.floor(left / grid) * grid;
    const startY = Math.floor(top / grid) * grid;
    for (let x = startX; x <= right; x += grid) { ctx.moveTo(x, top); ctx.lineTo(x, bottom); }
    for (let y = startY; y <= bottom; y += grid) { ctx.moveTo(left, y); ctx.lineTo(right, y); }
    ctx.stroke();

    const major = grid * 5;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1.5 / (camera.zoom * dpr);
    ctx.beginPath();
    const smx = Math.floor(left / major) * major;
    const smy = Math.floor(top / major) * major;
    for (let x = smx; x <= right; x += major) { ctx.moveTo(x, top); ctx.lineTo(x, bottom); }
    for (let y = smy; y <= bottom; y += major) { ctx.moveTo(left, y); ctx.lineTo(right, y); }
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 2 / (camera.zoom * dpr);
    ctx.beginPath();
    ctx.moveTo(0, top); ctx.lineTo(0, bottom);
    ctx.moveTo(left, 0); ctx.lineTo(right, 0);
    ctx.stroke();
  }

  private drawShapes(ctx: CanvasRenderingContext2D, scene: Scene, camera: Camera, halfW: number, halfH: number) {
    for (const s of scene.shapes) {
      if (s.x + s.width / 2 < camera.x - halfW || s.x - s.width / 2 > camera.x + halfW ||
          s.y + s.height / 2 < camera.y - halfH || s.y - s.height / 2 > camera.y + halfH) continue;

      const isSelected = s.id === scene.selectedId;
      ctx.save();
      ctx.translate(s.x, s.y);
      if (s.rotation) ctx.rotate(s.rotation);

      if (isSelected) {
        this.drawShape(ctx, { ...s, width: s.width + 8, height: s.height + 8, color: [0.29, 0.62, 1, 0.8], borderWidth: 3 });
      }
      this.drawShape(ctx, s);
      ctx.restore();
    }
  }

  private drawShape(ctx: CanvasRenderingContext2D, s: Shape) {
    const [r, g, b, a] = s.color;
    const color = `rgba(${r * 255}, ${g * 255}, ${b * 255}, ${a})`;
    const hw = s.width / 2;
    const hh = s.height / 2;

    // Build path
    if (s.type === 'circle') {
      ctx.beginPath();
      ctx.ellipse(0, 0, hw, hh, 0, 0, Math.PI * 2);
    } else if (s.type === 'rounded-rect' && s.cornerRadius > 0) {
      this.roundRect(ctx, -hw, -hh, s.width, s.height, s.cornerRadius);
    } else {
      ctx.beginPath();
      ctx.rect(-hw, -hh, s.width, s.height);
    }

    if (s.borderWidth > 0) {
      ctx.strokeStyle = color;
      ctx.lineWidth = s.borderWidth;
      ctx.stroke();
    } else {
      ctx.fillStyle = color;
      ctx.fill();
    }
  }

  private drawText(ctx: CanvasRenderingContext2D, scene: Scene, camera: Camera, halfW: number, halfH: number) {
    for (const t of scene.textItems) {
      if (t.x + t.width < camera.x - halfW || t.x > camera.x + halfW ||
          t.y + t.fontSize * 1.5 < camera.y - halfH || t.y > camera.y + halfH) continue;

      const [r, g, b, a] = t.color;
      ctx.fillStyle = `rgba(${r * 255}, ${g * 255}, ${b * 255}, ${a})`;
      ctx.font = `${t.fontSize}px system-ui, sans-serif`;
      ctx.textBaseline = 'top';
      ctx.fillText(t.text, t.x, t.y);
    }
  }

  private roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.arcTo(x + w, y, x + w, y + r, r);
    ctx.lineTo(x + w, y + h - r);
    ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
    ctx.lineTo(x + r, y + h);
    ctx.arcTo(x, y + h, x, y + h - r, r);
    ctx.lineTo(x, y + r);
    ctx.arcTo(x, y, x + r, y, r);
    ctx.closePath();
  }

  destroy() {}
}
