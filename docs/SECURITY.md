# Security & Privacy

**भूमित्र (BhuMitra)** is designed to operate **100% locally** inside the browser with zero external telemetry, zero remote API calls, and strict Manifest V3 isolation.

---

## 1. Content Security Policy & Offline Guarantees

- **Manifest V3 CSP:** `script-src 'self' 'wasm-unsafe-eval'; object-src 'self'`
- **No Remote CDNs:** `pdf.worker.min.mjs` and optional `opencv.wasm` are bundled locally inside `dist/assets/` and loaded via `chrome.runtime.getURL`.
- **Host Restriction:** Content scripts and `web_accessible_resources` are restricted exclusively to `https://upbhunaksha.gov.in/*`.

---

## 2. Security Audit & Implemented Mitigations

| Area | Risk Identified | Mitigation Implemented |
| :--- | :--- | :--- |
| **Window Message Bridge** (`src/content/injector.ts`) | Unverified `event.origin` and unvalidated `MAP_STATE` / `PLOT_FEATURES` / `SELECTED_PLOT_INFO` payloads could allow page-script spoofing or DoS via huge arrays. | Enforced `event.origin === window.location.origin`, finite positive number checks, string length caps, and feature/ring size limits (`<= 2000` features, `<= 5000` vertices). |
| **Background Message Handler** (`src/background/serviceWorker.ts`) | `SAVE_SETTINGS` accepted unvalidated payloads and `CAPTURE_MAP_SNAPSHOT` did not verify the sender extension ID or tab origin. | Enforced `sender.id === chrome.runtime.id`, strict schema sanitization (`sanitizeSettings`), and `https://upbhunaksha.gov.in/` URL prefix check before `captureVisibleTab`. |
| **PDF Export Filenames** (`src/core/pdfExporter.ts`) | `khasraNo` scraped from DOM was interpolated directly into the download filename. | Sanitized `khasraNo` with `/[^a-zA-Z0-9_-]/g` replacement and 48-char limit before constructing `bhumitra-plot-*.pdf`. |
| **Shajra PDF Upload** (`src/ui/ShajraPdfViewer.tsx`) | No file size cap, no PDF magic-byte check, and previous `PDFDocumentProxy` instances were not cleaned up on reload. | Enforced 50 MB max size, `%PDF-` header verification, and `pdfDoc.cleanup()` on reload. |
| **Shadow DOM Mounting** (`src/content/injector.ts`) | Re-mounting could append duplicate `<style>` and root nodes. | Tagged and reused existing `[data-bhumeasure-style]` and `[data-bhumeasure-root]` nodes. |
| **Cross-Origin Canvas Tainting** (`rasterRegionSelect.ts`, `opencvFallback.ts`) | Reading pixels from cross-origin satellite tile layers throws `SecurityError`. | Isolated cadastral layers and cached tainted canvases in `WeakSet`s to fail gracefully without uncaught exceptions. |

---

## 3. Reporting Security Issues

If you discover a vulnerability, please avoid posting exploit details publicly and open a private security advisory or direct report to the repository maintainer.
