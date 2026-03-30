import type { Renderer } from './interface';
import type { Camera } from '../camera';
import type { Scene } from '../scene';
import type { GlyphAtlas } from '../text/atlas';

// ── WGSL Shaders ──────────────────────────────────────────────

const SHAPE_SHADER = /* wgsl */ `
struct Camera {
  offset: vec2<f32>,
  zoom: f32,
  _pad: f32,
  viewport: vec2<f32>,
  _pad2: vec2<f32>,
}

struct Shape {
  pos: vec2<f32>,
  size: vec2<f32>,
  color: vec4<f32>,
  shape_type: f32,
  corner_radius: f32,
  rotation: f32,
  border_width: f32,
}

@group(0) @binding(0) var<uniform> camera: Camera;
@group(0) @binding(1) var<storage, read> shapes: array<Shape>;

struct VSOut {
  @builtin(position) clip_pos: vec4<f32>,
  @location(0) local_uv: vec2<f32>,
  @location(1) color: vec4<f32>,
  @location(2) @interpolate(flat) shape_type: u32,
  @location(3) corner_radius: f32,
  @location(4) half_size: vec2<f32>,
  @location(5) @interpolate(flat) border_width: f32,
}

const QUAD = array<vec2<f32>, 6>(
  vec2(-1.0, -1.0), vec2(1.0, -1.0), vec2(1.0, 1.0),
  vec2(-1.0, -1.0), vec2(1.0, 1.0), vec2(-1.0, 1.0),
);

@vertex
fn vs_shape(
  @builtin(vertex_index) vid: u32,
  @builtin(instance_index) iid: u32,
) -> VSOut {
  let s = shapes[iid];
  let local = QUAD[vid];

  let aa_pad = 2.0 / camera.zoom;
  let hw = s.size.x * 0.5 + aa_pad;
  let hh = s.size.y * 0.5 + aa_pad;

  var world: vec2<f32>;
  let scaled = vec2(local.x * hw, local.y * hh);

  if (s.rotation != 0.0) {
    let c = cos(s.rotation);
    let sn = sin(s.rotation);
    world = vec2(scaled.x * c - scaled.y * sn, scaled.x * sn + scaled.y * c) + s.pos;
  } else {
    world = scaled + s.pos;
  }

  let clip_x = (world.x - camera.offset.x) * camera.zoom * 2.0 / camera.viewport.x;
  let clip_y = -(world.y - camera.offset.y) * camera.zoom * 2.0 / camera.viewport.y;

  var out: VSOut;
  out.clip_pos = vec4(clip_x, clip_y, 0.0, 1.0);
  out.local_uv = scaled;
  out.color = s.color;
  out.shape_type = u32(s.shape_type);
  out.corner_radius = s.corner_radius;
  out.half_size = s.size * 0.5;
  out.border_width = s.border_width;
  return out;
}

@fragment
fn fs_shape(in: VSOut) -> @location(0) vec4<f32> {
  let p = in.local_uv;
  let hs = in.half_size;
  var dist: f32;

  switch in.shape_type {
    case 0u: { // Rectangle
      let d = abs(p) - hs;
      dist = max(d.x, d.y);
    }
    case 1u: { // Circle / Ellipse
      let n = p / hs;
      dist = (length(n) - 1.0) * min(hs.x, hs.y);
    }
    case 2u: { // Rounded rectangle
      let r = in.corner_radius;
      let q = abs(p) - hs + vec2(r, r);
      dist = length(max(q, vec2(0.0))) + min(max(q.x, q.y), 0.0) - r;
    }
    default: {
      dist = -1.0;
    }
  }

  let aa = 1.0 / camera.zoom;
  var alpha: f32;

  if (in.border_width > 0.0) {
    // Stroke only
    let stroke_dist = abs(dist) - in.border_width * 0.5;
    alpha = 1.0 - smoothstep(-aa, aa, stroke_dist);
  } else {
    // Fill
    alpha = 1.0 - smoothstep(-aa, aa, dist);
  }

  if (alpha < 0.01) {
    discard;
  }

  return vec4(in.color.rgb * in.color.a * alpha, in.color.a * alpha);
}
`;

