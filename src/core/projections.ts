import proj4 from 'proj4';

// Register standard CRS definitions used by UP Bhunaksha / OpenLayers
proj4.defs(
  'EPSG:32643',
  '+proj=utm +zone=43 +datum=WGS84 +units=m +no_defs +type=crs'
);
proj4.defs(
  'EPSG:32644',
  '+proj=utm +zone=44 +datum=WGS84 +units=m +no_defs +type=crs'
);

export type SupportedProjection =
  | 'EPSG:4326'
  | 'EPSG:3857'
  | 'EPSG:32643'
  | 'EPSG:32644'
  | string;

/**
 * Normalize an EPSG string (e.g., "urn:ogc:def:crs:EPSG::32644" -> "EPSG:32644").
 */
export function normalizeProjectionCode(code?: string | null): string {
  if (!code) return 'EPSG:3857';
  const match = code.match(/EPSG[:/]+(\d+)/i);
  if (match) {
    return `EPSG:${match[1]}`;
  }
  return code;
}

/**
 * Determine the appropriate UTM zone for a given longitude in Uttar Pradesh.
 * UTM Zone 43N covers 72°E–78°E; UTM Zone 44N covers 78°E–84°E (and 84°E–90°E is 45N,
 * though Eastern UP districts up to Ballia ~84.6°E are commonly projected in 44N).
 */
export function detectUpUtmZone(lng: number): 'EPSG:32643' | 'EPSG:32644' {
  return lng < 78 ? 'EPSG:32643' : 'EPSG:32644';
}

/**
 * Convert a coordinate [x, y] from sourceEpsg into WGS84 [lng, lat].
 */
export function toWgs84(
  coord: [number, number],
  sourceEpsg: SupportedProjection
): [number, number] {
  const normalized = normalizeProjectionCode(sourceEpsg);
  if (normalized === 'EPSG:4326') {
    return [coord[0], coord[1]];
  }
  const [lng, lat] = proj4(normalized, 'EPSG:4326', coord);
  return [lng, lat];
}

/**
 * Convert a WGS84 [lng, lat] coordinate into targetEpsg [x, y].
 */
export function fromWgs84(
  coord: [number, number],
  targetEpsg: SupportedProjection
): [number, number] {
  const normalized = normalizeProjectionCode(targetEpsg);
  if (normalized === 'EPSG:4326') {
    return [coord[0], coord[1]];
  }
  const [x, y] = proj4('EPSG:4326', normalized, coord);
  return [x, y];
}

/**
 * Ensure a polygon ring is closed (first coordinate === last coordinate).
 */
export function ensureClosedRing(ring: [number, number][]): [number, number][] {
  if (ring.length === 0) return [];
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first[0] === last[0] && first[1] === last[1]) {
    return ring;
  }
  return [...ring, [first[0], first[1]]];
}

/**
 * Convert an entire polygon ring from sourceEpsg to closed WGS84 [lng, lat] coordinates.
 */
export function ringToWgs84(
  ring: [number, number][],
  sourceEpsg: SupportedProjection
): [number, number][] {
  const normalized = normalizeProjectionCode(sourceEpsg);
  const converted = ring.map((pt) => toWgs84(pt, normalized));
  return ensureClosedRing(converted);
}
