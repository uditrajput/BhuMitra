import React, { useMemo, useState } from 'react';
import {
  GuniyaEngine,
  type AreaMeasurement,
  type GuniyaScale,
  type LengthUnit,
} from '../core/guniyaEngine';

type CalcMethod = 'average_side' | 'diagonal_heron' | 'trapezoid' | 'offset';

interface MethodCalculatorProps {
  scale: GuniyaScale;
  puccaBighaSqM: number;
  kachchaBighaSqM: number;
}

const INPUT_UNITS: Array<{ value: LengthUnit; label: string }> = [
  { value: 'meters', label: 'Meters' },
  { value: 'feet', label: 'Feet' },
  { value: 'yards', label: 'Yards (Gaj)' },
  { value: 'gattha', label: 'Gattha' },
  { value: 'kadi', label: 'Kadi' },
];

export const MethodCalculator: React.FC<MethodCalculatorProps> = ({
  scale,
  puccaBighaSqM,
  kachchaBighaSqM,
}) => {
  const [method, setMethod] = useState<CalcMethod>('average_side');
  const [unit, setUnit] = useState<LengthUnit>('meters');

  // Side inputs
  const [s1, setS1] = useState('30');
  const [s2, setS2] = useState('20');
  const [s3, setS3] = useState('32');
  const [s4, setS4] = useState('20');
  const [diag, setDiag] = useState('36');
  const [height, setHeight] = useState('20');
  const [interval, setIntervalVal] = useState('7.75');
  const [offsetsText, setOffsetsText] = useState('20, 20, 20, 20, 20');

  const computed = useMemo<{
    area?: AreaMeasurement;
    simpsonArea?: AreaMeasurement | null;
    error?: string;
  }>(() => {
    const engine = new GuniyaEngine({
      scale,
      puccaBighaSqMeters: puccaBighaSqM,
      kachchaBighaSqMeters: kachchaBighaSqM,
    });

    const toM = (valStr: string): number => {
      const n = Number(valStr);
      if (!Number.isFinite(n) || n <= 0) return NaN;
      return engine.convertLength(n, unit, 8).meters;
    };

    try {
      if (method === 'average_side') {
        const a = toM(s1);
        const b = toM(s2);
        const c = toM(s3);
        const d = toM(s4);
        if ([a, b, c, d].some(Number.isNaN)) {
          return { error: 'Enter positive lengths for all 4 sides.' };
        }
        const sqM = engine.computeAverageSideSqMeters(a, c, b, d);
        return { area: engine.convertAreaFromSqMeters(sqM) };
      }

      if (method === 'diagonal_heron') {
        const a = toM(s1);
        const b = toM(s2);
        const c = toM(s3);
        const d = toM(s4);
        const D = toM(diag);
        if ([a, b, c, d, D].some(Number.isNaN)) {
          return { error: 'Enter positive values for 4 sides and diagonal.' };
        }
        const sqM = engine.computeDiagonalQuadSqMeters(a, b, c, d, D);
        if (sqM === null) {
          return { error: 'Invalid triangle: diagonal cannot exceed sum of adjacent sides.' };
        }
        return { area: engine.convertAreaFromSqMeters(sqM) };
      }

      if (method === 'trapezoid') {
        const a = toM(s1);
        const b = toM(s3);
        const h = toM(height);
        if ([a, b, h].some(Number.isNaN)) {
          return { error: 'Enter positive parallel sides and height.' };
        }
        const sqM = engine.computeTrapezoidSqMeters(a, b, h);
        return { area: engine.convertAreaFromSqMeters(sqM) };
      }

      if (method === 'offset') {
        const d = toM(interval);
        const rawOffsets = offsetsText
          .split(',')
          .map((x) => Number(x.trim()))
          .filter((n) => Number.isFinite(n) && n >= 0)
          .map((n) => engine.convertLength(n, unit, 8).meters);
        if (Number.isNaN(d) || rawOffsets.length < 2) {
          return { error: 'Enter positive interval and at least 2 comma-separated offsets.' };
        }
        const { trapezoidalSqM, simpsonSqM } = engine.computeOffsetAreaSqMeters(
          d,
          rawOffsets
        );
        return {
          area: engine.convertAreaFromSqMeters(trapezoidalSqM),
          simpsonArea:
            simpsonSqM !== null ? engine.convertAreaFromSqMeters(simpsonSqM) : null,
        };
      }
    } catch (err) {
      return { error: err instanceof Error ? err.message : 'Calculation error' };
    }

    return {};
  }, [method, unit, s1, s2, s3, s4, diag, height, interval, offsetsText, scale, puccaBighaSqM, kachchaBighaSqM]);

  return (
    <div className="space-y-2.5 rounded-lg border border-slate-700 bg-slate-800/70 p-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
          Survey Method
        </span>
        <select
          value={unit}
          onChange={(e) => setUnit(e.target.value as LengthUnit)}
          className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[11px] text-sky-300 focus:outline-none"
        >
          {INPUT_UNITS.map((u) => (
            <option key={u.value} value={u.value}>
              {u.label}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-2 gap-1">
        <button
          type="button"
          onClick={() => setMethod('average_side')}
          className={`rounded px-1.5 py-1 text-[10px] font-semibold ${
            method === 'average_side'
              ? 'bg-sky-500 text-white'
              : 'bg-slate-900 text-slate-300 hover:bg-slate-700'
          }`}
        >
          Average Side (Ausat)
        </button>
        <button
          type="button"
          onClick={() => setMethod('diagonal_heron')}
          className={`rounded px-1.5 py-1 text-[10px] font-semibold ${
            method === 'diagonal_heron'
              ? 'bg-sky-500 text-white'
              : 'bg-slate-900 text-slate-300 hover:bg-slate-700'
          }`}
        >
          Diagonal + Heron
        </button>
        <button
          type="button"
          onClick={() => setMethod('trapezoid')}
          className={`rounded px-1.5 py-1 text-[10px] font-semibold ${
            method === 'trapezoid'
              ? 'bg-sky-500 text-white'
              : 'bg-slate-900 text-slate-300 hover:bg-slate-700'
          }`}
        >
          Trapezoid (Parallel)
        </button>
        <button
          type="button"
          onClick={() => setMethod('offset')}
          className={`rounded px-1.5 py-1 text-[10px] font-semibold ${
            method === 'offset'
              ? 'bg-sky-500 text-white'
              : 'bg-slate-900 text-slate-300 hover:bg-slate-700'
          }`}
        >
          Offset / Simpson
        </button>
      </div>

      {(method === 'average_side' || method === 'diagonal_heron') && (
        <div className="grid grid-cols-2 gap-1.5 text-[11px]">
          <label className="block">
            <span className="text-[10px] text-slate-400">Side 1 (North)</span>
            <input
              type="number"
              step="any"
              value={s1}
              onChange={(e) => setS1(e.target.value)}
              className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white"
            />
          </label>
          <label className="block">
            <span className="text-[10px] text-slate-400">Side 2 (East)</span>
            <input
              type="number"
              step="any"
              value={s2}
              onChange={(e) => setS2(e.target.value)}
              className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white"
            />
          </label>
          <label className="block">
            <span className="text-[10px] text-slate-400">Side 3 (South)</span>
            <input
              type="number"
              step="any"
              value={s3}
              onChange={(e) => setS3(e.target.value)}
              className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white"
            />
          </label>
          <label className="block">
            <span className="text-[10px] text-slate-400">Side 4 (West)</span>
            <input
              type="number"
              step="any"
              value={s4}
              onChange={(e) => setS4(e.target.value)}
              className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white"
            />
          </label>
          {method === 'diagonal_heron' && (
            <label className="col-span-2 block">
              <span className="text-[10px] text-amber-300">
                Diagonal (Corner 1 → Corner 3)
              </span>
              <input
                type="number"
                step="any"
                value={diag}
                onChange={(e) => setDiag(e.target.value)}
                className="mt-0.5 w-full rounded border border-amber-500/50 bg-slate-900 px-2 py-1 text-white"
              />
            </label>
          )}
        </div>
      )}

      {method === 'trapezoid' && (
        <div className="grid grid-cols-3 gap-1.5 text-[11px]">
          <label className="block">
            <span className="text-[10px] text-slate-400">Parallel A</span>
            <input
              type="number"
              step="any"
              value={s1}
              onChange={(e) => setS1(e.target.value)}
              className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white"
            />
          </label>
          <label className="block">
            <span className="text-[10px] text-slate-400">Parallel B</span>
            <input
              type="number"
              step="any"
              value={s3}
              onChange={(e) => setS3(e.target.value)}
              className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white"
            />
          </label>
          <label className="block">
            <span className="text-[10px] text-slate-400">Height (h)</span>
            <input
              type="number"
              step="any"
              value={height}
              onChange={(e) => setHeight(e.target.value)}
              className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white"
            />
          </label>
        </div>
      )}

      {method === 'offset' && (
        <div className="space-y-1.5 text-[11px]">
          <label className="block">
            <span className="text-[10px] text-slate-400">
              Chain Interval (d)
            </span>
            <input
              type="number"
              step="any"
              value={interval}
              onChange={(e) => setIntervalVal(e.target.value)}
              className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white"
            />
          </label>
          <label className="block">
            <span className="text-[10px] text-slate-400">
              Offsets (comma-separated, odd count enables Simpson)
            </span>
            <input
              type="text"
              value={offsetsText}
              onChange={(e) => setOffsetsText(e.target.value)}
              className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white"
            />
          </label>
        </div>
      )}

      {computed.error && (
        <div className="rounded bg-rose-950/60 p-2 text-[11px] text-rose-200">
          {computed.error}
        </div>
      )}

      {computed.area && (
        <div className="grid grid-cols-2 gap-1.5 pt-1 text-[11px]">
          <div className="rounded bg-slate-900/90 p-1.5">
            <span className="text-slate-400">Pucca Bigha: </span>
            <strong className="text-emerald-300">
              {computed.area.puccaBigha.toFixed(4)}
            </strong>
          </div>
          <div className="rounded bg-slate-900/90 p-1.5">
            <span className="text-slate-400">Biswa: </span>
            <strong className="text-white">
              {computed.area.biswa.toFixed(2)}
            </strong>
          </div>
          <div className="rounded bg-slate-900/90 p-1.5">
            <span className="text-slate-400">Hectares: </span>
            <strong className="text-white">
              {computed.area.hectares.toFixed(4)}
            </strong>
          </div>
          <div className="rounded bg-slate-900/90 p-1.5">
            <span className="text-slate-400">Sq. Meters: </span>
            <strong className="text-sky-300">
              {computed.area.sqMeters.toFixed(2)}
            </strong>
          </div>
          <div className="col-span-2 rounded bg-slate-900/90 p-1.5">
            <span className="text-slate-400">Sq. Feet / Yards: </span>
            <strong className="text-slate-200">
              {computed.area.sqFeet.toFixed(1)} ft² ({computed.area.sqYards.toFixed(1)} yd²)
            </strong>
          </div>
          {computed.simpsonArea && (
            <div className="col-span-2 rounded border border-amber-500/40 bg-amber-950/30 p-1.5 text-[10px] text-amber-200">
              Simpson&apos;s 1/3 Rule: <strong>{computed.simpsonArea.sqMeters.toFixed(2)} m²</strong> ({computed.simpsonArea.puccaBigha.toFixed(4)} Bigha)
            </div>
          )}
        </div>
      )}
    </div>
  );
};
