# Installation Guide

This guide covers building **भूमित्र (BhuMitra)** from source and loading it into Google Chrome or Microsoft Edge.

---

## 1. Prerequisites

- **Node.js** `18+` (LTS recommended) and **npm** `9+`
- **Google Chrome** (`114+`) or **Microsoft Edge** (`114+`) with Manifest V3 support

---

## 2. Install Dependencies & Build

Clone or open the repository directory and run:

```bash
npm install
npm run build
```

The build script (`scripts/build.mjs`) performs the following steps:
1. Copies `src/manifest.json` to `dist/manifest.json`.
2. Copies local `pdfjs-dist` worker (`pdf.worker.min.mjs`) and any optional assets from `public/assets/` into `dist/assets/`.
3. Compiles Tailwind CSS (`src/ui/styles.css`) and bundles:
   - `dist/background/serviceWorker.js` (ESM)
   - `dist/content/pageBridge.js` (ESM)
   - `dist/content/injector.js` (IIFE, with inlined Shadow DOM styles)

For active development with watch mode:

```bash
npm run dev
```

---

## 3. Load Unpacked Extension in Chrome / Edge

1. Open `chrome://extensions` (or `edge://extensions`).
2. Toggle **Developer mode** ON (top-right corner).
3. Click **Load unpacked**.
4. Select the **`dist/`** directory inside this repository.
5. Navigate to `https://upbhunaksha.gov.in/` — the **भूमित्र (BhuMitra)** floating HUD will appear automatically in the top-right corner.

---

## 4. Permissions Explained

- `storage`: Persists your preferred Guniya scale, Pucca/Kachcha Bigha sq. meter values, and pointer snap tolerance locally.
- `tabs`: Used only for `chrome.tabs.captureVisibleTab` when you click the Snapshot or Snipping tool on an active `https://upbhunaksha.gov.in/*` tab.
- `host_permissions` (`https://upbhunaksha.gov.in/*`): Restricts content script injection exclusively to UP Bhunaksha.
