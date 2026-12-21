import { process } from "./core/calculate/mod.ts";
import { setDefaultAssets, type GenerationSettings } from "./core/calculate/util.ts";
import type { ProgressMsg } from "./core/calculate/messages.ts";
import { decodePng } from "./core/png.ts";
import type { UnprocessedPreset } from "./core/preset.ts";

export type WorkerRequest = {
  type: "process";
  source: UnprocessedPreset;
  settings: GenerationSettings;
};

const scope = self as unknown as DedicatedWorkerGlobalScope;

let assetsReady: Promise<void> | null = null;
function ensureAssets(): Promise<void> {
  if (!assetsReady) {
    assetsReady = (async () => {
      const [targetBytes, weightsBytes] = await Promise.all([
        fetch(new URL("assets/target256.png", scope.location.href)).then((r) => r.arrayBuffer()),
        fetch(new URL("assets/weights256.png", scope.location.href)).then((r) => r.arrayBuffer()),
      ]);
      const target = await decodePng(new Uint8Array(targetBytes));
      const weights = await decodePng(new Uint8Array(weightsBytes));
      setDefaultAssets({ target, weights });
    })();
  }
  return assetsReady;
}

scope.onmessage = async (e: MessageEvent<WorkerRequest>) => {
  const req = e.data;
  try {
    if (!req || req.type !== "process") {
      scope.postMessage({ type: "error", message: "bad req" } satisfies ProgressMsg);
      return;
    }
    await ensureAssets();
    const send = (msg: ProgressMsg) => scope.postMessage(msg);
    try {
      process(req.source, req.settings, send);
    } catch (err) {
      send({ type: "error", message: err instanceof Error ? err.message : String(err) });
    }
  } catch (err) {
    scope.postMessage({
      type: "error",
      message: err instanceof Error ? err.message : String(err),
    } satisfies ProgressMsg);
  }
};
