export interface SnapCandidate {
  x: number;
  y: number;
  strength: number;
  source: 'opencv-wasm' | 'sobel-fallback' | 'junction-detector';
}

interface OpenCvRuntime {
  Mat: new () => OpenCvMat;
  matFromImageData(data: ImageData): OpenCvMat;
  cvtColor(src: OpenCvMat, dst: OpenCvMat, code: number): void;
  Canny(src: OpenCvMat, dst: OpenCvMat, t1: number, t2: number): void;
  COLOR_RGBA2GRAY: number;
}

interface OpenCvMat {
  rows: number;
  cols: number;
  ucharPtr(row: number, col: number): Uint8Array;
  delete(): void;
}

let wasmAttempted = false;

/**
 * Attempt to initialize local OpenCV WASM if bundled at assets/opencv.wasm.
 * Never fetches from remote CDNs (NIC / CSP compliance).
 */
export async function ensureLocalOpenCv(): Promise<OpenCvRuntime | null> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const globalCv = (globalThis as any).cv as OpenCvRuntime | undefined;
  if (globalCv && typeof globalCv.Canny === 'function') {
    return globalCv;
  }

  if (wasmAttempted) {
    return null;
  }
  wasmAttempted = true;

  try {
    const wasmUrl = chrome.runtime.getURL('assets/opencv.wasm');
    const headResp = await fetch(wasmUrl, { method: 'HEAD' });
    if (!headResp.ok) {
      return null;
    }
    // If an OpenCV JS wrapper is attached globally after WASM load, return it
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const loadedCv = (globalThis as any).cv as OpenCvRuntime | undefined;
    return loadedCv && typeof loadedCv.Canny === 'function' ? loadedCv : null;
  } catch {
    return null;
  }
}

const taintedCanvases = new WeakSet<HTMLCanvasElement>();
let scratchCanvas: HTMLCanvasElement | null = null;
let scratchCtx: CanvasRenderingContext2D | null = null;

