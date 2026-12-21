import type { UnprocessedPreset } from "../preset.ts";
import { processGenetic } from "./genetic.ts";
import type { ProgressMsg } from "./messages.ts";
import { processOptimal } from "./optimal.ts";
import type { GenerationSettings } from "./util.ts";

export function process(
  unprocessed: UnprocessedPreset,
  settings: GenerationSettings,
  send: (msg: ProgressMsg) => void,
  seed = 12345,
): void {
  if (settings.algorithm === "optimal") {
    processOptimal(unprocessed, settings, send);
  } else {
    processGenetic(unprocessed, settings, send, seed);
  }
}
