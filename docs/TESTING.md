# Testing Guide

भूमित्र (BhuMitra) uses **TypeScript** for static type checking, **Vitest** for unit tests, and **Playwright** for end-to-end browser verification.

---

## 1. Type Checking

```bash
npm run typecheck
```

Runs `tsc --noEmit` with `strict: true` across `src/` and `tests/`.

---

## 2. Unit Tests (Vitest)

```bash
npm test
```

Watch mode during development:

```bash
npm run test:watch
```

### Unit Test Coverage
- `tests/unit/guniyaEngine.test.ts`:
  - Metric `1:4000`, Gunter `1:3960`, and Shahjahani `55 Gaj` length conversions
  - Pucca Bigha (`2529.285264 m²`), Biswa, Biswansi, exact `bighaBreakdown`, and Kachcha Bigha conversions
  - Geodesic polygon measurement, auto-closing unclosed rings, invalid-input guards, and Khatauni target-area calibration
  - Average Side (*Ausat*), Heron's Triangle, Diagonal Quad, Trapezoid, and Offset (Trapezoidal + Simpson's 1/3) methods
- `tests/unit/projections.test.ts`:
  - OGC URN normalization (`EPSG:32643`, `EPSG:32644`)
  - UP UTM zone detection (43N vs. 44N)
  - WGS84 round-trip transforms and ring closure
- `tests/unit/shajraPdfMath.test.ts`:
  - Scale denominator parsing (`Scale : 1 : 500`) and Hindi metadata extraction
  - Exact `meters/px` calculation and Shoelace polygon area
- `tests/unit/rasterRegionSelect.test.ts`:
  - Point-in-polygon ray casting, Moore-Neighbor contour tracing, RDP ring simplification, and UP Bhunaksha orange-fill pixel detection

---

## 3. End-to-End Tests (Playwright)

```bash
npm run build
npm run test:e2e
```

Runs `tests/e2e/bhunaksha.spec.ts` against the built extension bundle in `dist/`.
