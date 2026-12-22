// Repeatable browser parity check (no npm dependencies; uses local Chromium).
// Verifies WebP/JPEG upload decoding and animated WebGL rendering vs CPU reference.
import { existsSync, readdirSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const root = join(import.meta.dir, "..");

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
  ].filter(Boolean);
  const cache = join(homedir(), ".cache/ms-playwright");
  if (existsSync(cache)) {
    for (const d of readdirSync(cache)) {
      if (d.startsWith("chromium-")) {
        for (const sub of ["chrome-linux64/chrome", "chrome-linux/chrome"]) {
          candidates.push(join(cache, d, sub));
        }
      }
    }
  }
  return candidates.find((p) => existsSync(p));
}

const chromePath = findChrome();
if (!chromePath) {
  console.error("No Chromium found; set CHROME_PATH to run browser parity.");
  process.exit(1);
}
const port = 4000 + Math.floor(Math.random() * 1000);
const server = Bun.spawn(["bun", "run", "build.ts", "--serve"], {
  cwd: root,
  env: { ...process.env, PORT: String(port) },
  stdout: "ignore",
  stderr: "ignore",
});
const profile = `/tmp/obamify-parity-${process.pid}`;
const chrome = Bun.spawn(
  [
    chromePath,
    "--headless=new",
    "--no-sandbox",
    "--use-gl=swiftshader",
    "--enable-webgl",
    "--ignore-gpu-blocklist",
    "--enable-unsafe-swiftshader",
    "--remote-debugging-port=0",
    `--user-data-dir=${profile}`,
    "about:blank",
  ],
  { stdout: "ignore", stderr: "pipe" },
);

async function waitFor(url, tries = 100) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {}
    await Bun.sleep(100);
  }
  throw new Error(`timeout waiting for ${url}`);
}

