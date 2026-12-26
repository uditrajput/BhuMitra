import Big from 'big.js';
import {
  GuniyaEngine,
  type LengthMeasurement,
  type PolygonReport,
} from './guniyaEngine';

export interface ShajraMetadata {
  scaleDenom?: number;
  district?: string;
  tehsil?: string;
  village?: string;
}

const METERS_PER_PDF_POINT = new Big('0.0254').div('72');

/**
 * Extract printed map scale denominator (e.g., "Scale : 1 : 500" -> 500).
 */
export function parseScaleDenominator(text: string): number | null {
  const match = text.match(/Scale\s*[:\-]?\s*1\s*[:/]\s*(\d[\d,]*)/i);
  if (!match) return null;
  const parsed = Number(match[1].replace(/,/g, ''));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

/**
 * Extract UP Shajra header metadata (district, tehsil, village, scale) from OCR/PDF text.
 */
export function parseShajraMetadata(text: string): ShajraMetadata {
  const scaleDenom = parseScaleDenominator(text) ?? undefined;
  const districtMatch = text.match(
    /जिला\s*[:\-]\s*(.+?)(?=\s+(?:तहसील|गाँव|Scale|\d{2}\/\d{2}\/\d{4})|[\n\r]|$)/
  );
  const tehsilMatch = text.match(
    /तहसील\s*[:\-]\s*(.+?)(?=\s+(?:जिला|गाँव|Scale|\d{2}\/\d{2}\/\d{4})|[\n\r]|$)/
  );
  const villageMatch = text.match(
    /गाँव\s*[:\-]\s*(.+?)(?=\s+(?:जिला|तहसील|Scale|१\.|\d{2}\/\d{2}\/\d{4})|[\n\r]|$)/
  );

  return {
    scaleDenom,
    district: districtMatch?.[1]?.trim(),
    tehsil: tehsilMatch?.[1]?.trim(),
    village: villageMatch?.[1]?.trim(),
  };
}

/**
 * Compute ground meters per rendered PDF canvas pixel for a 1:S scale map
 * rendered at pdfRenderScale (72 PDF points = 1 inch = 0.0254 m).
 */
export function computePdfMetersPerPixel(
  scaleDenom: number,
  pdfRenderScale: number
): number {
  if (scaleDenom <= 0 || pdfRenderScale <= 0) {
    throw new Error('Scale denominator and render scale must be positive.');
  }
  return Number(
    METERS_PER_PDF_POINT.div(pdfRenderScale).times(scaleDenom).toString()
  );
}

/**
 * Measure point-to-point distance in canvas pixels on a calibrated Shajra PDF.
 */
export function measurePdfLine(
  p1: [number, number],
  p2: [number, number],
  metersPerPx: number,
  engine: GuniyaEngine
): LengthMeasurement {
  const distPx = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
  return engine.convertLengthFromMeters(distPx * metersPerPx);
}

/**
 * Measure polygon area, perimeter, edge lengths, and method comparisons
 * from canvas pixel vertices on a calibrated Shajra PDF using the Shoelace formula.
 */
export function measurePdfPolygon(
  pointsPx: [number, number][],
  metersPerPx: number,
  engine: GuniyaEngine
): PolygonReport {
  if (pointsPx.length < 3) {
    throw new Error('At least 3 points are required to measure a Shajra polygon.');
  }

  let doubleAreaPx = 0;
  const edgeMeters: number[] = [];
  let totalPerimeterM = 0;

  for (let i = 0; i < pointsPx.length; i++) {
    const [x1, y1] = pointsPx[i];
    const [x2, y2] = pointsPx[(i + 1) % pointsPx.length];
    doubleAreaPx += x1 * y2 - x2 * y1;

    const segM = Math.hypot(x2 - x1, y2 - y1) * metersPerPx;
    edgeMeters.push(segM);
    totalPerimeterM += segM;
  }

  const areaSqMeters = Math.abs(doubleAreaPx) * 0.5 * metersPerPx * metersPerPx;
  const edgeLengths = edgeMeters.map((m) => engine.convertLengthFromMeters(m));

  const methodComparison: PolygonReport['methodComparison'] = {
    geodesicSqMeters: Number(new Big(areaSqMeters).toFixed(4)),
  };

  if (edgeMeters.length === 4) {
    const diagM =
      Math.hypot(
        pointsPx[2][0] - pointsPx[0][0],
        pointsPx[2][1] - pointsPx[0][1]
      ) * metersPerPx;
    const heronSqM = engine.computeDiagonalQuadSqMeters(
      edgeMeters[0],
      edgeMeters[1],
      edgeMeters[2],
      edgeMeters[3],
      diagM
    );
    if (heronSqM !== null) {
      methodComparison.heronDiagonalSqMeters = Number(
        new Big(heronSqM).toFixed(4)
      );
    }

    const avgSqM = engine.computeAverageSideSqMeters(
      edgeMeters[0],
      edgeMeters[2],
      edgeMeters[1],
      edgeMeters[3]
    );
    methodComparison.averageSideSqMeters = Number(new Big(avgSqM).toFixed(4));
    if (areaSqMeters > 0) {
      methodComparison.averageSideOverestimatePct = Number(
        (((avgSqM - areaSqMeters) / areaSqMeters) * 100).toFixed(2)
      );
    }
  }

  return {
    area: engine.convertAreaFromSqMeters(areaSqMeters),
    perimeter: engine.convertLengthFromMeters(totalPerimeterM),
    edgeLengths,
    methodComparison,
  };
}
