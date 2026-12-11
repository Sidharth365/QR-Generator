import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";

type Mode = "link" | "text" | "image" | "pdf";
type Ecc = "L" | "M" | "Q" | "H";
type Upload = { id: string; path: string; name: string; type: string; size: number };

const MAX_UPLOAD_MB = 10;

const TABS: { id: Mode; label: string; hint: string }[] = [
  { id: "link", label: "Link", hint: "Any URL — a website, a video, a Google Drive share link." },
  { id: "text", label: "Text", hint: "Plain text, notes, a coupon code or contact details." },
  { id: "image", label: "Image", hint: "PNG, JPG, WebP, GIF or SVG — the QR opens the picture." },
  { id: "pdf", label: "PDF", hint: "Upload a PDF and the QR links straight to the document." },
];

const SIZES = [
  { value: 512, label: "512 px" },
  { value: 1024, label: "1024 px" },
  { value: 2048, label: "2048 px" },
];

const ECC_LEVELS: { value: Ecc; label: string }[] = [
  { value: "L", label: "Low · 7%" },
  { value: "M", label: "Medium · 15%" },
  { value: "Q", label: "Quartile · 25%" },
  { value: "H", label: "High · 30%" },
];

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function normalizeLink(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return "";
  return /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

function triggerDownload(href: string, filename: string) {
  const anchor = document.createElement("a");
  anchor.href = href;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

function LinkIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      <path d="M10 13a5 5 0 0 0 7.07 0l2.12-2.12a5 5 0 0 0-7.07-7.07L11 5" />
      <path d="M14 11a5 5 0 0 0-7.07 0L4.8 13.12a5 5 0 0 0 7.07 7.07L13 19" />
    </svg>
  );
}
function TextIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      <path d="M4 7h16M4 12h11M4 17h7" strokeLinecap="round" />
    </svg>
  );
}
function ImageIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      <rect x="3" y="4" width="18" height="16" rx="3" />
      <circle cx="8.5" cy="9.5" r="1.6" />
      <path d="m4 17 4.5-4.5 3.5 3.5 3-2.5L20 17" strokeLinecap="round" />
    </svg>
  );
}
function PdfIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5" />
      <path d="M9 14h1.6a1.4 1.4 0 0 0 0-2.8H9V17" strokeLinecap="round" />
    </svg>
  );
}
function DownloadIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path d="M12 4v10m0 0 4-4m-4 4-4-4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M5 18h14" strokeLinecap="round" />
    </svg>
  );
}
function CopyIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      <rect x="9" y="9" width="11" height="11" rx="2.5" />
      <path d="M15 6.5A2.5 2.5 0 0 0 12.5 4H6.5A2.5 2.5 0 0 0 4 6.5v6A2.5 2.5 0 0 0 6.5 15" />
    </svg>
  );
}
function UploadIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      <path d="M12 16V4m0 0 4 4m-4-4L8 8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4 16v2.5A2.5 2.5 0 0 0 6.5 21h11a2.5 2.5 0 0 0 2.5-2.5V16" strokeLinecap="round" />
    </svg>
  );
}

const MODE_ICONS: Record<Mode, () => JSX.Element> = {
  link: LinkIcon,
  text: TextIcon,
  image: ImageIcon,
  pdf: PdfIcon,
};

