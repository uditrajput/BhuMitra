import Big from 'big.js';
import * as turf from '@turf/turf';

export type GuniyaScale =
  | 'METRIC_1_4000'
  | 'GUNTER_1_3960'
  | 'SHAHJAHANI_55GAJ';

export type LengthUnit =
  | 'meters'
  | 'feet'
  | 'yards'
  | 'inches'
  | 'haath'
  | 'gattha'
  | 'kadi'
  | 'jarib'
  | 'shahjahaniJareeb';

export type DisplayUnit =
  | 'meters'
  | 'feet'
  | 'yards'
  | 'kadi'
  | 'gattha'
  | 'haath'
  | 'inches';

/**
 * Format a LengthMeasurement into a concise human-readable label for map/PDF overlays.
 */
export function formatLengthByUnit(
  len: LengthMeasurement,
  unit: DisplayUnit
): string {
  switch (unit) {
    case 'meters':
      return `${len.meters.toFixed(2)} m`;
    case 'feet':
      return `${len.feet.toFixed(2)} ft`;
    case 'yards':
      return `${len.yards.toFixed(2)} yd`;
    case 'kadi':
      return `${len.kadi.toFixed(1)} Kadi`;
    case 'gattha':
      return `${len.gattha.toFixed(2)} Gattha`;
    case 'haath':
      return `${len.haath.toFixed(2)} Haath`;
    case 'inches':
      return `${len.inches.toFixed(1)} in`;
  }
}

export interface GuniyaConfig {
  scale: GuniyaScale;
  /** Default UP Pucca Bigha = 2529.285264 sq. meters (3025 sq. yards = 1 Shahjahani Jareeb²) */
  puccaBighaSqMeters?: number;
  /** Optional district-specific Kachcha Bigha in sq. meters (e.g., 843.095) */
  kachchaBighaSqMeters?: number;
}

export interface LengthMeasurement {
  meters: number;
  feet: number;
  yards: number;
  inches: number;
  haath: number; // 1 Haath = 18 inches = 0.4572 m
  gattha: number; // 1 Gattha = 99 inches = 2.75 yd = 5.5 Haath = 2.5146 m
  lattha: number; // Alias of gattha for backward compatibility
  kadi: number;
  jarib: number; // Active scale's Jarib (20m Metric, 20.1168m Gunter, or 50.292m Shahjahani)
  shahjahaniJareeb: number; // 1 Shahjahani Jareeb = 20 Gattha = 55 yd = 110 Haath = 1980 in = 50.292 m
}

export interface BighaBreakdown {
  bigha: number;
  biswa: number;
  biswansi: number;
}

export interface AreaMeasurement {
  sqMeters: number;
  sqFeet: number;
  sqYards: number;
  hectares: number;
  acres: number;
  puccaBigha: number;
  biswa: number;
  biswansi: number;
  kachchaBigha?: number;
  /** Exact integer/remainder breakdown: e.g. 1 Bigha 4 Biswa 10.50 Biswansi */
  bighaBreakdown: BighaBreakdown;
}

export interface MethodComparison {
  geodesicSqMeters: number;
  heronDiagonalSqMeters?: number;
  averageSideSqMeters?: number;
  averageSideOverestimatePct?: number;
}

export interface PolygonReport {
  area: AreaMeasurement;
  perimeter: LengthMeasurement;
  edgeLengths: LengthMeasurement[];
  methodComparison: MethodComparison;
  matchedToKhatauni?: boolean;
  khatauniScaleFactor?: number;
}

const CONSTANTS = {
  FEET_PER_METER: new Big('3.280839895013123'),
  YARDS_PER_METER: new Big('1.0936132983377078'),
  INCHES_PER_METER: new Big('39.37007874015748'),
  METERS_PER_HAATH: new Big('0.4572'), // 18 inches
  METERS_PER_GATTHA: new Big('2.5146'), // 99 inches = 2.75 yards = 5.5 Haath
  METERS_PER_SHAHJAHANI_JAREEB: new Big('50.292'), // 20 Gattha = 55 yards = 110 Haath = 1980 inches
  SQ_FEET_PER_SQ_METER: new Big('10.763910416709722'),
  SQ_YARDS_PER_SQ_METER: new Big('1.1959900463010802'),
  SQ_METERS_PER_HECTARE: new Big('10000'),
  SQ_METERS_PER_ACRE: new Big('4046.8564224'),
  DEFAULT_PUCCA_BIGHA_SQM: new Big('2529.285264'),
  METERS_PER_KADI: {
    METRIC_1_4000: new Big('0.20'),       // 1 Jarib = 20m = 100 Kadi
    GUNTER_1_3960: new Big('0.201168'),   // 1 Jarib = 66ft = 20.1168m = 100 Kadi
    SHAHJAHANI_55GAJ: new Big('0.50292'), // 1 Jareeb = 50.292m = 100 Kadi (1 Kadi = 19.8 in)
  },
  KADI_PER_JARIB: new Big('100'),
};

