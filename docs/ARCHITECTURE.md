# Architecture

**भूमित्र (BhuMitra)** is structured as a Chrome Manifest V3 extension with strict separation between the page's JavaScript context, the isolated content script, and the background service worker.

---

## 1. High-Level Component Flow

```text
+-------------------------------------------------------------------+
| UP Bhunaksha Page Context (https://upbhunaksha.gov.in/*)          |
|  - OpenLayers Map / .ol-mouse-position / Plot Details DOM         |
|  - src/content/pageBridge.ts (injected <script type="module">)    |
+-----------------------------+-------------------------------------+
                              | window.postMessage (same-origin)
                              v
+-------------------------------------------------------------------+
| Isolated Content Script (src/content/injector.ts)                 |
|  - Validates origin & payload schemas                             |
|  - Konva Overlay Stage (src/content/magneticCanvas.ts)            |
|  - Raster Tracing & Snapping (rasterRegionSelect, opencvFallback) |
|  - Shadow DOM React UI (src/ui/ShadowRootApp.tsx)                 |
+-----------------------------+-------------------------------------+
                              | chrome.runtime.sendMessage
                              v
+-------------------------------------------------------------------+
| Background Service Worker (src/background/serviceWorker.ts)       |
|  - Validates sender.id, settings schema, & tab URL                |
|  - chrome.storage.local persistence & captureVisibleTab           |
+-------------------------------------------------------------------+
```

---

## 2. Module Breakdown

| Path | Responsibility |
| :--- | :--- |
| `src/core/guniyaEngine.ts` | Arbitrary-precision (`big.js`) unit conversions, `turf.area` / `turf.distance` geodesic calculations, Bigha-Biswa-Biswansi breakdown, Khatauni scaling, and survey methods. |
| `src/core/projections.ts` | `proj4` CRS definitions (`EPSG:32643`, `EPSG:32644`, `EPSG:3857`, `EPSG:4326`), OGC URN normalization, UTM zone detection for UP, and ring closure. |
| `src/core/shajraPdfMath.ts` | Shajra PDF scale denominator parsing, Hindi metadata extraction, `meters/px` computation (`0.0254 / 72 * S / renderScale`), and Shoelace polygon area. |
| `src/core/pdfExporter.ts` | Client-side A4 PDF report generation with `jspdf` and sanitized filenames. |
| `src/content/pageBridge.ts` | Locates OpenLayers `Map` instance (including React Fiber inspection), falls back to `.ol-mouse-position` calibration, and observes Plot Details DOM. |
| `src/content/magneticCanvas.ts` | Manages the Konva overlay stage, coordinate transforms (`pixel <-> mapCoord <-> WGS84`), snapping pipeline, freehand strokes, and measurement emission. |
| `src/content/rasterRegionSelect.ts` | Flood-fill plot extraction, Moore-Neighbor contour tracing, and Ramer-Douglas-Peucker ring simplification. |
| `src/content/opencvFallback.ts` | Local-only OpenCV WASM hook with Canvas2D Sobel edge and 2/3/4-line junction detectors. |
| `src/ui/*` | Shadow DOM-isolated React 18 + Tailwind CSS HUD, Shajra PDF modal, Virtual Guniya, Method Calculator, and Snip Overlay. |
| `src/background/serviceWorker.ts` | Settings storage (`chrome.storage.local`) and tab screenshot capture (`chrome.tabs.captureVisibleTab`). |

---

## 3. Coordinate & Accuracy Pipeline

1. **Map Coordinates:** Captured from OpenLayers or `.ol-mouse-position` in the active CRS (`EPSG:32643`, `EPSG:32644`, `EPSG:3857`, or `EPSG:4326`).
2. **WGS84 Normalization:** Converted to `[lng, lat]` via `proj4` (`ringToWgs84` / `toWgs84`), eliminating Web Mercator latitude distortion.
3. **Geodesic Measurement:** `turf.area` and `turf.distance` compute ground-accurate square meters and meters, then `big.js` converts to UP revenue units without IEEE-754 decimal drift.
