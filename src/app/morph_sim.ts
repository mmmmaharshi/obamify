import { f32, f32bits, clamp, toU32 } from "../core/f32.ts";
import { Rand } from "../core/frand.ts";
import type { Preset } from "../core/preset.ts";

export interface SeedPos {
  x: number;
  y: number;
}

export interface SeedColor {
  rgba: [number, number, number, number];
}

const F32_PERSONAL_SPACE = f32(0.95);
const F32_MAX_VELOCITY = f32(6.0);
const F32_ALIGNMENT_FACTOR = f32(0.8);
const F32_097 = f32(0.97);
const F32_01 = f32(0.1);
const F32_05 = f32(0.5);
const F32_EPSILON = 2 ** -23;

function rustMaxF32(a: number, b: number): number {
  if (Number.isNaN(a)) return b;
  if (Number.isNaN(b)) return a;
  return a > b ? a : b;
}

function rustMinF32(a: number, b: number): number {
  if (Number.isNaN(a)) return b;
  if (Number.isNaN(b)) return a;
  return a < b ? a : b;
}

function factorCurve(x: number): number {
  const x2 = f32(x * x);
  const x3 = f32(x2 * x);
  return f32(x3 < 1000.0 ? x3 : 1000.0);
}

export class CellBody {
  srcx: number;
  srcy: number;
  dstx: number;
  dsty: number;
  velx: number;
  vely: number;
  accx: number;
  accy: number;
  dst_force: number;
  age: number;
  stroke_id: number;

  constructor(srcx = 0, srcy = 0, dstx = 0, dsty = 0, dstForce = 0) {
    this.srcx = srcx;
    this.srcy = srcy;
    this.dstx = dstx;
    this.dsty = dsty;
    this.velx = 0;
    this.vely = 0;
    this.accx = 0;
    this.accy = 0;
    this.dst_force = dstForce;
    this.age = 0;
    this.stroke_id = 0;
  }

  update(pos: SeedPos): void {
    this.velx = f32(this.velx + this.accx);
    this.vely = f32(this.vely + this.accy);
    this.accx = 0;
    this.accy = 0;
    this.velx = f32(this.velx * F32_097);
    this.vely = f32(this.vely * F32_097);
    pos.x = f32(pos.x + clamp(this.velx, -F32_MAX_VELOCITY, F32_MAX_VELOCITY));
    pos.y = f32(pos.y + clamp(this.vely, -F32_MAX_VELOCITY, F32_MAX_VELOCITY));
    this.age += 1;
  }

  applyDstForce(pos: SeedPos, sidelen: number): void {
    const elapsed = f32(f32(this.age) / f32(60.0));
    const factor =
      this.dst_force === 0.0 ? f32(0.1) : factorCurve(f32(elapsed * this.dst_force));
    const dx = f32(this.dstx - pos.x);
    const dy = f32(this.dsty - pos.y);
    const dist = f32(Math.sqrt(f32(f32(dx * dx) + f32(dy * dy))));
    let t = f32(dx * dist);
    t = f32(t * factor);
    t = f32(t / sidelen);
    this.accx = f32(this.accx + t);
    let ty = f32(dy * dist);
    ty = f32(ty * factor);
    ty = f32(ty / sidelen);
    this.accy = f32(this.accy + ty);
  }

  applyNeighbourForce(pos: SeedPos, other: SeedPos, pixelSize: number): number {
    const dx = f32(other.x - pos.x);
    const dy = f32(other.y - pos.y);
    const dist = f32(Math.sqrt(f32(f32(dx * dx) + f32(dy * dy))));
    const personalSpace = f32(pixelSize * F32_PERSONAL_SPACE);
    const invDist = f32(1.0 / dist);
    const diff = f32(personalSpace - dist);
    let weight = f32(f32(invDist * diff) / personalSpace);
    if (dist > 0.0 && dist < personalSpace) {
      this.accx = f32(this.accx - f32(dx * weight));
      this.accy = f32(this.accy - f32(dy * weight));
    } else if (Math.abs(dist) < F32_EPSILON) {
      const xbits = f32bits(pos.x);
      const ybits = f32bits(pos.y);
      const seed = BigInt(xbits) | (BigInt(ybits) << 32n);
      const rng = Rand.withSeed(seed);
      const r1 = rng.genF32Range01();
      const r2 = rng.genF32Range01();
      this.accx = f32(this.accx + f32(f32(r1 - F32_05) * F32_01));
      this.accy = f32(this.accy + f32(f32(r2 - F32_05) * F32_01));
    }
    weight = rustMaxF32(weight, 0.0);
    return weight;
  }

