import { process } from "../core/calculate/mod.ts";
import {
  adjustProximity,
  cloneWithNewId,
  defaultGenerationSettings,
  getRawTarget,
  setDefaultAssets,
  setRawTarget,
  type Algorithm,
  type GenerationSettings,
} from "../core/calculate/util.ts";
import type { ProgressMsg } from "../core/calculate/messages.ts";
import { decodePng, type RgbImage } from "../core/png.ts";
import { decodeJpeg } from "../core/jpeg.ts";
import { decodeWebp } from "../core/webp.ts";
import type { Preset } from "../core/preset.ts";
import {
  applyCropScale,
  blendRgbImages,
  ensureReasonableSize,
} from "../core/image.ts";
import { f32, clamp } from "../core/f32.ts";
import {
  DrawingSimulation,
  initPixelData,
  type PixelData,
} from "../core/calculate/drawing_process.ts";
import { initCanvas as initCanvasSim, initImage, Sim, type SeedColor, type SeedPos } from "./morph_sim.ts";
import {
  encodeActiveColors,
  GIF_FRAMERATE,
  GIF_MAX_FRAMES,
  GIF_MAX_SIZE,
  GIF_MIN_FRAMES,
  GIF_RESOLUTION,
  GIF_SPEED,
  GifEncoder,
  NeuQuant,
} from "./gif_recorder.ts";
import { Renderer } from "./renderer.ts";

const DEFAULT_RESOLUTION = 1024;
const PRESET_NAMES = ["wisetree", "blackhole", "cat", "cat2", "colorful"];
const PRESET_STORAGE_KEY = "obamify_presets_v2";
const OBAMIFIED_STORAGE_KEY = "obamify_has_obamified_once_v1";

function $(id: string): HTMLElement {
  return document.getElementById(id)!;
}

function $button(id: string): HTMLButtonElement {
  return $(id) as HTMLButtonElement;
}

function $input(id: string): HTMLInputElement {
  return $(id) as HTMLInputElement;
}

function $select(id: string): HTMLSelectElement {
  return $(id) as HTMLSelectElement;
}

function $canvas(id: string): HTMLCanvasElement {
  return $(id) as HTMLCanvasElement;
}

function bytesToBase64(bytes: Uint8Array): string {
  let s = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    s += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(s);
}

function base64ToBytes(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const STATE_DB_NAME = "obamify_state_v1";
const STATE_STORE = "state";
const STATE_PRESETS_KEY = "presets";

function openStateDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(STATE_DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STATE_STORE)) {
          req.result.createObjectStore(STATE_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function idbGet<T>(db: IDBDatabase, key: string): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STATE_STORE, "readonly");
    const req = tx.objectStore(STATE_STORE).get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error);
  });
}

function idbPut(db: IDBDatabase, key: string, value: unknown): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STATE_STORE, "readwrite");
    tx.objectStore(STATE_STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("transaction aborted"));
  });
}

function storedPresetsToPresets(stored: unknown): Preset[] | null {
  if (!Array.isArray(stored) || stored.length === 0) return null;
  const presets: Preset[] = [];
  for (const p of stored as any[]) {
    const inner = p?.inner;
    if (
      !inner ||
      typeof inner.name !== "string" ||
      !Number.isFinite(inner.width) ||
      !Number.isFinite(inner.height) ||
      inner.width <= 0 ||
      inner.height <= 0 ||
      !Array.isArray(p.assignments)
    ) {
      return null;
    }
    let sourceImg: Uint8Array;
    if (inner.source_img instanceof Uint8Array) {
      sourceImg = inner.source_img;
    } else if (typeof inner.source === "string") {
      sourceImg = base64ToBytes(inner.source);
    } else if (Array.isArray(inner.source_img)) {
      sourceImg = Uint8Array.from(inner.source_img);
    } else {
      return null;
    }
    if (sourceImg.length !== inner.width * inner.height * 3) return null;
    presets.push({
      inner: {
        name: inner.name,
        width: inner.width,
        height: inner.height,
        source_img: sourceImg,
      },
      assignments: p.assignments as number[],
    });
  }
  return presets;
}

async function loadStoredPresets(): Promise<Preset[] | null> {
  const db = await openStateDb();
  if (db) {
    try {
      const stored = await idbGet<unknown>(db, STATE_PRESETS_KEY);
      const presets = storedPresetsToPresets(stored);
      if (presets) {
        db.close();
        return presets;
      }
    } catch {
      // fall through to legacy localStorage
    }
    db.close();
  }
  try {
    const saved = localStorage.getItem(PRESET_STORAGE_KEY);
    if (saved) {
      const presets = storedPresetsToPresets(JSON.parse(saved));
      if (presets) return presets;
    }
  } catch {
    // ignore broken saved state
  }
  return null;
}

function defaultPresetName(n: string): string {
  let name = n;
  const dot = name.lastIndexOf(".");
  if (dot > 0) name = name.slice(0, dot);
  if (name.length === 0) name = "untitled";
  const chars = Array.from(name);
  if (chars.length > 20) name = chars.slice(0, 20).join("");
  return name;
}

function rgbToImageData(img: RgbImage): ImageData {
  const out = new Uint8ClampedArray(img.width * img.height * 4);
  for (let i = 0; i < img.width * img.height; i++) {
    out[i * 4] = img.data[i * 3];
    out[i * 4 + 1] = img.data[i * 3 + 1];
    out[i * 4 + 2] = img.data[i * 3 + 2];
    out[i * 4 + 3] = 255;
  }
  return new ImageData(out, img.width, img.height);
}

