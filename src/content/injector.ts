import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
  BRIDGE_SOURCE_PAGE,
  type BridgeMessage,
  type MapViewportState,
  type PlotFeatureData,
  type SelectedPlotInfo,
} from './bridgeTypes';
import {
  type DisplayUnit,
  MagneticCanvasController,
  type MeasurementMode,
  type MeasurementResultEvent,
} from './magneticCanvas';
import {
  GuniyaEngine,
  type AreaMeasurement,
  type GuniyaScale,
  type LengthUnit,
} from '../core/guniyaEngine';
import { exportMeasurementPdf } from '../core/pdfExporter';
import { ShadowRootApp } from '../ui/ShadowRootApp';
import type { SnipRect } from '../ui/SnipOverlay';
import shadowStyles from '../ui/styles.css?inline';

interface AppState {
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
}

function injectPageBridge(): void {
  const scriptId = 'bhumeasure-page-bridge-script';
  if (document.getElementById(scriptId)) return;

  const script = document.createElement('script');
  script.id = scriptId;
  script.src = chrome.runtime.getURL('content/pageBridge.js');
  script.type = 'module';
  (document.head || document.documentElement).appendChild(script);
}

function mountShadowUi(): { root: Root } {
  const hostId = 'bhumeasure-shadow-host';
  let host = document.getElementById(hostId);
  if (!host) {
    host = document.createElement('div');
    host.id = hostId;
    document.body.appendChild(host);
  }

  const shadow = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
  let styleEl = shadow.querySelector<HTMLStyleElement>('style[data-bhumeasure-style]');
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.setAttribute('data-bhumeasure-style', '1');
    styleEl.textContent = shadowStyles;
    shadow.appendChild(styleEl);
  }

  let mountNode = shadow.querySelector<HTMLDivElement>('div[data-bhumeasure-root]');
  if (!mountNode) {
    mountNode = document.createElement('div');
    mountNode.setAttribute('data-bhumeasure-root', '1');
    shadow.appendChild(mountNode);
  }

  return { root: createRoot(mountNode) };
}

