import { f32, toI64 } from "../f32.ts";
import { applyCropScale, type CropScale } from "../image.ts";
import type { RgbImage } from "../png.ts";
import type { UnprocessedPreset } from "../preset.ts";

export type { CropScale };
export { identityCropScale } from "../image.ts";

export type Algorithm = "optimal" | "genetic";

export interface GenerationSettings {
  id: string;
  name: string;
  proximity_importance: number;
  algorithm: Algorithm;
  sidelen: number;
  custom_target: { width: number; height: number; data: Uint8Array } | null;
  target_crop_scale: CropScale;
  source_crop_scale: CropScale;
}

export interface DefaultAssets {
  target: RgbImage;
  weights: RgbImage;
}

let defaultAssets: DefaultAssets | null = null;

export function setDefaultAssets(assets: DefaultAssets): void {
  defaultAssets = assets;
}

export function getDefaultAssets(): DefaultAssets {
  if (!defaultAssets) throw new Error("default assets not loaded");
  return defaultAssets;
}

export function defaultGenerationSettings(id: string, name: string): GenerationSettings {
  return {
    name,
    proximity_importance: 13,
    algorithm: "genetic",
    id,
    sidelen: 128,
    custom_target: null,
    target_crop_scale: { x: 0.0, y: 0.0, scale: 1.0 },
    source_crop_scale: { x: 0.0, y: 0.0, scale: 1.0 },
  };
}

export function getRawTarget(settings: GenerationSettings): RgbImage {
  if (settings.custom_target) {
    const { width, height, data } = settings.custom_target;
    return { width, height, data };
  }
  return getDefaultAssets().target;
}

export function setRawTarget(settings: GenerationSettings, img: RgbImage): void {
  settings.custom_target = {
    width: img.width,
    height: img.height,
    data: img.data.slice(),
  };
}

export function loadWeights(source: RgbImage): Float64Array {
  const weights = new Float64Array(source.width * source.height);
  const { width, height, data } = source;
  for (let i = 0; i < width * height; i++) {
    weights[i] = data[i * 3];
  }
  return weights;
}

export function getTargetPhoto(settings: GenerationSettings): RgbImage {
  return applyCropScale(getRawTarget(settings), settings.target_crop_scale, 256);
}

export function getTarget(settings: GenerationSettings): { target: RgbImage; weights: Float64Array } {
  const raw = getRawTarget(settings);
  const target = applyCropScale(raw, settings.target_crop_scale, settings.sidelen);
  let weights: Float64Array;
  if (settings.custom_target) {
    weights = new Float64Array(settings.sidelen * settings.sidelen).fill(255);
  } else {
    const targetWeights = applyCropScale(
      getDefaultAssets().weights,
      settings.target_crop_scale,
      settings.sidelen,
    );
    weights = loadWeights(targetWeights);
  }
  return { target, weights };
}

export function getImages(
  source: RgbImage,
  settings: GenerationSettings,
): { sourcePixels: Uint8Array; targetPixels: Uint8Array; weights: Float64Array } {
  const src = applyCropScale(source, settings.source_crop_scale, settings.sidelen);
  const sourcePixels = src.data;
  const { target, weights } = getTarget(settings);
  const targetPixels = target.data;
  if (sourcePixels.length !== targetPixels.length) {
    throw new Error("source and target size mismatch");
  }
  return { sourcePixels, targetPixels, weights };
}

export function cloneWithNewId(settings: GenerationSettings): GenerationSettings {
  const newSettings: GenerationSettings = {
    ...settings,
    id: crypto.randomUUID(),
    custom_target: settings.custom_target
      ? {
          width: settings.custom_target.width,
          height: settings.custom_target.height,
          data: settings.custom_target.data.slice(),
        }
      : null,
    target_crop_scale: { ...settings.target_crop_scale },
    source_crop_scale: { ...settings.source_crop_scale },
  };
  const vPos = newSettings.name.lastIndexOf(" v");
  if (vPos >= 0) {
    const potential = newSettings.name.slice(vPos + 2);
    if (/^\d+$/.test(potential) && Number(potential) <= 4294967295) {
      const base = newSettings.name.slice(0, vPos);
      newSettings.name = `${base} v${(Number(potential) + 1) >>> 0}`;
      return newSettings;
    }
  }
  newSettings.name = `${newSettings.name} v2`;
  return newSettings;
}

export function unprocessedFromImage(name: string, img: RgbImage): UnprocessedPreset {
  return { name, width: img.width, height: img.height, source_img: img.data.slice() };
}

export function adjustProximity(proximity: number, sidelen: number): number {
  return toI64(f32(f32(proximity) / f32(f32(sidelen) / f32(128.0))));
}