const GRID_SHADER = /* wgsl */ `
struct Camera {
  offset: vec2<f32>,
  zoom: f32,
  _pad: f32,
  viewport: vec2<f32>,
  _pad2: vec2<f32>,
}

@group(0) @binding(0) var<uniform> camera: Camera;

struct VSOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) screen: vec2<f32>,
}

const QUAD = array<vec2<f32>, 6>(
  vec2(-1.0, -1.0), vec2(1.0, -1.0), vec2(1.0, 1.0),
  vec2(-1.0, -1.0), vec2(1.0, 1.0), vec2(-1.0, 1.0),
);

@vertex
fn vs_grid(@builtin(vertex_index) vid: u32) -> VSOut {
  let clip = QUAD[vid];
  var out: VSOut;
  out.pos = vec4(clip, 0.0, 1.0);
  out.screen = clip * vec2(camera.viewport.x * 0.5, camera.viewport.y * 0.5);
  return out;
}

@fragment
fn fs_grid(in: VSOut) -> @location(0) vec4<f32> {
  let world_x = in.screen.x / camera.zoom + camera.offset.x;
  let world_y = -in.screen.y / camera.zoom + camera.offset.y;

  let grid = 50.0;
  let gx = abs(fract(world_x / grid + 0.5) - 0.5) * grid * camera.zoom;
  let gy = abs(fract(world_y / grid + 0.5) - 0.5) * grid * camera.zoom;
  let minor_d = min(gx, gy);
  let minor_a = 1.0 - smoothstep(0.0, 1.5, minor_d);

  let mgrid = grid * 5.0;
  let mgx = abs(fract(world_x / mgrid + 0.5) - 0.5) * mgrid * camera.zoom;
  let mgy = abs(fract(world_y / mgrid + 0.5) - 0.5) * mgrid * camera.zoom;
  let major_d = min(mgx, mgy);
  let major_a = 1.0 - smoothstep(0.0, 2.0, major_d);

  let ax = abs(world_x) * camera.zoom;
  let ay = abs(world_y) * camera.zoom;
  let axis_a = 1.0 - smoothstep(0.0, 2.0, min(ax, ay));

  let a = max(max(minor_a * 0.06, major_a * 0.14), axis_a * 0.25);

  if (a < 0.003) {
    discard;
  }

  return vec4(1.0, 1.0, 1.0, a);
}
`;

const TEXT_SHADER = /* wgsl */ `
struct Camera {
  offset: vec2<f32>,
  zoom: f32,
  _pad: f32,
  viewport: vec2<f32>,
  _pad2: vec2<f32>,
}

struct Glyph {
  pos: vec2<f32>,
  size: vec2<f32>,
  color: vec4<f32>,
  uv_pos: vec2<f32>,
  uv_size: vec2<f32>,
}

@group(0) @binding(0) var<uniform> camera: Camera;
@group(0) @binding(1) var<storage, read> glyphs: array<Glyph>;
@group(0) @binding(2) var atlas_tex: texture_2d<f32>;
@group(0) @binding(3) var atlas_samp: sampler;

struct VSOut {
  @builtin(position) clip_pos: vec4<f32>,
  @location(0) uv: vec2<f32>,
  @location(1) color: vec4<f32>,
}

const QUAD = array<vec2<f32>, 6>(
  vec2(0.0, 0.0), vec2(1.0, 0.0), vec2(1.0, 1.0),
  vec2(0.0, 0.0), vec2(1.0, 1.0), vec2(0.0, 1.0),
);

@vertex
fn vs_text(
  @builtin(vertex_index) vid: u32,
  @builtin(instance_index) iid: u32,
) -> VSOut {
  let g = glyphs[iid];
  let local = QUAD[vid];

  let world = g.pos + local * g.size;

  let clip_x = (world.x - camera.offset.x) * camera.zoom * 2.0 / camera.viewport.x;
  let clip_y = -(world.y - camera.offset.y) * camera.zoom * 2.0 / camera.viewport.y;

  var out: VSOut;
  out.clip_pos = vec4(clip_x, clip_y, 0.0, 1.0);
  out.uv = g.uv_pos + local * g.uv_size;
  out.color = g.color;
  return out;
}

@fragment
fn fs_text(in: VSOut) -> @location(0) vec4<f32> {
  let sample = textureSample(atlas_tex, atlas_samp, in.uv);
  let alpha = sample.a * in.color.a;
  if (alpha < 0.01) {
    discard;
  }
  return vec4(in.color.rgb * alpha, alpha);
}
`;

// ── WebGPU Renderer ───────────────────────────────────────────

export class WebGPURenderer implements Renderer {
  readonly name = 'WebGPU';

  private device!: GPUDevice;
  private context!: GPUCanvasContext;
  private format!: GPUTextureFormat;
  private canvas!: HTMLCanvasElement;
  private dpr = 1;

  // Grid
  private gridPipeline!: GPURenderPipeline;
  private gridBindGroup!: GPUBindGroup;

  // Shapes
  private shapePipeline!: GPURenderPipeline;
  private shapeBindGroupLayout!: GPUBindGroupLayout;

  // Text
  private textPipeline!: GPURenderPipeline;
  private textBindGroupLayout!: GPUBindGroupLayout;
  private atlasTexture: GPUTexture | null = null;
  private atlasSampler: GPUSampler | null = null;
  private atlas: GlyphAtlas | null = null;