function drawImage(canvas: HTMLCanvasElement, img: RgbImage): void {
  const ctx = canvas.getContext("2d")!;
  canvas.width = img.width;
  canvas.height = img.height;
  ctx.putImageData(rgbToImageData(img), 0, 0);
}

async function loadDefaultAssets(): Promise<void> {
  const [targetBuf, weightsBuf] = await Promise.all([
    fetch("assets/target256.png").then((r) => r.arrayBuffer()),
    fetch("assets/weights256.png").then((r) => r.arrayBuffer()),
  ]);
  const target = await decodePng(new Uint8Array(targetBuf));
  const weights = await decodePng(new Uint8Array(weightsBuf));
  setDefaultAssets({ target, weights });
}

async function decodeImageBytes(bytes: Uint8Array): Promise<RgbImage> {
  const isPng =
    bytes.length >= 8 &&
    bytes[0] === 137 &&
    bytes[1] === 80 &&
    bytes[2] === 78 &&
    bytes[3] === 71;
  if (isPng) {
    return decodePng(bytes);
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    return decodeJpeg(bytes);
  }
  const isWebp =
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50;
  if (isWebp) {
    return decodeWebp(bytes);
  }
  const bitmap = await createImageBitmap(new Blob([bytes]));
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const rgb = new Uint8Array(canvas.width * canvas.height * 3);
  for (let i = 0; i < canvas.width * canvas.height; i++) {
    rgb[i * 3] = data[i * 4];
    rgb[i * 3 + 1] = data[i * 4 + 1];
    rgb[i * 3 + 2] = data[i * 4 + 2];
  }
  return { width: canvas.width, height: canvas.height, data: rgb };
}

async function loadPresets(): Promise<Preset[]> {
  const stored = await loadStoredPresets();
  if (stored) return stored;
  return Promise.all(
    PRESET_NAMES.map(async (name) => {
      const [srcBuf, assText] = await Promise.all([
        fetch(`presets/${name}/source.png`).then((r) => r.arrayBuffer()),
        fetch(`presets/${name}/assignments.json`).then((r) => r.text()),
      ]);
      const img = await decodePng(new Uint8Array(srcBuf));
      const assignments = JSON.parse(assText) as number[];
      return {
        inner: {
          name,
          width: img.width,
          height: img.height,
          source_img: img.data,
        },
        assignments,
      };
    }),
  );
}

async function decodeImageFile(file: File): Promise<RgbImage> {
  return decodeImageBytes(new Uint8Array(await file.arrayBuffer()));
}

interface Configuring {
  source: RgbImage;
  settings: GenerationSettings;
}

type ConfiguringCache = Configuring & { cache: unknown };

interface GifState {
  id: number;
  status: "none" | "recording" | "error" | "complete";
  encoder: GifEncoder | null;
  palette: NeuQuant | null;
  frameCount: number;
  shouldStopFlag: boolean;
  pending: Uint8Array | null;
  error: string;
  resultUrl: string | null;
  resultName: string | null;
  delay: number;
}

export class ObamifyApp {
  private canvas: HTMLCanvasElement;
  private renderer: Renderer;
  private size: [number, number] = [DEFAULT_RESOLUTION, DEFAULT_RESOLUTION];
  private seedCount = 0;
  private seeds: SeedPos[] = [];
  private colors: SeedColor[] = [];
  private sim: Sim = new Sim("");
  private presets: Preset[] = [];
  private currentPreset = 0;
  private reverse = false;
  private animate = true;
  private animSpeed = 1;
  private frameCount = 0;
  private previewActive = false;
  private hasObamifiedOnce = false;
  private mode: "transform" | "draw" = "transform";
  private drawingColor: [number, number, number, number] = [0, 0, 0, 0.5];
  private drawingColorIndex = 0;
  private pixelData: PixelData[] = [];
  private drawingId = 0;
  private strokeCount = 0;
  private drawPointerDown = false;
  private lastDrawPos: [number, number] | null = null;
  private blankImg: RgbImage | null = null;

  private worker: Worker | null = null;
  private inbox: ProgressMsg[] = [];
  private progressId: string | null = null;
  private lastProgress = 0;
  private progressCancelled = false;
  private progressError: string | null = null;

  private configuring: ConfiguringCache | null = null;
  private savedConfig: { img: RgbImage; settings: GenerationSettings } | null = null;
  private filePickTarget: "new" | "source" | "target" | null = null;
  private errorMessage: string | null = null;

  private gif: GifState = {
    id: 0,
    status: "none",
    encoder: null,
    palette: null,
    frameCount: 0,
    shouldStopFlag: false,
    pending: null,
    error: "",
    resultUrl: null,
    resultName: null,
    delay: 8,
  };

  constructor(canvas: HTMLCanvasElement, presets: Preset[]) {
    this.canvas = canvas;
    this.renderer = new Renderer(canvas, DEFAULT_RESOLUTION, DEFAULT_RESOLUTION);
    this.presets = presets;
    this.hasObamifiedOnce =
      (() => {
        try {
          return localStorage.getItem(OBAMIFIED_STORAGE_KEY) === "true";
        } catch {
          return false;
        }
      })();
    this.bindUi();
    const randomPreset = Math.floor(Math.random() * this.presets.length);
    this.currentPreset = randomPreset;
    this.changeSim(this.presets[randomPreset], randomPreset);
    this.updatePresetUi();
    this.updateSpeedUi();
    this.updateProgressUi();
  }

