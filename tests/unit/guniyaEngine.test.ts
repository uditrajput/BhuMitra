import { describe, it, expect } from 'vitest';
import { GuniyaEngine } from '../../src/core/guniyaEngine';

describe('GuniyaEngine - Length & Guniya Scale Conversions', () => {
  it('converts 1 Jarib (20m) accurately in Metric 1:4000 scale', () => {
    const engine = new GuniyaEngine({ scale: 'METRIC_1_4000' });
    const res = engine.convertLengthFromMeters(20);

    expect(res.meters).toBe(20);
    expect(res.kadi).toBe(100);
    expect(res.jarib).toBe(1);
    expect(res.feet).toBeCloseTo(65.6168, 3);
  });

  it('converts fractional Kadi readings accurately (1.2 Kadi = 0.24m)', () => {
    const engine = new GuniyaEngine({ scale: 'METRIC_1_4000' });
    const res = engine.convertLengthFromKadi(1.2);

    expect(res.kadi).toBe(1.2);
    expect(res.meters).toBe(0.24);
    expect(res.feet).toBeCloseTo(0.7874, 4);
  });

  it('converts 1 Jarib (66ft = 20.1168m) accurately in Gunter 1:3960 scale', () => {
    const engine = new GuniyaEngine({ scale: 'GUNTER_1_3960' });
    const res = engine.convertLengthFromMeters(20.1168);

    expect(res.kadi).toBe(100);
    expect(res.jarib).toBe(1);
    expect(res.feet).toBeCloseTo(66, 3);
  });

  it('converts UP Gattha and Shahjahani Jareeb units accurately', () => {
    const engine = new GuniyaEngine({ scale: 'SHAHJAHANI_55GAJ' });
    const gattha = engine.convertLength(1, 'gattha');
    expect(gattha.inches).toBeCloseTo(99, 2);
    expect(gattha.yards).toBeCloseTo(2.75, 3);
    expect(gattha.meters).toBeCloseTo(2.5146, 4);
    expect(gattha.haath).toBeCloseTo(5.5, 3);

    const jareeb = engine.convertLength(1, 'shahjahaniJareeb');
    expect(jareeb.inches).toBeCloseTo(1980, 1);
    expect(jareeb.haath).toBeCloseTo(110, 2);
    expect(jareeb.yards).toBeCloseTo(55, 2);
    expect(jareeb.meters).toBeCloseTo(50.292, 3);
    expect(jareeb.gattha).toBeCloseTo(20, 3);
  });
});

describe('GuniyaEngine - UP Revenue Area Conversions', () => {
  it('converts 1 Hectare (10,000 sq.m) into exact UP Pucca Bigha & Biswa', () => {
    const engine = new GuniyaEngine({ scale: 'METRIC_1_4000' });
    const area = engine.convertAreaFromSqMeters(10000);

    expect(area.hectares).toBe(1);
    expect(area.puccaBigha).toBeCloseTo(3.9537, 3);
    expect(area.biswa).toBeCloseTo(79.0737, 3);
    expect(area.acres).toBeCloseTo(2.4711, 3);
  });

  it('converts 1 Pucca Bigha (2529.285264 sq.m) into 20 Biswa and 400 Biswansi', () => {
    const engine = new GuniyaEngine({ scale: 'METRIC_1_4000' });
    const area = engine.convertAreaFromSqMeters(2529.285264);

    expect(area.puccaBigha).toBe(1);
    expect(area.biswa).toBe(20);
    expect(area.biswansi).toBe(400);
    expect(area.sqYards).toBeCloseTo(3025, 2);
  });

  it('supports custom district-level Kachcha Bigha', () => {
    const engine = new GuniyaEngine({
      scale: 'METRIC_1_4000',
      kachchaBighaSqMeters: 843.095,
    });
    const area = engine.convertAreaFromSqMeters(843.095);

    expect(area.kachchaBigha).toBe(1);
  });
});