  // Buffers
  private cameraBuffer!: GPUBuffer;
  private shapeBuffer: GPUBuffer | null = null;
  private shapeBufferSize = 0;
  private textBuffer: GPUBuffer | null = null;
  private textBufferSize = 0;

  // Glyph cache: pre-computed Float32Array per TextItem id
  private glyphCache = new Map<string, Float32Array>();

  async init(canvas: HTMLCanvasElement): Promise<boolean> {
    if (!navigator.gpu) return false;

    let adapter: GPUAdapter | null;
    try {
      adapter = await navigator.gpu.requestAdapter();
    } catch {
      return false;
    }
    if (!adapter) return false;

    this.device = await adapter.requestDevice();
    this.canvas = canvas;
    this.dpr = window.devicePixelRatio || 1;

    this.context = canvas.getContext('webgpu') as GPUCanvasContext;
    if (!this.context) return false;

    this.format = navigator.gpu.getPreferredCanvasFormat();
    this.context.configure({
      device: this.device,
      format: this.format,
      alphaMode: 'premultiplied',
    });

    this.cameraBuffer = this.device.createBuffer({
      size: 32,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });

    this.createGridPipeline();
    this.createShapePipeline();
    this.createTextPipeline();

    this.resize(canvas.clientWidth, canvas.clientHeight);
    return true;
  }