  applyWallForce(pos: SeedPos, sidelen: number, pixelSize: number): void {
    const personalSpace = f32(f32(pixelSize * F32_PERSONAL_SPACE) * F32_05);
    if (pos.x < personalSpace) {
      this.accx = f32(
        this.accx + f32(f32(personalSpace - pos.x) / personalSpace),
      );
    } else if (pos.x > f32(sidelen - personalSpace)) {
      this.accx = f32(
        this.accx - f32(f32(pos.x - f32(sidelen - personalSpace)) / personalSpace),
      );
    }
    if (pos.y < personalSpace) {
      this.accy = f32(
        this.accy + f32(f32(personalSpace - pos.y) / personalSpace),
      );
    } else if (pos.y > f32(sidelen - personalSpace)) {
      this.accy = f32(
        this.accy - f32(f32(pos.y - f32(sidelen - personalSpace)) / personalSpace),
      );
    }
  }

  applyStrokeAttraction(i: SeedPos, other: SeedPos, weight: number): void {
    const dx = f32(other.x - i.x);
    const dy = f32(other.y - i.y);
    let t = f32(dx * weight);
    t = f32(t * F32_ALIGNMENT_FACTOR);
    this.accx = f32(this.accx + t);
    let ty = f32(dy * weight);
    ty = f32(ty * F32_ALIGNMENT_FACTOR);
    this.accy = f32(this.accy + ty);
  }
}

function initColors(
  sidelen: number,
  source: { width: number; height: number; data: Uint8Array },
): [SeedPos[], SeedColor[], number] {
  const width = source.width;
  const height = source.height;
  if (width !== height) throw new Error("source image must be square");
  const seeds: SeedPos[] = [];
  const colors: SeedColor[] = [];
  const seedsN = width * height;
  const pixelsize = f32(f32(sidelen) / f32(width));
  for (let y = 0; y < width; y++) {
    for (let x = 0; x < width; x++) {
      const p = (y * width + x) * 3;
      seeds.push({
        x: f32(f32(f32(x) + 0.5) * pixelsize),
        y: f32(f32(f32(y) + 0.5) * pixelsize),
      });
      colors.push({
        rgba: [
          f32(f32(source.data[p]) / f32(255.0)),
          f32(f32(source.data[p + 1]) / f32(255.0)),
          f32(f32(source.data[p + 2]) / f32(255.0)),
          1.0,
        ],
      });
    }
  }
  return [seeds, colors, seedsN];
}

export class Sim {
  cells: CellBody[];
  name: string;
  reversed: boolean;
  private gridCounts: Int32Array | null = null;
  private gridCursor: Int32Array | null = null;
  private gridItems: Int32Array | null = null;
  private gridIndex: Int32Array | null = null;

  constructor(name: string) {
    this.cells = [];
    this.name = name;
    this.reversed = false;
  }

  switch(): void {
    for (const cell of this.cells) {
      const sx = cell.srcx;
      cell.srcx = cell.dstx;
      cell.dstx = sx;
      const sy = cell.srcy;
      cell.srcy = cell.dsty;
      cell.dsty = sy;
      cell.age = 0;
    }
    this.reversed = !this.reversed;
  }

