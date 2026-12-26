import { describe, it, expect } from 'vitest';
import { GuniyaEngine } from '../../src/core/guniyaEngine';
import {
  computePdfMetersPerPixel,
  measurePdfLine,
  measurePdfPolygon,
  parseScaleDenominator,
  parseShajraMetadata,
} from '../../src/core/shajraPdfMath';

describe('shajraPdfMath - Shajra PDF Scale & Measurement', () => {
  it('parses Scale : 1 : 500 and Hindi metadata from sample Shajra OCR text', () => {
    const sampleText = `
      शजरा
      राज्य: उत्तर प्रदेश
      जिला: 134 बिजनौर
      तहसील: 00715 धामपुर
      गाँव: 113906 रनावली
      Scale : 1 : 500
    `;
    expect(parseScaleDenominator(sampleText)).toBe(500);

    const meta = parseShajraMetadata(sampleText);
    expect(meta.scaleDenom).toBe(500);
    expect(meta.district).toBe('134 बिजनौर');
    expect(meta.tehsil).toBe('00715 धामपुर');
    expect(meta.village).toBe('113906 रनावली');
  });

  it('computes exact ground meters per canvas pixel for Scale 1:500 at renderScale 2', () => {
    // 1 pt = 0.0254/72 m; at renderScale 2, 1 px = 0.0254/144 m; x500 = 0.0881944 m/px
    const mpp = computePdfMetersPerPixel(500, 2);
    expect(mpp).toBeCloseTo((0.0254 / 144) * 500, 6);
  });

  it('measures Shajra line and polygon accurately in Meters, Kadi, and Bigha', () => {
    const engine = new GuniyaEngine({ scale: 'METRIC_1_4000' });
    const mpp = 0.1; // 0.1 m/px

    const line = measurePdfLine([0, 0], [200, 0], mpp, engine);
    expect(line.meters).toBe(20);
    expect(line.kadi).toBe(100);

    // 300px x 200px = 30m x 20m = 600 sq.m (0.0600 ha)
    const poly = measurePdfPolygon(
      [
        [0, 0],
        [300, 0],
        [300, 200],
        [0, 200],
      ],
      mpp,
      engine
    );
    expect(poly.area.sqMeters).toBe(600);
    expect(poly.area.hectares).toBe(0.06);
    expect(poly.methodComparison.heronDiagonalSqMeters).toBeCloseTo(600, 2);
  });
});
