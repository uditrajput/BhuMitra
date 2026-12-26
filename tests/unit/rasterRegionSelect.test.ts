import { describe, it, expect } from 'vitest';
import {
  isSelectedOrangePixel,
  pointInPolygon,
  simplifyClosedRing,
  simplifyPointsRdp,
  traceMooreContour,
} from '../../src/content/rasterRegionSelect';

describe('rasterRegionSelect', () => {
  it('detects points inside and outside a polygon', () => {
    const square: [number, number][] = [
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
    ];
    expect(pointInPolygon([5, 5], square)).toBe(true);
    expect(pointInPolygon([15, 5], square)).toBe(false);
  });

  it('traces a filled rectangle mask with Moore-Neighbor contour', () => {
    const w = 10;
    const h = 10;
    const mask = new Uint8Array(w * h);
    for (let y = 2; y <= 6; y++) {
      for (let x = 2; x <= 7; x++) {
        mask[y * w + x] = 1;
      }
    }

    const contour = traceMooreContour(mask, w, h);
    expect(contour.length).toBeGreaterThanOrEqual(16);

    const simplified = simplifyPointsRdp(contour, 1.0);
    expect(simplified.length).toBeGreaterThanOrEqual(4);
    expect(simplified.length).toBeLessThanOrEqual(6);

    const closed = simplifyClosedRing(contour, 1.5, 2);
    expect(closed).toHaveLength(4);
  });

  it('distinguishes UP Bhunaksha orange selected plot from cream background', () => {
    expect(isSelectedOrangePixel(235, 108, 76)).toBe(true);
    expect(isSelectedOrangePixel(248, 224, 176)).toBe(false);
    expect(isSelectedOrangePixel(20, 20, 20)).toBe(false);
  });
});
