import React from 'react';
import type {
  AreaMeasurement,
  LengthMeasurement,
  PolygonReport,
} from '../core/guniyaEngine';
import type { SelectedPlotInfo } from '../content/bridgeTypes';
import type { PolylineReport } from '../content/magneticCanvas';

interface MeasurementTableProps {
  polygonReport?: PolygonReport;
  widthMeasurement?: LengthMeasurement;
  polylineReport?: PolylineReport;
  selectedPlotInfo?: SelectedPlotInfo;
  selectedPlotArea?: AreaMeasurement;
}

export const MeasurementTable: React.FC<MeasurementTableProps> = ({
  polygonReport,
  widthMeasurement,
  polylineReport,
  selectedPlotInfo,
  selectedPlotArea,
}) => {
  return (
    <div className="space-y-2.5">
      {selectedPlotInfo?.areaHectares !== undefined && selectedPlotArea && (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/25 p-2.5">
          <div className="mb-1 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
              Plot {selectedPlotInfo.plotNo ?? '-'} (Khatauni)
            </span>
            <span className="text-[10px] text-emerald-400">
              {selectedPlotInfo.areaHectares.toFixed(6)} ha
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1 text-[11px]">
            <div className="rounded bg-slate-900/80 p-1.5">
              <div className="text-[9px] text-slate-400">Pucca Bigha</div>
              <div className="font-semibold text-white">
                {selectedPlotArea.puccaBigha.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-slate-900/80 p-1.5">
              <div className="text-[9px] text-slate-400">Breakdown</div>
              <div className="font-semibold text-emerald-200">
                {selectedPlotArea.bighaBreakdown.bigha}B {selectedPlotArea.bighaBreakdown.biswa}Bi{' '}
                {selectedPlotArea.bighaBreakdown.biswansi.toFixed(1)}Bw
              </div>
            </div>
            <div className="rounded bg-slate-900/80 p-1.5">
              <div className="text-[9px] text-slate-400">Sq. Ft</div>
              <div className="font-semibold text-slate-200">
                {selectedPlotArea.sqFeet.toFixed(0)} ft²
              </div>
            </div>
          </div>
        </div>
      )}

      {!polygonReport && !widthMeasurement && !polylineReport && (
        <div className="rounded-lg border border-dashed border-slate-700 bg-slate-800/40 p-3 text-center text-xs text-slate-400">
          Select a measurement tool and click on the map boundaries to compute
          live Guniya, Gattha, Haath &amp; Jareeb readings.
        </div>
      )}

      {polylineReport && (
        <div className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-950/25 p-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
              Multi-Point Total ({polylineReport.segments.length} segs)
            </span>
            <span className="text-xs font-bold text-white">
              {polylineReport.total.meters.toFixed(2)} m
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1.5 text-xs">
            <div className="rounded bg-slate-900/80 p-1.5">
              <div className="text-[10px] text-slate-400">Feet</div>
              <div className="font-semibold text-white">
                {polylineReport.total.feet.toFixed(2)} ft
              </div>
            </div>
            <div className="rounded bg-slate-900/80 p-1.5">
              <div className="text-[10px] text-slate-400">Kadi</div>
              <div className="font-semibold text-sky-300">
                {polylineReport.total.kadi.toFixed(1)}
              </div>
            </div>
            <div className="rounded bg-slate-900/80 p-1.5">
              <div className="text-[10px] text-slate-400">Gattha</div>
              <div className="font-semibold text-amber-200">
                {polylineReport.total.gattha.toFixed(2)}
              </div>
            </div>
          </div>
          <div className="max-h-32 overflow-y-auto">
            <table className="w-full text-left text-[11px]">
              <thead className="border-b border-slate-700 text-slate-400">
                <tr>
                  <th className="py-1">Seg</th>
                  <th className="py-1">Meters</th>
                  <th className="py-1">Feet</th>
                  <th className="py-1">Kadi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 text-slate-200">
                {polylineReport.segments.map((seg, idx) => (
                  <tr key={idx}>
                    <td className="py-1 text-slate-400">#{idx + 1}</td>
                    <td className="py-1 font-medium text-white">
                      {seg.meters.toFixed(2)}
                    </td>
                    <td className="py-1">{seg.feet.toFixed(2)}</td>
                    <td className="py-1 text-sky-300">{seg.kadi.toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {widthMeasurement && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-950/30 p-2.5">
          <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
            Point-to-Point Width / Span
          </div>
          <div className="grid grid-cols-3 gap-1.5 text-xs">
            <div className="rounded bg-slate-900/80 p-1.5">
              <div className="text-[10px] text-slate-400">Gattha</div>
              <div className="font-semibold text-amber-200">
                {widthMeasurement.gattha.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-slate-900/80 p-1.5">
              <div className="text-[10px] text-slate-400">Meters</div>
              <div className="font-semibold text-white">
                {widthMeasurement.meters.toFixed(2)} m
              </div>
            </div>
            <div className="rounded bg-slate-900/80 p-1.5">
              <div className="text-[10px] text-slate-400">Feet</div>
              <div className="font-semibold text-white">
                {widthMeasurement.feet.toFixed(2)} ft
              </div>
            </div>
            <div className="rounded bg-slate-900/80 p-1.5">
              <div className="text-[10px] text-slate-400">Haath</div>
              <div className="font-semibold text-slate-200">
                {widthMeasurement.haath.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-slate-900/80 p-1.5">
              <div className="text-[10px] text-slate-400">Yards (Gaj)</div>
              <div className="font-semibold text-slate-200">
                {widthMeasurement.yards.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-slate-900/80 p-1.5">
              <div className="text-[10px] text-slate-400">Inches</div>
              <div className="font-semibold text-slate-200">
                {widthMeasurement.inches.toFixed(1)} in
              </div>
            </div>
            <div className="rounded bg-slate-900/80 p-1.5">
              <div className="text-[10px] text-slate-400">Kadi</div>
              <div className="font-semibold text-sky-300">
                {widthMeasurement.kadi.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-slate-900/80 p-1.5">
              <div className="text-[10px] text-slate-400">Jarib</div>
              <div className="font-semibold text-slate-200">
                {widthMeasurement.jarib.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-slate-900/80 p-1.5">
              <div className="text-[10px] text-slate-400">55-Gaj Jareeb</div>
              <div className="font-semibold text-slate-200">
                {widthMeasurement.shahjahaniJareeb.toFixed(3)}
              </div>
            </div>
          </div>
        </div>
      )}

      {polygonReport && (
        <>
          <div className="rounded-lg border border-sky-500/40 bg-slate-800/80 p-2.5">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-sky-300">
                Plot Area
              </span>
              {polygonReport.matchedToKhatauni && (
                <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-300">
                  Khatauni Matched (×{polygonReport.khatauniScaleFactor})
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-xs">
              <div className="rounded bg-slate-900/80 p-1.5">
                <div className="text-[10px] text-slate-400">Hectares</div>
                <div className="font-semibold text-white">
                  {polygonReport.area.hectares.toFixed(4)} ha
                </div>
              </div>
              <div className="rounded bg-slate-900/80 p-1.5">
                <div className="text-[10px] text-slate-400">Pucca Bigha</div>
                <div className="font-semibold text-emerald-300">
                  {polygonReport.area.puccaBigha.toFixed(4)}
                </div>
                <div className="text-[9.5px] text-emerald-200/80">
                  {polygonReport.area.bighaBreakdown.bigha}B{' '}
                  {polygonReport.area.bighaBreakdown.biswa}Bi{' '}
                  {polygonReport.area.bighaBreakdown.biswansi.toFixed(1)}Bw
                </div>
              </div>
              <div className="rounded bg-slate-900/80 p-1.5">
                <div className="text-[10px] text-slate-400">Biswa / Biswansi</div>
                <div className="font-semibold text-slate-100">
                  {polygonReport.area.biswa.toFixed(2)} /{' '}
                  {polygonReport.area.biswansi.toFixed(1)}
                </div>
              </div>
              <div className="rounded bg-slate-900/80 p-1.5">
                <div className="text-[10px] text-slate-400">Sq. Meters</div>
                <div className="font-semibold text-slate-100">
                  {polygonReport.area.sqMeters.toFixed(2)} m²
                </div>
              </div>
              <div className="rounded bg-slate-900/80 p-1.5">
                <div className="text-[10px] text-slate-400">Sq. Feet</div>
                <div className="font-semibold text-slate-200">
                  {polygonReport.area.sqFeet.toFixed(1)} ft²
                </div>
              </div>
              <div className="rounded bg-slate-900/80 p-1.5">
                <div className="text-[10px] text-slate-400">Acres</div>
                <div className="font-semibold text-slate-200">
                  {polygonReport.area.acres.toFixed(4)} ac
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-700 bg-slate-800/70 p-2.5">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                Boundary Sides ({polygonReport.edgeLengths.length})
              </span>
              <span className="text-[10px] text-slate-400">
                Perim: {polygonReport.perimeter.gattha.toFixed(1)} Gattha
              </span>
            </div>
            <div className="max-h-36 overflow-y-auto">
              <table className="w-full text-left text-[11px]">
                <thead className="border-b border-slate-700 text-slate-400">
                  <tr>
                    <th className="py-1">Side</th>
                    <th className="py-1">Gattha</th>
                    <th className="py-1">Kadi</th>
                    <th className="py-1">Meters</th>
                    <th className="py-1">Feet</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800 text-slate-200">
                  {polygonReport.edgeLengths.map((edge, idx) => (
                    <tr key={idx}>
                      <td className="py-1 text-slate-400">#{idx + 1}</td>
                      <td className="py-1 font-medium text-amber-300">
                        {edge.gattha.toFixed(2)}
                      </td>
                      <td className="py-1 font-medium text-sky-300">
                        {edge.kadi.toFixed(1)}
                      </td>
                      <td className="py-1">{edge.meters.toFixed(2)}</td>
                      <td className="py-1">{edge.feet.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {polygonReport.methodComparison.averageSideSqMeters !== undefined && (
            <div className="rounded-lg border border-slate-700 bg-slate-800/60 p-2 text-[10px]">
              <div className="mb-1 font-semibold uppercase tracking-wider text-slate-300">
                Method Comparison (4-Sided Plot)
              </div>
              <div className="space-y-0.5 text-slate-300">
                <div className="flex justify-between">
                  <span>Geodesic (Exact GIS):</span>
                  <strong className="text-emerald-300">
                    {polygonReport.methodComparison.geodesicSqMeters.toFixed(2)} m²
                  </strong>
                </div>
                {polygonReport.methodComparison.heronDiagonalSqMeters !== undefined && (
                  <div className="flex justify-between">
                    <span>Heron Diagonal:</span>
                    <strong className="text-sky-300">
                      {polygonReport.methodComparison.heronDiagonalSqMeters.toFixed(2)} m²
                    </strong>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>Average Side (Ausat):</span>
                  <strong className="text-amber-300">
                    {polygonReport.methodComparison.averageSideSqMeters.toFixed(2)} m²
                    {polygonReport.methodComparison.averageSideOverestimatePct !== undefined &&
                      ` (${polygonReport.methodComparison.averageSideOverestimatePct >= 0 ? '+' : ''}${polygonReport.methodComparison.averageSideOverestimatePct}%)`}
                  </strong>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