function readRegionImageData(
  sourceCanvas: HTMLCanvasElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number
): ImageData | null {
  if (taintedCanvases.has(sourceCanvas)) return null;
  if (!scratchCanvas) {
    scratchCanvas = document.createElement('canvas');
    scratchCtx = scratchCanvas.getContext('2d', { willReadFrequently: true });
  }
  if (!scratchCanvas || !scratchCtx) return null;

  if (scratchCanvas.width !== sw || scratchCanvas.height !== sh) {
    scratchCanvas.width = sw;
    scratchCanvas.height = sh;
  }

  try {
    scratchCtx.clearRect(0, 0, sw, sh);
    scratchCtx.drawImage(sourceCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
    return scratchCtx.getImageData(0, 0, sw, sh);
  } catch {
    taintedCanvases.add(sourceCanvas);
    return null;
  }
}

/**
 * Find the strongest boundary edge point near (targetX, targetY) on a raster map canvas.
 * Uses local OpenCV WASM Canny if available, otherwise a local Canvas2D Sobel gradient detector.
 */
export async function findNearestRasterEdge(
  sourceCanvas: HTMLCanvasElement,
  targetX: number,
  targetY: number,
  radiusPx = 18
): Promise<SnapCandidate | null> {
  if (taintedCanvases.has(sourceCanvas)) return null;

  const rect = sourceCanvas.getBoundingClientRect();
  if (rect.width < 3 || rect.height < 3 || sourceCanvas.width < 3 || sourceCanvas.height < 3) {
    return null;
  }
  const scaleX = sourceCanvas.width / rect.width;
  const scaleY = sourceCanvas.height / rect.height;
  const scaledX = targetX * scaleX;
  const scaledY = targetY * scaleY;
  const scaledRadius = Math.round(radiusPx * Math.max(scaleX, scaleY));

  const startX = Math.max(0, Math.floor(scaledX - scaledRadius));
  const startY = Math.max(0, Math.floor(scaledY - scaledRadius));
  const width = Math.min(sourceCanvas.width - startX, scaledRadius * 2);
  const height = Math.min(sourceCanvas.height - startY, scaledRadius * 2);
  if (width < 3 || height < 3) return null;

  const imageData = readRegionImageData(sourceCanvas, startX, startY, width, height);
  if (!imageData) return null;
  const cv = await ensureLocalOpenCv();

  if (cv) {
    let src: OpenCvMat | null = null;
    let gray: OpenCvMat | null = null;
    let edges: OpenCvMat | null = null;
    try {
      src = cv.matFromImageData(imageData);
      gray = new cv.Mat();
      edges = new cv.Mat();
      cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);
      cv.Canny(gray, edges, 60, 160);

      let bestDist = Infinity;
      let best: SnapCandidate | null = null;
      const localCx = targetX - startX;
      const localCy = targetY - startY;

      for (let r = 1; r < edges.rows - 1; r++) {
        for (let c = 1; c < edges.cols - 1; c++) {
          const val = edges.ucharPtr(r, c)[0];
          if (val > 0) {
            const dist = Math.hypot(c - localCx, r - localCy);
            if (dist < bestDist) {
              bestDist = dist;
              best = {
                x: (startX + c) / scaleX,
                y: (startY + r) / scaleY,
                strength: val,
                source: 'opencv-wasm',
              };
            }
          }
        }
      }
      return best;
    } finally {
      src?.delete();
      gray?.delete();
      edges?.delete();
    }
  }

  // Pure local Canvas2D Sobel gradient fallback
  const { data } = imageData;
  const grayBuf = new Float32Array(width * height);
  for (let i = 0; i < width * height; i++) {
    const idx = i * 4;
    grayBuf[i] = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
  }

  let bestScore = -1;
  let bestCandidate: SnapCandidate | null = null;
  const localCx = targetX - startX;
  const localCy = targetY - startY;

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const gx =
        -grayBuf[(y - 1) * width + (x - 1)] +
        grayBuf[(y - 1) * width + (x + 1)] -
        2 * grayBuf[y * width + (x - 1)] +
        2 * grayBuf[y * width + (x + 1)] -
        grayBuf[(y + 1) * width + (x - 1)] +
        grayBuf[(y + 1) * width + (x + 1)];

      const gy =
        -grayBuf[(y - 1) * width + (x - 1)] -
        2 * grayBuf[(y - 1) * width + x] -
        grayBuf[(y - 1) * width + (x + 1)] +
        grayBuf[(y + 1) * width + (x - 1)] +
        2 * grayBuf[(y + 1) * width + x] +
        grayBuf[(y + 1) * width + (x + 1)];

      const mag = Math.hypot(gx, gy);
      if (mag < 70) continue;

      const dist = Math.hypot(x - localCx, y - localCy) + 1;
      const score = mag / dist;
      if (score > bestScore) {
        bestScore = score;
        bestCandidate = {
          x: (startX + x) / scaleX,
          y: (startY + y) / scaleY,
          strength: mag,
          source: 'sobel-fallback',
        };
      }
    }
  }

  return bestCandidate;
}

/**
 * Detect a 2-, 3-, or 4-line intersection/junction (corner, T-junction, or X-junction)
 * near (targetX, targetY) on a raster map canvas.
 */
