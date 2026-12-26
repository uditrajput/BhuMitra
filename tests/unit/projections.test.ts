import { describe, it, expect } from 'vitest';
import {
  detectUpUtmZone,
  ensureClosedRing,
  fromWgs84,
  normalizeProjectionCode,
  ringToWgs84,
  toWgs84,
} from '../../src/core/projections';

describe('projections - UP CRS helpers', () => {
  it('normalizes OGC URN projection codes', () => {
    expect(normalizeProjectionCode('urn:ogc:def:crs:EPSG::32644')).toBe('EPSG:32644');
    expect(normalizeProjectionCode('EPSG:32643')).toBe('EPSG:32643');
    expect(normalizeProjectionCode(undefined)).toBe('EPSG:3857');
  });

  it('detects UTM 43N vs 44N for UP longitudes', () => {
    expect(detectUpUtmZone(77.2)).toBe('EPSG:32643'); // Meerut / Saharanpur
    expect(detectUpUtmZone(80.9462)).toBe('EPSG:32644'); // Lucknow
    expect(detectUpUtmZone(82.9739)).toBe('EPSG:32644'); // Varanasi
  });

  it('round-trips WGS84 <-> EPSG:32644 (Lucknow) accurately', () => {
    const lucknow: [number, number] = [80.9462, 26.8467];
    const utm = fromWgs84(lucknow, 'EPSG:32644');
    const back = toWgs84(utm, 'EPSG:32644');

    expect(back[0]).toBeCloseTo(lucknow[0], 6);
    expect(back[1]).toBeCloseTo(lucknow[1], 6);
  });

  it('closes unclosed polygon rings and converts to WGS84', () => {
    const openRing: [number, number][] = [
      [80.9462, 26.8467],
      [80.9472, 26.8467],
      [80.9472, 26.8477],
    ];
    const utmRing = openRing.map((pt) => fromWgs84(pt, 'EPSG:32644'));
    const closedWgs = ringToWgs84(utmRing, 'EPSG:32644');

    expect(closedWgs).toHaveLength(4);
    expect(closedWgs[0][0]).toBeCloseTo(closedWgs[3][0], 8);
    expect(closedWgs[0][1]).toBeCloseTo(closedWgs[3][1], 8);
    expect(ensureClosedRing(closedWgs)).toHaveLength(4);
  });
});