export class GuniyaEngine {
  private scale: GuniyaScale;
  private puccaBighaSqM: Big;
  private kachchaBighaSqM?: Big;

  constructor(config: GuniyaConfig = { scale: 'METRIC_1_4000' }) {
    this.scale = config.scale;
    if (
      config.puccaBighaSqMeters !== undefined &&
      (!Number.isFinite(config.puccaBighaSqMeters) || config.puccaBighaSqMeters <= 0)
    ) {
      throw new Error('Pucca Bigha area in sq. meters must be a positive finite number.');
    }
    if (
      config.kachchaBighaSqMeters !== undefined &&
      (!Number.isFinite(config.kachchaBighaSqMeters) || config.kachchaBighaSqMeters <= 0)
    ) {
      throw new Error('Kachcha Bigha area in sq. meters must be a positive finite number.');
    }
    this.puccaBighaSqM = config.puccaBighaSqMeters
      ? new Big(config.puccaBighaSqMeters)
      : CONSTANTS.DEFAULT_PUCCA_BIGHA_SQM;
    this.kachchaBighaSqM = config.kachchaBighaSqMeters
      ? new Big(config.kachchaBighaSqMeters)
      : undefined;
  }

  /**
   * Convert a ground distance in meters into all standard & UP Guniya/Chakbandi units.
   */
  public convertLengthFromMeters(metersInput: number, precision = 4): LengthMeasurement {
    if (metersInput < 0 || !Number.isFinite(metersInput)) {
      throw new Error('Distance must be a non-negative finite number.');
    }

    const meters = new Big(metersInput);
    const metersPerKadi = CONSTANTS.METERS_PER_KADI[this.scale];
    const kadi = meters.div(metersPerKadi);
    const jarib = kadi.div(CONSTANTS.KADI_PER_JARIB);
    const gatthaVal = Number(meters.div(CONSTANTS.METERS_PER_GATTHA).toFixed(precision));

    return {
      meters: Number(meters.toFixed(precision)),
      feet: Number(meters.times(CONSTANTS.FEET_PER_METER).toFixed(precision)),
      yards: Number(meters.times(CONSTANTS.YARDS_PER_METER).toFixed(precision)),
      inches: Number(meters.times(CONSTANTS.INCHES_PER_METER).toFixed(precision)),
      haath: Number(meters.div(CONSTANTS.METERS_PER_HAATH).toFixed(precision)),
      gattha: gatthaVal,
      lattha: gatthaVal,
      kadi: Number(kadi.toFixed(precision)),
      jarib: Number(jarib.toFixed(precision)),
      shahjahaniJareeb: Number(
        meters.div(CONSTANTS.METERS_PER_SHAHJAHANI_JAREEB).toFixed(precision)
      ),
    };
  }

  /**
   * Convert a value from any supported length unit into all units.
   */
  public convertLength(
    value: number,
    unit: LengthUnit,
    precision = 4
  ): LengthMeasurement {
    if (value < 0 || !Number.isFinite(value)) {
      throw new Error('Length value must be a non-negative finite number.');
    }
    const v = new Big(value);
    let meters: Big;
    switch (unit) {
      case 'meters':
        meters = v;
        break;
      case 'feet':
        meters = v.div(CONSTANTS.FEET_PER_METER);
        break;
      case 'yards':
        meters = v.div(CONSTANTS.YARDS_PER_METER);
        break;
      case 'inches':
        meters = v.div(CONSTANTS.INCHES_PER_METER);
        break;
      case 'haath':
        meters = v.times(CONSTANTS.METERS_PER_HAATH);
        break;
      case 'gattha':
        meters = v.times(CONSTANTS.METERS_PER_GATTHA);
        break;
      case 'kadi':
        meters = v.times(CONSTANTS.METERS_PER_KADI[this.scale]);
        break;
      case 'jarib':
        meters = v
          .times(CONSTANTS.KADI_PER_JARIB)
          .times(CONSTANTS.METERS_PER_KADI[this.scale]);
        break;
      case 'shahjahaniJareeb':
        meters = v.times(CONSTANTS.METERS_PER_SHAHJAHANI_JAREEB);
        break;
    }
    return this.convertLengthFromMeters(Number(meters.toString()), precision);
  }

