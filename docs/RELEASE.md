# Release Notes — भूमित्र (BhuMitra)

## Version `1.0.0`

### Highlights
- **Initial Production Release (Manifest V3)** for `https://upbhunaksha.gov.in/*`.
- **Precision Land Measurement Engine:**
  - Supports **Metric Guniya (1:4000)**, **Gunter Guniya (1:3960)**, and **Shahjahani Jareeb (55 Gaj)**.
  - Arbitrary-precision `big.js` conversions for `meters`, `feet`, `yards`, `inches`, `haath`, `gattha/lattha`, `kadi`, `jarib`, `hectares`, `acres`, `puccaBigha`, `biswa`, `biswansi`, and `kachchaBigha`.
  - Exact integer/remainder **Bigha-Biswa-Biswansi breakdown** and `Big.sqrt()` precision in Heron's formula.
  - Auto-closing polygon validation and unrounded perimeter summation during Khatauni target-area scaling.
- **Interactive Map & Shajra PDF Tools:**
  - 1-Click Plot (Magic Wand), Polygon, Width, Multi-Point Line, Rectangle, Square, Pencil, Partial Eraser, Virtual Guniya, and Shajra PDF Measurer.
  - `EPSG:4326` mouse-position calibration support alongside `EPSG:32643`, `EPSG:32644`, and `EPSG:3857`.
- **Security Hardening:**
  - Strict `window.postMessage` origin and payload validation, background `sender.id` / URL / settings schema validation, sanitized PDF export filenames, and 50 MB / `%PDF-` header validation on Shajra PDF uploads.

---

## Release Checklist

1. Run `npm run typecheck` (must exit `0` with zero errors).
2. Run `npm test` (all unit tests must pass).
3. Run `npm run build` and verify `dist/manifest.json` version matches `package.json`.
4. Load `dist/` unpacked in Chrome and smoke-test on `https://upbhunaksha.gov.in/`.
5. Package `dist/` as a `.zip` archive for distribution or Chrome Web Store upload.
