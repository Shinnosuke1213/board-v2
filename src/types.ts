export type ShapeType = 'rect' | 'circle' | 'rounded-rect';
export type ToolType = 'select' | 'rect' | 'circle' | 'text';

export interface Shape {
  id: string;
  type: ShapeType;
  x: number; // center x in world coords
  y: number; // center y in world coords
  width: number;
  height: number;
  color: [number, number, number, number]; // RGBA 0–1
  cornerRadius: number;
  rotation: number;
  borderWidth: number; // 0 = fill, >0 = stroke only
  label: string;
}

export interface Widget {
  id: string;
  x: number; // top-left x in world coords
  y: number; // top-left y in world coords
  width: number;
  height: number;
  html: string;
}

export interface TextItem {
  id: string;
  x: number; // top-left world position
  y: number;
  text: string;
  fontSize: number;
  color: [number, number, number, number];
  width: number; // pre-computed text width in world units
}

export interface Viewport {
  width: number;  // CSS pixels
  height: number;
}

/** GPU-aligned shape data: 12 floats = 48 bytes per shape */
export function shapeToGPUData(s: Shape): number[] {
  const typeNum = s.type === 'rect' ? 0 : s.type === 'circle' ? 1 : 2;
  return [
    s.x, s.y, s.width, s.height,
    s.color[0], s.color[1], s.color[2], s.color[3],
    typeNum, s.cornerRadius, s.rotation, s.borderWidth,
  ];
}

let _idCounter = 0;
export function genId(prefix = 's'): string {
  return `${prefix}_${++_idCounter}_${Date.now().toString(36)}`;
}