  /**
   * Convert a physical Guniya reading (in Kadi) to ground measurements.
   */
  public convertLengthFromKadi(kadiInput: number, precision = 4): LengthMeasurement {
    return this.convertLength(kadiInput, 'kadi', precision);
  }

  /**
   * Convert an area in square meters into Hectares, Bigha, Biswa, Biswansi, etc.
   */
  public convertAreaFromSqMeters(sqMetersInput: number, precision = 4): AreaMeasurement {
    if (sqMetersInput < 0 || !Number.isFinite(sqMetersInput)) {
      throw new Error('Area must be a non-negative finite number.');
    }

    const sqM = new Big(sqMetersInput);
    const puccaBigha = sqM.div(this.puccaBighaSqM);
    const biswa = puccaBigha.times(20);
    const biswansi = biswa.times(20);

    // Exact Bigha-Biswa-Biswansi breakdown (1 Bigha = 20 Biswa = 400 Biswansi)
    // Add tiny epsilon (1e-9) before floor to avoid 0.9999999999 -> 0 truncation
    const totalBiswansi = Number(biswansi.toFixed(6));
    const totalWholeBiswa = Math.floor((totalBiswansi + 1e-9) / 20);
    const wholeBigha = Math.floor((totalWholeBiswa + 1e-9) / 20);
    const remBiswa = totalWholeBiswa - wholeBigha * 20;
    const remBiswansi = Number(
      Math.max(0, totalBiswansi - (wholeBigha * 400 + remBiswa * 20)).toFixed(2)
    );

    const result: AreaMeasurement = {
      sqMeters: Number(sqM.toFixed(precision)),
      sqFeet: Number(sqM.times(CONSTANTS.SQ_FEET_PER_SQ_METER).toFixed(precision)),
      sqYards: Number(sqM.times(CONSTANTS.SQ_YARDS_PER_SQ_METER).toFixed(precision)),
      hectares: Number(sqM.div(CONSTANTS.SQ_METERS_PER_HECTARE).toFixed(precision)),
      acres: Number(sqM.div(CONSTANTS.SQ_METERS_PER_ACRE).toFixed(precision)),
      puccaBigha: Number(puccaBigha.toFixed(precision)),
      biswa: Number(biswa.toFixed(precision)),
      biswansi: Number(biswansi.toFixed(precision)),
      bighaBreakdown: {
        bigha: wholeBigha,
        biswa: remBiswa,
        biswansi: remBiswansi,
      },
    };

    if (this.kachchaBighaSqM) {
      result.kachchaBigha = Number(sqM.div(this.kachchaBighaSqM).toFixed(precision));
    }

    return result;
  }

  /**
   * Calculate exact distance between two WGS84 [lng, lat] points (e.g., road width).
   */
  public measurePointToPoint(
    pointA: [number, number],
    pointB: [number, number]
  ): LengthMeasurement {
    if (
      !Number.isFinite(pointA[0]) ||
      !Number.isFinite(pointA[1]) ||
      !Number.isFinite(pointB[0]) ||
      !Number.isFinite(pointB[1])
    ) {
      throw new Error('Coordinates must be finite WGS84 [lng, lat] numbers.');
    }
    const distanceMeters = turf.distance(pointA, pointB, { units: 'meters' });
    return this.convertLengthFromMeters(distanceMeters);
  }

