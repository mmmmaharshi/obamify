import type { Preset } from "../preset.ts";

export type ProgressMsg =
  | { type: "progress"; value: number }
  | { type: "update_preview"; width: number; height: number; data: Uint8Array }
  | { type: "update_assignments"; assignments: number[] }
  | { type: "done"; preset: Preset; energy?: number }
  | { type: "error"; message: string }
  | { type: "cancelled" };
