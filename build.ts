import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dir);
const dist = join(root, "dist");
const serve = process.argv.includes("--serve");

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

async function bundle(entry: string, name: string): Promise<void> {
  const build = await Bun.build({
    entrypoints: [join(root, entry)],
    outdir: dist,
    target: "browser",
    format: "esm",
    minify: false,
    sourcemap: "none",
  });
  if (!build.success) {
    for (const log of build.logs) console.error(log);
    process.exit(1);
  }
  console.log(`built ${name}.js`);
}

await bundle("src/main.ts", "main");
await bundle("src/worker.ts", "worker");

const html = readFileSync(join(root, "index.html"), "utf8").replace(
  'src="./src/main.ts"',
  'src="./main.js"',
);
writeFileSync(join(dist, "index.html"), html);
cpSync(join(root, "assets"), join(dist, "assets"), { recursive: true });
cpSync(join(root, "assets/sw.js"), join(dist, "sw.js"));
cpSync(join(root, "assets/manifest.json"), join(dist, "manifest.json"));
cpSync(join(root, "presets"), join(dist, "presets"), { recursive: true });

console.log(`built into ${dist}`);

if (serve) {
  const port = Number(process.env.PORT || 3000);
  const mime: Record<string, string> = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json",
    ".png": "image/png",
    ".webp": "image/webp",
    ".svg": "image/svg+xml",
    ".ico": "image/x-icon",
    ".gif": "image/gif",
  };
  const server = Bun.serve({
    port,
    async fetch(req) {
      const url = new URL(req.url);
      let pathname = decodeURIComponent(url.pathname);
      if (pathname === "/") pathname = "/index.html";
      const filePath = join(dist, pathname);
      if (!filePath.startsWith(dist)) return new Response("forbidden", { status: 403 });
      const file = Bun.file(filePath);
      if (!(await file.exists())) return new Response("not found", { status: 404 });
      const ext = filePath.slice(filePath.lastIndexOf("."));
      return new Response(file, {
        headers: mime[ext] ? { "content-type": mime[ext] } : undefined,
      });
    },
  });
  console.log(`serving http://localhost:${port}`);
  await new Promise(() => {});
}
