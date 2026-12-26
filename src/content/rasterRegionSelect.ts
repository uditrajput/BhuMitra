/**
 * Standard ray-casting point-in-polygon check.
 */
export function pointInPolygon(
  point: [number, number],
  ring: [number, number][]
): boolean {
  const [px, py] = point;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    const intersect =
      yi > py !== yj > py &&
      px < ((xj - xi) * (py - yi)) / (yj - yi || 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function perpendicularDistance(
  pt: [number, number],
  lineStart: [number, number],
  lineEnd: [number, number]
): number {
  const dx = lineEnd[0] - lineStart[0];
  const dy = lineEnd[1] - lineStart[1];
  const mag = Math.hypot(dx, dy);
  if (mag === 0) return Math.hypot(pt[0] - lineStart[0], pt[1] - lineStart[1]);
  return (
    Math.abs(
      dy * pt[0] -
        dx * pt[1] +
        lineEnd[0] * lineStart[1] -
        lineEnd[1] * lineStart[0]
    ) / mag
  );
}

/**
 * Ramer-Douglas-Peucker polyline simplification.
 */
export function simplifyPointsRdp(
  points: [number, number][],
  epsilon: number
): [number, number][] {
  if (points.length <= 2) return points;

  let maxDist = 0;
  let maxIdx = 0;
  const end = points.length - 1;

  for (let i = 1; i < end; i++) {
    const d = perpendicularDistance(points[i], points[0], points[end]);
    if (d > maxDist) {
      maxDist = d;
      maxIdx = i;
    }
  }

  if (maxDist > epsilon) {
    const left = simplifyPointsRdp(points.slice(0, maxIdx + 1), epsilon);
    const right = simplifyPointsRdp(points.slice(maxIdx), epsilon);
    return [...left.slice(0, -1), ...right];
  }

  return [points[0], points[end]];
}

/**
 * Simplify a closed polygon contour by splitting at its diameter, running RDP,
 * removing near-duplicate corners (< minVertexDistPx), and pruning collinear points.
 */
export function simplifyClosedRing(
  ring: [number, number][],
  epsilon = 3.5,
  minVertexDistPx = 6
): [number, number][] {
  if (ring.length <= 3) return ring;

  // 1. Find point farthest from ring[0] to split closed loop into two open polylines
  let farIdx = 1;
  let maxDistSq = -1;
  for (let i = 1; i < ring.length; i++) {
    const dx = ring[i][0] - ring[0][0];
    const dy = ring[i][1] - ring[0][1];
    const dSq = dx * dx + dy * dy;
    if (dSq > maxDistSq) {
      maxDistSq = dSq;
      farIdx = i;
    }
  }

  const half1 = simplifyPointsRdp(ring.slice(0, farIdx + 1), epsilon);
  const half2 = simplifyPointsRdp([...ring.slice(farIdx), ring[0]], epsilon);
  let merged = [...half1.slice(0, -1), ...half2.slice(0, -1)];

  // 2. Remove consecutive vertices closer than minVertexDistPx (including wrap-around)
  const deduped: [number, number][] = [];
  for (const pt of merged) {
    const prev = deduped[deduped.length - 1];
    if (!prev || Math.hypot(pt[0] - prev[0], pt[1] - prev[1]) >= minVertexDistPx) {
      deduped.push(pt);
    }
  }
  if (deduped.length > 2) {
    const first = deduped[0];
    const last = deduped[deduped.length - 1];
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) < minVertexDistPx) {
      deduped.pop();
    }
  }
  merged = deduped;

  // 3. Prune nearly-collinear vertices along straight edges
  if (merged.length > 3) {
    const pruned: [number, number][] = [];
    for (let i = 0; i < merged.length; i++) {
      const prev = merged[(i - 1 + merged.length) % merged.length];
      const curr = merged[i];
      const next = merged[(i + 1) % merged.length];
      if (perpendicularDistance(curr, prev, next) >= epsilon * 0.75) {
        pruned.push(curr);
      }
    }
    if (pruned.length >= 3) {
      return pruned;
    }
  }

  return merged;
}