  initText(atlas: GlyphAtlas) {
    this.atlas = atlas;
    this.glyphCache.clear();

    // Upload atlas canvas as GPU texture
    const src = atlas.canvas;
    this.atlasTexture = this.device.createTexture({
      size: [src.width, src.height],
      format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    });

    this.device.queue.copyExternalImageToTexture(
      { source: src },
      { texture: this.atlasTexture },
      [src.width, src.height],
    );

    this.atlasSampler = this.device.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
    });
  }

  // ── Pipeline creation ─────────────────────────────────────

  private createGridPipeline() {
    const module = this.device.createShaderModule({ code: GRID_SHADER });
    const bgl = this.device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
      ],
    });

    this.gridPipeline = this.device.createRenderPipeline({
      layout: this.device.createPipelineLayout({ bindGroupLayouts: [bgl] }),
      vertex: { module, entryPoint: 'vs_grid' },
      fragment: {
        module, entryPoint: 'fs_grid',
        targets: [{
          format: this.format,
          blend: {
            color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
            alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
          },
        }],
      },
      primitive: { topology: 'triangle-list' },
    });

    this.gridBindGroup = this.device.createBindGroup({
      layout: bgl,
      entries: [{ binding: 0, resource: { buffer: this.cameraBuffer } }],
    });
  }

  private createShapePipeline() {
    const module = this.device.createShaderModule({ code: SHAPE_SHADER });

    this.shapeBindGroupLayout = this.device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
        { binding: 1, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'read-only-storage' } },
      ],
    });

    this.shapePipeline = this.device.createRenderPipeline({
      layout: this.device.createPipelineLayout({ bindGroupLayouts: [this.shapeBindGroupLayout] }),
      vertex: { module, entryPoint: 'vs_shape' },
      fragment: {
        module, entryPoint: 'fs_shape',
        targets: [{
          format: this.format,
          blend: {
            color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
            alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
          },
        }],
      },
      primitive: { topology: 'triangle-list' },
    });
  }

  private createTextPipeline() {
    const module = this.device.createShaderModule({ code: TEXT_SHADER });

    this.textBindGroupLayout = this.device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
        { binding: 1, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
        { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
        { binding: 3, visibility: GPUShaderStage.FRAGMENT, sampler: {} },
      ],
    });

    this.textPipeline = this.device.createRenderPipeline({
      layout: this.device.createPipelineLayout({ bindGroupLayouts: [this.textBindGroupLayout] }),
      vertex: { module, entryPoint: 'vs_text' },
      fragment: {
        module, entryPoint: 'fs_text',
        targets: [{
          format: this.format,
          blend: {
            color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
            alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
          },
        }],
      },
      primitive: { topology: 'triangle-list' },
    });
  }

  // ── Render ────────────────────────────────────────────────

  resize(width: number, height: number) {
    this.dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.floor(width * this.dpr);
    this.canvas.height = Math.floor(height * this.dpr);
  }

  render(scene: Scene, camera: Camera) {
    const camData = camera.toGPUData(this.dpr);
    this.device.queue.writeBuffer(this.cameraBuffer, 0, camData.buffer, camData.byteOffset, camData.byteLength);

    // Viewport bounds in world space (with margin)
    const vp = camera.getViewport();
    const margin = 200;
    const halfW = vp.width / (2 * camera.zoom) + margin;
    const halfH = vp.height / (2 * camera.zoom) + margin;

    // ── Shapes ──
    const { data: shapeData, count: shapeCount } = scene.buildShapeBuffer(
      camera.x, camera.y, halfW, halfH,
    );

    const shapeNeeded = Math.max(shapeData.byteLength, 48);
    if (!this.shapeBuffer || this.shapeBufferSize < shapeNeeded) {
      this.shapeBuffer?.destroy();
      this.shapeBufferSize = Math.max(shapeNeeded, 4096);
      this.shapeBuffer = this.device.createBuffer({
        size: this.shapeBufferSize,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
      });
    }
    if (shapeData.byteLength > 0) {
      this.device.queue.writeBuffer(this.shapeBuffer, 0, shapeData.buffer, shapeData.byteOffset, shapeData.byteLength);
    }

    const shapeBindGroup = this.device.createBindGroup({
      layout: this.shapeBindGroupLayout,
      entries: [
        { binding: 0, resource: { buffer: this.cameraBuffer } },
        { binding: 1, resource: { buffer: this.shapeBuffer } },
      ],
    });

    // ── Text ──
    let textCount = 0;
    let textBindGroup: GPUBindGroup | null = null;

    if (this.atlas && this.atlasTexture && this.atlasSampler && scene.textItems.length > 0) {
      const { data: textData, count } = this.buildGlyphData(scene, camera.x, camera.y, halfW, halfH);
      textCount = count;

      if (textCount > 0) {
        const textNeeded = Math.max(textData.byteLength, 48);
        if (!this.textBuffer || this.textBufferSize < textNeeded) {
          this.textBuffer?.destroy();
          this.textBufferSize = Math.max(textNeeded, 4096);
          this.textBuffer = this.device.createBuffer({
            size: this.textBufferSize,
            usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
          });
        }
        this.device.queue.writeBuffer(this.textBuffer, 0, textData.buffer, textData.byteOffset, textData.byteLength);

        textBindGroup = this.device.createBindGroup({
          layout: this.textBindGroupLayout,
          entries: [
            { binding: 0, resource: { buffer: this.cameraBuffer } },
            { binding: 1, resource: { buffer: this.textBuffer } },
            { binding: 2, resource: this.atlasTexture.createView() },
            { binding: 3, resource: this.atlasSampler },
          ],
        });
      }
    }

    // ── Draw ──
    const encoder = this.device.createCommandEncoder();
    const view = this.context.getCurrentTexture().createView();

    const pass = encoder.beginRenderPass({
      colorAttachments: [{
        view,
        clearValue: { r: 0.059, g: 0.059, b: 0.102, a: 1 },
        loadOp: 'clear',
        storeOp: 'store',
      }],
    });

    pass.setPipeline(this.gridPipeline);
    pass.setBindGroup(0, this.gridBindGroup);
    pass.draw(6);

    if (shapeCount > 0) {
      pass.setPipeline(this.shapePipeline);
      pass.setBindGroup(0, shapeBindGroup);
      pass.draw(6, shapeCount);
    }

    if (textCount > 0 && textBindGroup) {
      pass.setPipeline(this.textPipeline);
      pass.setBindGroup(0, textBindGroup);
      pass.draw(6, textCount);
    }

    pass.end();
    this.device.queue.submit([encoder.finish()]);
  }

  private getGlyphQuads(item: { id: string; x: number; y: number; text: string; fontSize: number; color: [number, number, number, number] }): Float32Array {
    let cached = this.glyphCache.get(item.id);
    if (!cached) {
      const quads = this.atlas!.layoutText(item.text, item.x, item.y, item.fontSize, item.color);
      cached = new Float32Array(quads);
      this.glyphCache.set(item.id, cached);
    }
    return cached;
  }

  private buildGlyphData(
    scene: Scene,
    camX: number, camY: number,
    halfW: number, halfH: number,
  ): { data: Float32Array; count: number } {
    // Use spatial grid query for visible text items
    const visible = scene.queryTextItems(camX, camY, halfW, halfH);

    // Collect cached glyph data for visible items
    let totalFloats = 0;
    const chunks: Float32Array[] = [];

    for (const item of visible) {
      // Fine-grained AABB cull
      if (
        item.x + item.width < camX - halfW || item.x > camX + halfW ||
        item.y + item.fontSize * 1.5 < camY - halfH || item.y > camY + halfH
      ) continue;

      const data = this.getGlyphQuads(item);
      chunks.push(data);
      totalFloats += data.length;
    }

    // Fast concat via set()
    const result = new Float32Array(totalFloats);
    let offset = 0;
    for (const chunk of chunks) {
      result.set(chunk, offset);
      offset += chunk.length;
    }

    return { data: result, count: totalFloats / 12 };
  }

  destroy() {
    this.cameraBuffer?.destroy();
    this.shapeBuffer?.destroy();
    this.textBuffer?.destroy();
    this.atlasTexture?.destroy();
    this.device?.destroy();
  }
}
