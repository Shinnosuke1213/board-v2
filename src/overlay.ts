import type { Camera } from './camera';
import type { Scene } from './scene';
import type { Shape, Widget } from './types';

/**
 * DOM Overlay Manager
 * Manages two layers:
 *   - Layer 2 (A11y): Invisible DOM nodes for each shape (screen reader + keyboard nav)
 *   - Layer 3 (Widgets): Visible HTML elements synced with camera transforms
 */
export class OverlayManager {
  private a11yLayer: HTMLElement;
  private widgetLayer: HTMLElement;
  private a11yNodes = new Map<string, HTMLElement>();
  private widgetNodes = new Map<string, HTMLElement>();

  constructor(a11yLayer: HTMLElement, widgetLayer: HTMLElement) {
    this.a11yLayer = a11yLayer;
    this.widgetLayer = widgetLayer;
  }

  /**
   * Sync all overlay elements with current scene + camera state.
   * Called every render frame.
   */
  sync(scene: Scene, camera: Camera) {
    this.syncA11y(scene, camera);
    this.syncWidgets(scene, camera);
  }

  // ── Layer 2: Accessibility Nodes ──────────────────────────

  private syncA11y(scene: Scene, camera: Camera) {
    // Disable per-shape a11y for large scenes to avoid DOM overhead
    if (scene.shapes.length > 500) {
      if (this.a11yNodes.size > 0) {
        for (const node of this.a11yNodes.values()) node.remove();
        this.a11yNodes.clear();
      }
      return;
    }

    const seen = new Set<string>();
    const vp = camera.getViewport();

    for (const shape of scene.shapes) {
      // Viewport culling — skip off-screen shapes
      const [sx, sy] = camera.worldToScreen(shape.x, shape.y);
      const halfW = shape.width * camera.zoom / 2 + 20;
      const halfH = shape.height * camera.zoom / 2 + 20;
      if (sx + halfW < 0 || sx - halfW > vp.width || sy + halfH < 0 || sy - halfH > vp.height) {
        const stale = this.a11yNodes.get(shape.id);
        if (stale) { stale.remove(); this.a11yNodes.delete(shape.id); }
        continue;
      }

      seen.add(shape.id);
      let node = this.a11yNodes.get(shape.id);

      if (!node) {
        node = this.createA11yNode(shape);
        this.a11yNodes.set(shape.id, node);
        this.a11yLayer.appendChild(node);
      }

      this.positionA11yNode(node, shape, camera);
      node.setAttribute('aria-label', shape.label);
      node.setAttribute('aria-selected', String(shape.id === scene.selectedId));
    }

    // Remove stale nodes
    for (const [id, node] of this.a11yNodes) {
      if (!seen.has(id)) {
        node.remove();
        this.a11yNodes.delete(id);
      }
    }
  }

  private createA11yNode(shape: Shape): HTMLElement {
    const el = document.createElement('div');
    el.className = 'a11y-node';
    el.setAttribute('role', 'img');
    el.setAttribute('tabindex', '0');
    el.setAttribute('aria-label', shape.label);
    el.setAttribute('data-shape-id', shape.id);

    // Keyboard focus triggers selection
    el.addEventListener('focus', () => {
      el.dispatchEvent(new CustomEvent('a11y-select', {
        bubbles: true,
        detail: { shapeId: shape.id },
      }));
    });

    return el;
  }

  private positionA11yNode(el: HTMLElement, shape: Shape, camera: Camera) {
    const [sx, sy] = camera.worldToScreen(
      shape.x - shape.width / 2,
      shape.y - shape.height / 2,
    );
    const sw = shape.width * camera.zoom;
    const sh = shape.height * camera.zoom;

    el.style.left = `${sx}px`;
    el.style.top = `${sy}px`;
    el.style.width = `${sw}px`;
    el.style.height = `${sh}px`;

    if (shape.type === 'circle') {
      el.style.borderRadius = '50%';
    } else if (shape.type === 'rounded-rect') {
      el.style.borderRadius = `${shape.cornerRadius * camera.zoom}px`;
    } else {
      el.style.borderRadius = '0';
    }
  }

  // ── Layer 3: HTML Widgets ─────────────────────────────────

  private syncWidgets(scene: Scene, camera: Camera) {
    const seen = new Set<string>();

    for (const widget of scene.widgets) {
      seen.add(widget.id);
      let node = this.widgetNodes.get(widget.id);

      if (!node) {
        node = this.createWidgetNode(widget);
        this.widgetNodes.set(widget.id, node);
        this.widgetLayer.appendChild(node);
      }

      this.positionWidget(node, widget, camera);
    }

    // Remove stale
    for (const [id, node] of this.widgetNodes) {
      if (!seen.has(id)) {
        node.remove();
        this.widgetNodes.delete(id);
      }
    }
  }

  createWidgetNode(widget: Widget): HTMLElement {
    const el = document.createElement('div');
    el.className = 'widget';
    el.setAttribute('data-widget-id', widget.id);
    el.setAttribute('role', 'article');
    el.setAttribute('aria-label', 'テキストウィジェット');

    const content = document.createElement('div');
    content.className = 'widget-content';
    content.contentEditable = 'true';
    content.innerHTML = widget.html;
    content.addEventListener('input', () => {
      widget.html = content.innerHTML;
    });
    el.appendChild(content);

    // Drag from anywhere on the widget EXCEPT the content area
    let dragging = false;
    let startX = 0, startY = 0, origWX = 0, origWY = 0;

    el.addEventListener('pointerdown', (e) => {
      // If clicking inside content, let it handle text editing
      if (content.contains(e.target as Node)) return;

      dragging = true;
      startX = e.clientX;
      startY = e.clientY;
      origWX = widget.x;
      origWY = widget.y;
      el.setPointerCapture(e.pointerId);
      e.preventDefault();
    });

    el.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const scale = parseFloat(el.style.transform?.match(/scale\(([\d.]+)\)/)?.[1] || '1');
      widget.x = origWX + (e.clientX - startX) / scale;
      widget.y = origWY + (e.clientY - startY) / scale;
      el.dispatchEvent(new CustomEvent('widget-moved', { bubbles: true }));
    });

    el.addEventListener('pointerup', () => { dragging = false; });

    return el;
  }

  private positionWidget(el: HTMLElement, widget: Widget, camera: Camera) {
    const [sx, sy] = camera.worldToScreen(widget.x, widget.y);
    el.style.transform = `translate(${sx}px, ${sy}px) scale(${camera.zoom})`;
    el.style.width = `${widget.width}px`;
    el.style.height = `${widget.height}px`;
  }

  /** Get the existing widget DOM node (for external use) */
  getWidgetNode(id: string): HTMLElement | undefined {
    return this.widgetNodes.get(id);
  }

  destroy() {
    for (const node of this.a11yNodes.values()) node.remove();
    for (const node of this.widgetNodes.values()) node.remove();
    this.a11yNodes.clear();
    this.widgetNodes.clear();
  }
}