/**
 * Trace the outer contour of a binary mask using Moore-Neighbor tracing.
 */
export function traceMooreContour(
  mask: Uint8Array,
  width: number,
  height: number
): [number, number][] {
  // Find top-leftmost filled pixel
  let startX = -1;
  let startY = -1;
  outer: for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (mask[y * width + x] === 1) {
        startX = x;
        startY = y;
        break outer;
      }
    }
  }

  if (startX === -1) return [];

  // 8-connected clockwise neighbor offsets starting from West (-1, 0)
  const dirs: Array<[number, number]> = [
    [-1, 0],
    [-1, -1],
    [0, -1],
    [1, -1],
    [1, 0],
    [1, 1],
    [0, 1],
    [-1, 1],
  ];

  const contour: [number, number][] = [[startX, startY]];
  let cx = startX;
  let cy = startY;
  let backDir = 0; // Entered from West

  const maxSteps = width * height * 2;
  let steps = 0;

  while (steps < maxSteps) {
    steps += 1;
    let found = false;

    for (let i = 0; i < 8; i++) {
      const dirIdx = (backDir + i) % 8;
      const nx = cx + dirs[dirIdx][0];
      const ny = cy + dirs[dirIdx][1];

      if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
        if (mask[ny * width + nx] === 1) {
          cx = nx;
          cy = ny;
          // Next backtrack direction is opposite of the step taken + 1 clockwise
          backDir = (dirIdx + 5) % 8;

          if (cx === startX && cy === startY && contour.length > 2) {
            return contour;
          }
          contour.push([cx, cy]);
          found = true;
          break;
        }
      }
    }

    if (!found) break;
  }

  return contour;
}

const taintedRasterCanvases = new WeakSet<HTMLCanvasElement>();
let rasterScratchCanvas: HTMLCanvasElement | null = null;
let rasterScratchCtx: CanvasRenderingContext2D | null = null;

function readFullCanvasImageData(canvas: HTMLCanvasElement): ImageData | null {
  if (taintedRasterCanvases.has(canvas)) return null;
  if (!rasterScratchCanvas) {
    rasterScratchCanvas = document.createElement('canvas');
    rasterScratchCtx = rasterScratchCanvas.getContext('2d', {
      willReadFrequently: true,
    });
  }
  if (!rasterScratchCanvas || !rasterScratchCtx) return null;

  const w = canvas.width;
  const h = canvas.height;
  if (rasterScratchCanvas.width !== w || rasterScratchCanvas.height !== h) {
    rasterScratchCanvas.width = w;
    rasterScratchCanvas.height = h;
  }

  try {
    rasterScratchCtx.clearRect(0, 0, w, h);
    rasterScratchCtx.drawImage(canvas, 0, 0);
    return rasterScratchCtx.getImageData(0, 0, w, h);
  } catch {
    taintedRasterCanvases.add(canvas);
    return null;
  }
}

/**
 * Flood-fill a connected region of similar color (e.g., an orange-highlighted
 * or cream plot fill) on a raster map canvas and return simplified CSS-pixel vertices.
 */
