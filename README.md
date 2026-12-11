# QR Studio

A QR code generator that makes codes from links, text, images and PDF files.
It has a small backend that hosts the uploaded files, so each code has a URL that any QR scanner can open.

## What it does

- **Link and text modes** — the QR code holds the URL or the text directly. No upload needed.
- **Image and PDF modes** — the file is uploaded to the backend, and the QR code holds the public URL of that file.
- **Live preview** — the QR code redraws as you type or upload.
- **Style controls** — foreground and background colours, five quick palettes, size (512, 1024, 2048 px), and error correction level (L, M, Q, H).
- **Download** — PNG and SVG, or copy the QR image to the clipboard.
- **Works with standard scanners** — the codes are made with the `qrcode` library, so any phone camera or QR app can read them.

## Requirements

- [Bun](https://bun.sh) 1.1 or newer. Node.js is not needed.
- A modern browser.

## Install

```bash
git clone https://github.com/Sidharth365/QR-Generator.git
cd QR-Generator
bun install
```

## Run

Production-style (build, then serve everything on port 8787):

```bash
bun run start
```

Open http://127.0.0.1:8787.

Development (two terminals, hot reload on port 5173):

```bash
# terminal 1 — API and file server on port 8787
bun run server/dev.ts
```

```bash
# terminal 2 — frontend dev server, sends /api and /f to port 8787
bun run dev
```

Open http://127.0.0.1:5173.

Set a different port with `PORT=9000 bun run server/dev.ts`.

## Scripts

| Command | What it does |
| --- | --- |
| `bun run dev` | Vite dev server for the frontend (port 5173, proxy to 8787) |
| `bun run start` | Build the app and start the server on port 8787 |
| `bun run build` | Typecheck with `tsc` and build the frontend into `dist/` |
| `bun run build:worker` | Bundle the Cloudflare Worker into `.worker/index.js` |
| `bun run build:all` | Both builds above |

## Project structure

```
index.html            Vite entry page
src/main.tsx          React root
src/App.tsx           UI: modes, upload, QR preview, download
src/styles.css        Theme: aurora background, glass cards, responsive layout
src/server/app.ts     Shared Hono app: upload API, file serving, SPA fallback
server/dev.ts         Local Bun server with disk storage in .data/files
worker/index.ts       Cloudflare Worker entry with R2 storage
wrangler.jsonc        Worker, static asset and R2 binding settings
```

The same `createApp()` handles requests on both runtimes. Only the storage and the static file source change.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Returns `{"ok":true}` |
| `POST` | `/api/files` | Upload one file as `multipart/form-data`, field `file`. Returns `{id, path, name, type, size}` |
| `GET` | `/f/:id` | Serve the file. Add `?download=1` to force a download |

Uploads are limited to images and PDF, 10 MB maximum.

## Deploy to Cloudflare

The app is ready to run as a Cloudflare Worker with an R2 bucket for the files.

1. Create an R2 bucket named `qr-studio-files`, or change `r2_bucket_name` in `wrangler.jsonc`.
2. Build: `bun run build:all`.
3. Deploy: `bunx wrangler deploy`.

`wrangler.jsonc` serves `dist/` as static assets, sends `/api/*` and `/f/*` to the Worker first, and falls back to `index.html` for client-side routes.

## Notes

- Uploaded files stay in `.data/files` when you run locally. That folder is ignored by git.
- QR codes for uploaded files point at the origin that served the page. On `127.0.0.1` a phone cannot open them, so deploy first if you want to scan from another device.
