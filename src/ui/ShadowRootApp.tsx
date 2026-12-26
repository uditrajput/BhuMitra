import React, { useEffect, useState } from 'react';
import type { AreaMeasurement, GuniyaScale } from '../core/guniyaEngine';
import type {
  DisplayUnit,
  MeasurementMode,
  MeasurementResultEvent,
} from '../content/magneticCanvas';
import type { SelectedPlotInfo } from '../content/bridgeTypes';
import { UnitToggle } from './UnitToggle';
import { MeasurementTable } from './MeasurementTable';
import { LengthConverter } from './LengthConverter';
import { MethodCalculator } from './MethodCalculator';
import { ShajraPdfViewer } from './ShajraPdfViewer';
import { SnipOverlay, type SnipRect } from './SnipOverlay';
import { VirtualGuniya } from './VirtualGuniya';
import type { LengthUnit } from '../core/guniyaEngine';

export interface ShadowRootAppProps {
  scale: GuniyaScale;
  displayUnit: DisplayUnit;
  puccaBighaSqM: number;
  kachchaBighaSqM: number;
  projection: string;
  resolutionMetersPerPx: number;
  mapConnected: boolean;
  hasVectorFeatures: boolean;
  mode: MeasurementMode;
  selectorEnabled: boolean;
  magneticEnabled: boolean;
  zoomLocked: boolean;
  manualResolutionActive: boolean;
  pointerSizePx: number;
  eraserSizePx: number;
  result: MeasurementResultEvent;
  selectedPlotInfo?: SelectedPlotInfo;
  selectedPlotArea?: AreaMeasurement;
  onModeChange: (mode: MeasurementMode) => void;
  onSelectorToggle: (enabled: boolean) => void;
  onMagneticToggle: (enabled: boolean) => void;
  onZoomLockToggle: (locked: boolean) => void;
  onApplyManualCalibration: (pixelDist: number, knownVal: number, unit: LengthUnit) => void;
  onResetManualCalibration: () => void;
  onPointerSizeChange: (px: number) => void;
  onEraserSizeChange: (px: number) => void;
  onClear: () => void;
  onScaleChange: (scale: GuniyaScale) => void;
  onDisplayUnitChange: (unit: DisplayUnit) => void;
  onBighaConfigChange: (puccaSqM: number, kachchaSqM: number) => void;
  onExportPdf: () => void;
  onTakeSnapshot: (rect?: SnipRect) => void;
}