export function selectPlotRegionAtPixel(
  canvas: HTMLCanvasElement,
  cssX: number,
  cssY: number,
  colorTolerance = 40
): [number, number][] | null {
  if (taintedRasterCanvases.has(canvas)) return null;

  const rect = canvas.getBoundingClientRect();
  const width = canvas.width;
  const height = canvas.height;
  if (width < 3 || height < 3 || rect.width < 3 || rect.height < 3) {
    return null;
  }

  const scaleX = width / rect.width;
  const scaleY = height / rect.height;

  const startX = Math.round(cssX * scaleX);
  const startY = Math.round(cssY * scaleY);

  if (startX < 0 || startY < 0 || startX >= width || startY >= height) {
    return null;
  }

  const imageData = readFullCanvasImageData(canvas);
  if (!imageData) return null;
  const { data } = imageData;
  const startIdx = (startY * width + startX) * 4;
  const r0 = data[startIdx];
  const g0 = data[startIdx + 1];
  const b0 = data[startIdx + 2];

  // Avoid flood-filling dark border lines
  if (r0 < 60 && g0 < 60 && b0 < 60) {
    return null;
  }

  const mask = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  let head = 0;
  let tail = 0;

  const startPos = startY * width + startX;
  mask[startPos] = 1;
  queue[tail++] = startPos;

  const maxPixels = Math.min(width * height, 450000);
  let filledCount = 0;

  while (head < tail && filledCount < maxPixels) {
    const pos = queue[head++];
    filledCount += 1;

    const x = pos % width;
    const y = (pos - x) / width;

    const neighbors = [
      x > 0 ? pos - 1 : -1,
      x < width - 1 ? pos + 1 : -1,
      y > 0 ? pos - width : -1,
      y < height - 1 ? pos + width : -1,
    ];

    for (const nPos of neighbors) {
      if (nPos < 0 || mask[nPos] !== 0) continue;
      const pIdx = nPos * 4;
      const dr = Math.abs(data[pIdx] - r0);
      const dg = Math.abs(data[pIdx + 1] - g0);
      const db = Math.abs(data[pIdx + 2] - b0);
      if (dr <= colorTolerance && dg <= colorTolerance && db <= colorTolerance) {
        mask[nPos] = 1;
        queue[tail++] = nPos;
      }
    }
  }

  if (filledCount < 12) return null;

  const rawContour = traceMooreContour(mask, width, height);
  if (rawContour.length < 3) return null;

  // Convert back to CSS pixels and simplify as a closed ring
  // Use fine tolerance (1.5px / 4px) so narrow strips like Chakmargs never pinch
  const cssContour: [number, number][] = rawContour.map(([x, y]) => [
    x / scaleX,
    y / scaleY,
  ]);
  const simplified = simplifyClosedRing(cssContour, 1.5, 4);
  return simplified.length >= 3 ? simplified : cssContour;
}

/**
 * Check if an RGB pixel matches UP Bhunaksha's orange-highlighted selected plot fill
 * (distinguishing it from cream plot backgrounds and dark border lines).
 */
export function isSelectedOrangePixel(r: number, g: number, b: number): boolean {
  return r >= 195 && g >= 60 && g <= 155 && b >= 30 && b <= 115 && r - g >= 55 && r - b >= 85;
}

/**
 * Scan an untainted map canvas on a coarse grid to locate an orange-highlighted
 * selected plot and return a seed CSS pixel [x, y] near its centroid.
 */
export function findOrangePlotSeedPixel(
  canvas: HTMLCanvasElement
): [number, number] | null {
  if (taintedRasterCanvases.has(canvas)) return null;

  const rect = canvas.getBoundingClientRect();
  const width = canvas.width;
  const height = canvas.height;
  if (width < 10 || height < 10 || rect.width < 10 || rect.height < 10) {
    return null;
  }

  const imageData = readFullCanvasImageData(canvas);
  if (!imageData) return null;
  const { data } = imageData;

  const step = 6;
  const hits: Array<[number, number]> = [];
  let sumX = 0;
  let sumY = 0;

  for (let y = 4; y < height - 4; y += step) {
    for (let x = 4; x < width - 4; x += step) {
      const idx = (y * width + x) * 4;
      if (data[idx + 3] < 128) continue;
      if (isSelectedOrangePixel(data[idx], data[idx + 1], data[idx + 2])) {
        hits.push([x, y]);
        sumX += x;
        sumY += y;
      }
    }
  }

  if (hits.length < 3) return null;

  const cx = sumX / hits.length;
  const cy = sumY / hits.length;

  // Pick the hit closest to the centroid (guarantees seed is actually inside the orange region)
  let bestHit = hits[0];
  let bestDistSq = Infinity;
  for (const h of hits) {
    const dSq = (h[0] - cx) ** 2 + (h[1] - cy) ** 2;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestHit = h;
    }
  }

  const scaleX = width / Math.max(1, rect.width);
  const scaleY = height / Math.max(1, rect.height);
  return [bestHit[0] / scaleX, bestHit[1] / scaleY];
}
