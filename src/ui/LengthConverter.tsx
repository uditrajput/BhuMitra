import React, { useMemo, useState } from 'react';
import {
  GuniyaEngine,
  type GuniyaScale,
  type LengthUnit,
} from '../core/guniyaEngine';

interface LengthConverterProps {
  scale: GuniyaScale;
}

const UNIT_OPTIONS: Array<{ value: LengthUnit; label: string }> = [
  { value: 'gattha', label: 'Gattha (गट्ठा)' },
  { value: 'shahjahaniJareeb', label: 'Jareeb 55 Gaj (जरीब)' },
  { value: 'haath', label: 'Haath (हाथ)' },
  { value: 'yards', label: 'Yard / Gaj (गज)' },
  { value: 'inches', label: 'Inch (इंच)' },
  { value: 'feet', label: 'Feet (फ़ीट)' },
  { value: 'meters', label: 'Meter (मीटर)' },
  { value: 'kadi', label: 'Kadi (कड़ी)' },
  { value: 'jarib', label: 'Jarib (Active Scale)' },
];

export const LengthConverter: React.FC<LengthConverterProps> = ({ scale }) => {
  const [inputVal, setInputVal] = useState<string>('1');
  const [unit, setUnit] = useState<LengthUnit>('gattha');

  const converted = useMemo(() => {
    const num = Number(inputVal);
    if (!Number.isFinite(num) || num < 0) return null;
    const engine = new GuniyaEngine({ scale });
    return engine.convertLength(num, unit, 4);
  }, [inputVal, unit, scale]);

  return (
    <div className="space-y-2.5 rounded-lg border border-slate-700 bg-slate-800/70 p-2.5">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
        UP Length / Width Scale Converter
      </div>

      <div className="grid grid-cols-5 gap-1.5">
        <input
          type="number"
          min="0"
          step="any"
          value={inputVal}
          onChange={(e) => setInputVal(e.target.value)}
          className="col-span-2 rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-white focus:border-sky-500 focus:outline-none"
        />
        <select
          value={unit}
          onChange={(e) => setUnit(e.target.value as LengthUnit)}
          className="col-span-3 rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-white focus:border-sky-500 focus:outline-none"
        >
          {UNIT_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      {converted && (
        <div className="grid grid-cols-2 gap-1.5 text-[11px]">
          <div className="rounded bg-slate-900/90 p-1.5">
            <span className="text-slate-400">Gattha: </span>
            <strong className="text-amber-300">{converted.gattha}</strong>
          </div>
          <div className="rounded bg-slate-900/90 p-1.5">
            <span className="text-slate-400">55-Gaj Jareeb: </span>
            <strong className="text-amber-200">{converted.shahjahaniJareeb}</strong>
          </div>
          <div className="rounded bg-slate-900/90 p-1.5">
            <span className="text-slate-400">Inches: </span>
            <strong className="text-white">{converted.inches}</strong>
          </div>
          <div className="rounded bg-slate-900/90 p-1.5">
            <span className="text-slate-400">Haath: </span>
            <strong className="text-white">{converted.haath}</strong>
          </div>
          <div className="rounded bg-slate-900/90 p-1.5">
            <span className="text-slate-400">Yards (Gaj): </span>
            <strong className="text-white">{converted.yards}</strong>
          </div>
          <div className="rounded bg-slate-900/90 p-1.5">
            <span className="text-slate-400">Meters: </span>
            <strong className="text-emerald-300">{converted.meters}</strong>
          </div>
          <div className="rounded bg-slate-900/90 p-1.5">
            <span className="text-slate-400">Feet: </span>
            <strong className="text-slate-200">{converted.feet}</strong>
          </div>
          <div className="rounded bg-slate-900/90 p-1.5">
            <span className="text-slate-400">Kadi: </span>
            <strong className="text-sky-300">{converted.kadi}</strong>
          </div>
        </div>
      )}
    </div>
  );
};
