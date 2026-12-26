import React from 'react';
import type { GuniyaScale } from '../core/guniyaEngine';
import type { DisplayUnit } from '../content/magneticCanvas';

interface UnitToggleProps {
  scale: GuniyaScale;
  displayUnit: DisplayUnit;
  puccaBighaSqM: number;
  kachchaBighaSqM: number;
  onScaleChange: (scale: GuniyaScale) => void;
  onDisplayUnitChange: (unit: DisplayUnit) => void;
  onBighaConfigChange: (puccaSqM: number, kachchaSqM: number) => void;
}

const DISPLAY_UNITS: Array<{ value: DisplayUnit; label: string }> = [
  { value: 'meters', label: 'Meter (m)' },
  { value: 'feet', label: 'Foot (ft)' },
  { value: 'yards', label: 'Yard / Gaj' },
  { value: 'kadi', label: 'Kadi' },
  { value: 'gattha', label: 'Gattha' },
  { value: 'haath', label: 'Haath' },
  { value: 'inches', label: 'Inch' },
];

export const UnitToggle: React.FC<UnitToggleProps> = ({
  scale,
  displayUnit,
  puccaBighaSqM,
  kachchaBighaSqM,
  onScaleChange,
  onDisplayUnitChange,
  onBighaConfigChange,
}) => {
  const scaleHint =
    scale === 'METRIC_1_4000'
      ? '1 Jarib = 20m (100 Kadi)'
      : scale === 'GUNTER_1_3960'
      ? '1 Jarib = 66ft (100 Kadi)'
      : '1 Jareeb = 55yd / 20 Gattha';

  return (
    <div className="space-y-2 rounded-lg border border-slate-700 bg-slate-800/70 p-2.5">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
          Guniya / Jareeb Scale
        </span>
        <span className="text-[10px] text-sky-400">{scaleHint}</span>
      </div>

      <div className="grid grid-cols-3 gap-1">
        <button
          type="button"
          onClick={() => onScaleChange('METRIC_1_4000')}
          className={`rounded px-1.5 py-1.5 text-[11px] font-medium transition ${
            scale === 'METRIC_1_4000'
              ? 'bg-sky-500 text-white shadow'
              : 'bg-slate-900 text-slate-300 hover:bg-slate-700'
          }`}
        >
          Metric 1:4000
        </button>
        <button
          type="button"
          onClick={() => onScaleChange('GUNTER_1_3960')}
          className={`rounded px-1.5 py-1.5 text-[11px] font-medium transition ${
            scale === 'GUNTER_1_3960'
              ? 'bg-sky-500 text-white shadow'
              : 'bg-slate-900 text-slate-300 hover:bg-slate-700'
          }`}
        >
          Gunter 1:3960
        </button>
        <button
          type="button"
          onClick={() => onScaleChange('SHAHJAHANI_55GAJ')}
          className={`rounded px-1.5 py-1.5 text-[11px] font-medium transition ${
            scale === 'SHAHJAHANI_55GAJ'
              ? 'bg-sky-500 text-white shadow'
              : 'bg-slate-900 text-slate-300 hover:bg-slate-700'
          }`}
        >
          55 Gaj (UP)
        </button>
      </div>

      <div className="flex items-center justify-between gap-2 pt-1">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Map Line Unit
        </span>
        <select
          value={displayUnit}
          onChange={(e) => onDisplayUnitChange(e.target.value as DisplayUnit)}
          className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs font-medium text-sky-300 focus:border-sky-500 focus:outline-none"
        >
          {DISPLAY_UNITS.map((u) => (
            <option key={u.value} value={u.value}>
              {u.label}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-2 gap-2 pt-0.5">
        <label className="block">
          <span className="block text-[10px] text-slate-400">
            Pucca Bigha (m²)
          </span>
          <input
            type="number"
            step="0.001"
            value={puccaBighaSqM}
            onChange={(e) => {
              const val = Number(e.target.value);
              if (Number.isFinite(val) && val > 0) {
                onBighaConfigChange(val, kachchaBighaSqM);
              }
            }}
            className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
          />
        </label>
        <label className="block">
          <span className="block text-[10px] text-slate-400">
            Kachcha Bigha (m²)
          </span>
          <input
            type="number"
            step="0.001"
            value={kachchaBighaSqM}
            onChange={(e) => {
              const val = Number(e.target.value);
              if (Number.isFinite(val) && val > 0) {
                onBighaConfigChange(puccaBighaSqM, val);
              }
            }}
            className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
          />
        </label>
      </div>
    </div>
  );
};
