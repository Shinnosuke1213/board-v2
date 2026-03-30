import type { Camera } from '../camera';
import type { Scene } from '../scene';
import type { GlyphAtlas } from '../text/atlas';

export interface Renderer {
  readonly name: string;
  init(canvas: HTMLCanvasElement): Promise<boolean>;
  initText(atlas: GlyphAtlas): void;
  resize(width: number, height: number): void;
  render(scene: Scene, camera: Camera): void;
  destroy(): void;
}