async function downloadCroppedMapSnapshot(
  canvas: MagneticCanvasController,
  customRect?: SnipRect,
  plotNo?: string
): Promise<void> {
  const rect = customRect ?? canvas.getViewportRect();
  if (!rect || rect.width < 10 || rect.height < 10) return;

  const host = document.getElementById('bhumeasure-shadow-host');
  const prevVisibility = host ? host.style.visibility : '';
  if (host) host.style.visibility = 'hidden';

  try {
    await new Promise((r) => window.requestAnimationFrame(() => r(undefined)));
    await new Promise((r) => window.setTimeout(r, 40));
    const resp = (await chrome.runtime.sendMessage({
      type: 'CAPTURE_MAP_SNAPSHOT',
    })) as { dataUrl?: string; error?: string } | undefined;

    if (!resp?.dataUrl) {
      throw new Error(resp?.error ?? 'Snapshot capture failed');
    }

    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Failed to decode snapshot image'));
      image.src = resp.dataUrl!;
    });

    const dpr = window.devicePixelRatio || 1;
    const sx = Math.max(0, Math.round(rect.left * dpr));
    const sy = Math.max(0, Math.round(rect.top * dpr));
    const sw = Math.min(img.width - sx, Math.round(rect.width * dpr));
    const sh = Math.min(img.height - sy, Math.round(rect.height * dpr));
    if (sw < 10 || sh < 10) return;

    const outCanvas = document.createElement('canvas');
    outCanvas.width = sw;
    outCanvas.height = sh;
    const ctx = outCanvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);

    const link = document.createElement('a');
    link.download = plotNo
      ? `bhumitra-map-plot-${plotNo}.png`
      : 'bhumitra-map-snapshot.png';
    link.href = outCanvas.toDataURL('image/png');
    link.click();
  } catch {
    // Fallback: composite all untainted OpenLayers map canvases + Konva overlay
    const outCanvas = document.createElement('canvas');
    outCanvas.width = Math.max(1, Math.round(rect.width));
    outCanvas.height = Math.max(1, Math.round(rect.height));
    const ctx = outCanvas.getContext('2d');
    let drewMap = false;

    if (ctx) {
      ctx.fillStyle = '#f8e6c2';
      ctx.fillRect(0, 0, outCanvas.width, outCanvas.height);

      const olCanvases = Array.from(
        document.querySelectorAll<HTMLCanvasElement>('.ol-viewport canvas')
      );
      for (const olCanvas of olCanvases) {
        try {
          // Test if this layer canvas is untainted before drawing onto export canvas
          const probe = document.createElement('canvas');
          probe.width = 1;
          probe.height = 1;
          const pCtx = probe.getContext('2d');
          pCtx?.drawImage(olCanvas, 0, 0, 1, 1, 0, 0, 1, 1);
          probe.toDataURL();

          ctx.drawImage(olCanvas, 0, 0, outCanvas.width, outCanvas.height);
          drewMap = true;
        } catch {
          // Skip cross-origin tainted layer (e.g., external satellite tiles)
        }
      }

      const overlayUrl = canvas.exportSnapshotDataUrl();
      if (overlayUrl) {
        const overlayImg = await new Promise<HTMLImageElement | null>((res) => {
          const im = new Image();
          im.onload = () => res(im);
          im.onerror = () => res(null);
          im.src = overlayUrl;
        });
        if (overlayImg) {
          ctx.drawImage(overlayImg, 0, 0, outCanvas.width, outCanvas.height);
        }
      }

      if (drewMap) {
        const link = document.createElement('a');
        link.download = plotNo
          ? `bhumitra-map-plot-${plotNo}.png`
          : 'bhumitra-map-snapshot.png';
        link.href = outCanvas.toDataURL('image/png');
        link.click();
        return;
      }
    }

    const fallbackUrl = canvas.exportSnapshotDataUrl();
    if (fallbackUrl) {
      const link = document.createElement('a');
      link.download = plotNo
        ? `bhumitra-overlay-plot-${plotNo}.png`
        : 'bhumitra-overlay.png';
      link.href = fallbackUrl;
      link.click();
    }
  } finally {
    if (host) host.style.visibility = prevVisibility;
  }
}

