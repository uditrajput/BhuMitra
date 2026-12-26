# Features Guide

## 1. Guniya & Revenue Standards (`GuniyaEngine`)

भूमित्र (BhuMitra) supports three official UP survey standards using arbitrary-precision `big.js` arithmetic and WGS84 geodesic calculations (`@turf/turf`):

| Standard | Scale | 1 Jarib / Jareeb | 1 Kadi |
| :--- | :--- | :--- | :--- |
| **Metric Guniya** | `1:4000` | `20 m` (100 Kadi) | `0.20 m` |
| **Gunter Guniya** | `1:3960` | `66 ft` / `20.1168 m` (100 Kadi) | `0.201168 m` |
| **Shahjahani Jareeb** | `55 Gaj` | `55 yd` / `20 Gattha` / `50.292 m` | `0.50292 m` |

### Supported Length & Area Units
- **Length:** Meters (`m`), Feet (`ft`), Yards / Gaj (`yd`), Inches (`in`), Haath (`0.4572 m` / `18 in`), Gattha / Lattha (`2.5146 m` / `99 in`), Kadi, Jarib, and 55-Gaj Shahjahani Jareeb.
- **Area:** Hectares (`ha`), Square Meters (`m²`), Square Feet (`ft²`), Square Yards (`yd²`), Acres (`ac`), **Pucca Bigha** (`2529.285264 m²` default), **Biswa** (`1/20` Bigha), **Biswansi** (`1/20` Biswa), exact **Bigha-Biswa-Biswansi breakdown**, and configurable **Kachcha Bigha** (`843.095088 m²` default).

---

## 2. Live Map Measurement Tools (`Measure` Tab)

- **Selector ON/OFF Toggle:** Lets clicks pass through to UP Bhunaksha normally when OFF.
- **1-Click Plot (Magic Wand):** Click inside any orange-highlighted or cream plot fill to trace its outer boundary via Moore-Neighbor contour tracing and Ramer-Douglas-Peucker simplification.
- **Auto-Select Official Plot:** Automatically traces an orange-selected plot when UP Bhunaksha's Plot Details panel updates and optionally calibrates against official Khatauni hectares (`Khatauni Matched`).
- **Polygon Trace:** Click boundary corners to measure area, perimeter, edge lengths, and 4-sided method comparisons (Geodesic vs. Heron Diagonal vs. Average Side).
- **Measure Width (2-Point):** Measure road/chakmarg/canal width between any two points.
- **Multi-Point Line (Polyline):** Measure multi-segment paths with per-segment labels and a live total pill.
- **Rectangle & Square:** Two-click bounding box measurement.
- **Pencil & Partial Eraser:** Freehand map annotations stored in map coordinates (zoom/pan-aware) with adjustable eraser radius.
- **Magnetic Snap:** Snaps to vector vertices/edges or raster 2/3/4-line junctions and Sobel/OpenCV edges (hold `Ctrl` to bypass snapping for exact pinning).
- **Manual 2-Point Calibration & Zoom Lock:** Calibrate scale against any known ground span and lock map zoom while measuring.

---

## 3. Virtual Guniya Overlay

- Transparent, draggable, smoothly rotatable on-screen Guniya (`1×` to `8×` multiplier).
- Crisp SVG dual-row ticks (`4 - 2 - 0 - 2 - 4`) scaled to the live map resolution (`meters/px`).
- Optional dark-green caliper mapper with draggable start/end handles and live Kadi/Meter/Feet/Gattha readout.

---

## 4. Survey Methods (`Methods` Tab)

- **Average Side (*Ausat*):** `((a + c) / 2) × ((b + d) / 2)`
- **Diagonal + Heron's Formula:** Exact triangulation of irregular 4-sided plots with `big.js` precision
- **Trapezoid:** `((a + b) / 2) × h`
- **Offset Survey:** Trapezoidal Rule and Simpson's 1/3 Rule (for odd offset counts)

---

## 5. Shajra PDF Measurer (`Shajra PDF` Tab)

- Opens local Shajra (शजरा) PDFs 100% offline using `pdfjs-dist` and a bundled local worker.
- Auto-parses printed `Scale : 1 : N` and Hindi header metadata (जिला, तहसील, गाँव).
- Quick presets for `1:500`, `1:3960`, and `1:4000`, plus custom scale input, Magic Wand, Polygon, Width, Magnetic Snap, and PDF export.

---

## 6. Exports & Snapshots

- **Export PDF:** Generates a formatted A4 report (`bhumitra-*.pdf`) with scale metadata, area breakdown, boundary side table, and embedded overlay snapshot.
- **Full Snapshot & Snipping Tool:** Captures either the full map viewport or a user-dragged region as PNG.