let ws;
try {
  await waitFor(`http://127.0.0.1:${port}/`);
  const reader = chrome.stderr.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  let devtoolsUrl = "";
  while (!devtoolsUrl) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value);
    const m = buf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
    if (m) devtoolsUrl = m[1];
  }
  if (!devtoolsUrl) throw new Error("could not read Chrome DevTools URL");
  const debugPort = new URL(devtoolsUrl).port;
  await waitFor(`http://127.0.0.1:${debugPort}/json/list`, 50);
  const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
  const target = targets.find((t) => t.type === "page");
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  let nextId = 1;
  const pending = new Map();
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    }
  };
  const send = (method, params = {}) =>
    new Promise((resolve) => {
      const id = nextId++;
      pending.set(id, resolve);
      ws.send(JSON.stringify({ id, method, params }));
    });
  const evaluate = async (expression) => {
    const res = await send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.result?.exceptionDetails) {
      throw new Error(JSON.stringify(res.result.exceptionDetails));
    }
    return res.result?.result?.value;
  };
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Page.navigate", { url: `http://127.0.0.1:${port}/#dev` });
  for (let i = 0; i < 100; i++) {
    if (await evaluate("!!window.obamifyApp && !!window.obamify")) break;
    await Bun.sleep(100);
  }
  await evaluate("window.obamifyApp.frame = () => {}; true");

  const fixtures = [
    ["tests/fixtures/jpeg/fix.jpg", "tests/fixtures/jpeg/fix.raw"],
    ["tests/fixtures/jpeg/fix_prog.jpg", "tests/fixtures/jpeg/fix_prog.raw"],
    ["tests/fixtures/jpeg/fix_444.jpg", "tests/fixtures/jpeg/fix_444.raw"],
    ["tests/fixtures/jpeg/fix_gray.jpg", "tests/fixtures/jpeg/fix_gray.raw"],
    ["tests/fixtures/images/fix.webp", "tests/fixtures/images/fix_webp.raw"],
    ["tests/fixtures/images/fix_lossy.webp", "tests/fixtures/images/fix_lossy_webp.raw"],
    ["tests/fixtures/images/fix_alpha.webp", "tests/fixtures/images/fix_alpha.raw"],
  ];
  for (const [rel, rawRel] of fixtures) {
    const encoded = Buffer.from(await Bun.file(join(root, rel)).bytes()).toString("base64");
    const rawPath = join(root, rawRel);
    const raw = new Uint8Array(await Bun.file(rawPath).bytes());
    const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
    const w = view.getUint32(0, true);
    const h = view.getUint32(4, true);
    const expected = Buffer.from(raw.subarray(8)).toString("base64");
    const actual = await evaluate(`(async () => {
      const bytes = Uint8Array.from(atob(${JSON.stringify(encoded)}), c => c.charCodeAt(0));
      const img = await window.obamify.decodeImageBytes(bytes);
      let bin = "";
      for (let i = 0; i < img.data.length; i++) bin += String.fromCharCode(img.data[i]);
      return { width: img.width, height: img.height, data: btoa(bin) };
    })()`);
    if (actual.width !== w || actual.height !== h || actual.data !== expected) {
      throw new Error(`decode mismatch: ${rel}`);
    }
    console.log(`ok decode ${rel}`);
  }

  const expectedHashes = [
    "44922a75e41d1a4ba5fb574fb5b706e74811bbe3d5dc423c4fe475e4c88bc9ca",
    "44922a75e41d1a4ba5fb574fb5b706e74811bbe3d5dc423c4fe475e4c88bc9ca",
    "b74313f8544a68b660aeaa179add70b63d1045ff677b8b5d59b2eb091ff61aa7",
  ];
  const hashes = await evaluate(`(async () => {
    const app = window.obamifyApp;
    const preset = app.presets.find(p => p.inner.name === 'cat');
    const out = [];
    async function sha(u8) {
      const d = await crypto.subtle.digest('SHA-256', u8);
      return Array.from(new Uint8Array(d)).map(x => x.toString(16).padStart(2, '0')).join('');
    }
    for (const frame of [0, 3, 6]) {
      const [n, seeds, colors, sim] = window.obamify.initImage(512, preset);
      sim.preparePlay(seeds, false);
      for (let i = 0; i < frame; i++) sim.update(seeds, 512);
      const canvas = document.createElement('canvas');
      const r = new window.obamify.Renderer(canvas, 512, 512);
      r.setSeeds(n, seeds, colors);
      r.runGpu();
      out.push(await sha(r.readColorRgba()));
    }
    return out;
  })()`);
  for (let i = 0; i < expectedHashes.length; i++) {
    if (hashes[i] !== expectedHashes[i]) {
      throw new Error(`render mismatch at animated frame ${i * 3}: ${hashes[i]}`);
    }
    console.log(`ok render animation frame ${i * 3}`);
  }

  // IndexedDB persistence survives reload, and failures are surfaced rather than silent.
  const savedCount = await evaluate(`(async () => {
    const app = window.obamifyApp;
    app.presets.splice(0, 1);
    await app.saveState();
    return app.presets.length;
  })()`);
  await send("Page.navigate", { url: `http://127.0.0.1:${port}/#dev` });
  let reloadedCount = -1;
  for (let i = 0; i < 100; i++) {
    reloadedCount = await evaluate(
      "window.obamifyApp ? window.obamifyApp.presets.length : -1",
    );
    if (reloadedCount >= 0) break;
    await Bun.sleep(100);
  }
  if (reloadedCount !== savedCount) {
    throw new Error(`persistence mismatch: saved ${savedCount}, loaded ${reloadedCount}`);
  }
  console.log(`ok persistence reload (${reloadedCount} presets)`);

  const fallbackOk = await evaluate(`(async () => {
    const app = window.obamifyApp;
    const origOpen = indexedDB.open.bind(indexedDB);
    indexedDB.open = () => { throw new Error("blocked"); };
    localStorage.removeItem("${"obamify_presets_v2"}");
    await app.saveState();
    indexedDB.open = origOpen;
    return localStorage.getItem("obamify_presets_v2") !== null;
  })()`);
  if (!fallbackOk) throw new Error("localStorage fallback did not save presets");
  console.log("ok persistence localStorage fallback");

  const errorShown = await evaluate(`(async () => {
    const app = window.obamifyApp;
    const origOpen = indexedDB.open.bind(indexedDB);
    const origSet = Storage.prototype.setItem;
    indexedDB.open = () => { throw new Error("blocked"); };
    Storage.prototype.setItem = () => { throw new Error("quota exceeded"); };
    await app.saveState();
    indexedDB.open = origOpen;
    Storage.prototype.setItem = origSet;
    return !document.getElementById("error-modal").hidden &&
      document.getElementById("error-text").textContent.includes("failed to save presets");
  })()`);
  if (!errorShown) throw new Error("save failure did not show an error");
  console.log("ok persistence failure warning");

  await send("Page.navigate", { url: `http://127.0.0.1:${port}/#dev` });
  for (let i = 0; i < 100; i++) {
    if (await evaluate("!!window.obamifyApp")) break;
    await Bun.sleep(100);
  }
  const drawOk = await evaluate(`(async () => {
    const app = window.obamifyApp;
    await app.enterDrawMode();
    await new Promise(r => setTimeout(r, 300));
    const ok = app.mode === "draw" && app.seeds.length === 16384;
    app.exitDrawMode();
    return ok && app.mode === "transform";
  })()`);
  if (!drawOk) throw new Error("drawing mode failed to initialize/exit");
  console.log("ok drawing mode chunked loop");
} finally {
  ws?.close();
  chrome.kill();
  server.kill();
  rmSync(profile, { recursive: true, force: true });
}