  private bindUi(): void {
    $button("play-btn").addEventListener("click", () => {
      this.animate = true;
      this.sim.preparePlay(this.seeds, this.reverse);
      this.renderer.updateSeedPositions(this.seeds);
    });
    document.querySelectorAll<HTMLButtonElement>(".speed-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.animSpeed = Math.max(1, parseInt(btn.dataset.speed || "1", 10));
        this.updateSpeedUi();
      });
    });
    $input("reverse-check").addEventListener("change", (e) => {
      this.reverse = (e.target as HTMLInputElement).checked;
      this.animate = true;
      this.updateTopUi();
      this.resetSim();
    });
    $button("save-gif-btn").addEventListener("click", () => this.saveGif());
    $button("preset-selected").addEventListener("click", (e) => {
      e.stopPropagation();
      const menu = $("preset-menu");
      if (menu.hidden) {
        this.buildPresetMenu();
        menu.hidden = false;
      } else {
        menu.hidden = true;
      }
    });
    document.addEventListener("click", () => {
      $("preset-menu").hidden = true;
    });
    $button("new-image-btn").addEventListener("click", () => this.onNewImage());
    $button("draw-btn").addEventListener("click", () => {
      void this.enterDrawMode();
    });
    $button("draw-transform-btn").addEventListener("click", () => this.exitDrawMode());
    $button("draw-reset-btn").addEventListener("click", () => this.initCanvasDrawing());
    document.querySelectorAll<HTMLButtonElement>(".color-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.setDrawingColorIndex(parseInt(btn.dataset.index || "0", 10));
      });
    });
    window.addEventListener("keydown", (e) => {
      if (this.mode !== "draw") return;
      if (e.key >= "1" && e.key <= "5") {
        this.setDrawingColorIndex(parseInt(e.key, 10) - 1);
      }
    });
    this.canvas.addEventListener("pointerdown", (e) => {
      if (this.mode !== "draw" || e.button !== 0) return;
      const p = this.mapPointerToImage(e);
      if (!p) return;
      this.drawPointerDown = true;
      this.canvas.setPointerCapture(e.pointerId);
      this.drawAt(this.lastDrawPos, p);
      this.lastDrawPos = p;
    });
    this.canvas.addEventListener("pointermove", (e) => {
      if (this.mode !== "draw" || !this.drawPointerDown) return;
      const p = this.mapPointerToImage(e);
      if (!p) return;
      this.drawAt(this.lastDrawPos, p);
      this.lastDrawPos = p;
    });
    const endDraw = () => {
      this.drawPointerDown = false;
      this.lastDrawPos = null;
    };
    this.canvas.addEventListener("pointerup", endDraw);
    this.canvas.addEventListener("pointercancel", endDraw);
    this.canvas.addEventListener("pointerleave", () => {
      if (!this.drawPointerDown) this.lastDrawPos = null;
    });

    const fileInput = $input("file-input");
    fileInput.addEventListener("change", async () => {
      const file = fileInput.files?.[0];
      if (!file || !this.filePickTarget) {
        fileInput.value = "";
        return;
      }
      fileInput.value = "";
      try {
        let img = await decodeImageFile(file);
        img = ensureReasonableSize(img);
        const target = this.filePickTarget;
        this.filePickTarget = null;
        if (target === "new") {
          this.configuring = {
            source: img,
            settings: defaultGenerationSettings(crypto.randomUUID(), defaultPresetName(file.name)),
            cache: null,
          };
          this.openSettings();
        } else if (target === "source") {
          if (this.configuring) {
            this.configuring.source = img;
            this.refreshPreviews();
          }
        } else if (target === "target") {
          if (this.configuring) {
            setRawTarget(this.configuring.settings, img);
            this.refreshPreviews();
          }
        }
      } catch (err) {
        this.showError(`failed to load image: ${err instanceof Error ? err.message : String(err)}`);
      }
    });

    $button("change-source-btn").addEventListener("click", () => {
      this.filePickTarget = "source";
      $input("file-input").click();
    });
    $button("change-target-btn").addEventListener("click", () => {
      this.filePickTarget = "target";
      $input("file-input").click();
    });
    $input("settings-name").addEventListener("input", (e) => {
      if (this.configuring) this.configuring.settings.name = (e.target as HTMLInputElement).value;
    });
    const bindCrop = (
      prefix: "source" | "target",
      field: "scale" | "x" | "y",
      sliderId: string,
    ) => {
      $input(sliderId).addEventListener("input", (e) => {
        if (!this.configuring) return;
        const v = parseFloat((e.target as HTMLInputElement).value);
        const cs =
          prefix === "source"
            ? this.configuring.settings.source_crop_scale
            : this.configuring.settings.target_crop_scale;
        cs[field] = v;
        this.refreshPreviews();
      });
    };
    bindCrop("source", "scale", "source-scale");
    bindCrop("source", "x", "source-x");
    bindCrop("source", "y", "source-y");
    bindCrop("target", "scale", "target-scale");
    bindCrop("target", "x", "target-x");
    bindCrop("target", "y", "target-y");
    $input("resolution-slider").addEventListener("input", (e) => {
      if (!this.configuring) return;
      const v = parseInt((e.target as HTMLInputElement).value, 10);
      this.configuring.settings.sidelen = v;
      $("resolution-value").textContent = String(v);
    });
    $input("proximity-slider").addEventListener("input", (e) => {
      if (!this.configuring) return;
      const v = parseInt((e.target as HTMLInputElement).value, 10);
      this.configuring.settings.proximity_importance = v;
      $("proximity-value").textContent = String(v);
    });
    $select("algorithm-select").addEventListener("change", (e) => {
      if (!this.configuring) return;
      this.configuring.settings.algorithm = (e.target as HTMLSelectElement).value as Algorithm;
    });
    $button("start-btn").addEventListener("click", () => this.startGeneration());
    $button("cancel-settings-btn").addEventListener("click", () => {
      this.configuring = null;
      $("settings-modal").hidden = true;
      this.showIcons();
    });
    $button("cancel-job-btn").addEventListener("click", () => this.cancelJob());
    $button("close-progress-error-btn").addEventListener("click", () => this.closeProgressError());
    $button("error-close-btn").addEventListener("click", () => {
      this.errorMessage = null;
      $("error-modal").hidden = true;
    });
    window.addEventListener("resize", () => this.updateOverlapVisibility());
  }

  private showIcons(): void {
    const icons = document.querySelector(".bottom-left-icons") as HTMLElement | null;
    if (icons) icons.style.display = "flex";
  }

  private hideIcons(): void {
    const icons = document.querySelector(".bottom-left-icons") as HTMLElement | null;
    if (icons) icons.style.display = "none";
  }

  private showError(msg: string): void {
    this.errorMessage = msg;
    $("error-text").textContent = msg;
    $("error-modal").hidden = false;
  }

  private setDrawingColorIndex(index: number): void {
    const colors: [number, number, number, number][] = [
      [0, 0, 0, 0.5],
      [0x86 / 255, 0xd9 / 255, 0xe3 / 255, 0.5],
      [0x38 / 255, 0x32 / 255, 0x32 / 255, 0.5],
      [0xd4 / 255, 0x99 / 255, 0x76 / 255, 0.5],
      [0x79 / 255, 0x30 / 255, 0x25 / 255, 0.5],
    ];
    if (index < 0 || index >= colors.length) return;
    this.drawingColorIndex = index;
    this.drawingColor = colors[index];
    document.querySelectorAll<HTMLButtonElement>(".color-btn").forEach((btn) => {
      btn.classList.toggle(
        "active",
        parseInt(btn.dataset.index || "0", 10) === index,
      );
    });
  }

  private async enterDrawMode(): Promise<void> {
    this.mode = "draw";
    $("transform-controls").style.display = "none";
    $("draw-controls").hidden = false;
    this.canvas.classList.add("drawing");
    try {
      if (!this.blankImg) {
        const bytes = new Uint8Array(
          await (await fetch("assets/blank.png")).arrayBuffer(),
        );
        this.blankImg = await decodePng(bytes);
      }
      if (this.mode !== "draw") return;
      this.initCanvasDrawing();
    } catch (err) {
      this.showError(err instanceof Error ? err.message : String(err));
      this.exitDrawMode();
    }
  }

  private initCanvasDrawing(): void {
    if (!this.blankImg) return;
    this.resizeRenderer([DEFAULT_RESOLUTION, DEFAULT_RESOLUTION]);
    const blank = this.blankImg;
    const settings = defaultGenerationSettings(crypto.randomUUID(), "canvas");
    const source = {
      name: "canvas",
      width: blank.width,
      height: blank.height,
      source_img: blank.data.slice(),
    };
    const [seedCount, seeds, colors, sim] = initCanvasSim(this.size[0], source);
    this.applySimInit(seedCount, seeds, colors, sim);
    const frameCount = this.frameCount;
    this.pixelData = initPixelData(frameCount);
    this.strokeCount = 0;
    this.drawPointerDown = false;
    this.lastDrawPos = null;
    this.setDrawingColorIndex(this.drawingColorIndex);
    this.animate = true;
    this.drawingId += 1;
    const myId = this.drawingId;
    const drawingSim = new DrawingSimulation(
      source,
      settings,
      (msg) => {
        if (this.drawingId !== myId) return;
        if (msg.type === "update_assignments") {
          this.sim.setAssignments(msg.assignments, this.size[0]);
        } else if (msg.type === "error") {
          this.showError(msg.message);
        }
      },
      () => this.colors,
      () => this.pixelData,
      frameCount,
      () => this.drawingId !== myId || this.mode !== "draw",
    );
    const CHUNK_SWAPS = 65536;
    const step = () => {
      if (this.drawingId !== myId || this.mode !== "draw") return;
      try {
        drawingSim.advance(CHUNK_SWAPS);
      } catch (err) {
        this.showError(err instanceof Error ? err.message : String(err));
        return;
      }
      setTimeout(step, 0);
    };
    setTimeout(step, 0);
  }

  private exitDrawMode(): void {
    this.drawingId += 1;
    this.mode = "transform";
    this.drawPointerDown = false;
    this.lastDrawPos = null;
    this.canvas.classList.remove("drawing");
    $("draw-controls").hidden = true;
    $("transform-controls").style.display = "flex";
    this.animate = true;
    this.changeSim(this.presets[0], 0);
  }

  private mapPointerToImage(e: PointerEvent): [number, number] | null {
    const rect = this.canvas.getBoundingClientRect();
    const scale = Math.min(
      rect.width / this.size[0],
      rect.height / this.size[1],
    );
    const dispW = this.size[0] * scale;
    const dispH = this.size[1] * scale;
    const offX = rect.left + (rect.width - dispW) / 2;
    const offY = rect.top + (rect.height - dispH) / 2;
    const imgX = (e.clientX - offX) / scale;
    const imgY = (e.clientY - offY) / scale;
    if (imgX < 0 || imgY < 0 || imgX >= this.size[0] || imgY >= this.size[1]) {
      return null;
    }
    return [imgX, imgY];
  }

  private pointToLineDist(
    px: number,
    py: number,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
  ): number {
    const dx = x1 - x0;
    const dy = y1 - y0;
    if (dx === 0.0 && dy === 0.0) {
      return f32(Math.hypot(px - x0, py - y0));
    }
    const t =
      ((px - x0) * dx + (py - y0) * dy) / (dx * dx + dy * dy);
    if (t < 0.0) return f32(Math.hypot(px - x0, py - y0));
    if (t > 1.0) return f32(Math.hypot(px - x1, py - y1));
    const projX = x0 + t * dx;
    const projY = y0 + t * dy;
    return f32(Math.hypot(px - projX, py - projY));
  }

  private drawAt(lastMousePos: [number, number] | null, mousepos: [number, number]): void {
    const strokeId = lastMousePos === null ? ++this.strokeCount : this.strokeCount;
    const color = this.drawingColor;
    const isBlack =
      color[0] === 0.0 && color[1] === 0.0 && color[2] === 0.0 && color[3] === 0.5;
    const thickness = isBlack ? 30.0 : 50.0;
    const transition = 10.0;
    const last = lastMousePos ?? mousepos;
    for (let i = 0; i < this.seeds.length; i++) {
      const sx = this.seeds[i].x;
      const sy = this.seeds[i].y;
      const dist = this.pointToLineDist(sx, sy, last[0], last[1], mousepos[0], mousepos[1]);
      if (dist < thickness + transition) {
        const alpha =
          clamp((thickness + transition - dist) / transition, 0.0, 1.0) * color[3];
        const blend = (c1: number, c2: number, a: number) => (1.0 - a) * c1 + a * c2;
        const rgba = this.colors[i].rgba;
        rgba[0] = blend(rgba[0], color[0], alpha);
        rgba[1] = blend(rgba[1], color[1], alpha);
        rgba[2] = blend(rgba[2], color[2], alpha);
        const cell = this.sim.cells[i];
        cell.age = 0;
        cell.dst_force = f32(
          f32(0.05) + f32(Math.sqrt(f32(f32(strokeId) * f32(0.004)))),
        );
        cell.stroke_id = strokeId;
        this.pixelData[i] = { stroke_id: strokeId, last_edited: this.frameCount };
      }
    }
    this.renderer.updateColors(this.colors);
  }

  private applySimInit(
    seedCount: number,
    seeds: SeedPos[],
    colors: SeedColor[],
    sim: Sim,
  ): void {
    this.seedCount = seedCount;
    this.seeds = seeds;
    this.colors = colors;
    this.sim = sim;
    this.previewActive = false;
    this.renderer.clearPreview();
    this.renderer.setSeeds(seedCount, seeds, colors);
  }

  private changeSim(preset: Preset, index: number): void {
    const [seedCount, seeds, colors, sim] = initImage(this.size[0], preset);
    sim.preparePlay(seeds, this.reverse);
    this.applySimInit(seedCount, seeds, colors, sim);
    this.currentPreset = index;
    this.updatePresetUi();
  }

  private resetSim(): void {
    this.changeSim(this.presets[this.currentPreset], this.currentPreset);
  }

  private async saveState(): Promise<void> {
    try {
      localStorage.setItem(OBAMIFIED_STORAGE_KEY, String(this.hasObamifiedOnce));
    } catch {
      // IndexedDB still stores presets; flag is a minor preference.
    }
    const record = this.presets.map((p) => ({
      inner: {
        name: p.inner.name,
        width: p.inner.width,
        height: p.inner.height,
        source_img: p.inner.source_img,
      },
      assignments: p.assignments,
    }));
    const db = await openStateDb();
    if (db) {
      try {
        await idbPut(db, STATE_PRESETS_KEY, record);
        db.close();
        try {
          localStorage.removeItem(PRESET_STORAGE_KEY);
        } catch {
          // ignore
        }
        return;
      } catch (err) {
        db.close();
        console.warn("IndexedDB save failed, falling back to localStorage:", err);
      }
    }
    try {
      localStorage.setItem(
        PRESET_STORAGE_KEY,
        JSON.stringify(
          this.presets.map((p) => ({
            inner: {
              name: p.inner.name,
              width: p.inner.width,
              height: p.inner.height,
              source: bytesToBase64(p.inner.source_img),
            },
            assignments: p.assignments,
          })),
        ),
      );
    } catch (err) {
      const message = `failed to save presets: ${err instanceof Error ? err.message : String(err)}`;
      console.error(message);
      this.showError(message);
    }
  }

  private onNewImage(): void {
    if (this.savedConfig) {
      this.configuring = {
        source: this.savedConfig.img,
        settings: cloneWithNewId(this.savedConfig.settings),
        cache: null,
      };
      this.openSettings();
    } else {
      this.filePickTarget = "new";
      $input("file-input").click();
    }
  }

  private openSettings(): void {
    if (!this.configuring) return;
    const { settings } = this.configuring;
    $input("settings-name").value = settings.name;
    $input("source-scale").value = String(settings.source_crop_scale.scale);
    $input("source-x").value = String(settings.source_crop_scale.x);
    $input("source-y").value = String(settings.source_crop_scale.y);
    $input("target-scale").value = String(settings.target_crop_scale.scale);
    $input("target-x").value = String(settings.target_crop_scale.x);
    $input("target-y").value = String(settings.target_crop_scale.y);
    $input("resolution-slider").value = String(settings.sidelen);
    $("resolution-value").textContent = String(settings.sidelen);
    $input("proximity-slider").value = String(settings.proximity_importance);
    $("proximity-value").textContent = String(settings.proximity_importance);
    $select("algorithm-select").value = settings.algorithm;
    $("settings-modal").hidden = false;
    this.hideIcons();
    this.refreshPreviews();
  }

  private updateOverlapVisibility(): void {
    const col = $("overlap-col");
    const landscape = window.innerWidth > window.innerHeight;
    col.style.display = landscape ? "flex" : "none";
  }

  private refreshPreviews(): void {
    if (!this.configuring) return;
    const { source, settings } = this.configuring;
    drawImage(
      $canvas("source-preview"),
      applyCropScale(source, settings.source_crop_scale, 128),
    );
    const targetRaw = getRawTarget(settings);
    drawImage(
      $canvas("target-preview"),
      applyCropScale(targetRaw, settings.target_crop_scale, 128),
    );
    const src64 = applyCropScale(source, settings.source_crop_scale, 64);
    const tgt64 = applyCropScale(targetRaw, settings.target_crop_scale, 64);
    drawImage($canvas("overlap-preview"), blendRgbImages(src64, tgt64, 0.5));
    this.updateOverlapVisibility();
  }

  private startGeneration(): void {
    if (!this.configuring) return;
    const { source: img, settings: uiSettings } = this.configuring;
    this.configuring = null;
    $("settings-modal").hidden = true;
    this.progressId = uiSettings.id;
    this.lastProgress = 0;
    this.progressCancelled = false;
    this.progressError = null;
    this.savedConfig = {
      img,
      settings: {
        ...uiSettings,
        custom_target: uiSettings.custom_target
          ? {
              width: uiSettings.custom_target.width,
              height: uiSettings.custom_target.height,
              data: uiSettings.custom_target.data.slice(),
            }
          : null,
        target_crop_scale: { ...uiSettings.target_crop_scale },
        source_crop_scale: { ...uiSettings.source_crop_scale },
      },
    };
    const settings: GenerationSettings = {
      ...uiSettings,
      proximity_importance: adjustProximity(
        uiSettings.proximity_importance,
        uiSettings.sidelen,
      ),
      target_crop_scale: { ...uiSettings.target_crop_scale },
      source_crop_scale: { ...uiSettings.source_crop_scale },
      custom_target: uiSettings.custom_target
        ? {
            width: uiSettings.custom_target.width,
            height: uiSettings.custom_target.height,
            data: uiSettings.custom_target.data.slice(),
          }
        : null,
    };
    const unprocessed = {
      name: settings.name,
      width: img.width,
      height: img.height,
      source_img: img.data.slice(),
    };
    this.resizeRenderer([settings.sidelen, settings.sidelen]);
    this.showProgressModal();
    this.ensureWorker();
    this.startJob(unprocessed, settings);
  }

  private showProgressModal(): void {
    $("progress-modal").hidden = false;
    $("progress-error").hidden = true;
    $("close-progress-error-btn").hidden = true;
    $("cancel-job-btn").hidden = false;
    this.hideIcons();
    this.updateProgressUi();
  }

  private hideProgressModal(): void {
    $("progress-modal").hidden = true;
    this.progressId = null;
    this.showIcons();
  }

  private ensureWorker(): void {
    if (this.worker) return;
    const worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<ProgressMsg>) => {
      this.inbox.push(e.data);
    };
    worker.onerror = (e) => {
      console.error("worker error:", e.message);
    };
    worker.onmessageerror = (e) => {
      console.error("worker messageerror:", e);
    };
    this.worker = worker;
  }

  private startJob(
    source: { name: string; width: number; height: number; source_img: Uint8Array },
    settings: GenerationSettings,
  ): void {
    this.worker?.postMessage({ type: "process", source, settings });
  }

  private cancelJob(): void {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.inbox.length = 0;
    this.previewActive = false;
    this.renderer.clearPreview();
    this.progressCancelled = false;
    this.resizeRenderer([DEFAULT_RESOLUTION, DEFAULT_RESOLUTION]);
    this.hideProgressModal();
    this.updateProgressUi();
  }

  private closeProgressError(): void {
    this.cancelJob();
  }

  private processInbox(): void {
    while (this.inbox.length > 0) {
      const msg = this.inbox.shift()!;
      if (!this.progressId && msg.type !== "error") continue;
      switch (msg.type) {
        case "progress":
          if (this.progressId) {
            this.lastProgress = msg.value;
            this.updateProgressUi();
          }
          break;
        case "update_preview":
          if (this.progressId) {
            this.previewActive = true;
            this.renderer.setPreview(msg.width, msg.height, msg.data);
          }
          break;
        case "update_assignments":
          this.sim.setAssignments(msg.assignments, this.size[0]);
          break;
        case "done": {
          this.previewActive = false;
          this.renderer.clearPreview();
          this.resizeRenderer([DEFAULT_RESOLUTION, DEFAULT_RESOLUTION]);
          this.presets.push(msg.preset);
          this.changeSim(msg.preset, this.presets.length - 1);
          this.animate = true;
          this.hasObamifiedOnce = true;
          void this.saveState();
          this.hideProgressModal();
          this.updatePresetUi();
          break;
        }
        case "error":
          this.progressError = msg.message;
          $("progress-error").textContent = `error: ${msg.message}`;
          $("progress-error").hidden = false;
          $("close-progress-error-btn").hidden = false;
          break;
        case "cancelled":
          this.cancelJob();
          break;
      }
    }
  }

  private updateProgressUi(): void {
    const bar = $("progress-bar") as HTMLProgressElement;
    bar.value = this.lastProgress;
    let label: string;
    if (this.progressCancelled) label = "cancelling...";
    else if (this.lastProgress === 0.0) label = "preparing...";
    else label = "processing...";
    $("progress-label").textContent = label;
  }

  private resizeRenderer(size: [number, number]): void {
    this.size = size;
    this.renderer.resize(size[0], size[1]);
  }

  private updatePresetUi(): void {
    const name = this.sim.name;
    const chars = Array.from(name);
    const display = chars.length > 13 ? chars.slice(0, 10).join("") + "…" : name;
    $button("preset-selected").textContent = display;
    this.updateTopUi();
  }

  private updateSpeedUi(): void {
    document.querySelectorAll<HTMLButtonElement>(".speed-btn").forEach((btn) => {
      const active = parseInt(btn.dataset.speed || "1", 10) === this.animSpeed;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
    });
  }

  private updateTopUi(): void {
    $input("reverse-check").checked = this.reverse;
    $button("save-gif-btn").textContent = this.reverse ? "save reverse gif" : "save gif";
    const newBtn = $button("new-image-btn");
    if (!this.hasObamifiedOnce) newBtn.classList.add("glow");
    else newBtn.classList.remove("glow");
  }

  private buildPresetMenu(): void {
    const menu = $("preset-menu");
    menu.innerHTML = "";
    this.presets.forEach((preset, i) => {
      const row = document.createElement("div");
      row.className = "menu-row";
      const btn = document.createElement("button");
      btn.className = "preset-btn" + (i === this.currentPreset ? " selected" : "");
      btn.textContent = preset.inner.name;
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        this.changeSim(preset, i);
        this.animate = true;
        menu.hidden = true;
      });
      row.appendChild(btn);
      if (this.presets.length > 5) {
        const del = document.createElement("button");
        del.className = "del-btn";
        del.textContent = "x";
        del.title = "delete preset";
        del.addEventListener("click", (e) => {
          e.stopPropagation();
          this.removePreset(i);
          this.buildPresetMenu();
        });
        row.appendChild(del);
      }
      menu.appendChild(row);
    });
  }

  private removePreset(idx: number): void {
    const removedCurrent = idx === this.currentPreset;
    this.presets.splice(idx, 1);
    if (removedCurrent) {
      const newIndex = Math.min(idx, this.presets.length - 1);
      this.changeSim(this.presets[newIndex], newIndex);
      this.animate = true;
    } else if (idx < this.currentPreset) {
      this.currentPreset -= 1;
    }
    void this.saveState();
    this.updatePresetUi();
  }

  private gifName(): string {
    return this.reverse ? `unobamify_${this.sim.name}` : `obamify_${this.sim.name}`;
  }

  private saveGif(): void {
    if (this.gif.status === "recording") return;
    try {
      const nq = new NeuQuant(1, 256, encodeActiveColors(this.colors));
      const encoder = new GifEncoder(GIF_RESOLUTION, GIF_RESOLUTION, nq.paletteRgb());
      const delay = Math.trunc(
        Math.fround(Math.fround(100.0 / Math.fround(GIF_FRAMERATE)) / Math.fround(GIF_SPEED)),
      );
      this.gif = {
        id: this.gif.id,
        status: "recording",
        encoder,
        palette: nq,
        frameCount: 0,
        shouldStopFlag: false,
        pending: null,
        error: "",
        resultUrl: null,
        resultName: null,
        delay,
      };
      this.resizeRenderer([GIF_RESOLUTION, GIF_RESOLUTION]);
      this.resetSim();
      this.animate = true;
      for (let i = 0; i < 20; i++) {
        this.sim.update(this.seeds, this.size[0]);
      }
      this.updateGifModal();
    } catch (err) {
      this.gif.status = "error";
      this.gif.error = err instanceof Error ? err.message : String(err);
      this.updateGifModal();
    }
  }

  private gifShouldStop(): boolean {
    if (this.gif.frameCount < GIF_MIN_FRAMES) return false;
    if (this.gif.frameCount >= GIF_MAX_FRAMES) return true;
    return this.gif.shouldStopFlag;
  }

  private tryWriteGifFrame(rgba: Uint8Array): boolean {
    const encoder = this.gif.encoder;
    const palette = this.gif.palette;
    if (!encoder || !palette) throw new Error("No encoder");
    const n = GIF_RESOLUTION * GIF_RESOLUTION;
    const pixels = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const p = i * 4;
      pixels[i] = palette.indexOf(rgba[p], rgba[p + 1], rgba[p + 2], rgba[p + 3]) & 0xff;
    }
    if (encoder.length + pixels.length + 32 > GIF_MAX_SIZE) {
      this.gif.shouldStopFlag = true;
      return true;
    }
    encoder.writeFrame(pixels, this.gif.delay);
    return true;
  }

  private finishGif(): void {
    if (!this.gif.encoder) {
      this.gif.status = "error";
      this.gif.error = "No encoder";
      this.updateGifModal();
      return;
    }
    try {
      const data = this.gif.encoder.finish();
      const blob = new Blob([data as unknown as BlobPart], { type: "image/gif" });
      if (this.gif.resultUrl) URL.revokeObjectURL(this.gif.resultUrl);
      const url = URL.createObjectURL(blob);
      this.gif.resultUrl = url;
      this.gif.resultName = `${this.gifName()}.gif`;
      this.gif.status = "complete";
      this.animate = false;
      this.updateGifModal();
      const link = document.getElementById("rfd-output") as HTMLAnchorElement | null;
      if (link) link.click();
    } catch (err) {
      this.gif.status = "error";
      this.gif.error = err instanceof Error ? err.message : String(err);
      this.updateGifModal();
    }
  }

  private updateGifModal(): void {
    const modal = $("gif-modal");
    const status = $("gif-status-text");
    const actions = $("gif-actions");
    actions.innerHTML = "";
    if (this.gif.status === "none") {
      modal.hidden = true;
      return;
    }
    modal.hidden = false;
    if (this.gif.status === "recording") {
      status.textContent = "recording gif...";
      const cancel = document.createElement("button");
      cancel.textContent = "cancel";
      cancel.addEventListener("click", () => this.cancelGif());
      actions.appendChild(cancel);
    } else if (this.gif.status === "error") {
      status.textContent = `Error: ${this.gif.error}`;
      const close = document.createElement("button");
      close.textContent = "close";
      close.addEventListener("click", () => this.closeGifModal());
      actions.appendChild(close);
    } else if (this.gif.status === "complete") {
      status.textContent = "gif saved!";
      if (this.gif.resultUrl && this.gif.resultName) {
        const link = document.createElement("a");
        link.id = "rfd-output";
        link.href = this.gif.resultUrl;
        link.download = this.gif.resultName;
        link.textContent = `download ${this.gif.resultName}`;
        link.style.color = "white";
        actions.appendChild(link);
      }
      const close = document.createElement("button");
      close.textContent = "close";
      close.addEventListener("click", () => this.closeGifModal());
      actions.appendChild(close);
    }
  }

  private cancelGif(): void {
    this.stopRecordingGif();
  }

  private closeGifModal(): void {
    this.stopRecordingGif();
  }

  private stopRecordingGif(): void {
    if (this.gif.resultUrl) {
      URL.revokeObjectURL(this.gif.resultUrl);
      this.gif.resultUrl = null;
    }
    this.gif.status = "none";
    this.gif.encoder = null;
    this.gif.palette = null;
    this.gif.frameCount = 0;
    this.gif.pending = null;
    this.gif.shouldStopFlag = false;
    this.gif.id += 1;
    this.animate = false;
    $("gif-modal").hidden = true;
    this.resizeRenderer([DEFAULT_RESOLUTION, DEFAULT_RESOLUTION]);
    this.resetSim();
    this.animate = false;
  }

  private tickGifRecording(): void {
    this.renderer.runGpu();
    if (this.gif.pending) {
      const wrote = this.tryWriteGifFrame(this.gif.pending);
      if (wrote) {
        for (let i = 0; i < 60 / GIF_FRAMERATE; i++) {
          this.sim.update(this.seeds, this.size[0]);
        }
        this.gif.frameCount += 1;
        this.renderer.updateSeedPositions(this.seeds);
        if (this.gifShouldStop()) {
          this.finishGif();
          return;
        }
        this.gif.pending = this.renderer.readColorRgba();
      }
    } else {
      this.gif.pending = this.renderer.readColorRgba();
      this.renderer.updateSeedPositions(this.seeds);
    }
  }

  frame(): void {
    this.processInbox();
    if (this.gif.status === "recording" && this.animate) {
      this.tickGifRecording();
    } else if (this.previewActive) {
      this.renderer.present();
    } else {
      this.renderer.present();
      if (this.animate) {
        for (let i = 0; i < this.animSpeed; i++) {
          this.sim.update(this.seeds, this.size[0]);
        }
        this.renderer.updateSeedPositions(this.seeds);
      }
    }
    this.frameCount += 1;
  }
}

export async function startApp(): Promise<void> {
  const [presets] = await Promise.all([loadPresets(), loadDefaultAssets()]);
  const canvas = $canvas("the_canvas_id");
  const app = new ObamifyApp(canvas, presets);
  const loading = document.getElementById("loading_text");
  if (loading) loading.remove();
  document.title = "obamify";
  const loop = () => {
    app.frame();
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  (window as any).obamifyApp = app;
  (window as any).obamify = {
    process,
    Renderer,
    initImage,
    Sim,
    decodePng,
    decodeImageBytes,
    GIF_FRAMERATE,
    GIF_RESOLUTION,
    GIF_MAX_FRAMES,
    GIF_MIN_FRAMES,
  };
}
