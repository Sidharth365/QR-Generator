import { Hono } from "hono";

export type FileMeta = { name: string; type: string; size: number };
export type StoredFile = FileMeta & { body: ArrayBuffer };

export interface FileStore {
  put(key: string, body: ArrayBuffer, meta: FileMeta): Promise<void>;
  get(key: string): Promise<StoredFile | null>;
}

type AppOptions = {
  store: FileStore;
  /** Serves the built frontend for anything that is not an API or file route. */
  assets?: (request: Request) => Promise<Response>;
};

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

// Content types we are willing to hand back to a browser as-is.
const SERVABLE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "image/avif",
  "image/bmp",
  "image/tiff",
  "image/x-icon",
  "image/svg+xml",
  "application/pdf",
]);
const ID_ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";

function newId(length = 12) {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  let id = "";
  for (const byte of bytes) id += ID_ALPHABET[byte % ID_ALPHABET.length];
  return id;
}

function isAllowedType(type: string) {
  return type.startsWith("image/") || type === "application/pdf";
}

function safeFileName(name: string) {
  const cleaned = name.replace(/[\r\n"\\]/g, "").replace(/\s+/g, " ").trim();
  return (cleaned || "file").slice(0, 120);
}

function notFoundPage() {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>File not found · QR Studio</title>
<style>
  body{margin:0;min-height:100vh;display:grid;place-items:center;background:#07080f;color:#f4f4fb;
    font:16px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif;text-align:center;padding:24px}
  h1{font-size:1.5rem;margin:0 0 8px}p{color:#9aa0b5;margin:0 0 20px}
  a{display:inline-block;padding:10px 18px;border-radius:999px;background:#8b5cf6;color:#fff;text-decoration:none}
</style></head><body><div><h1>This file is no longer here</h1>
<p>The link behind this QR code doesn't exist or was removed.</p>
<a href="/">Create a new QR code</a></div></body></html>`;
}

export function createApp({ store, assets }: AppOptions) {
  const app = new Hono();

  app.get("/api/health", (c) => c.json({ ok: true }));

  app.post("/api/files", async (c) => {
    let form: FormData;
    try {
      form = await c.req.formData();
    } catch {
      return c.json({ error: "Expected a multipart form upload." }, 400);
    }

    const file = form.get("file");
    if (!(file instanceof File)) {
      return c.json({ error: "No file was uploaded." }, 400);
    }
    if (file.size === 0) {
      return c.json({ error: "That file is empty." }, 400);
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      return c.json({ error: "Files must be 10 MB or smaller." }, 413);
    }

    const type = file.type || "application/octet-stream";
    if (!isAllowedType(type)) {
      return c.json({ error: "Only images and PDF files are supported." }, 415);
    }

    const id = newId();
    const name = safeFileName(file.name || "file");
    const body = await file.arrayBuffer();

    try {
      await store.put(`files/${id}`, body, { name, type, size: file.size });
    } catch {
      return c.json({ error: "The upload could not be stored. Please try again." }, 500);
    }

    return c.json({ id, path: `/f/${id}`, name, type, size: file.size }, 201);
  });

  app.get("/f/:id", async (c) => {
    const id = c.req.param("id");
    if (!/^[a-z0-9]{6,32}$/.test(id)) {
      return c.html(notFoundPage(), 404);
    }

    let file: StoredFile | null = null;
    try {
      file = await store.get(`files/${id}`);
    } catch {
      return c.json({ error: "Storage is unavailable right now." }, 503);
    }
    if (!file) {
      return c.html(notFoundPage(), 404);
    }

    const download = c.req.query("download") === "1";
    const servable = SERVABLE_TYPES.has(file.type);
    const asAttachment = download || !servable;
    const headers = new Headers({
      "content-type": servable && !download ? file.type : "application/octet-stream",
      "content-length": String(file.body.byteLength),
      "cache-control": "public, max-age=31536000, immutable",
      "content-disposition": `${asAttachment ? "attachment" : "inline"}; filename="${file.name}"`,
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
    });
    // Uploaded SVGs are user content; sandbox them so they cannot run script on this origin.
    if (file.type === "image/svg+xml") {
      headers.set("content-security-policy", "default-src 'none'; style-src 'unsafe-inline'; sandbox");
    }

    return new Response(file.body, { status: 200, headers });
  });

  app.all("*", async (c) => {
    if (assets) return assets(c.req.raw);
    return c.text("Not found", 404);
  });

  return app;
}