export function findNearestRasterJunction(
  sourceCanvas: HTMLCanvasElement,
  targetX: number,
  targetY: number,
  radiusPx = 16,
  maxLum = 105
): SnapCandidate | null {
  if (taintedCanvases.has(sourceCanvas)) return null;

  const rect = sourceCanvas.getBoundingClientRect();
  if (rect.width < 11 || rect.height < 11 || sourceCanvas.width < 11 || sourceCanvas.height < 11) {
    return null;
  }
  const scaleX = sourceCanvas.width / rect.width;
  const scaleY = sourceCanvas.height / rect.height;
  const scaledX = targetX * scaleX;
  const scaledY = targetY * scaleY;
  const scaledRadius = Math.round(radiusPx * Math.max(scaleX, scaleY));

  const pad = 4;
  const startX = Math.max(0, Math.floor(scaledX - scaledRadius - pad));
  const startY = Math.max(0, Math.floor(scaledY - scaledRadius - pad));
  const width = Math.min(sourceCanvas.width - startX, (scaledRadius + pad) * 2);
  const height = Math.min(sourceCanvas.height - startY, (scaledRadius + pad) * 2);
  if (width < 11 || height < 11) return null;

  const imageData = readRegionImageData(sourceCanvas, startX, startY, width, height);
  if (!imageData) return null;
  const { data } = imageData;

  // Dark boundary line core mask (excludes orange fill lum ~142 and cream ~225)
  const isDark = (x: number, y: number): boolean => {
    if (x < 0 || y < 0 || x >= width || y >= height) return false;
    const idx = (y * width + x) * 4;
    if (data[idx + 3] < 100) return false;
    const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
    return lum < maxLum;
  };

  // 8 directional rays checking both 2px and 3px so thin 1px PDF lines also trigger
  const rayDirs2: Array<[number, number]> = [
    [2, 0],
    [2, 2],
    [0, 2],
    [-2, 2],
    [-2, 0],
    [-2, -2],
    [0, -2],
    [2, -2],
  ];
  const rayDirs3: Array<[number, number]> = [
    [3, 0],
    [3, 3],
    [0, 3],
    [-3, 3],
    [-3, 0],
    [-3, -3],
    [0, -3],
    [3, -3],
  ];

  const localCx = scaledX - startX;
  const localCy = scaledY - startY;
  let bestScore = -1;
  let best: SnapCandidate | null = null;

  for (let y = pad; y < height - pad; y++) {
    for (let x = pad; x < width - pad; x++) {
      if (!isDark(x, y)) continue;
      const dist = Math.hypot(x - localCx, y - localCy);
      if (dist > scaledRadius) continue;

      // Count distinct active ray directions around (x, y)
      const activeDirs: number[] = [];
      for (let d = 0; d < 8; d++) {
        const [dx2, dy2] = rayDirs2[d];
        const [dx3, dy3] = rayDirs3[d];
        if (isDark(x + dx2, y + dy2) || isDark(x + dx3, y + dy3)) {
          activeDirs.push(d);
        }
      }

      if (activeDirs.length < 2) continue;

      // Exclude straight lines (only 2 opposite directions: |d1 - d2| === 4)
      let nonCollinear = activeDirs.length >= 3;
      if (activeDirs.length === 2) {
        const diff = Math.abs(activeDirs[0] - activeDirs[1]);
        nonCollinear = diff !== 4 && diff !== 3 && diff !== 5;
      }
      if (!nonCollinear) continue;

      // Higher score for 3-way / 4-way intersections and closer proximity
      const score = activeDirs.length * 10 - dist * 0.4;
      if (score > bestScore) {
        bestScore = score;
        best = {
          x: (startX + x) / scaleX,
          y: (startY + y) / scaleY,
          strength: activeDirs.length,
          source: 'junction-detector',
        };
      }
    }
  }

  if (!best) return null;

  // Refine to sub-pixel centroid of the dark line core (3x3 window)
  let sumX = 0;
  let sumY = 0;
  let weightSum = 0;
  const bestX = Math.round(best.x * scaleX - startX);
  const bestY = Math.round(best.y * scaleY - startY);

  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const nx = bestX + dx;
      const ny = bestY + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const idx = (ny * width + nx) * 4;
      if (data[idx + 3] < 100) continue;
      const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
      if (lum < maxLum + 10) {
        const w = maxLum + 15 - lum;
        sumX += (startX + nx) * w;
        sumY += (startY + ny) * w;
        weightSum += w;
      }
    }
  }

  if (weightSum > 0) {
    return {
      x: sumX / weightSum / scaleX,
      y: sumY / weightSum / scaleY,
      strength: best.strength,
      source: 'junction-detector',
    };
  }

  return best;
}
