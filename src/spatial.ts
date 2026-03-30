/**
 * Grid-based spatial index for O(visible) viewport queries.
 * Items are inserted at a single point; queries should expand bounds
 * by a margin to catch items near the edge.
 */
export class SpatialGrid<T> {
  private cellSize: number;
  private cells = new Map<number, T[]>();

  constructor(cellSize: number) {
    this.cellSize = cellSize;
  }

  clear() {
    this.cells.clear();
  }

  insert(x: number, y: number, item: T) {
    const key = this.cellKey(
      Math.floor(x / this.cellSize),
      Math.floor(y / this.cellSize),
    );
    let cell = this.cells.get(key);
    if (!cell) {
      cell = [];
      this.cells.set(key, cell);
    }
    cell.push(item);
  }

  /** Collect all items in cells overlapping the given world-space AABB */
  query(left: number, top: number, right: number, bottom: number, out: T[]) {
    const cs = this.cellSize;
    const minCX = Math.floor(left / cs);
    const maxCX = Math.floor(right / cs);
    const minCY = Math.floor(top / cs);
    const maxCY = Math.floor(bottom / cs);

    for (let cx = minCX; cx <= maxCX; cx++) {
      for (let cy = minCY; cy <= maxCY; cy++) {
        const cell = this.cells.get(this.cellKey(cx, cy));
        if (cell) {
          for (let i = 0; i < cell.length; i++) out.push(cell[i]);
        }
      }
    }
  }

  private cellKey(cx: number, cy: number): number {
    // Pack two 16-bit signed ints into one positive 32-bit number
    return ((cx + 0x8000) << 16) | ((cy + 0x8000) & 0xFFFF);
  }
}