  update(positions: SeedPos[], sidelen: number): void {
    if (this.cells.length === 0) return;
    const n = this.cells.length;
    const gridSize = f32(Math.sqrt(n));
    const pixelSize = f32(f32(sidelen) / gridSize);
    const gridSizeUsize = toU32(gridSize);
    const gridCells = gridSizeUsize * gridSizeUsize;
    const maxCellCoord = f32(gridSize - 1.0);
    if (!this.gridCounts || this.gridItems?.length !== n) {
      this.gridCounts = new Int32Array(gridCells + 1);
      this.gridCursor = new Int32Array(gridCells);
      this.gridItems = new Int32Array(n);
      this.gridIndex = new Int32Array(n);
    }
    const counts = this.gridCounts;
    const cursor = this.gridCursor!;
    const items = this.gridItems!;
    const gridIndex = this.gridIndex!;
    counts.fill(0);

    for (let i = 0; i < n; i++) {
      const p = positions[i];
      const x = f32(p.x / pixelSize);
      const y = f32(p.y / pixelSize);
      const yClamp = clamp(f32(Math.floor(y)), 0.0, maxCellCoord);
      const xClamp = clamp(f32(Math.floor(x)), 0.0, maxCellCoord);
      const index = toU32(f32(yClamp * gridSize)) + toU32(xClamp);
      gridIndex[i] = index;
      counts[index + 1]++;
    }
    for (let c = 1; c <= gridCells; c++) counts[c] += counts[c - 1];
    cursor.set(counts.subarray(0, gridCells));
    for (let i = 0; i < n; i++) {
      const index = gridIndex[i];
      items[cursor[index]++] = i;
    }

    const sidelenF = f32(sidelen);
    for (let i = 0; i < this.cells.length; i++) {
      const cell = this.cells[i];
      cell.applyWallForce(positions[i], sidelenF, pixelSize);
      cell.applyDstForce(positions[i], sidelenF);
    }

    for (let i = 0; i < this.cells.length; i++) {
      const pos = positions[i];
      const col = toU32(f32(pos.x / pixelSize));
      const row = toU32(f32(pos.y / pixelSize));
      let avgX = 0.0;
      let avgY = 0.0;
      let count = 0.0;
      for (let dy = 0; dy <= 2; dy++) {
        for (let dx = 0; dx <= 2; dx++) {
          if (
            col + dx === 0 ||
            row + dy === 0 ||
            col + dx >= gridSizeUsize ||
            row + dy >= gridSizeUsize
          ) {
            continue;
          }
          const ncol = col + dx - 1;
          const nrow = row + dy - 1;
          const nindex = nrow * gridSizeUsize + ncol;
          const start = counts[nindex];
          const end = counts[nindex + 1];
          for (let k = start; k < end; k++) {
            const other = items[k];
            if (other === i) continue;
            const otherCell = positions[other];
            const weight = this.cells[i].applyNeighbourForce(pos, otherCell, pixelSize);
            if (this.cells[i].stroke_id === this.cells[other].stroke_id) {
              this.cells[i].applyStrokeAttraction(pos, otherCell, weight);
            }
            avgX = f32(avgX + f32(this.cells[other].velx * weight));
            avgY = f32(avgY + f32(this.cells[other].vely * weight));
            count = f32(count + weight);
          }
        }
      }

      if (count > 0.0) {
        avgX = f32(avgX / count);
        avgY = f32(avgY / count);
        const diffX = f32(avgX - this.cells[i].velx);
        const diffY = f32(avgY - this.cells[i].vely);
        this.cells[i].accx = f32(
          this.cells[i].accx + f32(diffX * F32_ALIGNMENT_FACTOR),
        );
        this.cells[i].accy = f32(
          this.cells[i].accy + f32(diffY * F32_ALIGNMENT_FACTOR),
        );
      }
    }

    for (let i = 0; i < this.cells.length; i++) {
      this.cells[i].update(positions[i]);
    }
  }

  setAssignments(assignments: number[], sidelen: number): void {
    const width = f32(Math.sqrt(this.cells.length));
    const widthUsize = toU32(width);
    const pixelsize = f32(f32(sidelen) / width);
    for (let dstIdx = 0; dstIdx < assignments.length; dstIdx++) {
      const srcIdx = assignments[dstIdx];
      const srcX = srcIdx % widthUsize;
      const srcY = (srcIdx / widthUsize) | 0;
      const dstX = dstIdx % widthUsize;
      const dstY = (dstIdx / widthUsize) | 0;
      const prev = this.cells[srcIdx];
      const cell = new CellBody(
        f32(f32(f32(srcX) + 0.5) * pixelsize),
        f32(f32(f32(srcY) + 0.5) * pixelsize),
        f32(f32(f32(dstX) + 0.5) * pixelsize),
        f32(f32(f32(dstY) + 0.5) * pixelsize),
        prev.dst_force,
      );
      cell.age = prev.age;
      cell.stroke_id = prev.stroke_id;
      this.cells[srcIdx] = cell;
    }
  }

  preparePlay(positions: SeedPos[], reverse: boolean): void {
    if (this.reversed === reverse) {
      for (let i = 0; i < this.cells.length; i++) {
        positions[i].x = this.cells[i].srcx;
        positions[i].y = this.cells[i].srcy;
        this.cells[i].age = 0;
      }
    } else {
      for (let i = 0; i < this.cells.length; i++) {
        positions[i].x = this.cells[i].dstx;
        positions[i].y = this.cells[i].dsty;
      }
      this.switch();
    }
  }
}

export function initImage(
  sidelen: number,
  source: Preset,
): [number, SeedPos[], SeedColor[], Sim] {
  const img = {
    width: source.inner.width,
    height: source.inner.height,
    data: source.inner.source_img,
  };
  const [seeds, colors, seedsN] = initColors(sidelen, img);
  const sim = new Sim(source.inner.name);
  sim.cells = Array.from({ length: seedsN }, () => new CellBody());
  sim.setAssignments(source.assignments, sidelen);
  for (const cell of sim.cells) cell.dst_force = f32(0.13);
  return [seedsN, seeds, colors, sim];
}

export function initCanvas(
  sidelen: number,
  source: { name: string; width: number; height: number; source_img: Uint8Array },
): [number, SeedPos[], SeedColor[], Sim] {
  const pixels = { width: source.width, height: source.height, data: source.source_img };
  const [seeds, colors, seedsN] = initColors(sidelen, pixels);
  const sim = new Sim(source.name);
  sim.cells = Array.from({ length: seedsN }, () => new CellBody());
  const n = source.width * source.height;
  const assignments = new Array<number>(n);
  for (let i = 0; i < n; i++) assignments[i] = i;
  sim.setAssignments(assignments, sidelen);
  return [seedsN, seeds, colors, sim];
}