describe('GuniyaEngine - Geospatial Polygon Calculation', () => {
  it('calculates area and 4 edge lengths for a sample rectangular plot', () => {
    const engine = new GuniyaEngine({ scale: 'METRIC_1_4000' });
    // Approx 100m x 100m plot near UP coordinates
    const ring: [number, number][] = [
      [78.5, 29.3],
      [78.501028, 29.3],
      [78.501028, 29.3009],
      [78.5, 29.3009],
      [78.5, 29.3],
    ];

    const report = engine.measurePolygon(ring);

    expect(report.edgeLengths).toHaveLength(4);
    expect(report.area.hectares).toBeGreaterThan(0.95);
    expect(report.area.hectares).toBeLessThan(1.05);
    expect(report.perimeter.meters).toBeGreaterThan(390);
    expect(report.methodComparison.heronDiagonalSqMeters).toBeGreaterThan(9500);
    expect(report.methodComparison.averageSideSqMeters).toBeGreaterThan(9500);
  });

  it('computes Average Side, Heron Diagonal, Trapezoid, and Offset survey methods', () => {
    const engine = new GuniyaEngine({ scale: 'METRIC_1_4000' });

    // 3-4-5 right triangle = 6 sq.m
    expect(engine.computeHeronTriangleSqMeters(3, 4, 5)).toBeCloseTo(6, 6);
    // Invalid triangle
    expect(engine.computeHeronTriangleSqMeters(1, 2, 10)).toBeNull();

    // Rectangle 30x40 split by diagonal 50 -> 1200 sq.m
    expect(engine.computeDiagonalQuadSqMeters(30, 40, 30, 40, 50)).toBeCloseTo(1200, 4);

    // Average side (20, 24) x (10, 12) = 22 * 11 = 242 sq.m
    expect(engine.computeAverageSideSqMeters(20, 24, 10, 12)).toBe(242);

    // Trapezoid ((10 + 16)/2) * 8 = 104 sq.m
    expect(engine.computeTrapezoidSqMeters(10, 16, 8)).toBe(104);

    // Offsets at 5m interval: [2, 4, 6] -> Trapezoid = 5*(1+4+3) = 40, Simpson = (5/3)*(2+16+6) = 40
    const offsetRes = engine.computeOffsetAreaSqMeters(5, [2, 4, 6]);
    expect(offsetRes.trapezoidalSqM).toBe(40);
    expect(offsetRes.simpsonSqM).toBeCloseTo(40, 5);
  });

  it('scales polygon edge lengths and area to match official Khatauni hectares', () => {
    const engine = new GuniyaEngine({ scale: 'METRIC_1_4000' });
    const ring: [number, number][] = [
      [78.5, 29.3],
      [78.501028, 29.3],
      [78.501028, 29.3009],
      [78.5, 29.3009],
      [78.5, 29.3],
    ];
    const raw = engine.measurePolygon(ring);
    const matched = engine.scaleReportToTargetArea(raw, 9800); // 0.980000 ha

    expect(matched.matchedToKhatauni).toBe(true);
    expect(matched.area.hectares).toBe(0.98);
    expect(matched.area.sqMeters).toBe(9800);
    expect(matched.area.bighaBreakdown.bigha).toBe(3);
    expect(matched.area.bighaBreakdown.biswa).toBe(17);
  });

  it('auto-closes unclosed rings, computes exact Bigha-Biswa-Biswansi breakdown, and rejects invalid inputs', () => {
    const engine = new GuniyaEngine({ scale: 'METRIC_1_4000' });

    // Exact 1 Pucca Bigha = 1B 0Bi 0Bw
    const oneBigha = engine.convertAreaFromSqMeters(2529.285264);
    expect(oneBigha.bighaBreakdown).toEqual({ bigha: 1, biswa: 0, biswansi: 0 });

    // Unclosed 3-point ring should auto-close cleanly
    const unclosed: [number, number][] = [
      [78.5, 29.3],
      [78.501, 29.3],
      [78.5, 29.301],
    ];
    const triReport = engine.measurePolygon(unclosed);
    expect(triReport.edgeLengths).toHaveLength(3);
    expect(triReport.area.sqMeters).toBeGreaterThan(4000);

    // Invalid inputs
    expect(() => new GuniyaEngine({ scale: 'METRIC_1_4000', puccaBighaSqMeters: 0 })).toThrow();
    expect(() => engine.measurePolygon([[78.5, 29.3], [78.501, 29.3]])).toThrow();
    expect(() => engine.measurePointToPoint([NaN, 29.3], [78.5, 29.3])).toThrow();
  });
});
