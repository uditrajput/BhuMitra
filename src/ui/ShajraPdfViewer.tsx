import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as pdfjsLib from 'pdfjs-dist';
import {
  formatLengthByUnit,
  GuniyaEngine,
  type DisplayUnit,
  type GuniyaScale,
  type LengthMeasurement,
  type PolygonReport,
} from '../core/guniyaEngine';
import {
  computePdfMetersPerPixel,
  measurePdfLine,
  measurePdfPolygon,
  parseShajraMetadata,
  type ShajraMetadata,
} from '../core/shajraPdfMath';
import { exportMeasurementPdf } from '../core/pdfExporter';
import { findNearestRasterJunction } from '../content/opencvFallback';
import { selectPlotRegionAtPixel } from '../content/rasterRegionSelect';
import { MeasurementTable } from './MeasurementTable';

interface ShajraPdfViewerProps {
  scale: GuniyaScale;
  displayUnit: DisplayUnit;
  puccaBighaSqM: number;
  kachchaBighaSqM: number;
}

type PdfTool = 'MAGIC_WAND' | 'POLYGON' | 'WIDTH';

const PDF_RENDER_SCALE = 2.0;

export const ShajraPdfViewer: React.FC<ShajraPdfViewerProps> = ({
  scale,
  displayUnit,
  puccaBighaSqM,
  kachchaBighaSqM,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [fileName, setFileName] = useState<string>('');
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [pageNum, setPageNum] = useState(1);
  const [numPages, setNumPages] = useState(1);
  const [metadata, setMetadata] = useState<ShajraMetadata>({});
  const [scaleDenom, setScaleDenom] = useState<number>(500);
  const [viewZoom, setViewZoom] = useState<number>(0.85);
  const [tool, setTool] = useState<PdfTool>('POLYGON');
  const [magnetic, setMagnetic] = useState<boolean>(true);
  const [pointerSizePx, setPointerSizePx] = useState<number>(14);
  const [points, setPoints] = useState<[number, number][]>([]);
  const [hoverSnap, setHoverSnap] = useState<[number, number] | null>(null);
  const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 });
  const [errorMsg, setErrorMsg] = useState<string>('');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const anchorRef = useRef<HTMLDivElement | null>(null);
  const [portalRoot, setPortalRoot] = useState<HTMLElement | null>(null);

  useEffect(() => {
    if (anchorRef.current) {
      const root = anchorRef.current.getRootNode();
      if (root instanceof ShadowRoot && root.lastElementChild instanceof HTMLElement) {
        setPortalRoot(root.lastElementChild);
      } else {
        setPortalRoot(document.body);
      }
    }
  }, []);

  useEffect(() => {
    try {
      pdfjsLib.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL(
        'assets/pdf.worker.min.mjs'
      );
    } catch {
      // Fallback if outside extension runtime
    }
  }, []);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setFileName(file.name);

    try {
      const MAX_PDF_BYTES = 50 * 1024 * 1024;
      if (file.size > MAX_PDF_BYTES) {
        setErrorMsg('PDF file exceeds the 50 MB limit.');
        return;
      }

      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      if (
        bytes.length < 5 ||
        bytes[0] !== 0x25 || // %
        bytes[1] !== 0x50 || // P
        bytes[2] !== 0x44 || // D
        bytes[3] !== 0x46 || // F
        bytes[4] !== 0x2d    // -
      ) {
        setErrorMsg('Invalid file: selected file is not a valid PDF document.');
        return;
      }

      if (pdfDoc) {
        void pdfDoc.cleanup();
      }

      const loadingTask = pdfjsLib.getDocument({ data: bytes });
      const doc = await loadingTask.promise;
      setPdfDoc(doc);
      setNumPages(doc.numPages);
      setPageNum(1);
      setPoints([]);

      // Parse Page 1 text for Scale : 1 : N and village metadata
      const page1 = await doc.getPage(1);
      const textContent = await page1.getTextContent();
      const fullText = textContent.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ');
      const meta = parseShajraMetadata(fullText);
      setMetadata(meta);
      if (meta.scaleDenom) {
        setScaleDenom(meta.scaleDenom);
      }
      setModalOpen(true);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to load Shajra PDF.'
      );
    }
  };

  // Render active PDF page onto canvas
  useEffect(() => {
    if (!modalOpen || !pdfDoc || !canvasRef.current) return;
    let cancelled = false;

    const renderPage = async () => {
      const page = await pdfDoc.getPage(pageNum);
      if (cancelled || !canvasRef.current) return;
      const viewport = page.getViewport({ scale: PDF_RENDER_SCALE });
      const canvas = canvasRef.current;
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      setCanvasSize({ width: canvas.width, height: canvas.height });

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      await page.render({ canvas, canvasContext: ctx, viewport }).promise;
    };

    renderPage().catch((err) => {
      if (!cancelled) {
        setErrorMsg(err instanceof Error ? err.message : 'PDF render error');
      }
    });

    return () => {
      cancelled = true;
    };
  }, [modalOpen, pdfDoc, pageNum]);

  const metersPerPx = useMemo(() => {
    const safeDenom = scaleDenom > 0 ? scaleDenom : 500;
    return computePdfMetersPerPixel(safeDenom, PDF_RENDER_SCALE);
  }, [scaleDenom]);

  const effectiveGuniyaScale: GuniyaScale =
    scaleDenom === 3960
      ? 'GUNTER_1_3960'
      : scaleDenom === 4000
      ? 'METRIC_1_4000'
      : scale;

  const engine = useMemo(
    () =>
      new GuniyaEngine({
        scale: effectiveGuniyaScale,
        puccaBighaSqMeters: puccaBighaSqM,
        kachchaBighaSqMeters: kachchaBighaSqM,
      }),
    [effectiveGuniyaScale, puccaBighaSqM, kachchaBighaSqM]
  );

  const report = useMemo<{
    polygonReport?: PolygonReport;
    widthMeasurement?: LengthMeasurement;
  }>(() => {
    if (tool === 'WIDTH' && points.length === 2) {
      return {
        widthMeasurement: measurePdfLine(points[0], points[1], metersPerPx, engine),
      };
    }
    if (tool !== 'WIDTH' && points.length >= 3) {
      return {
        polygonReport: measurePdfPolygon(points, metersPerPx, engine),
      };
    }
    return {};
  }, [tool, points, metersPerPx, engine]);

  const toCanvasCoords = (e: React.MouseEvent<SVGSVGElement>): [number, number] | null => {
    const svg = e.currentTarget;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const x = ((e.clientX - rect.left) / rect.width) * canvasSize.width;
    const y = ((e.clientY - rect.top) / rect.height) * canvasSize.height;
    return [x, y];
  };

  const resolvePdfPoint = (
    raw: [number, number],
    ctrlKey: boolean
  ): [number, number] => {
    if (ctrlKey || !magnetic || tool === 'MAGIC_WAND' || !canvasRef.current) {
      return raw;
    }
    // findNearestRasterJunction uses CSS pixel coordinates relative to canvas bounding rect
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const cssX = (raw[0] / canvas.width) * rect.width;
    const cssY = (raw[1] / canvas.height) * rect.height;
    const junction = findNearestRasterJunction(
      canvas,
      cssX,
      cssY,
      pointerSizePx,
      140
    );
    if (junction) {
      return [
        (junction.x / Math.max(1, rect.width)) * canvas.width,
        (junction.y / Math.max(1, rect.height)) * canvas.height,
      ];
    }
    return raw;
  };

  const handleSvgMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const raw = toCanvasCoords(e);
    if (!raw) return;
    setHoverSnap(resolvePdfPoint(raw, e.ctrlKey));
  };

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const raw = toCanvasCoords(e);
    if (!raw) return;

    if (tool === 'MAGIC_WAND' && canvasRef.current) {
      const canvas = canvasRef.current;
      const rect = canvas.getBoundingClientRect();
      const cssX = (raw[0] / canvas.width) * rect.width;
      const cssY = (raw[1] / canvas.height) * rect.height;
      const ringCss = selectPlotRegionAtPixel(canvas, cssX, cssY, 42);
      if (ringCss && ringCss.length >= 3) {
        const ringCanvas: [number, number][] = ringCss.map(([cx, cy]) => [
          (cx / Math.max(1, rect.width)) * canvas.width,
          (cy / Math.max(1, rect.height)) * canvas.height,
        ]);
        setPoints(ringCanvas);
      }
      return;
    }

    const pt = resolvePdfPoint(raw, e.ctrlKey);
    if (tool === 'WIDTH') {
      setPoints((prev) => (prev.length >= 2 ? [pt] : [...prev, pt]));
    } else {
      setPoints((prev) => [...prev, pt]);
    }
  };

  const modalNode =
    modalOpen && pdfDoc ? (
      <div
        style={{ position: 'fixed', inset: '16px', zIndex: 2147483647 }}
        className="flex flex-col rounded-xl border border-slate-700 bg-slate-950 text-slate-100 shadow-2xl"
      >
          {/* Modal Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-2.5">
            <div>
              <div className="text-sm font-bold text-white">
                Shajra PDF Measurer — {fileName}
              </div>
              <div className="text-[11px] text-slate-400">
                {[metadata.district, metadata.tehsil, metadata.village]
                  .filter(Boolean)
                  .join(' • ') || 'Local Shajra Map'}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 rounded bg-slate-900 px-1.5 py-1 text-[11px]">
                <button
                  type="button"
                  onClick={() => setScaleDenom(500)}
                  className={`rounded px-1.5 py-0.5 ${
                    scaleDenom === 500
                      ? 'bg-sky-600 text-white'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  1:500
                </button>
                <button
                  type="button"
                  onClick={() => setScaleDenom(3960)}
                  title="Confirmed Chakbandi (16 inch = 1 Mile)"
                  className={`rounded px-1.5 py-0.5 ${
                    scaleDenom === 3960
                      ? 'bg-sky-600 text-white'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  1:3960
                </button>
                <button
                  type="button"
                  onClick={() => setScaleDenom(4000)}
                  title="Confirmed Chakbandi Metric (1 mm = 4 m)"
                  className={`rounded px-1.5 py-0.5 ${
                    scaleDenom === 4000
                      ? 'bg-sky-600 text-white'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  1:4000
                </button>
              </div>

              <label className="flex items-center gap-1 rounded bg-slate-900 px-2 py-1 text-xs">
                <span className="text-slate-400">1 :</span>
                <input
                  type="number"
                  min={1}
                  value={scaleDenom}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v) && v > 0) setScaleDenom(v);
                  }}
                  className="w-16 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-xs font-semibold text-sky-300 focus:outline-none"
                />
              </label>

              <div className="flex items-center gap-1 rounded bg-slate-900 px-1.5 py-1 text-xs">
                <button
                  type="button"
                  onClick={() => setViewZoom((z) => Math.max(0.3, z - 0.15))}
                  className="rounded bg-slate-800 px-1.5 hover:bg-slate-700"
                >
                  -
                </button>
                <span className="w-11 text-center text-[11px]">
                  {Math.round(viewZoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setViewZoom((z) => Math.min(2.5, z + 0.15))}
                  className="rounded bg-slate-800 px-1.5 hover:bg-slate-700"
                >
                  +
                </button>
              </div>

              {numPages > 1 && (
                <div className="flex items-center gap-1 text-xs">
                  <button
                    type="button"
                    disabled={pageNum <= 1}
                    onClick={() => {
                      setPageNum((p) => p - 1);
                      setPoints([]);
                    }}
                    className="rounded bg-slate-800 px-2 py-1 disabled:opacity-40"
                  >
                    Prev
                  </button>
                  <span>
                    {pageNum}/{numPages}
                  </span>
                  <button
                    type="button"
                    disabled={pageNum >= numPages}
                    onClick={() => {
                      setPageNum((p) => p + 1);
                      setPoints([]);
                    }}
                    className="rounded bg-slate-800 px-2 py-1 disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close Shajra PDF Measurer"
                title="Close"
                className="flex h-7 w-7 items-center justify-center rounded bg-rose-700 text-white hover:bg-rose-600"
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>
          </div>

          {/* Modal Body */}
          <div className="flex min-h-0 flex-1">
            {/* Scrollable PDF + SVG Overlay Canvas */}
            <div className="relative flex-1 overflow-auto bg-slate-900 p-4">
              <div
                style={{
                  width: `${canvasSize.width * viewZoom}px`,
                  height: `${canvasSize.height * viewZoom}px`,
                }}
                className="relative mx-auto shadow-xl"
              >
                <canvas
                  ref={canvasRef}
                  style={{
                    width: '100%',
                    height: '100%',
                  }}
                  className="block bg-white"
                />

                {canvasSize.width > 0 && (
                  <svg
                    viewBox={`0 0 ${canvasSize.width} ${canvasSize.height}`}
                    onMouseMove={handleSvgMove}
                    onClick={handleSvgClick}
                    className="absolute inset-0 h-full w-full cursor-crosshair"
                  >
                    {points.length > 0 && (
                      <>
                        {tool === 'WIDTH' ? (
                          <polyline
                            points={points.map((p) => p.join(',')).join(' ')}
                            fill="none"
                            stroke="#f97316"
                            strokeWidth={3 / viewZoom}
                          />
                        ) : (
                          <polygon
                            points={points.map((p) => p.join(',')).join(' ')}
                            fill="rgba(14, 165, 233, 0.18)"
                            stroke="#0284c7"
                            strokeWidth={3 / viewZoom}
                          />
                        )}

                        {points.map((p, idx) => (
                          <circle
                            key={idx}
                            cx={p[0]}
                            cy={p[1]}
                            r={5 / viewZoom}
                            fill="#ffffff"
                            stroke="#0284c7"
                            strokeWidth={2 / viewZoom}
                          />
                        ))}

                        {(tool === 'WIDTH'
                          ? points.slice(0, -1)
                          : points.length >= 3
                          ? points
                          : points.slice(0, -1)
                        ).map((a, idx) => {
                          const b = points[(idx + 1) % points.length];
                          const len = measurePdfLine(a, b, metersPerPx, engine);
                          const mx = (a[0] + b[0]) / 2;
                          const my = (a[1] + b[1]) / 2;
                          return (
                            <g key={`lbl-${idx}`}>
                              <rect
                                x={mx - 34 / viewZoom}
                                y={my - 11 / viewZoom}
                                width={68 / viewZoom}
                                height={20 / viewZoom}
                                rx={4 / viewZoom}
                                fill="rgba(15, 23, 42, 0.88)"
                              />
                              <text
                                x={mx}
                                y={my + 3 / viewZoom}
                                textAnchor="middle"
                                fontSize={12 / viewZoom}
                                fontWeight="600"
                                fill="#f8fafc"
                              >
                                {formatLengthByUnit(len, displayUnit)}
                              </text>
                            </g>
                          );
                        })}
                      </>
                    )}

                    {hoverSnap && tool !== 'MAGIC_WAND' && (
                      <circle
                        cx={hoverSnap[0]}
                        cy={hoverSnap[1]}
                        r={Math.max(4, pointerSizePx * 0.6) / viewZoom}
                        fill="rgba(16, 185, 129, 0.2)"
                        stroke={magnetic ? '#10b981' : '#94a3b8'}
                        strokeWidth={2 / viewZoom}
                      />
                    )}
                  </svg>
                )}
              </div>
            </div>

            {/* Right Measurement Sidebar */}
            <div className="w-80 shrink-0 space-y-3 overflow-y-auto border-l border-slate-800 bg-slate-950 p-3">
              <div className="grid grid-cols-5 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setTool('MAGIC_WAND');
                    setPoints([]);
                  }}
                  aria-label="1-Click Plot"
                  title="1-Click Plot: Click inside any plot"
                  className={`flex h-8 items-center justify-center rounded transition ${
                    tool === 'MAGIC_WAND'
                      ? 'bg-emerald-500 text-slate-950 shadow'
                      : 'bg-slate-800 text-emerald-300 hover:bg-slate-700'
                  }`}
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="m15 4-1 1 5 5 1-1a2.83 2.83 0 1 0-4-4Z"/><path d="m13 6-8.5 8.5a2.12 2.12 0 1 0 3 3L16 9"/><path d="M5 3v4"/><path d="M3 5h4"/></svg>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTool('POLYGON');
                    setPoints([]);
                  }}
                  aria-label="Trace Plot"
                  title="Trace Plot: Click boundary corners"
                  className={`flex h-8 items-center justify-center rounded transition ${
                    tool === 'POLYGON'
                      ? 'bg-sky-500 text-white shadow'
                      : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                  }`}
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><polygon points="12 2 21 8.5 17.5 20 6.5 20 3 8.5 12 2"/></svg>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTool('WIDTH');
                    setPoints([]);
                  }}
                  aria-label="Measure Width"
                  title="Measure Width / Distance"
                  className={`flex h-8 items-center justify-center rounded transition ${
                    tool === 'WIDTH'
                      ? 'bg-amber-500 text-slate-950 shadow'
                      : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                  }`}
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 6H3"/><path d="M6 3 3 6l3 3"/><path d="M18 3l3 3-3 3"/><path d="M3 18h18"/></svg>
                </button>
                <button
                  type="button"
                  onClick={() => setMagnetic((m) => !m)}
                  aria-label="Toggle Magnetic Snap"
                  title={
                    magnetic
                      ? 'Magnetic Snap ON (2-line cross snap) — click to disable'
                      : 'Magnetic Snap OFF — click to enable'
                  }
                  className={`flex h-8 items-center justify-center rounded transition ${
                    magnetic
                      ? 'bg-emerald-600 text-white shadow'
                      : 'bg-slate-800 text-slate-400 hover:bg-slate-700'
                  }`}
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 15-4-4 6.75-6.77a7.79 7.79 0 0 1 11 11L13 22l-4-4 6.39-6.36a2.14 2.14 0 0 0-3-3L6 15"/></svg>
                </button>
                <button
                  type="button"
                  onClick={() => setPoints([])}
                  aria-label="Delete Selection"
                  title="Delete / Clear selection"
                  className="flex h-8 items-center justify-center rounded bg-slate-800 text-slate-300 transition hover:bg-rose-900/60 hover:text-rose-200"
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/></svg>
                </button>
              </div>

              <div className="space-y-1.5 rounded border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] text-slate-400">
                    Pointer Size ({pointerSizePx}px)
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setPointerSizePx((p) => Math.max(2, p - 1))}
                      className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-200 hover:bg-slate-700"
                    >
                      -
                    </button>
                    <input
                      type="range"
                      min={2}
                      max={32}
                      step={1}
                      value={pointerSizePx}
                      onChange={(e) => setPointerSizePx(Number(e.target.value))}
                      className="h-1.5 w-20 accent-emerald-400"
                    />
                    <button
                      type="button"
                      onClick={() => setPointerSizePx((p) => Math.min(32, p + 1))}
                      className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-200 hover:bg-slate-700"
                    >
                      +
                    </button>
                  </div>
                </div>
                <div className="text-[9.5px] text-slate-400">
                  {scaleDenom === 4000
                    ? 'Chakbandi 1:4000 • 1 mm on map = 4 m'
                    : scaleDenom === 3960
                    ? 'Chakbandi 1:3960 (16"=1mi) • 1 in = 500 Kadi'
                    : `Scale 1:${scaleDenom} • 1 mm on map = ${(scaleDenom / 1000).toFixed(2)} m`}
                </div>
              </div>

              <MeasurementTable
                polygonReport={report.polygonReport}
                widthMeasurement={report.widthMeasurement}
              />

              <button
                type="button"
                disabled={!report.polygonReport && !report.widthMeasurement}
                onClick={() =>
                  exportMeasurementPdf({
                    scale,
                    projection: `Shajra Scale 1:${scaleDenom}`,
                    polygonReport: report.polygonReport,
                    widthMeasurement: report.widthMeasurement,
                    overlayDataUrl: canvasRef.current?.toDataURL('image/png'),
                  })
                }
                className="w-full rounded-md bg-emerald-600 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
              >
                Export Measured Report PDF
              </button>
            </div>
          </div>
        </div>
    ) : null;

  return (
    <div ref={anchorRef} className="space-y-2.5">
      <div className="rounded-lg border border-slate-700 bg-slate-800/70 p-2.5">
        <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-300">
          Upload Shajra PDF (शजरा)
        </div>
        <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-sky-500/60 bg-slate-900/80 p-3 text-center transition hover:border-sky-400 hover:bg-slate-900">
          <span className="text-xs font-semibold text-sky-300">
            {fileName ? `Loaded: ${fileName}` : 'Choose Shajra PDF file'}
          </span>
          <span className="mt-0.5 text-[10px] text-slate-400">
            Auto-detects Scale (e.g. 1:500) &amp; measures locally
          </span>
          <input
            type="file"
            accept=".pdf,application/pdf"
            onChange={handleFileChange}
            className="hidden"
          />
        </label>

        {errorMsg && (
          <div className="mt-2 rounded bg-rose-950/60 p-2 text-[11px] text-rose-200">
            {errorMsg}
          </div>
        )}

        {pdfDoc && (
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="mt-2 w-full rounded-md bg-sky-600 py-1.5 text-xs font-semibold text-white hover:bg-sky-500"
          >
            Open Shajra Workspace (Scale 1:{scaleDenom})
          </button>
        )}
      </div>

      {modalNode && portalRoot ? createPortal(modalNode, portalRoot) : modalNode}
    </div>
  );
};