  /**
   * Calculate total area, perimeter, and individual side lengths for a WGS84 polygon ring.
   * Ring coordinates must be [[lng, lat], ...] with at least 3 distinct vertices (auto-closed if needed).
   */
  public measurePolygon(ringCoords: [number, number][]): PolygonReport {
    if (ringCoords.length < 3) {
      throw new Error('A valid polygon requires at least 3 coordinate points.');
    }
    for (const pt of ringCoords) {
      if (!Number.isFinite(pt[0]) || !Number.isFinite(pt[1])) {
        throw new Error('All polygon coordinates must be finite numbers.');
      }
    }

    // Deduplicate consecutive identical points and ensure closed ring
    const deduped: [number, number][] = [];
    for (const pt of ringCoords) {
      const prev = deduped[deduped.length - 1];
      if (!prev || prev[0] !== pt[0] || prev[1] !== pt[1]) {
        deduped.push([pt[0], pt[1]]);
      }
    }
    if (
      deduped.length > 1 &&
      deduped[0][0] === deduped[deduped.length - 1][0] &&
      deduped[0][1] === deduped[deduped.length - 1][1]
    ) {
      deduped.pop();
    }
    if (deduped.length < 3) {
      throw new Error('A valid closed polygon requires at least 3 distinct vertices.');
    }
    const closedRing: [number, number][] = [...deduped, [deduped[0][0], deduped[0][1]]];

    const polygon = turf.polygon([closedRing]);
    const areaSqMeters = turf.area(polygon);

    const edgeLengths: LengthMeasurement[] = [];
    let totalPerimeterMeters = new Big(0);
    const edgeMeters: number[] = [];

    for (let i = 0; i < closedRing.length - 1; i++) {
      const segMeters = turf.distance(closedRing[i], closedRing[i + 1], { units: 'meters' });
      edgeMeters.push(segMeters);
      totalPerimeterMeters = totalPerimeterMeters.plus(segMeters);
      edgeLengths.push(this.convertLengthFromMeters(segMeters));
    }

    const methodComparison: MethodComparison = {
      geodesicSqMeters: Number(new Big(areaSqMeters).toFixed(4)),
    };

    // For 4-sided plots, compute Heron Diagonal & Average Side (Ausat) comparison
    if (edgeMeters.length === 4) {
      const diagMeters = turf.distance(closedRing[0], closedRing[2], {
        units: 'meters',
      });
      const heronSqM = this.computeDiagonalQuadSqMeters(
        edgeMeters[0],
        edgeMeters[1],
        edgeMeters[2],
        edgeMeters[3],
        diagMeters
      );
      if (heronSqM !== null) {
        methodComparison.heronDiagonalSqMeters = Number(
          new Big(heronSqM).toFixed(4)
        );
      }

      const avgSqM = this.computeAverageSideSqMeters(
        edgeMeters[0],
        edgeMeters[2],
        edgeMeters[1],
        edgeMeters[3]
      );
      methodComparison.averageSideSqMeters = Number(new Big(avgSqM).toFixed(4));
      if (areaSqMeters > 0) {
        const diffPct = ((avgSqM - areaSqMeters) / areaSqMeters) * 100;
        methodComparison.averageSideOverestimatePct = Number(diffPct.toFixed(2));
      }
    }

    return {
      area: this.convertAreaFromSqMeters(areaSqMeters),
      perimeter: this.convertLengthFromMeters(Number(totalPerimeterMeters.toString())),
      edgeLengths,
      methodComparison,
    };
  }

  /**
   * 1. Average Side (Ausat) Method: ((a + c) / 2) * ((b + d) / 2)
   */
  public computeAverageSideSqMeters(
    side1M: number,
    side3M: number,
    side2M: number,
    side4M: number
  ): number {
    const avgL = new Big(side1M).plus(side3M).div(2);
    const avgW = new Big(side2M).plus(side4M).div(2);
    return Number(avgL.times(avgW).toString());
  }

  /**
   * 2. Heron's Formula for a single triangle with sides a, b, c (in meters) using Big.js precision.
   */
  public computeHeronTriangleSqMeters(a: number, b: number, c: number): number | null {
    if (
      !Number.isFinite(a) ||
      !Number.isFinite(b) ||
      !Number.isFinite(c) ||
      a <= 0 ||
      b <= 0 ||
      c <= 0
    ) {
      return null;
    }
    if (a + b <= c || a + c <= b || b + c <= a) return null;
    const ba = new Big(a);
    const bb = new Big(b);
    const bc = new Big(c);
    const s = ba.plus(bb).plus(bc).div(2);
    const areaSq = s.times(s.minus(ba)).times(s.minus(bb)).times(s.minus(bc));
    return areaSq.gt(0) ? Number(areaSq.sqrt().toString()) : null;
  }

