import { Camera } from './camera';
import { Scene } from './scene';
import { InputManager } from './input';
import { OverlayManager } from './overlay';
import { WebGPURenderer } from './renderer/webgpu';
import { Canvas2DRenderer } from './renderer/canvas2d';
import type { Renderer } from './renderer/interface';
import { GlyphAtlas } from './text/atlas';
import { generateStressTest } from './stress';
import { genId } from './types';
import './style.css';

async function main() {
  const canvas = document.getElementById('canvas') as HTMLCanvasElement;
  const a11yLayer = document.getElementById('a11y-layer')!;
  const widgetLayer = document.getElementById('widget-layer')!;
  const status = document.getElementById('status')!;

  // ── Glyph atlas (shared by renderer and stress test) ──
  const atlas = new GlyphAtlas(48);

  // ── Initialize renderer (WebGPU → Canvas2D fallback) ──
  let renderer: Renderer;
  const gpuRenderer = new WebGPURenderer();
  if (await gpuRenderer.init(canvas)) {
    renderer = gpuRenderer;
  } else {
    console.warn('WebGPU not available, falling back to Canvas2D');
    const fallback = new Canvas2DRenderer();
    await fallback.init(canvas);
    renderer = fallback;
  }
  renderer.initText(atlas);

  // ── Core state ──
  const camera = new Camera();
  const scene = Scene.createDemo();
  const overlay = new OverlayManager(a11yLayer, widgetLayer);

  // ── Render loop (on-demand) ──
  let frameRequested = false;
  let lastFrameTime = performance.now();
  let fps = 60;

  function renderFrame() {
    if (frameRequested) return;
    frameRequested = true;
    requestAnimationFrame(() => {
      const now = performance.now();
      fps = fps * 0.9 + (1000 / Math.max(now - lastFrameTime, 1)) * 0.1;
      lastFrameTime = now;

      frameRequested = false;
      renderer.render(scene, camera);
      overlay.sync(scene, camera);
      updateStatus();
    });
  }

  // ── Resize ──
  function handleResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.setViewport(w, h);
    renderer.resize(w, h);
    renderFrame();
  }
  window.addEventListener('resize', handleResize);
  handleResize();

  // ── Input ──
  const input = new InputManager(canvas, camera, scene, renderFrame, createWidget);

  // ── Toolbar ──
  document.querySelectorAll('#toolbar button[data-tool]').forEach(btn => {
    btn.addEventListener('click', () => {
      const tool = (btn as HTMLElement).dataset.tool as 'select' | 'rect' | 'circle' | 'text';
      input.tool = tool;
      document.querySelectorAll('#toolbar button[data-tool]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
    });
  });

  // ── Stress test ──
  const stressBtn = document.getElementById('stress-btn');
  stressBtn?.addEventListener('click', () => {
    const t0 = performance.now();
    scene.clear();
    overlay.destroy();

    const { shapes, textItems } = generateStressTest(atlas, 2000);
    for (const s of shapes) scene.addShape(s);
    for (const t of textItems) scene.addTextItem(t);

    // Move camera to show the top-left area
    camera.x = 600;
    camera.y = 400;
    camera.zoom = 0.3;

    const dt = performance.now() - t0;
    console.log(`Stress test generated: ${shapes.length} shapes, ${textItems.length} text items in ${dt.toFixed(0)}ms`);
    renderFrame();
  });

  // ── A11y event ──
  a11yLayer.addEventListener('a11y-select', ((e: CustomEvent) => {
    scene.selectedId = e.detail.shapeId;
    renderFrame();
  }) as EventListener);

  // ── Widget events ──
  widgetLayer.addEventListener('widget-moved', () => { renderFrame(); });

  function createWidget(wx: number, wy: number) {
    const widget = {
      id: genId('w'),
      x: wx, y: wy,
      width: 220, height: 80,
      html: 'テキストを入力...',
    };
    scene.addWidget(widget);
    renderFrame();

    requestAnimationFrame(() => {
      const node = overlay.getWidgetNode(widget.id);
      if (node) {
        const content = node.querySelector('.widget-content') as HTMLElement;
        content?.focus();
        const sel = window.getSelection();
        if (sel && content) {
          const range = document.createRange();
          range.selectNodeContents(content);
          sel.removeAllRanges();
          sel.addRange(range);
        }
      }
    });
  }

  // ── Status ──
  function updateStatus() {
    const pct = Math.round(camera.zoom * 100);
    const sc = scene.shapes.length;
    const tc = scene.textItems.length;
    const extra = tc > 0 ? ` | ${tc} texts` : '';
    status.textContent = `${renderer.name} | ${Math.round(fps)} fps | ${pct}% | ${sc} shapes${extra}`;
  }

  renderFrame();
}

main().catch(console.error);