export default function App() {
  const [mode, setMode] = useState<Mode>("link");
  const [link, setLink] = useState("");
  const [text, setText] = useState("");
  const [uploads, setUploads] = useState<Partial<Record<"image" | "pdf", Upload>>>({});
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [svg, setSvg] = useState("");
  const [qrError, setQrError] = useState<string | null>(null);
  const [fg, setFg] = useState("#0b0b14");
  const [bg, setBg] = useState("#ffffff");
  const [size, setSize] = useState(1024);
  const [ecc, setEcc] = useState<Ecc>("M");
  const [copied, setCopied] = useState<"payload" | "link" | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const activeTab = TABS.find((tab) => tab.id === mode)!;
  const activeUpload = mode === "image" || mode === "pdf" ? uploads[mode] : undefined;

  const payload = useMemo(() => {
    if (mode === "link") return normalizeLink(link);
    if (mode === "text") return text.trim();
    if (activeUpload) return new URL(activeUpload.path, window.location.origin).href;
    return "";
  }, [mode, link, text, activeUpload]);

  useEffect(() => {
    if (!payload) {
      setSvg("");
      setQrError(null);
      return;
    }
    let active = true;
    QRCode.toString(payload, {
      type: "svg",
      margin: 2,
      width: 512,
      errorCorrectionLevel: ecc,
      color: { dark: fg, light: bg },
    })
      .then((output) => {
        if (!active) return;
        setSvg(output);
        setQrError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setSvg("");
        setQrError(err instanceof Error ? err.message : "This content is too long for a QR code.");
      });
    return () => {
      active = false;
    };
  }, [payload, ecc, fg, bg]);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(null), 1800);
    return () => clearTimeout(timer);
  }, [copied]);

  const handleFiles = useCallback(
    async (files: FileList | null, kind: "image" | "pdf") => {
      const file = files?.[0];
      if (!file) return;
      setError(null);

      const allowed = kind === "pdf" ? file.type === "application/pdf" : file.type.startsWith("image/");
      if (!allowed) {
        setError(kind === "pdf" ? "That isn't a PDF file." : "That isn't an image file.");
        return;
      }
      if (file.size > MAX_UPLOAD_MB * 1024 * 1024) {
        setError(`Files must be ${MAX_UPLOAD_MB} MB or smaller (yours is ${formatBytes(file.size)}).`);
        return;
      }

      setUploading(true);
      try {
        const form = new FormData();
        form.append("file", file);
        const response = await fetch("/api/files", { method: "POST", body: form });
        const data = (await response.json().catch(() => ({}))) as Upload & { error?: string };
        if (!response.ok) throw new Error(data.error ?? "The upload failed. Please try again.");
        setUploads((current) => ({ ...current, [kind]: data }));
      } catch (err) {
        setError(err instanceof Error ? err.message : "The upload failed. Please try again.");
      } finally {
        setUploading(false);
      }
    },
    [],
  );

  async function copyText(value: string, what: "payload" | "link") {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(what);
    } catch {
      setError("Your browser blocked clipboard access.");
    }
  }

  async function downloadPng() {
    if (!payload) return;
    try {
      const dataUrl = await QRCode.toDataURL(payload, {
        width: size,
        margin: 2,
        errorCorrectionLevel: ecc,
        color: { dark: fg, light: bg },
      });
      triggerDownload(dataUrl, "qr-code.png");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not export this QR code.");
    }
  }

  async function downloadSvg() {
    if (!payload) return;
    try {
      const output = await QRCode.toString(payload, {
        type: "svg",
        margin: 2,
        width: size,
        errorCorrectionLevel: ecc,
        color: { dark: fg, light: bg },
      });
      const blob = new Blob([output], { type: "image/svg+xml" });
      const url = URL.createObjectURL(blob);
      triggerDownload(url, "qr-code.svg");
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not export this QR code.");
    }
  }

  const accept = mode === "pdf" ? "application/pdf" : "image/*";
  const uploadKind = mode === "pdf" ? "pdf" : "image";

  return (
    <div className="app">
      <div className="aurora" aria-hidden="true">
        <span className="blob blob-violet" />
        <span className="blob blob-cyan" />
        <span className="blob blob-pink" />
        <span className="grid-overlay" />
      </div>

      <header className="topbar">
        <a className="brand" href="/">
          <span className="brand-mark" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </span>
          QR Studio
        </a>
        <p className="topbar-note">Links · Images · PDFs → scannable QR</p>
      </header>

      <main>
        <section className="hero">
          <p className="eyebrow">Free · No sign-up · Real QR codes</p>
          <h1>
            Turn any link, image or PDF into a QR code you can{" "}
            <span className="accent">scan anywhere</span>.
          </h1>
          <p className="lede">
            Paste a link or drop in a file. We host it and encode a standards-compliant QR code — download it
            as a crisp PNG or scalable SVG and scan it with any phone camera.
          </p>
        </section>

        <div className="workspace">
          <section className="card controls">
            <div className="tabs" role="tablist" aria-label="QR content type">
              {TABS.map((tab) => {
                const Icon = MODE_ICONS[tab.id];
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={mode === tab.id}
                    className={`tab ${mode === tab.id ? "is-active" : ""}`}
                    onClick={() => {
                      setMode(tab.id);
                      setError(null);
                    }}
                  >
                    <span className="tab-icon">
                      <Icon />
                    </span>
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <p className="tab-hint">{activeTab.hint}</p>

            <div className="field">
              {mode === "link" && (
                <>
                  <label htmlFor="link-input">Destination URL</label>
                  <input
                    id="link-input"
                    type="text"
                    inputMode="url"
                    spellCheck={false}
                    autoComplete="off"
                    placeholder="kolibri.design/portfolio"
                    value={link}
                    onChange={(event) => setLink(event.target.value)}
                  />
                  {link.trim() && (
                    <p className="field-note">
                      Encoded as <code>{normalizeLink(link)}</code>
                    </p>
                  )}
                </>
              )}

              {mode === "text" && (
                <>
                  <label htmlFor="text-input">Text</label>
                  <textarea
                    id="text-input"
                    rows={4}
                    placeholder="Meet me at 7pm — table 12."
                    value={text}
                    onChange={(event) => setText(event.target.value)}
                  />
                  <p className="field-note">{text.trim().length} characters</p>
                </>
              )}

              {(mode === "image" || mode === "pdf") && (
                <>
                  <label>{mode === "pdf" ? "PDF document" : "Image file"}</label>
                  {!activeUpload && (
                    <div
                      className={`dropzone ${dragging ? "is-dragging" : ""} ${uploading ? "is-busy" : ""}`}
                      onClick={() => !uploading && fileInput.current?.click()}
                      onDragOver={(event) => {
                        event.preventDefault();
                        setDragging(true);
                      }}
                      onDragLeave={() => setDragging(false)}
                      onDrop={(event) => {
                        event.preventDefault();
                        setDragging(false);
                        void handleFiles(event.dataTransfer.files, uploadKind);
                      }}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") fileInput.current?.click();
                      }}
                    >
                      <span className="dropzone-icon">
                        <UploadIcon />
                      </span>
                      <strong>{uploading ? "Uploading…" : `Drop your ${uploadKind} here`}</strong>
                      <span className="dropzone-sub">
                        or click to browse · up to {MAX_UPLOAD_MB} MB
                      </span>
                    </div>
                  )}

                  <input
                    ref={fileInput}
                    type="file"
                    accept={accept}
                    hidden
                    onChange={(event) => {
                      void handleFiles(event.target.files, uploadKind);
                      event.target.value = "";
                    }}
                  />

                  {activeUpload && (
                    <div className="file-row">
                      {activeUpload.type.startsWith("image/") ? (
                        <img className="file-thumb" src={activeUpload.path} alt="" />
                      ) : (
                        <span className="file-thumb file-thumb-pdf">
                          <PdfIcon />
                        </span>
                      )}
                      <div className="file-meta">
                        <strong>{activeUpload.name}</strong>
                        <span>
                          {activeUpload.type.split("/")[1]?.toUpperCase() ?? "FILE"} ·{" "}
                          {formatBytes(activeUpload.size)}
                        </span>
                      </div>
                      <div className="file-actions">
                        <button
                          type="button"
                          className="ghost"
                          onClick={() => void copyText(payload, "link")}
                        >
                          {copied === "link" ? "Copied" : "Copy link"}
                        </button>
                        <button
                          type="button"
                          className="ghost"
                          onClick={() =>
                            setUploads((current) => {
                              const next = { ...current };
                              delete next[uploadKind];
                              return next;
                            })
                          }
                        >
                          Replace
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {error && <p className="alert">{error}</p>}

            <hr className="divider" />

            <div className="appearance">
              <h2>Appearance</h2>
              <div className="appearance-grid">
                <div className="swatch-field">
                  <label htmlFor="fg-color">Code</label>
                  <div className="swatch">
                    <input
                      id="fg-color"
                      type="color"
                      value={fg}
                      onChange={(event) => setFg(event.target.value)}
                    />
                    <span>{fg.toUpperCase()}</span>
                  </div>
                </div>
                <div className="swatch-field">
                  <label htmlFor="bg-color">Background</label>
                  <div className="swatch">
                    <input
                      id="bg-color"
                      type="color"
                      value={bg}
                      onChange={(event) => setBg(event.target.value)}
                    />
                    <span>{bg.toUpperCase()}</span>
                  </div>
                </div>
                <div className="select-field">
                  <label htmlFor="size">Download size</label>
                  <select id="size" value={size} onChange={(event) => setSize(Number(event.target.value))}>
                    {SIZES.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="select-field">
                  <label htmlFor="ecc">Error correction</label>
                  <select id="ecc" value={ecc} onChange={(event) => setEcc(event.target.value as Ecc)}>
                    {ECC_LEVELS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="presets">
                <span>Quick palettes</span>
                {[
                  { label: "Classic", fg: "#0b0b14", bg: "#ffffff" },
                  { label: "Midnight", fg: "#ffffff", bg: "#0b0b14" },
                  { label: "Violet", fg: "#4c1d95", bg: "#ede9fe" },
                  { label: "Ocean", fg: "#0e7490", bg: "#ecfeff" },
                  { label: "Sunset", fg: "#9d174d", bg: "#fff1f2" },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    className="preset"
                    onClick={() => {
                      setFg(preset.fg);
                      setBg(preset.bg);
                    }}
                  >
                    <span className="preset-dot" style={{ background: preset.fg, borderColor: preset.bg }} />
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          <aside className="card preview">
            <div className="preview-head">
              <h2>Live preview</h2>
              <span className={`status ${payload && svg ? "is-live" : ""}`}>
                <i />
                {payload && svg ? "Ready to scan" : "Waiting for content"}
              </span>
            </div>

            <div className="qr-stage" style={{ background: bg }}>
              {svg ? (
                <div className="qr-svg" dangerouslySetInnerHTML={{ __html: svg }} />
              ) : (
                <div className="qr-empty" style={{ color: fg }}>
                  <span>QR</span>
                  <p>{qrError ?? "Add a link, some text or a file to see your code."}</p>
                </div>
              )}
            </div>

            <p className="encoded">
              {payload ? (
                <>
                  <span>Encodes</span>
                  <code title={payload}>{payload}</code>
                </>
              ) : (
                <span>Nothing encoded yet</span>
              )}
            </p>

            <div className="actions">
              <button
                type="button"
                className="primary"
                onClick={() => void downloadPng()}
                disabled={!payload || !svg}
              >
                <DownloadIcon />
                Download PNG
              </button>
              <button
                type="button"
                className="secondary"
                onClick={() => void downloadSvg()}
                disabled={!payload || !svg}
              >
                SVG
              </button>
              <button
                type="button"
                className="secondary icon-only"
                aria-label="Copy encoded content"
                onClick={() => payload && void copyText(payload, "payload")}
                disabled={!payload}
              >
                <CopyIcon />
              </button>
            </div>
            {copied === "payload" && <p className="copied-note">Copied to clipboard</p>}

            <ul className="tips">
              <li>Scan with the built-in camera on iOS or Android — no app needed.</li>
              <li>Keep a dark code on a light background for the most reliable scans.</li>
              <li>
                Uploaded files live on this app, so their QR links work anywhere once the site is published.
              </li>
            </ul>
          </aside>
        </div>
      </main>

      <footer>
        <span>QR Studio</span>
        <span>PNG &amp; SVG export · up to 10 MB file uploads</span>
      </footer>
    </div>
  );
}