  /**
   * 3. Diagonal + Heron Method for 4-sided irregular plot (a, b, c, d + diagonal D).
   */
  public computeDiagonalQuadSqMeters(
    a: number,
    b: number,
    c: number,
    d: number,
    diagonalM: number
  ): number | null {
    const t1 = this.computeHeronTriangleSqMeters(a, b, diagonalM);
    const t2 = this.computeHeronTriangleSqMeters(c, d, diagonalM);
    if (t1 === null || t2 === null) return null;
    return t1 + t2;
  }

  /**
   * 4. Trapezoid Method: ((parallelA + parallelB) / 2) * height
   */
  public computeTrapezoidSqMeters(
    parallelA: number,
    parallelB: number,
    heightM: number
  ): number {
    return Number(
      new Big(parallelA).plus(parallelB).div(2).times(heightM).toString()
    );
  }

  /**
   * 5. Offset Survey Method (Trapezoidal Rule & Simpson's 1/3 Rule).
   */
  public computeOffsetAreaSqMeters(
    intervalM: number,
    offsetsM: number[]
  ): { trapezoidalSqM: number; simpsonSqM: number | null } {
    if (intervalM <= 0 || offsetsM.length < 2) {
      throw new Error('Interval must be > 0 and at least 2 offsets are required.');
    }

    let trapSum = (offsetsM[0] + offsetsM[offsetsM.length - 1]) / 2;
    for (let i = 1; i < offsetsM.length - 1; i++) {
      trapSum += offsetsM[i];
    }
    const trapezoidalSqM = intervalM * trapSum;

    // Simpson's 1/3 rule requires an odd number of offsets (even number of intervals)
    let simpsonSqM: number | null = null;
    if (offsetsM.length >= 3 && offsetsM.length % 2 === 1) {
      let sSum = offsetsM[0] + offsetsM[offsetsM.length - 1];
      for (let i = 1; i < offsetsM.length - 1; i++) {
        sSum += (i % 2 === 1 ? 4 : 2) * offsetsM[i];
      }
      simpsonSqM = (intervalM / 3) * sSum;
    }

    return { trapezoidalSqM, simpsonSqM };
  }

  /**
   * Calibrate a polygon report's edge lengths, perimeter, and area so that
   * its total area matches the official Khatauni area (in sq. meters).
   */
  public scaleReportToTargetArea(
    report: PolygonReport,
    targetSqMeters: number
  ): PolygonReport {
    const rawSqM = report.area.sqMeters;
    if (rawSqM <= 0 || targetSqMeters <= 0 || !Number.isFinite(targetSqMeters)) {
      return report;
    }

    const factor = Math.sqrt(targetSqMeters / rawSqM);
    // Guard against extreme distortion if raw area was clipped or map is not yet calibrated
    if (!Number.isFinite(factor) || factor < 0.5 || factor > 2.5) {
      return report;
    }
    const areaRatio = targetSqMeters / rawSqM;
    let totalMetersBig = new Big(0);
    const scaledEdges = report.edgeLengths.map((edge) => {
      const scaledM = new Big(edge.meters).times(factor);
      totalMetersBig = totalMetersBig.plus(scaledM);
      return this.convertLengthFromMeters(Number(scaledM.toString()));
    });

    return {
      area: this.convertAreaFromSqMeters(targetSqMeters),
      perimeter: this.convertLengthFromMeters(Number(totalMetersBig.toString())),
      edgeLengths: scaledEdges,
      methodComparison: {
        geodesicSqMeters: Number(new Big(targetSqMeters).toFixed(4)),
        heronDiagonalSqMeters:
          report.methodComparison.heronDiagonalSqMeters !== undefined
            ? Number(
                new Big(report.methodComparison.heronDiagonalSqMeters)
                  .times(areaRatio)
                  .toFixed(4)
              )
            : undefined,
        averageSideSqMeters:
          report.methodComparison.averageSideSqMeters !== undefined
            ? Number(
                new Big(report.methodComparison.averageSideSqMeters)
                  .times(areaRatio)
                  .toFixed(4)
              )
            : undefined,
        averageSideOverestimatePct:
          report.methodComparison.averageSideOverestimatePct,
      },
      matchedToKhatauni: true,
      khatauniScaleFactor: Number(factor.toFixed(4)),
    };
  }
}