export const ShadowRootApp: React.FC<ShadowRootAppProps> = ({
  scale,
  displayUnit,
  puccaBighaSqM,
  kachchaBighaSqM,
  projection,
  resolutionMetersPerPx,
  mapConnected,
  hasVectorFeatures,
  mode,
  selectorEnabled,
  magneticEnabled,
  zoomLocked,
  manualResolutionActive,
  pointerSizePx,
  eraserSizePx,
  result,
  selectedPlotInfo,
  selectedPlotArea,
  onModeChange,
  onSelectorToggle,
  onMagneticToggle,
  onZoomLockToggle,
  onApplyManualCalibration,
  onResetManualCalibration,
  onPointerSizeChange,
  onEraserSizeChange,
  onClear,
  onScaleChange,
  onDisplayUnitChange,
  onBighaConfigChange,
  onExportPdf,
  onTakeSnapshot,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [activeTab, setActiveTab] = useState<'measure' | 'methods' | 'convert' | 'shajra'>('measure');
  const [showVirtualGuniya, setShowVirtualGuniya] = useState(false);
  const [snipping, setSnipping] = useState(false);
  const [calibLength, setCalibLength] = useState('25');
  const [calibUnit, setCalibUnit] = useState<LengthUnit>('meters');
  const [hudPos, setHudPos] = useState<{ x: number; y: number }>({
    x: Math.max(16, window.innerWidth - 360),
    y: 72,
  });
  const [dragging, setDragging] = useState(false);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });

  useEffect(() => {
    if (!dragging) return;
    const onMove = (e: MouseEvent) => {
      setHudPos({
        x: Math.max(8, Math.min(window.innerWidth - 330, e.clientX - dragOffset.x)),
        y: Math.max(8, Math.min(window.innerHeight - 60, e.clientY - dragOffset.y)),
      });
    };
    const onUp = () => setDragging(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [dragging, dragOffset]);

  const iconUrl = (() => {
    try {
      return chrome.runtime.getURL('assets/BhuMitra.png');
    } catch {
      return '';
    }
  })();

  return (
    <>
      <SnipOverlay
        active={snipping}
        onCancel={() => setSnipping(false)}
        onComplete={(rect) => {
          setSnipping(false);
          onTakeSnapshot(rect);
        }}
      />

      <VirtualGuniya
        visible={showVirtualGuniya}
        scale={scale}
        resolutionMetersPerPx={resolutionMetersPerPx}
        onClose={() => setShowVirtualGuniya(false)}
      />

      <div
        style={{
          position: 'fixed',
          left: `${hudPos.x}px`,
          top: `${hudPos.y}px`,
          maxHeight: `calc(100vh - ${hudPos.y + 12}px)`,
          zIndex: 2147483647,
        }}
        className="flex w-80 flex-col rounded-xl border border-slate-700 bg-slate-900/95 text-slate-100 shadow-2xl backdrop-blur"
      >
        <div
          onMouseDown={(e) => {
            if ((e.target as HTMLElement).closest('button')) return;
            setDragging(true);
            setDragOffset({ x: e.clientX - hudPos.x, y: e.clientY - hudPos.y });
          }}
          className="flex shrink-0 cursor-move select-none items-center justify-between border-b border-slate-800 px-3 py-2.5"
          title="Drag to move HUD"
        >
          <div className="flex min-w-0 items-center gap-2">
            {iconUrl && (
              <img
                src={iconUrl}
                alt="भूमित्र"
                className="h-6 w-6 shrink-0 rounded-md object-cover shadow-sm"
              />
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="whitespace-nowrap text-sm font-bold tracking-tight text-white">
                  भूमित्र
                </span>
                <span
                  className={`inline-block h-2 w-2 shrink-0 rounded-full ${
                    !selectorEnabled
                      ? 'bg-rose-500'
                      : mapConnected
                      ? 'bg-emerald-400'
                      : 'bg-amber-400'
                  }`}
                  title={
                    !selectorEnabled
                      ? 'Selector OFF'
                      : mapConnected
                      ? `Connected (${projection})`
                      : 'Waiting for OpenLayers map'
                  }
                />
              </div>
              <div className="truncate whitespace-nowrap text-[10px] text-slate-400">
                {!selectorEnabled
                  ? 'Selector OFF'
                  : mapConnected
                  ? `${projection} • ${
                      hasVectorFeatures ? 'Vector Snap' : 'Calibrated'
                    }`
                  : 'Move cursor over map...'}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <div className="flex items-center gap-0.5 rounded bg-slate-800 p-0.5">
              <button
                type="button"
                onClick={() => onTakeSnapshot()}
                aria-label="Take Map Snapshot"
                title="Full Map Snapshot (PNG)"
                className="flex h-5 w-5 items-center justify-center rounded text-sky-300 transition hover:bg-sky-600 hover:text-white"
              >
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
                  <circle cx="12" cy="13" r="3" />
                </svg>
              </button>
              <button
                type="button"
                onClick={() => setSnipping(true)}
                aria-label="Snip Map Region"
                title="Snipping Tool: Drag region to capture PNG"
                className="flex h-5 w-5 items-center justify-center rounded text-amber-300 transition hover:bg-amber-500 hover:text-slate-950"
              >
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M6 2v14a2 2 0 0 0 2 2h14" />
                  <path d="M18 22V8a2 2 0 0 0-2-2H2" />
                </svg>
              </button>
            </div>

            <button
              type="button"
              onClick={() => onSelectorToggle(!selectorEnabled)}
              className={`whitespace-nowrap rounded px-2 py-1 text-[11px] font-semibold transition ${
                selectorEnabled
                  ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                  : 'bg-rose-600 text-white hover:bg-rose-500'
              }`}
              title={
                selectorEnabled
                  ? 'Disable map selector to click/pan UP Bhunaksha normally'
                  : 'Enable map selector tools'
              }
            >
              {selectorEnabled ? 'Selector: ON' : 'Selector: OFF'}
            </button>

            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={collapsed ? 'Expand panel' : 'Collapse panel'}
              title={collapsed ? 'Expand' : 'Hide'}
              className="flex h-6 w-6 items-center justify-center rounded bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white"
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                {collapsed ? (
                  <polyline points="6 9 12 15 18 9" />
                ) : (
                  <polyline points="18 15 12 9 6 15" />
                )}
              </svg>
            </button>
          </div>
        </div>

        {!collapsed && (
          <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3">
            <div className="grid grid-cols-4 gap-1 rounded-lg bg-slate-800 p-1">
              <button
                type="button"
                onClick={() => setActiveTab('measure')}
                className={`rounded-md py-1 text-[10.5px] font-semibold transition ${
                  activeTab === 'measure'
                    ? 'bg-slate-700 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Measure
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('methods')}
                className={`rounded-md py-1 text-[10.5px] font-semibold transition ${
                  activeTab === 'methods'
                    ? 'bg-slate-700 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Methods
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('convert')}
                className={`rounded-md py-1 text-[10.5px] font-semibold transition ${
                  activeTab === 'convert'
                    ? 'bg-slate-700 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Convert
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('shajra')}
                className={`rounded-md py-1 text-[10.5px] font-semibold transition ${
                  activeTab === 'shajra'
                    ? 'bg-slate-700 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Shajra PDF
              </button>
            </div>

            {activeTab === 'measure' ? (
              <>
                {!selectorEnabled && (
                  <div className="rounded-md border border-slate-700 bg-slate-800/60 px-2.5 py-1.5 text-center text-[11px] text-slate-400">
                    Selector is <strong>OFF</strong> — map clicks pass through to UP Bhunaksha.
                  </div>
                )}

                <div className="flex items-center justify-between gap-1.5 rounded-md border border-slate-700/80 bg-slate-800/60 px-2 py-1">
                  <button
                    type="button"
                    onClick={() => onMagneticToggle(!magneticEnabled)}
                    aria-label={
                      magneticEnabled
                        ? 'Magnetic Snap ON (click to disable)'
                        : 'Magnetic Snap OFF (click to enable)'
                    }
                    title={
                      magneticEnabled
                        ? 'Magnetic Snap ON (2/3/4-line junctions) — click to disable'
                        : 'Non-Magnetic (Freehand) — click to enable Magnetic Snap'
                    }
                    className={`flex h-7 w-8 items-center justify-center rounded-md transition ${
                      magneticEnabled
                        ? 'bg-emerald-500 text-slate-950 shadow'
                        : 'bg-slate-900 text-slate-400 hover:bg-slate-700 hover:text-slate-200'
                    }`}
                  >
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="m6 15-4-4 6.75-6.77a7.79 7.79 0 0 1 11 11L13 22l-4-4 6.39-6.36a2.14 2.14 0 0 0-3-3L6 15" />
                      <path d="m5 8 4 4" />
                      <path d="m12 15 4 4" />
                    </svg>
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={!selectorEnabled}
                      onClick={() =>
                        onModeChange(mode === 'CALIBRATE' ? 'IDLE' : 'CALIBRATE')
                      }
                      aria-label="Manual 2-Point Calibration"
                      title={
                        mode === 'CALIBRATE'
                          ? 'Calibrating (click 2 endpoints)...'
                          : manualResolutionActive
                          ? 'Manual Calibration ON (click to recalibrate)'
                          : 'Manual 2-Point Calibration'
                      }
                      className={`flex h-7 w-8 items-center justify-center rounded-md transition disabled:opacity-40 ${
                        mode === 'CALIBRATE'
                          ? 'bg-sky-500 text-white shadow'
                          : manualResolutionActive
                          ? 'bg-emerald-600 text-white shadow'
                          : 'bg-slate-900 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      <svg
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <circle cx="12" cy="12" r="9" />
                        <line x1="12" y1="3" x2="12" y2="7" />
                        <line x1="12" y1="17" x2="12" y2="21" />
                        <line x1="3" y1="12" x2="7" y2="12" />
                        <line x1="17" y1="12" x2="21" y2="12" />
                        <circle cx="12" cy="12" r="1.5" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      onClick={() => onZoomLockToggle(!zoomLocked)}
                      aria-label={zoomLocked ? 'Unlock Map Zoom' : 'Lock Map Zoom'}
                      title={
                        zoomLocked
                          ? 'Zoom Locked — click to unlock map zoom'
                          : 'Lock Zoom on visible area'
                      }
                      className={`flex h-7 w-8 items-center justify-center rounded-md transition ${
                        zoomLocked
                          ? 'bg-amber-500 text-slate-950 shadow'
                          : 'bg-slate-900 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      <svg
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <rect x="4" y="11" width="16" height="10" rx="2" />
                        {zoomLocked ? (
                          <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                        ) : (
                          <path d="M8 11V7a4 4 0 0 1 7.4-2.1" />
                        )}
                      </svg>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-5 gap-1.5">
                  <button
                    type="button"
                    disabled={!selectorEnabled}
                    onClick={() =>
                      onModeChange(mode === 'MAGIC_WAND' ? 'IDLE' : 'MAGIC_WAND')
                    }
                    aria-label="1-Click Plot"
                    title="1-Click Plot: Click inside any orange or cream plot to auto-select"
                    className={`flex h-8 items-center justify-center rounded-md transition disabled:cursor-not-allowed disabled:opacity-40 ${
                      mode === 'MAGIC_WAND'
                        ? 'bg-emerald-500 text-slate-950 shadow'
                        : 'bg-slate-800 text-emerald-300 hover:bg-slate-700'
                    }`}
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="m15 4-1 1 5 5 1-1a2.83 2.83 0 1 0-4-4Z"/><path d="m13 6-8.5 8.5a2.12 2.12 0 1 0 3 3L16 9"/><path d="M5 3v4"/><path d="M3 5h4"/></svg>
                  </button>
                  <button
                    type="button"
                    disabled={!selectorEnabled}
                    onClick={() =>
                      onModeChange(mode === 'POLYGON' ? 'IDLE' : 'POLYGON')
                    }
                    aria-label="Trace Plot"
                    title="Trace Plot: Click boundary corners"
                    className={`flex h-8 items-center justify-center rounded-md transition disabled:cursor-not-allowed disabled:opacity-40 ${
                      mode === 'POLYGON'
                        ? 'bg-sky-500 text-white shadow'
                        : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                    }`}
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><polygon points="12 2 21 8.5 17.5 20 6.5 20 3 8.5 12 2"/></svg>
                  </button>
                  <button
                    type="button"
                    disabled={!selectorEnabled}
                    onClick={() =>
                      onModeChange(mode === 'WIDTH' ? 'IDLE' : 'WIDTH')
                    }
                    aria-label="Measure Width"
                    title="Measure Width: 2-point distance"
                    className={`flex h-8 items-center justify-center rounded-md transition disabled:cursor-not-allowed disabled:opacity-40 ${
                      mode === 'WIDTH'
                        ? 'bg-amber-500 text-slate-950 shadow'
                        : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                    }`}
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 6H3"/><path d="M6 3 3 6l3 3"/><path d="M18 3l3 3-3 3"/><path d="M3 18h18"/></svg>
                  </button>
                  <button
                    type="button"
                    disabled={!selectorEnabled}
                    onClick={() =>
                      onModeChange(mode === 'POLYLINE' ? 'IDLE' : 'POLYLINE')
                    }
                    aria-label="Multi-Point Line"
                    title="Multi-Point Line: Measure multi-segment path + Total"
                    className={`flex h-8 items-center justify-center rounded-md transition disabled:cursor-not-allowed disabled:opacity-40 ${
                      mode === 'POLYLINE'
                        ? 'bg-orange-500 text-slate-950 shadow'
                        : 'bg-slate-800 text-orange-300 hover:bg-slate-700'
                    }`}
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 17 9 11 14 15 21 6"/><circle cx="3" cy="17" r="1.5"/><circle cx="9" cy="11" r="1.5"/><circle cx="14" cy="15" r="1.5"/><circle cx="21" cy="6" r="1.5"/></svg>
                  </button>
                  <button
                    type="button"
                    disabled={!selectorEnabled}
                    onClick={() =>
                      onModeChange(mode === 'RECTANGLE' ? 'IDLE' : 'RECTANGLE')
                    }
                    aria-label="Rectangle"
                    title="Rectangle: Draw between 2 opposite corners"
                    className={`flex h-8 items-center justify-center rounded-md transition disabled:cursor-not-allowed disabled:opacity-40 ${
                      mode === 'RECTANGLE'
                        ? 'bg-sky-500 text-white shadow'
                        : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                    }`}
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="6" width="18" height="12" rx="1"/></svg>
                  </button>
                  <button
                    type="button"
                    disabled={!selectorEnabled}
                    onClick={() =>
                      onModeChange(mode === 'SQUARE' ? 'IDLE' : 'SQUARE')
                    }
                    aria-label="Square"
                    title="Square: Draw equal-sided square"
                    className={`flex h-8 items-center justify-center rounded-md transition disabled:cursor-not-allowed disabled:opacity-40 ${
                      mode === 'SQUARE'
                        ? 'bg-sky-500 text-white shadow'
                        : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                    }`}
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="4" width="16" height="16" rx="1"/></svg>
                  </button>
                  <button
                    type="button"
                    disabled={!selectorEnabled}
                    onClick={() =>
                      onModeChange(mode === 'PENCIL' ? 'IDLE' : 'PENCIL')
                    }
                    aria-label="Pencil Draw"
                    title="Pencil: Freehand write or mark notes on the map"
                    className={`flex h-8 items-center justify-center rounded-md transition disabled:cursor-not-allowed disabled:opacity-40 ${
                      mode === 'PENCIL'
                        ? 'bg-rose-500 text-white shadow'
                        : 'bg-slate-800 text-rose-300 hover:bg-slate-700'
                    }`}
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/></svg>
                  </button>
                  <button
                    type="button"
                    disabled={!selectorEnabled}
                    onClick={() =>
                      onModeChange(mode === 'ERASER' ? 'IDLE' : 'ERASER')
                    }
                    aria-label="Eraser"
                    title="Eraser: Erase specific part of pencil notes or vertices"
                    className={`flex h-8 items-center justify-center rounded-md transition disabled:cursor-not-allowed disabled:opacity-40 ${
                      mode === 'ERASER'
                        ? 'bg-pink-500 text-white shadow'
                        : 'bg-slate-800 text-pink-300 hover:bg-slate-700'
                    }`}
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 20H7L3 16c-.8-.8-.8-2 0-2.8L13.4 2.8c.8-.8 2-.8 2.8 0L21 7.6c.8.8.8 2 0 2.8L11.4 20"/><path d="M6 11l7 7"/></svg>
                  </button>
                  <button
                    type="button"
                    onClick={onClear}
                    aria-label="Clear"
                    title="Clear all measurements & drawings"
                    className="flex h-8 items-center justify-center rounded-md bg-slate-800 text-slate-300 transition hover:bg-rose-900/60 hover:text-rose-200"
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/></svg>
                  </button>
                </div>

                <div className="space-y-1.5 rounded-md border border-slate-700/80 bg-slate-800/60 px-2.5 py-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] text-slate-400">
                      Pointer Size ({pointerSizePx}px)
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onPointerSizeChange(Math.max(2, pointerSizePx - 1))}
                        className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-200 hover:bg-slate-700"
                      >
                        -
                      </button>
                      <input
                        type="range"
                        min={2}
                        max={32}
                        step={1}
                        value={pointerSizePx}
                        onChange={(e) => onPointerSizeChange(Number(e.target.value))}
                        className="h-1.5 w-20 accent-sky-400"
                      />
                      <button
                        type="button"
                        onClick={() => onPointerSizeChange(Math.min(32, pointerSizePx + 1))}
                        className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-200 hover:bg-slate-700"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  {mode === 'ERASER' && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] text-pink-300">
                        Eraser Size ({eraserSizePx}px)
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onEraserSizeChange(Math.max(2, eraserSizePx - 1))}
                          className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-200 hover:bg-slate-700"
                        >
                          -
                        </button>
                        <input
                          type="range"
                          min={2}
                          max={40}
                          step={1}
                          value={eraserSizePx}
                          onChange={(e) => onEraserSizeChange(Number(e.target.value))}
                          className="h-1.5 w-20 accent-pink-400"
                        />
                        <button
                          type="button"
                          onClick={() => onEraserSizeChange(Math.min(40, eraserSizePx + 1))}
                          className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-200 hover:bg-slate-700"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  )}

                  {(mode === 'CALIBRATE' || manualResolutionActive) && (
                    <div className="space-y-1.5 rounded border border-sky-500/40 bg-slate-900/90 p-2 text-[10px]">
                      <div className="flex items-center justify-between text-sky-300">
                        <span>
                          {result.calibrationPixelDist
                            ? `Span: ${result.calibrationPixelDist.toFixed(1)} px`
                            : 'Click 2 endpoints of known line'}
                        </span>
                        {manualResolutionActive && (
                          <button
                            type="button"
                            onClick={onResetManualCalibration}
                            className="rounded bg-slate-800 px-1.5 py-0.5 text-[9.5px] text-rose-300 hover:bg-slate-700"
                          >
                            Reset Auto
                          </button>
                        )}
                      </div>
                      {result.calibrationPixelDist !== undefined && (
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            min="0.01"
                            step="any"
                            value={calibLength}
                            onChange={(e) => setCalibLength(e.target.value)}
                            className="w-16 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-xs text-white"
                          />
                          <select
                            value={calibUnit}
                            onChange={(e) => setCalibUnit(e.target.value as LengthUnit)}
                            className="rounded border border-slate-700 bg-slate-800 px-1 py-0.5 text-[10px] text-slate-200"
                          >
                            <option value="meters">m</option>
                            <option value="feet">ft</option>
                            <option value="kadi">Kadi</option>
                            <option value="gattha">Gattha</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => {
                              const n = Number(calibLength);
                              if (
                                Number.isFinite(n) &&
                                n > 0 &&
                                result.calibrationPixelDist
                              ) {
                                onApplyManualCalibration(
                                  result.calibrationPixelDist,
                                  n,
                                  calibUnit
                                );
                              }
                            }}
                            className="rounded bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-emerald-500"
                          >
                            Apply
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <UnitToggle
                  scale={scale}
                  displayUnit={displayUnit}
                  puccaBighaSqM={puccaBighaSqM}
                  kachchaBighaSqM={kachchaBighaSqM}
                  onScaleChange={onScaleChange}
                  onDisplayUnitChange={onDisplayUnitChange}
                  onBighaConfigChange={onBighaConfigChange}
                />

                <MeasurementTable
                  polygonReport={result.polygonReport}
                  widthMeasurement={result.widthMeasurement}
                  polylineReport={result.polylineReport}
                  selectedPlotInfo={selectedPlotInfo}
                  selectedPlotArea={selectedPlotArea}
                />
              </>
            ) : activeTab === 'methods' ? (
              <>
                <UnitToggle
                  scale={scale}
                  displayUnit={displayUnit}
                  puccaBighaSqM={puccaBighaSqM}
                  kachchaBighaSqM={kachchaBighaSqM}
                  onScaleChange={onScaleChange}
                  onDisplayUnitChange={onDisplayUnitChange}
                  onBighaConfigChange={onBighaConfigChange}
                />
                <MethodCalculator
                  scale={scale}
                  puccaBighaSqM={puccaBighaSqM}
                  kachchaBighaSqM={kachchaBighaSqM}
                />
              </>
            ) : activeTab === 'shajra' ? (
              <>
                <UnitToggle
                  scale={scale}
                  displayUnit={displayUnit}
                  puccaBighaSqM={puccaBighaSqM}
                  kachchaBighaSqM={kachchaBighaSqM}
                  onScaleChange={onScaleChange}
                  onDisplayUnitChange={onDisplayUnitChange}
                  onBighaConfigChange={onBighaConfigChange}
                />
                <ShajraPdfViewer
                  scale={scale}
                  displayUnit={displayUnit}
                  puccaBighaSqM={puccaBighaSqM}
                  kachchaBighaSqM={kachchaBighaSqM}
                />
              </>
            ) : (
              <>
                <UnitToggle
                  scale={scale}
                  displayUnit={displayUnit}
                  puccaBighaSqM={puccaBighaSqM}
                  kachchaBighaSqM={kachchaBighaSqM}
                  onScaleChange={onScaleChange}
                  onDisplayUnitChange={onDisplayUnitChange}
                  onBighaConfigChange={onBighaConfigChange}
                />
                <LengthConverter scale={scale} />
              </>
            )}
          </div>
        )}

        {!collapsed && activeTab === 'measure' && (
          <div className="flex shrink-0 items-center justify-between gap-2 border-t border-slate-800 px-3 py-2.5">
            <button
              type="button"
              onClick={() => setShowVirtualGuniya((v) => !v)}
              className={`flex-1 rounded-md border px-2.5 py-1.5 text-xs font-medium transition ${
                showVirtualGuniya
                  ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                  : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {showVirtualGuniya ? 'Hide Guniya' : 'Virtual Guniya'}
            </button>

            <button
              type="button"
              disabled={
                !result.polygonReport &&
                !result.widthMeasurement &&
                !result.polylineReport
              }
              onClick={onExportPdf}
              className="flex-1 rounded-md bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Export PDF
            </button>
          </div>
        )}
      </div>
    </>
  );
};