function bootstrapContentScript(): void {
  injectPageBridge();
  const { root } = mountShadowUi();

  const state: AppState = {
    scale: 'METRIC_1_4000',
    displayUnit: 'meters',
    puccaBighaSqM: 2529.285264,
    kachchaBighaSqM: 843.095088,
    projection: 'EPSG:32644',
    resolutionMetersPerPx: 0.5,
    mapConnected: false,
    hasVectorFeatures: false,
    mode: 'IDLE',
    selectorEnabled: true,
    magneticEnabled: true,
    zoomLocked: false,
    manualResolutionActive: false,
    pointerSizePx: 14,
    eraserSizePx: 14,
    result: { mode: 'IDLE', pointCount: 0 },
  };

  let engine = new GuniyaEngine({
    scale: state.scale,
    puccaBighaSqMeters: state.puccaBighaSqM,
    kachchaBighaSqMeters: state.kachchaBighaSqM,
  });

  const canvas = new MagneticCanvasController(engine, (result) => {
    state.result = result;
    render();
  });

  const updateSelectedPlotArea = (): void => {
    if (state.selectedPlotInfo?.areaHectares !== undefined) {
      state.selectedPlotArea = engine.convertAreaFromSqMeters(
        state.selectedPlotInfo.areaHectares * 10000
      );
    } else {
      state.selectedPlotArea = undefined;
    }
  };

  const persistSettings = (): void => {
    chrome.runtime
      .sendMessage({
        type: 'SAVE_SETTINGS',
        payload: {
          scale: state.scale,
          puccaBighaSqMeters: state.puccaBighaSqM,
          kachchaBighaSqMeters: state.kachchaBighaSqM,
          snapTolerancePx: state.pointerSizePx,
          showVirtualGuniya: false,
          hudVisible: true,
        },
      })
      .catch(() => {
        // Ignore if extension context reloaded
      });
  };

  const rebuildEngine = (): void => {
    engine = new GuniyaEngine({
      scale: state.scale,
      puccaBighaSqMeters: state.puccaBighaSqM,
      kachchaBighaSqMeters: state.kachchaBighaSqM,
    });
    canvas.setEngine(engine);
    updateSelectedPlotArea();
  };

  const render = (): void => {
    root.render(
      React.createElement(ShadowRootApp, {
        scale: state.scale,
        displayUnit: state.displayUnit,
        puccaBighaSqM: state.puccaBighaSqM,
        kachchaBighaSqM: state.kachchaBighaSqM,
        projection: state.projection,
        resolutionMetersPerPx: state.resolutionMetersPerPx,
        mapConnected: state.mapConnected,
        hasVectorFeatures: state.hasVectorFeatures,
        mode: state.mode,
        selectorEnabled: state.selectorEnabled,
        magneticEnabled: state.magneticEnabled,
        zoomLocked: state.zoomLocked,
        manualResolutionActive: state.manualResolutionActive,
        pointerSizePx: state.pointerSizePx,
        eraserSizePx: state.eraserSizePx,
        result: state.result,
        selectedPlotInfo: state.selectedPlotInfo,
        selectedPlotArea: state.selectedPlotArea,
        onModeChange: (mode) => {
          if (!state.selectorEnabled) return;
          state.mode = mode;
          canvas.setMode(mode);
          render();
        },
        onSelectorToggle: (enabled) => {
          state.selectorEnabled = enabled;
          if (!enabled) {
            state.mode = 'IDLE';
            canvas.clearPoints();
            canvas.setMode('IDLE');
          }
          render();
        },
        onMagneticToggle: (enabled) => {
          state.magneticEnabled = enabled;
          canvas.setMagneticEnabled(enabled);
          render();
        },
        onZoomLockToggle: (locked) => {
          state.zoomLocked = locked;
          canvas.setZoomLocked(locked);
          render();
        },
        onApplyManualCalibration: (pixelDist, knownVal, unit) => {
          const knownMeters = engine.convertLength(knownVal, unit, 8).meters;
          const manualRes = knownMeters / Math.max(1, pixelDist);
          state.manualResolutionActive = true;
          state.resolutionMetersPerPx = manualRes;
          state.mode = 'IDLE';
          canvas.setManualResolution(manualRes);
          canvas.setMode('IDLE');
          render();
        },
        onResetManualCalibration: () => {
          state.manualResolutionActive = false;
          canvas.setManualResolution(null);
          render();
        },
        onPointerSizeChange: (px) => {
          state.pointerSizePx = px;
          canvas.setSnapTolerance(px);
          persistSettings();
          render();
        },
        onEraserSizeChange: (px) => {
          state.eraserSizePx = px;
          canvas.setEraserSize(px);
          render();
        },
        onClear: () => {
          canvas.clearPoints();
        },
        onScaleChange: (scale) => {
          state.scale = scale;
          rebuildEngine();
          persistSettings();
          render();
        },
        onDisplayUnitChange: (unit) => {
          state.displayUnit = unit;
          canvas.setDisplayUnit(unit);
          render();
        },
        onBighaConfigChange: (pucca, kachcha) => {
          state.puccaBighaSqM = pucca;
          state.kachchaBighaSqM = kachcha;
          rebuildEngine();
          persistSettings();
          render();
        },
        onExportPdf: () => {
          exportMeasurementPdf({
            scale: state.scale,
            projection: state.projection,
            khasraNo: state.result.khasraNo ?? state.selectedPlotInfo?.plotNo,
            polygonReport: state.result.polygonReport,
            widthMeasurement: state.result.widthMeasurement,
            polylineReport: state.result.polylineReport,
            overlayDataUrl: canvas.exportSnapshotDataUrl(),
          });
        },
        onTakeSnapshot: (rect) => {
          void downloadCroppedMapSnapshot(
            canvas,
            rect,
            state.result.khasraNo ?? state.selectedPlotInfo?.plotNo
          );
        },
      })
    );
  };

  window.addEventListener('message', (event: MessageEvent) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const data = event.data as BridgeMessage | undefined;
    if (!data || data.source !== BRIDGE_SOURCE_PAGE) return;

    if (data.type === 'MAP_STATE') {
      const mapState: MapViewportState = data.payload;
      if (
        !mapState ||
        !Number.isFinite(mapState.resolution) ||
        mapState.resolution <= 0 ||
        !Array.isArray(mapState.extent) ||
        mapState.extent.length !== 4 ||
        !mapState.extent.every(Number.isFinite)
      ) {
        return;
      }
      state.mapConnected = true;
      state.projection = String(mapState.projection || 'EPSG:3857').slice(0, 64);
      if (!state.manualResolutionActive) {
        state.resolutionMetersPerPx = mapState.resolution;
      }
      state.hasVectorFeatures = Boolean(mapState.hasVectorFeatures);
      canvas.updateMapState(mapState);
      render();
    } else if (data.type === 'PLOT_FEATURES') {
      const rawFeatures = Array.isArray(data.payload?.features)
        ? data.payload.features.slice(0, 2000)
        : [];
      const features: PlotFeatureData[] = rawFeatures.filter(
        (f) =>
          f &&
          Array.isArray(f.pixelRing) &&
          f.pixelRing.length >= 3 &&
          f.pixelRing.length <= 5000 &&
          Array.isArray(f.mapRing) &&
          f.mapRing.length >= 3
      );
      state.hasVectorFeatures = features.length > 0;
      canvas.updateFeatures(features);
      render();
    } else if (data.type === 'SELECTED_PLOT_INFO') {
      const payload = data.payload;
      if (!payload || typeof payload !== 'object') return;
      state.selectedPlotInfo = {
        plotNo:
          typeof payload.plotNo === 'string'
            ? payload.plotNo.slice(0, 48)
            : undefined,
        khataNo:
          typeof payload.khataNo === 'string'
            ? payload.khataNo.slice(0, 48)
            : undefined,
        areaHectares:
          typeof payload.areaHectares === 'number' &&
          Number.isFinite(payload.areaHectares) &&
          payload.areaHectares >= 0
            ? payload.areaHectares
            : undefined,
      };
      canvas.setOfficialPlotInfo(state.selectedPlotInfo);
      updateSelectedPlotArea();
      render();

      if (state.selectorEnabled) {
        window.setTimeout(() => {
          if (state.selectorEnabled && state.mode === 'IDLE') {
            canvas.autoSelectOrangePlot();
          }
        }, 400);
      }
    }
  });

  chrome.runtime
    .sendMessage({ type: 'GET_SETTINGS' })
    .then((saved) => {
      if (saved?.scale) {
        state.scale = saved.scale;
        state.puccaBighaSqM = saved.puccaBighaSqMeters ?? state.puccaBighaSqM;
        state.kachchaBighaSqM =
          saved.kachchaBighaSqMeters ?? state.kachchaBighaSqM;
        if (typeof saved.snapTolerancePx === 'number') {
          state.pointerSizePx = saved.snapTolerancePx;
          canvas.setSnapTolerance(saved.snapTolerancePx);
        }
        rebuildEngine();
        render();
      }
    })
    .catch(() => {
      // Extension context may be reloaded during dev
    });

  render();
}

bootstrapContentScript();
