import type { Camera } from './camera';
import type { Scene } from './scene';
import type { ToolType, Shape } from './types';
import { genId } from './types';

export type RenderCallback = () => void;
export type WidgetCreateCallback = (wx: number, wy: number) => void;

export class InputManager {
  tool: ToolType = 'select';
  private canvas: HTMLCanvasElement;
  private camera: Camera;
  private scene: Scene;
  private onRender: RenderCallback;
  private onWidgetCreate: WidgetCreateCallback;

  private isPanning = false;
  private isDragging = false;
  private isCreating = false;
  private spaceHeld = false;
  private lastMouse: [number, number] = [0, 0];
  private dragTarget: Shape | null = null;
  private dragOffset: [number, number] = [0, 0];
  private createStart: [number, number] = [0, 0];
  private creatingShape: Shape | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    camera: Camera,
    scene: Scene,
    onRender: RenderCallback,
    onWidgetCreate: WidgetCreateCallback,
  ) {
    this.canvas = canvas;
    this.camera = camera;
    this.scene = scene;
    this.onRender = onRender;
    this.onWidgetCreate = onWidgetCreate;
    this.bind();
  }

  private bind() {
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: false });
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    this.canvas.addEventListener('dblclick', this.onDblClick);
  }

  destroy() {
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.canvas.removeEventListener('dblclick', this.onDblClick);
  }

  private getCanvasPos(e: PointerEvent | MouseEvent): [number, number] {
    const rect = this.canvas.getBoundingClientRect();
    return [e.clientX - rect.left, e.clientY - rect.top];
  }

  private onPointerDown = (e: PointerEvent) => {
    const [sx, sy] = this.getCanvasPos(e);
    this.lastMouse = [sx, sy];

    // Middle button or space+left = pan
    if (e.button === 1 || (e.button === 0 && this.spaceHeld)) {
      this.isPanning = true;
      this.canvas.style.cursor = 'grabbing';
      e.preventDefault();
      return;
    }

    if (e.button !== 0) return;

    const [wx, wy] = this.camera.screenToWorld(sx, sy);

    if (this.tool === 'select') {
      const hit = this.scene.hitTestShape(wx, wy);
      this.scene.selectedId = hit?.id ?? null;
      if (hit) {
        this.isDragging = true;
        this.dragTarget = hit;
        this.dragOffset = [wx - hit.x, wy - hit.y];
        this.canvas.style.cursor = 'move';
      }
      this.onRender();
    } else if (this.tool === 'rect' || this.tool === 'circle') {
      this.isCreating = true;
      this.createStart = [wx, wy];
      const colors: Record<string, [number, number, number, number]> = {
        rect: [0.4, 0.6, 0.9, 1],
        circle: [0.9, 0.5, 0.4, 1],
      };
      this.creatingShape = {
        id: genId(),
        type: this.tool === 'rect' ? 'rounded-rect' : 'circle',
        x: wx, y: wy, width: 0, height: 0,
        color: colors[this.tool],
        cornerRadius: this.tool === 'rect' ? 8 : 0,
        rotation: 0,
        borderWidth: 0,
        label: this.tool === 'rect' ? '矩形' : '円',
      };
      this.scene.addShape(this.creatingShape);
    } else if (this.tool === 'text') {
      this.onWidgetCreate(wx, wy);
    }
  };

  private onPointerMove = (e: PointerEvent) => {
    const [sx, sy] = this.getCanvasPos(e);
    const dx = sx - this.lastMouse[0];
    const dy = sy - this.lastMouse[1];
    this.lastMouse = [sx, sy];

    if (this.isPanning) {
      this.camera.pan(dx, dy);
      this.onRender();
      return;
    }

    if (this.isDragging && this.dragTarget) {
      const [wx, wy] = this.camera.screenToWorld(sx, sy);
      this.dragTarget.x = wx - this.dragOffset[0];
      this.dragTarget.y = wy - this.dragOffset[1];
      this.onRender();
      return;
    }

    if (this.isCreating && this.creatingShape) {
      const [wx, wy] = this.camera.screenToWorld(sx, sy);
      const cx = (this.createStart[0] + wx) / 2;
      const cy = (this.createStart[1] + wy) / 2;
      const w = Math.abs(wx - this.createStart[0]);
      const h = Math.abs(wy - this.createStart[1]);
      this.creatingShape.x = cx;
      this.creatingShape.y = cy;
      this.creatingShape.width = w;
      this.creatingShape.height = h;
      this.onRender();
    }
  };

  private onPointerUp = (_e: PointerEvent) => {
    if (this.isPanning) {
      this.isPanning = false;
      this.canvas.style.cursor = this.spaceHeld ? 'grab' : 'default';
    }
    if (this.isDragging) {
      this.isDragging = false;
      this.dragTarget = null;
      this.canvas.style.cursor = 'default';
    }
    if (this.isCreating) {
      this.isCreating = false;
      // Remove if too small
      if (this.creatingShape && this.creatingShape.width < 5 && this.creatingShape.height < 5) {
        this.scene.removeShape(this.creatingShape.id);
      }
      this.creatingShape = null;
      this.onRender();
    }
  };

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const [sx, sy] = this.getCanvasPos(e);
    const factor = e.deltaY > 0 ? 0.92 : 1.08;
    this.camera.zoomAt(sx, sy, factor);
    this.onRender();
  };

  private isEditingText(): boolean {
    const el = document.activeElement;
    if (!el) return false;
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return true;
    if (el instanceof HTMLElement && el.isContentEditable) return true;
    return false;
  }

  private onKeyDown = (e: KeyboardEvent) => {
    // Skip all shortcuts when editing text in a widget
    if (this.isEditingText()) return;

    if (e.code === 'Space' && !e.repeat) {
      this.spaceHeld = true;
      this.canvas.style.cursor = 'grab';
      e.preventDefault();
    }
    if (e.code === 'Delete' || e.code === 'Backspace') {
      if (this.scene.selectedId) {
        this.scene.removeShape(this.scene.selectedId);
        this.onRender();
      }
    }
    // Tool shortcuts
    if (e.code === 'KeyV') this.setToolFromKey('select');
    if (e.code === 'KeyR') this.setToolFromKey('rect');
    if (e.code === 'KeyO') this.setToolFromKey('circle');
    if (e.code === 'KeyT') this.setToolFromKey('text');
  };

  private onKeyUp = (e: KeyboardEvent) => {
    if (e.code === 'Space') {
      this.spaceHeld = false;
      if (!this.isPanning) this.canvas.style.cursor = 'default';
    }
  };

  private onDblClick = (e: MouseEvent) => {
    if (this.tool === 'select') {
      const [sx, sy] = this.getCanvasPos(e);
      const [wx, wy] = this.camera.screenToWorld(sx, sy);
      // Only create widget if double-click is on empty space
      if (!this.scene.hitTestShape(wx, wy)) {
        this.onWidgetCreate(wx, wy);
      }
    }
  };

  private setToolFromKey(tool: ToolType) {
    this.tool = tool;
    document.querySelectorAll('#toolbar button[data-tool]').forEach(btn => {
      btn.classList.toggle('active', (btn as HTMLElement).dataset.tool === tool);
    });
  }
}
