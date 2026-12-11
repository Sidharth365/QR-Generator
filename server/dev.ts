/**
 * Local full-stack server: same Hono app as the Worker, with uploads stored on
 * disk under .data/ and the built frontend served from dist/.
 *
 *   bun run build:all && bun run server/dev.ts
 */
import { mkdir } from "node:fs/promises";
import { join, normalize, extname } from "node:path";
import { createApp, type FileStore } from "../src/server/app";

const ROOT = normalize(join(import.meta.dir, ".."));
const DATA_DIR = join(ROOT, ".data", "files");
const DIST_DIR = join(ROOT, "dist");
const PORT = Number(process.env.PORT ?? 8787);
const HOST = process.env.HOST ?? "127.0.0.1";

await mkdir(DATA_DIR, { recursive: true });

const diskStore: FileStore = {
  async put(key, body, meta) {
    const base = join(DATA_DIR, key.replace(/^files\//, ""));
    await Bun.write(`${base}.bin`, body);
    await Bun.write(`${base}.json`, JSON.stringify(meta));
  },
  async get(key) {
    const base = join(DATA_DIR, key.replace(/^files\//, ""));
    const bin = Bun.file(`${base}.bin`);
    if (!(await bin.exists())) return null;
    const body = await bin.arrayBuffer();
    const metaFile = Bun.file(`${base}.json`);
    const meta = (await metaFile.exists())
      ? ((await metaFile.json()) as { name: string; type: string })
      : { name: "download", type: "application/octet-stream" };
    return { body, name: meta.name, type: meta.type, size: body.byteLength };
  },
};

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

async function serveAsset(request: Request): Promise<Response> {
  const url = new URL(request.url);
  let pathname = decodeURIComponent(url.pathname);
  if (pathname.includes("..")) return new Response("Not found", { status: 404 });

  let filePath = join(DIST_DIR, pathname);
  let file = Bun.file(filePath);
  if (!(await file.exists())) {
    // Single-page-app fallback.
    filePath = join(DIST_DIR, "index.html");
    file = Bun.file(filePath);
    if (!(await file.exists())) {
      return new Response("Frontend not built. Run: bun run build:all", {
        status: 500,
        headers: { "content-type": "text/plain; charset=utf-8" },
      });
    }
  }

  const type = MIME[extname(filePath).toLowerCase()] ?? file.type ?? "application/octet-stream";
  return new Response(file, {
    headers: {
      "content-type": type,
      "cache-control": filePath.endsWith("index.html")
        ? "no-cache"
        : "public, max-age=3600",
    },
  });
}

const app = createApp({ store: diskStore, assets: serveAsset });

const server = Bun.serve({
  hostname: HOST,
  port: PORT,
  async fetch(request) {
    return app.fetch(request);
  },
});

console.log(`QR Studio running at http://${HOST}:${server.port}`);
console.log(`Uploads stored in ${DATA_DIR}`);
