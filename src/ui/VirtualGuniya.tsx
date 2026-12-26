import React, { useEffect, useMemo, useRef, useState } from 'react';
import { GuniyaEngine, type GuniyaScale } from '../core/guniyaEngine';

interface VirtualGuniyaProps {
  visible: boolean;
  scale: GuniyaScale;
  /** Current OpenLayers map resolution in meters per pixel */
  resolutionMetersPerPx: number;
  onClose: () => void;
}

type DragMode = 'move' | 'rotate' | 'span-start' | 'span-end' | null;

/**
 * Draggable, rotatable transparent on-screen Digital Guniya with crisp SVG
 * top/bottom dual-density tick rows (4 - 2 - 0 - 2 - 4), optional dark-green
 * active measurement mapper, and automatic 2x/3x/Nx multiplier.
 */
export const VirtualGuniya: React.FC<VirtualGuniyaProps> = ({
  visible,
  scale,
  resolutionMetersPerPx,
  onClose,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState({ x: 240, y: 180 });
  const [angleDeg, setAngleDeg] = useState(0);
  const [multiplier, setMultiplier] = useState(1);
  const [mapperEnabled, setMapperEnabled] = useState(true);
  const [viewportWidth, setViewportWidth] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280
  );
  const [dragMode, setDragMode] = useState<DragMode>(null);

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);
  const dragStartRef = useRef({
    mouseX: 0,
    mouseY: 0,
    posX: 0,
    posY: 0,
    pivotX: 0,
    pivotY: 0,
    startMouseAngleRad: 0,
    angleDeg: 0,
    startPx: 0,
    endPx: 110,
  });

  // 1x Guniya = 200 Kadi (10 major units x 20 Kadi/unit, 0.1 = 2 Kadi)
  // Visual width scales dynamically with map zoom (resolutionMetersPerPx): zoom in -> larger, zoom out -> smaller
  const metersPerKadi =
    scale === 'METRIC_1_4000'
      ? 0.2
      : scale === 'GUNTER_1_3960'
      ? 0.201168
      : 0.50292;
  const guniaGroundMeters = 200 * metersPerKadi;
  const safeRes =
    Number.isFinite(resolutionMetersPerPx) && resolutionMetersPerPx > 0.0001
      ? resolutionMetersPerPx
      : 0.25;
  const maxViewportWidth = Math.max(240, viewportWidth - 100);
  const baseWidthPx = Math.max(
    110,
    Math.min(maxViewportWidth, Math.round(guniaGroundMeters / safeRes))
  );
  const guniaWidthPx = Math.min(baseWidthPx * multiplier, maxViewportWidth);

  // Store caliper span in ground meters so zooming in/out preserves the exact reading!
  const [spanStartMeters, setSpanStartMeters] = useState(0);
  const [spanEndMeters, setSpanEndMeters] = useState(25);
  const spanStartPx = spanStartMeters / safeRes;
  const spanEndPx = spanEndMeters / safeRes;

  useEffect(() => {
    if (!dragMode) return;

    const onMove = (e: MouseEvent) => {
      const ref = dragStartRef.current;
      const dx = e.clientX - ref.mouseX;
      const dy = e.clientY - ref.mouseY;

      if (dragMode === 'move') {
        setPos({ x: ref.posX + dx, y: ref.posY + dy });
      } else if (dragMode === 'rotate') {
        const currentRad = Math.atan2(
          e.clientY - ref.pivotY,
          e.clientX - ref.pivotX
        );
        const deltaDeg =
          ((currentRad - ref.startMouseAngleRad) * 180) / Math.PI;
        setAngleDeg(Math.round(ref.angleDeg + deltaDeg));
      } else if (dragMode === 'span-start' || dragMode === 'span-end') {
        const rad = (ref.angleDeg * Math.PI) / 180;
        const along = dx * Math.cos(rad) + dy * Math.sin(rad);

        if (dragMode === 'span-start') {
          const nextStartPx = Math.max(
            0,
            Math.min(ref.endPx - 4, ref.startPx + along)
          );
          setSpanStartMeters(nextStartPx * safeRes);
        } else {
          const nextEndPx = Math.max(
            ref.startPx + 4,
            Math.min(guniaWidthPx, ref.endPx + along)
          );
          setSpanEndMeters(nextEndPx * safeRes);
        }
      }
    };

    const onUp = () => setDragMode(null);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [dragMode, guniaWidthPx, safeRes]);

  const reading = useMemo(() => {
    const clampedStart = Math.max(0, Math.min(guniaWidthPx - 4, spanStartPx));
    const clampedEnd = Math.max(clampedStart + 4, Math.min(guniaWidthPx, spanEndPx));
    const rawSpanPx = clampedEnd - clampedStart;

    // Ground distance from live map resolution (m/px), plus Guniya 0.1 = 2 Kadi reading
    const totalMeters = rawSpanPx * safeRes;
    const engine = new GuniyaEngine({ scale });
    const converted = engine.convertLengthFromMeters(totalMeters, 2);
    const guniaUnits = Number((converted.kadi / 20).toFixed(2));

    return {
      rawSpanPx,
      majorUnits: guniaUnits,
      visualStartPx: clampedStart,
      visualWidthPx: rawSpanPx,
      ...converted,
    };
  }, [spanStartPx, spanEndPx, guniaWidthPx, safeRes, scale]);

  if (!visible) return null;

  const scaleTitle =
    scale === 'METRIC_1_4000'
      ? '1:4000'
      : scale === 'GUNTER_1_3960'
      ? '1:3960'
      : '55 Gaj';

  const totalTopTicks = 100 * multiplier;
  const totalBottomTicks = 50 * multiplier;
  const topTicks = Array.from({ length: totalTopTicks + 1 }, (_, i) => i);
  const bottomTicks = Array.from({ length: totalBottomTicks + 1 }, (_, i) => i);
  const centerLabels = Array.from({ length: multiplier }, (_, segIdx) => {
    const segOffset = (segIdx / multiplier) * 100;
    const segSpan = 100 / multiplier;
    return [
      { posPct: segOffset + segSpan * 0.1, text: '4' },
      { posPct: segOffset + segSpan * 0.3, text: '2' },
      { posPct: segOffset + segSpan * 0.5, text: '0' },
      { posPct: segOffset + segSpan * 0.7, text: '2' },
      { posPct: segOffset + segSpan * 0.9, text: '4' },
    ];
  }).flat();

  const beginDrag = (mode: DragMode, e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();

    const rect = containerRef.current?.getBoundingClientRect();
    const pivotX = rect ? rect.left + rect.width / 2 : pos.x + guniaWidthPx / 2;
    const pivotY = rect ? rect.top + rect.height / 2 : pos.y + 40;
    const startMouseAngleRad = Math.atan2(e.clientY - pivotY, e.clientX - pivotX);

    dragStartRef.current = {
      mouseX: e.clientX,
      mouseY: e.clientY,
      posX: pos.x,
      posY: pos.y,
      pivotX,
      pivotY,
      startMouseAngleRad,
      angleDeg,
      startPx: spanStartPx,
      endPx: spanEndPx,
    };
    setDragMode(mode);
  };

  return (
    <div
      ref={containerRef}
      style={{
        position: 'fixed',
        left: `${pos.x}px`,
        top: `${pos.y}px`,
        transform: `rotate(${angleDeg}deg)`,
        transformOrigin: 'center center',
        zIndex: 2147483645,
      }}
      className="select-none rounded border border-amber-600/80 bg-amber-100/35 px-2 py-1.5 shadow-md"
    >
      {/* Top Control Bar */}
      <div
        onMouseDown={(e) => {
          if ((e.target as HTMLElement).closest('button')) return;
          beginDrag('move', e);
        }}
        className="mb-1 flex cursor-move items-center justify-between gap-2 text-[10px] font-semibold text-amber-950"
      >
        <span className="whitespace-nowrap">
          Virtual Guniya ({scaleTitle}) • {angleDeg}°
        </span>
        <div className="flex items-center gap-1">
          <div className="flex items-center rounded bg-amber-900/85 px-1 py-0.5 text-[10px] text-white">
            <button
              type="button"
              onClick={() => setMultiplier((m) => Math.max(1, m - 1))}
              className="px-1 font-bold hover:text-amber-200"
              title="Decrease Guniya size"
            >
              -
            </button>
            <span className="px-1">{multiplier}×</span>
            <button
              type="button"
              onClick={() => setMultiplier((m) => Math.min(8, m + 1))}
              className="px-1 font-bold hover:text-amber-200"
              title="Double / Triple Guniya size"
            >
              +
            </button>
          </div>
          <button
            type="button"
            onClick={() => setMapperEnabled((m) => !m)}
            className={`whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-semibold text-white ${
              mapperEnabled ? 'bg-emerald-700' : 'bg-slate-700'
            }`}
            title="Enable or disable the dark green measurement mapper"
          >
            {mapperEnabled ? 'Mapper: ON' : 'Mapper: OFF'}
          </button>
          <button
            type="button"
            onClick={() => setAngleDeg((a) => (a - 5) % 360)}
            className="rounded bg-amber-900/85 px-1 py-0.5 text-[10px] text-white"
          >
            -5°
          </button>
          <button
            type="button"
            onClick={() => setAngleDeg((a) => (a - 1) % 360)}
            className="rounded bg-amber-900/85 px-1 py-0.5 text-[10px] text-white"
          >
            -1°
          </button>
          <button
            type="button"
            onClick={() => setAngleDeg((a) => (a + 1) % 360)}
            className="rounded bg-amber-900/85 px-1 py-0.5 text-[10px] text-white"
          >
            +1°
          </button>
          <button
            type="button"
            onClick={() => setAngleDeg((a) => (a + 5) % 360)}
            className="rounded bg-amber-900/85 px-1 py-0.5 text-[10px] text-white"
          >
            +5°
          </button>
          <button
            type="button"
            onClick={() => setAngleDeg(0)}
            className="rounded bg-amber-900/85 px-1 py-0.5 text-[10px] text-white"
            title="Reset angle to 0°"
          >
            0°
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded bg-rose-700/90 px-1.5 py-0.5 text-[10px] text-white"
            title="Close Virtual Guniya"
          >
            ×
          </button>
        </div>
      </div>

      {/* Main Dual-Row Guniya Scale Body */}
      <div className="flex items-center gap-1.5">
        <div
          style={{ width: `${guniaWidthPx}px` }}
          className="relative h-14"
        >
          {/* Dark Green Active Measurement Span (when Mapper is ON) */}
          {mapperEnabled && (
            <div
              style={{
                left: `${reading.visualStartPx}px`,
                width: `${reading.visualWidthPx}px`,
              }}
              className="pointer-events-none absolute inset-y-0 border-x-2 border-emerald-950 bg-emerald-900/55"
            />
          )}

          {/* Crisp SVG Borders & Tick Marks (no subpixel dropout or clipping when rotated) */}
          <svg
            width={guniaWidthPx}
            height={56}
            viewBox={`0 0 ${guniaWidthPx} 56`}
            shapeRendering="crispEdges"
            className="pointer-events-none absolute inset-0 h-full w-full"
          >
            <line x1={0} y1={1} x2={guniaWidthPx} y2={1} stroke="#78350f" strokeWidth={1.5} />
            <line x1={0} y1={55} x2={guniaWidthPx} y2={55} stroke="#78350f" strokeWidth={1.5} />
            {topTicks.map((t) => {
              const x = 1 + (t / totalTopTicks) * (guniaWidthPx - 2);
              const isMajor = t % 10 === 0;
              const isMid = t % 5 === 0 && !isMajor;
              const len = isMajor ? 16 : isMid ? 12 : 8;
              return (
                <line
                  key={`top-${t}`}
                  x1={x}
                  y1={1}
                  x2={x}
                  y2={1 + len}
                  stroke="#451a03"
                  strokeWidth={isMajor ? 1.4 : 0.9}
                />
              );
            })}
            {bottomTicks.map((t) => {
              const x = 1 + (t / totalBottomTicks) * (guniaWidthPx - 2);
              const isMajor = t % 5 === 0;
              const len = isMajor ? 16 : 10;
              return (
                <line
                  key={`bot-${t}`}
                  x1={x}
                  y1={55}
                  x2={x}
                  y2={55 - len}
                  stroke="#451a03"
                  strokeWidth={isMajor ? 1.4 : 1}
                />
              );
            })}
          </svg>

          {/* Center Scale Numbers (4  2  0  2  4) */}
          {centerLabels.map((lbl, idx) => (
            <span
              key={idx}
              style={{ left: `${lbl.posPct}%` }}
              className="pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 text-[11px] font-bold text-amber-950"
            >
              {lbl.text}
            </span>
          ))}

          {/* Draggable Caliper Handles (only when Mapper is ON) */}
          {mapperEnabled && (
            <>
              <div
                onMouseDown={(e) => beginDrag('span-start', e)}
                style={{ left: `${reading.visualStartPx}px` }}
                title="Drag start point along Guniya"
                className="absolute -top-1.5 h-4 w-3 -translate-x-1/2 cursor-ew-resize rounded-sm border border-white bg-emerald-900 shadow"
              />

              <div
                onMouseDown={(e) => beginDrag('span-end', e)}
                style={{
                  left: `${reading.visualStartPx + reading.visualWidthPx}px`,
                }}
                title="Drag end point along Guniya"
                className="absolute -bottom-1.5 h-4 w-3 -translate-x-1/2 cursor-ew-resize rounded-sm border border-white bg-emerald-900 shadow"
              />
            </>
          )}
        </div>

        {/* Smooth Drag-to-Rotate Handle */}
        <button
          type="button"
          onMouseDown={(e) => beginDrag('rotate', e)}
          title="Drag to rotate Guniya smoothly around its center"
          className="flex h-7 w-7 shrink-0 cursor-grab items-center justify-center rounded-full border border-amber-900/70 bg-amber-900/85 text-xs font-bold text-white shadow active:cursor-grabbing"
        >
          ⟳
        </button>
      </div>

      {/* Live Reading Bar (shown when Mapper is ON) */}
      {mapperEnabled && (
        <div className="mt-1.5 flex items-center justify-between gap-2 rounded bg-emerald-950/90 px-2 py-1 text-[10px] font-medium text-emerald-100">
          <span>
            <strong>{reading.majorUnits}</strong> ({reading.kadi} Kadi) •{' '}
            <strong>{reading.meters}</strong> m •{' '}
            <strong>{reading.feet}</strong> ft •{' '}
            <strong>{reading.gattha}</strong> Gattha
          </span>
          {multiplier > 1 && (
            <span className="whitespace-nowrap rounded bg-emerald-500 px-1.5 py-0.5 text-[9px] font-bold text-slate-950">
              {multiplier}× Guniya
            </span>
          )}
        </div>
      )}
    </div>
  );
};
