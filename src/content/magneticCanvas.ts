import Konva from 'konva';
import type {
  MapViewportState,
  PlotFeatureData,
  SelectedPlotInfo,
} from './bridgeTypes';
import {
  findNearestRasterEdge,
  findNearestRasterJunction,
} from './opencvFallback';
import {
  findOrangePlotSeedPixel,
  pointInPolygon,
  selectPlotRegionAtPixel,
} from './rasterRegionSelect';
import {
  formatLengthByUnit,
  GuniyaEngine,
  type DisplayUnit,
  type LengthMeasurement,
  type PolygonReport,
} from '../core/guniyaEngine';
import { ensureClosedRing, ringToWgs84, toWgs84 } from '../core/projections';

export type { DisplayUnit };

export type MeasurementMode =
  | 'IDLE'
  | 'POLYGON'
  | 'WIDTH'
  | 'POLYLINE'
  | 'RECTANGLE'
  | 'SQUARE'
  | 'MAGIC_WAND'
  | 'CALIBRATE'
  | 'PENCIL'
  | 'ERASER';

export interface PolylineReport {
  segments: LengthMeasurement[];
  total: LengthMeasurement;
}

export interface MeasurementResultEvent {
  mode: MeasurementMode;
  polygonReport?: PolygonReport;
  widthMeasurement?: LengthMeasurement;
  polylineReport?: PolylineReport;
  calibrationPixelDist?: number;
  khasraNo?: string;
  pointCount: number;
}

interface SnapResult {
  pixel: [number, number];
  mapCoord: [number, number];
  snapped: boolean;
  snapKind: 'vertex' | 'junction' | 'edge' | 'raster' | 'exact-pin' | 'none';
}

function projectPointToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): { x: number; y: number; t: number; dist: number } {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    return { x: ax, y: ay, t: 0, dist: Math.hypot(px - ax, py - ay) };
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  const x = ax + t * dx;
  const y = ay + t * dy;
  return { x, y, t, dist: Math.hypot(px - x, py - y) };
}

export class MagneticCanvasController {
  private container: HTMLDivElement;
  private stage: Konva.Stage;
  private overlayLayer: Konva.Layer;
  private snapIndicator: Konva.Circle;
  private previewRect: Konva.Line;
  private mode: MeasurementMode = 'IDLE';
  private lastShapeWasPolygon = false;
  private isOfficialPlotSelection = false;
  private displayUnit: DisplayUnit = 'meters';
  private officialPlotInfo?: SelectedPlotInfo;
  private lastKhatauniScaleFactor = 1;
  private manualResolutionMetersPerPx: number | null = null;
  private magneticEnabled = true;
  private isErasing = false;
  private zoomLocked = false;
  private wheelBlocker = (e: WheelEvent): void => {
    const target = e.target as HTMLElement | null;
    if (
      target?.closest('.ol-viewport') ||
      target?.closest('#bhumeasure-konva-overlay')
    ) {
      e.preventDefault();
      e.stopPropagation();
    }
  };
  private zoomBtnBlocker = (e: MouseEvent): void => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('.ol-zoom-in, .ol-zoom-out, .ol-zoom')) {
      e.preventDefault();
      e.stopPropagation();
    }
  };
  private mapState: MapViewportState | null = null;
  private features: PlotFeatureData[] = [];
  private activePoints: Array<{ pixel: [number, number]; mapCoord: [number, number] }> = [];
  private freehandStrokes: Array<[number, number][]> = [];
  private activeStroke: [number, number][] | null = null;
  private boxAnchor: { pixel: [number, number]; mapCoord: [number, number] } | null = null;
  private snapTolerancePx = 14;
  private eraserSizePx = 14;
  private engine: GuniyaEngine;
  private onResult: (result: MeasurementResultEvent) => void;
  private selectedKhasraNo?: string;

  constructor(
    engine: GuniyaEngine,
    onResult: (result: MeasurementResultEvent) => void
  ) {
    this.engine = engine;
    this.onResult = onResult;

    this.container = document.createElement('div');
    this.container.id = 'bhumeasure-konva-overlay';
    Object.assign(this.container.style, {
      position: 'fixed',
      left: '0px',
      top: '0px',
      width: '0px',
      height: '0px',
      zIndex: '2147483640',
      pointerEvents: 'none',
    });
    document.body.appendChild(this.container);

    this.stage = new Konva.Stage({
      container: this.container,
      width: 1,
      height: 1,
    });

    this.overlayLayer = new Konva.Layer();
    this.stage.add(this.overlayLayer);

    this.previewRect = new Konva.Line({
      points: [],
      stroke: '#38bdf8',
      strokeWidth: 2,
      dash: [6, 4],
      closed: true,
      fill: 'rgba(56, 189, 248, 0.12)',
      visible: false,
      listening: false,
    });
    this.overlayLayer.add(this.previewRect);

    this.snapIndicator = new Konva.Circle({
      radius: 7,
      stroke: '#0ea5e9',
      strokeWidth: 2,
      fill: 'rgba(14, 165, 233, 0.25)',
      visible: false,
      listening: false,
    });
    this.overlayLayer.add(this.snapIndicator);

    this.bindStageEvents();
  }

  public setEngine(engine: GuniyaEngine): void {
    this.engine = engine;
    this.recomputeAndEmit();
    this.redrawShapes();
  }

  public setManualResolution(metersPerPx: number | null): void {
    this.manualResolutionMetersPerPx =
      metersPerPx !== null && Number.isFinite(metersPerPx) && metersPerPx > 0
        ? metersPerPx
        : null;
    if (this.mapState && this.manualResolutionMetersPerPx !== null) {
      this.applyManualResolutionToExtent(this.mapState);
    }
    this.recomputeAndEmit();
    this.redrawShapes();
  }

  private applyManualResolutionToExtent(state: MapViewportState): void {
    if (this.manualResolutionMetersPerPx === null) return;
    const { width, height } = state.viewportRect;
    const cx = (state.extent[0] + state.extent[2]) / 2;
    const cy = (state.extent[1] + state.extent[3]) / 2;
    const halfW = (width * this.manualResolutionMetersPerPx) / 2;
    const halfH = (height * this.manualResolutionMetersPerPx) / 2;
    state.resolution = this.manualResolutionMetersPerPx;
    state.extent = [cx - halfW, cy - halfH, cx + halfW, cy + halfH];
  }

  public setDisplayUnit(unit: DisplayUnit): void {
    this.displayUnit = unit;
    this.redrawShapes();
  }

  public setOfficialPlotInfo(info?: SelectedPlotInfo): void {
    this.officialPlotInfo = info;
    if (this.isOfficialPlotSelection && this.activePoints.length >= 3) {
      this.recomputeAndEmit();
      this.redrawShapes();
    }
  }

  /**
   * Return candidate OpenLayers canvases ordered top-down, excluding the bottom
   * base/satellite layer when a top cadastral layer exists (prevents tainted-canvas SecurityError).
   */
  private getCadastralCanvases(): HTMLCanvasElement[] {
    const all = Array.from(
      document.querySelectorAll<HTMLCanvasElement>('.ol-viewport canvas')
    );
    if (all.length <= 1) return all;
    return all.slice(1).reverse();
  }

  /**
   * Automatically detect and trace an orange-highlighted selected plot on the map canvas.
   */
  public autoSelectOrangePlot(): boolean {
    const canvases = this.getCadastralCanvases();

    for (const olCanvas of canvases) {
      const seed = findOrangePlotSeedPixel(olCanvas);
      if (!seed) continue;

      const ringPx = selectPlotRegionAtPixel(olCanvas, seed[0], seed[1], 45);
      if (ringPx && ringPx.length >= 3) {
        this.lastShapeWasPolygon = true;
        this.isOfficialPlotSelection = true;
        this.selectedKhasraNo = this.officialPlotInfo?.plotNo;
        this.activePoints = ringPx.map((p) => ({
          pixel: p,
          mapCoord: this.pixelToMapCoord(p),
        }));
        this.recomputeAndEmit();
        this.redrawShapes();
        return true;
      }
    }
    return false;
  }

  public setMagneticEnabled(enabled: boolean): void {
    this.magneticEnabled = enabled;
    if (!enabled) {
      this.snapIndicator.stroke('#94a3b8');
      this.overlayLayer.batchDraw();
    }
  }

  public setZoomLocked(locked: boolean): void {
    if (this.zoomLocked === locked) return;
    this.zoomLocked = locked;
    if (locked) {
      window.addEventListener('wheel', this.wheelBlocker, {
        capture: true,
        passive: false,
      });
      window.addEventListener('click', this.zoomBtnBlocker, { capture: true });
    } else {
      window.removeEventListener('wheel', this.wheelBlocker, { capture: true });
      window.removeEventListener('click', this.zoomBtnBlocker, { capture: true });
    }
  }

  public setSnapTolerance(px: number): void {
    this.snapTolerancePx = Math.max(2, Math.min(36, px));
    if (this.mode !== 'ERASER') {
      this.snapIndicator.radius(Math.max(2, Math.round(this.snapTolerancePx * 0.6)));
    }
    this.redrawShapes();
    this.overlayLayer.batchDraw();
  }

  public setEraserSize(px: number): void {
    this.eraserSizePx = Math.max(2, Math.min(40, px));
    if (this.mode === 'ERASER') {
      this.snapIndicator.radius(this.eraserSizePx);
    }
    this.overlayLayer.batchDraw();
  }

  public setMode(mode: MeasurementMode): void {
    this.mode = mode;
    if (
      mode === 'POLYGON' ||
      mode === 'RECTANGLE' ||
      mode === 'SQUARE' ||
      mode === 'MAGIC_WAND'
    ) {
      this.lastShapeWasPolygon = true;
    } else if (mode === 'WIDTH' || mode === 'POLYLINE') {
      this.lastShapeWasPolygon = false;
    }
    this.boxAnchor = null;
    this.previewRect.visible(false);
    this.container.style.pointerEvents = mode === 'IDLE' ? 'none' : 'auto';
    this.container.style.cursor =
      mode === 'IDLE'
        ? 'default'
        : mode === 'MAGIC_WAND'
        ? 'cell'
        : mode === 'ERASER'
        ? 'none'
        : 'crosshair';
    if (mode !== 'IDLE') {
      this.clearPoints();
    } else {
      this.snapIndicator.visible(false);
      this.overlayLayer.batchDraw();
    }
  }

  public clearPoints(): void {
    this.activePoints = [];
    this.freehandStrokes = [];
    this.activeStroke = null;
    this.boxAnchor = null;
    this.isOfficialPlotSelection = false;
    this.lastKhatauniScaleFactor = 1;
    this.previewRect.visible(false);
    this.selectedKhasraNo = undefined;
    this.redrawShapes();
    this.onResult({
      mode: this.mode,
      pointCount: 0,
    });
  }

  public updateMapState(state: MapViewportState): void {
    if (this.manualResolutionMetersPerPx !== null) {
      this.applyManualResolutionToExtent(state);
    }
    this.mapState = state;
    const { left, top, width, height } = state.viewportRect;
    Object.assign(this.container.style, {
      left: `${left}px`,
      top: `${top}px`,
      width: `${width}px`,
      height: `${height}px`,
    });
    this.stage.width(Math.max(1, Math.round(width)));
    this.stage.height(Math.max(1, Math.round(height)));

    this.activePoints = this.activePoints.map((pt) => ({
      mapCoord: pt.mapCoord,
      pixel: this.mapCoordToPixel(pt.mapCoord),
    }));
    if (this.boxAnchor) {
      this.boxAnchor = {
        mapCoord: this.boxAnchor.mapCoord,
        pixel: this.mapCoordToPixel(this.boxAnchor.mapCoord),
      };
    }
    this.redrawShapes();
  }

  public updateFeatures(features: PlotFeatureData[]): void {
    this.features = features;
  }

  public exportSnapshotDataUrl(): string | null {
    try {
      return this.stage.toDataURL({ pixelRatio: 2 });
    } catch {
      return null;
    }
  }

  public getViewportRect(): {
    left: number;
    top: number;
    width: number;
    height: number;
  } | null {
    if (this.mapState?.viewportRect) {
      return this.mapState.viewportRect;
    }
    const olViewport = document.querySelector<HTMLElement>('.ol-viewport');
    if (!olViewport) return null;
    const r = olViewport.getBoundingClientRect();
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  }

  public destroy(): void {
    this.setZoomLocked(false);
    this.stage.destroy();
    this.container.remove();
  }

  private pixelToMapCoord(px: [number, number]): [number, number] {
    if (!this.mapState) return px;
    const [minX, minY, maxX, maxY] = this.mapState.extent;
    const { width, height } = this.mapState.viewportRect;
    const x = minX + (px[0] / Math.max(1, width)) * (maxX - minX);
    const y = maxY - (px[1] / Math.max(1, height)) * (maxY - minY);
    return [x, y];
  }

  private mapCoordToPixel(coord: [number, number]): [number, number] {
    if (!this.mapState) return coord;
    const [minX, minY, maxX, maxY] = this.mapState.extent;
    const { width, height } = this.mapState.viewportRect;
    const px = ((coord[0] - minX) / (maxX - minX || 1)) * width;
    const py = ((maxY - coord[1]) / (maxY - minY || 1)) * height;
    return [px, py];
  }

  private buildBoxCorners(
    anchorPx: [number, number],
    currentPx: [number, number],
    isSquare: boolean
  ): [number, number][] {
    const dx = currentPx[0] - anchorPx[0];
    const dy = currentPx[1] - anchorPx[1];
    let endX = currentPx[0];
    let endY = currentPx[1];

    if (isSquare) {
      const side = Math.max(Math.abs(dx), Math.abs(dy));
      endX = anchorPx[0] + (dx >= 0 ? side : -side);
      endY = anchorPx[1] + (dy >= 0 ? side : -side);
    }

    return [
      [anchorPx[0], anchorPx[1]],
      [endX, anchorPx[1]],
      [endX, endY],
      [anchorPx[0], endY],
    ];
  }

  private async resolveSnap(
    px: [number, number],
    ctrlKey = false
  ): Promise<SnapResult> {
    if (ctrlKey) {
      return {
        pixel: px,
        mapCoord: this.pixelToMapCoord(px),
        snapped: false,
        snapKind: 'exact-pin',
      };
    }

    if (!this.magneticEnabled || this.mode === 'MAGIC_WAND') {
      return {
        pixel: px,
        mapCoord: this.pixelToMapCoord(px),
        snapped: false,
        snapKind: 'none',
      };
    }

    let bestVertexDist = this.snapTolerancePx;
    let bestVertex: { pixel: [number, number]; mapCoord: [number, number] } | null =
      null;

    // 1. Magnetic vertex snap
    for (const feat of this.features) {
      for (let i = 0; i < feat.pixelRing.length; i++) {
        const vPx = feat.pixelRing[i];
        const dist = Math.hypot(px[0] - vPx[0], px[1] - vPx[1]);
        if (dist <= bestVertexDist) {
          bestVertexDist = dist;
          bestVertex = {
            pixel: [vPx[0], vPx[1]],
            mapCoord: feat.mapRing[i],
          };
        }
      }
    }

    if (bestVertex) {
      return {
        pixel: bestVertex.pixel,
        mapCoord: bestVertex.mapCoord,
        snapped: true,
        snapKind: 'vertex',
      };
    }

    // 2. Raster 2/3/4-line junction snap (when no vector features are present)
    const canvases = this.getCadastralCanvases();
    if (this.features.length === 0) {
      for (const olCanvas of canvases) {
        const junctionSnap = findNearestRasterJunction(
          olCanvas,
          px[0],
          px[1],
          this.snapTolerancePx
        );
        if (junctionSnap) {
          const snappedPx: [number, number] = [junctionSnap.x, junctionSnap.y];
          return {
            pixel: snappedPx,
            mapCoord: this.pixelToMapCoord(snappedPx),
            snapped: true,
            snapKind: 'junction',
          };
        }
      }
    }

    // 3. Magnetic edge snap
    let bestEdgeDist = this.snapTolerancePx;
    let bestEdgePx: [number, number] | null = null;
    for (const feat of this.features) {
      for (let i = 0; i < feat.pixelRing.length - 1; i++) {
        const a = feat.pixelRing[i];
        const b = feat.pixelRing[i + 1];
        const proj = projectPointToSegment(px[0], px[1], a[0], a[1], b[0], b[1]);
        if (proj.dist <= bestEdgeDist) {
          bestEdgeDist = proj.dist;
          bestEdgePx = [proj.x, proj.y];
        }
      }
    }

    if (bestEdgePx) {
      return {
        pixel: bestEdgePx,
        mapCoord: this.pixelToMapCoord(bestEdgePx),
        snapped: true,
        snapKind: 'edge',
      };
    }

    // 4. Raster edge fallback when no junction or vector features are present
    if (this.features.length === 0) {
      for (const olCanvas of canvases) {
        const rasterSnap = await findNearestRasterEdge(
          olCanvas,
          px[0],
          px[1],
          this.snapTolerancePx
        );
        if (rasterSnap) {
          const snappedPx: [number, number] = [rasterSnap.x, rasterSnap.y];
          return {
            pixel: snappedPx,
            mapCoord: this.pixelToMapCoord(snappedPx),
            snapped: true,
            snapKind: 'raster',
          };
        }
      }
    }

    return {
      pixel: px,
      mapCoord: this.pixelToMapCoord(px),
      snapped: false,
      snapKind: 'none',
    };
  }

  private handleMagicWandClick(px: [number, number]): void {
    // 1. Check vector features first
    for (const feat of this.features) {
      if (feat.pixelRing.length >= 3 && pointInPolygon(px, feat.pixelRing)) {
        this.isOfficialPlotSelection = true;
        this.selectedKhasraNo = feat.khasraNo ?? this.officialPlotInfo?.plotNo;
        this.activePoints = feat.pixelRing.map((p, idx) => ({
          pixel: p,
          mapCoord: feat.mapRing[idx] ?? this.pixelToMapCoord(p),
        }));
        this.recomputeAndEmit();
        this.redrawShapes();
        return;
      }
    }

    // 2. Flood-fill orange / plot region on untainted raster layer canvases (top-down)
    const canvases = this.getCadastralCanvases();
    let ringPx: [number, number][] | null = null;
    for (const olCanvas of canvases) {
      ringPx = selectPlotRegionAtPixel(olCanvas, px[0], px[1], 45);
      if (ringPx && ringPx.length >= 3) break;
    }
    if (!ringPx || ringPx.length < 3) return;

    this.isOfficialPlotSelection = true;
    this.selectedKhasraNo = this.officialPlotInfo?.plotNo;
    this.activePoints = ringPx.map((p) => ({
      pixel: p,
      mapCoord: this.pixelToMapCoord(p),
    }));
    this.recomputeAndEmit();
    this.redrawShapes();
  }

  private eraseAtPixel(px: [number, number]): void {
    const eraseRadius = this.eraserSizePx;
    let changed = false;

    // 1. Partially erase only the points inside eraseRadius, splitting strokes cleanly
    const nextStrokes: Array<[number, number][]> = [];
    for (const stroke of this.freehandStrokes) {
      let currentSegment: [number, number][] = [];
      for (const mc of stroke) {
        const sPx = this.mapCoordToPixel(mc);
        const inside = Math.hypot(sPx[0] - px[0], sPx[1] - px[1]) <= eraseRadius;
        if (inside) {
          changed = true;
          if (currentSegment.length >= 2) {
            nextStrokes.push(currentSegment);
          }
          currentSegment = [];
        } else {
          currentSegment.push(mc);
        }
      }
      if (currentSegment.length >= 2) {
        nextStrokes.push(currentSegment);
      }
    }
    if (changed) {
      this.freehandStrokes = nextStrokes;
    }

    // 2. Erase any measurement vertex intersecting the eraser radius
    const keptPoints = this.activePoints.filter((pt) => {
      const hit = Math.hypot(pt.pixel[0] - px[0], pt.pixel[1] - px[1]) <= eraseRadius;
      if (hit) changed = true;
      return !hit;
    });
    if (keptPoints.length !== this.activePoints.length) {
      this.activePoints = keptPoints;
      this.recomputeAndEmit();
    }

    if (changed) {
      this.redrawShapes();
    }
  }

  private bindStageEvents(): void {
    this.stage.on('mousedown', () => {
      const pos = this.stage.getPointerPosition();
      if (!pos) return;
      if (this.mode === 'PENCIL') {
        this.activeStroke = [this.pixelToMapCoord([pos.x, pos.y])];
        this.redrawShapes();
      } else if (this.mode === 'ERASER') {
        this.isErasing = true;
        this.eraseAtPixel([pos.x, pos.y]);
      }
    });

    this.stage.on('mouseup mouseleave', () => {
      if (this.mode === 'ERASER') {
        this.isErasing = false;
        return;
      }
      if (this.mode !== 'PENCIL' || !this.activeStroke) return;
      if (this.activeStroke.length >= 2) {
        this.freehandStrokes.push(this.activeStroke);
      }
      this.activeStroke = null;
      this.redrawShapes();
    });

    this.stage.on('mousemove', async (e) => {
      if (this.mode === 'IDLE') return;
      const pos = this.stage.getPointerPosition();
      if (!pos) return;

      if (this.mode === 'PENCIL') {
        this.snapIndicator.visible(false);
        if (this.activeStroke && this.activeStroke.length > 0) {
          const lastCoord = this.activeStroke[this.activeStroke.length - 1];
          const lastPx = this.mapCoordToPixel(lastCoord);
          const distPx = Math.hypot(pos.x - lastPx[0], pos.y - lastPx[1]);
          if (distPx >= 3) {
            // Densify every ~4px so partial eraser can cut/erase any exact spot
            const steps = Math.max(1, Math.floor(distPx / 4));
            for (let s = 1; s <= steps; s++) {
              const t = s / steps;
              const ix = lastPx[0] + (pos.x - lastPx[0]) * t;
              const iy = lastPx[1] + (pos.y - lastPx[1]) * t;
              this.activeStroke.push(this.pixelToMapCoord([ix, iy]));
            }
            this.redrawShapes();
          }
        }
        return;
      }

      if (this.mode === 'ERASER') {
        this.snapIndicator.position({ x: pos.x, y: pos.y });
        this.snapIndicator.radius(this.eraserSizePx);
        this.snapIndicator.stroke('#f43f5e');
        this.snapIndicator.visible(true);
        if (this.isErasing) {
          this.eraseAtPixel([pos.x, pos.y]);
        }
        this.overlayLayer.batchDraw();
        return;
      }

      this.snapIndicator.radius(Math.max(2, Math.round(this.snapTolerancePx * 0.6)));
      const snap = await this.resolveSnap([pos.x, pos.y], Boolean(e.evt.ctrlKey));

      this.snapIndicator.position({ x: snap.pixel[0], y: snap.pixel[1] });
      this.snapIndicator.stroke(
        snap.snapKind === 'exact-pin'
          ? '#06b6d4'
          : !this.magneticEnabled
          ? '#94a3b8'
          : snap.snapKind === 'vertex' || snap.snapKind === 'junction'
          ? '#10b981'
          : snap.snapKind === 'edge' || snap.snapKind === 'raster'
          ? '#f59e0b'
          : '#0ea5e9'
      );
      this.snapIndicator.visible(this.mode !== 'MAGIC_WAND');

      if (
        (this.mode === 'RECTANGLE' || this.mode === 'SQUARE') &&
        this.boxAnchor
      ) {
        const corners = this.buildBoxCorners(
          this.boxAnchor.pixel,
          snap.pixel,
          this.mode === 'SQUARE'
        );
        this.previewRect.points(corners.flatMap((c) => c));
        this.previewRect.visible(true);
      } else {
        this.previewRect.visible(false);
      }

      this.overlayLayer.batchDraw();
    });

    this.stage.on('click', async (e) => {
      if (this.mode === 'IDLE' || this.mode === 'PENCIL' || this.mode === 'ERASER') return;
      const pos = this.stage.getPointerPosition();
      if (!pos) return;

      if (this.mode === 'MAGIC_WAND') {
        this.handleMagicWandClick([pos.x, pos.y]);
        return;
      }

      const snap = await this.resolveSnap([pos.x, pos.y], Boolean(e.evt.ctrlKey));

      if (this.mode === 'WIDTH' || this.mode === 'CALIBRATE') {
        this.isOfficialPlotSelection = false;
        this.lastKhatauniScaleFactor = 1;
        if (this.activePoints.length >= 2) {
          this.activePoints = [];
        }
        this.activePoints.push({
          pixel: snap.pixel,
          mapCoord: snap.mapCoord,
        });
      } else if (this.mode === 'POLYGON' || this.mode === 'POLYLINE') {
        this.isOfficialPlotSelection = false;
        this.lastKhatauniScaleFactor = 1;
        this.activePoints.push({
          pixel: snap.pixel,
          mapCoord: snap.mapCoord,
        });
      } else if (this.mode === 'RECTANGLE' || this.mode === 'SQUARE') {
        this.isOfficialPlotSelection = false;
        this.lastKhatauniScaleFactor = 1;
        if (!this.boxAnchor) {
          this.activePoints = [];
          this.boxAnchor = { pixel: snap.pixel, mapCoord: snap.mapCoord };
          this.previewRect.points([]);
          this.previewRect.visible(false);
          this.redrawShapes();
          return;
        }
        const corners = this.buildBoxCorners(
          this.boxAnchor.pixel,
          snap.pixel,
          this.mode === 'SQUARE'
        );
        this.activePoints = corners.map((c) => ({
          pixel: c,
          mapCoord: this.pixelToMapCoord(c),
        }));
        this.boxAnchor = null;
        this.previewRect.visible(false);
      }

      this.redrawShapes();
      this.recomputeAndEmit();
    });
  }

  private redrawShapes(): void {
    const children = this.overlayLayer.getChildren().slice();
    for (const child of children) {
      if (child !== this.snapIndicator && child !== this.previewRect) {
        child.destroy();
      }
    }

    // Draw freehand pencil strokes (stored in mapCoords so they zoom/pan with map)
    const allStrokes = this.activeStroke
      ? [...this.freehandStrokes, this.activeStroke]
      : this.freehandStrokes;
    for (const stroke of allStrokes) {
      if (stroke.length < 2) continue;
      const flat = stroke.flatMap((mc) => this.mapCoordToPixel(mc));
      this.overlayLayer.add(
        new Konva.Line({
          points: flat,
          stroke: '#e11d48',
          strokeWidth: 2.5,
          lineCap: 'round',
          lineJoin: 'round',
          tension: 0.3,
          listening: false,
        })
      );
    }

    if (this.activePoints.length === 0) {
      this.overlayLayer.batchDraw();
      return;
    }

    const flatPts = this.activePoints.flatMap((p) => p.pixel);
    const isClosedPolygon =
      this.lastShapeWasPolygon && this.activePoints.length >= 3;

    const strokeColor =
      this.mode === 'WIDTH' || this.mode === 'POLYLINE'
        ? '#f97316'
        : this.mode === 'MAGIC_WAND'
        ? '#10b981'
        : '#0284c7';

    const fillColor =
      this.mode === 'MAGIC_WAND'
        ? 'rgba(16, 185, 129, 0.22)'
        : 'rgba(14, 165, 233, 0.16)';

    const line = new Konva.Line({
      points: flatPts,
      stroke: strokeColor,
      strokeWidth: 2.5,
      closed: isClosedPolygon,
      fill: isClosedPolygon ? fillColor : undefined,
      listening: false,
    });
    this.overlayLayer.add(line);

    const vertexRadius = Math.max(2, Math.min(9, Math.round(this.snapTolerancePx * 0.32)));
    for (const pt of this.activePoints) {
      this.overlayLayer.add(
        new Konva.Circle({
          x: pt.pixel[0],
          y: pt.pixel[1],
          radius: vertexRadius,
          fill: '#ffffff',
          stroke: strokeColor,
          strokeWidth: 2,
          listening: false,
        })
      );
    }

    const projection = this.mapState?.projection ?? 'EPSG:32644';
    const pairCount = isClosedPolygon
      ? this.activePoints.length
      : this.activePoints.length - 1;

    // Skip micro-segment labels (< 8px) and avoid clutter on dense contours
    for (let i = 0; i < pairCount; i++) {
      const a = this.activePoints[i];
      const b = this.activePoints[(i + 1) % this.activePoints.length];
      const segPxLen = Math.hypot(b.pixel[0] - a.pixel[0], b.pixel[1] - a.pixel[1]);
      if (segPxLen < 8 || (this.mode === 'MAGIC_WAND' && pairCount > 8 && segPxLen < 24)) {
        continue;
      }

      const wgsA = toWgs84(a.mapCoord, projection);
      const wgsB = toWgs84(b.mapCoord, projection);
      const rawLen = this.engine.measurePointToPoint(wgsA, wgsB);
      const len =
        this.isOfficialPlotSelection && this.lastKhatauniScaleFactor !== 1
          ? this.engine.convertLengthFromMeters(
              rawLen.meters * this.lastKhatauniScaleFactor
            )
          : rawLen;

      const labelText = this.formatLengthLabel(len);

      const midX = (a.pixel[0] + b.pixel[0]) / 2;
      const midY = (a.pixel[1] + b.pixel[1]) / 2;

      const label = new Konva.Label({
        x: midX,
        y: midY,
        listening: false,
      });
      label.add(
        new Konva.Tag({
          fill: 'rgba(15, 23, 42, 0.85)',
          cornerRadius: 4,
        })
      );
      label.add(
        new Konva.Text({
          text: labelText,
          fontSize: 11,
          fontFamily: 'system-ui, sans-serif',
          fill: '#f8fafc',
          padding: 4,
        })
      );
      this.overlayLayer.add(label);
    }

    // Show Total pill at the last vertex for Multi-Point Line
    if (this.mode === 'POLYLINE' && this.activePoints.length >= 2) {
      let totalM = 0;
      for (let i = 0; i < this.activePoints.length - 1; i++) {
        const wgsA = toWgs84(this.activePoints[i].mapCoord, projection);
        const wgsB = toWgs84(this.activePoints[i + 1].mapCoord, projection);
        totalM += this.engine.measurePointToPoint(wgsA, wgsB).meters;
      }
      const totalLen = this.engine.convertLengthFromMeters(totalM);
      const lastPx = this.activePoints[this.activePoints.length - 1].pixel;
      const totalLabel = new Konva.Label({
        x: lastPx[0] + 8,
        y: lastPx[1] - 24,
        listening: false,
      });
      totalLabel.add(
        new Konva.Tag({
          fill: '#ea580c',
          cornerRadius: 4,
        })
      );
      totalLabel.add(
        new Konva.Text({
          text: `Total: ${this.formatLengthLabel(totalLen)}`,
          fontSize: 11,
          fontStyle: 'bold',
          fontFamily: 'system-ui, sans-serif',
          fill: '#ffffff',
          padding: 4,
        })
      );
      this.overlayLayer.add(totalLabel);
    }

    this.overlayLayer.batchDraw();
  }

  private recomputeAndEmit(): void {
    const projection = this.mapState?.projection ?? 'EPSG:32644';

    if (this.mode === 'CALIBRATE' && this.activePoints.length === 2) {
      const dx = this.activePoints[1].pixel[0] - this.activePoints[0].pixel[0];
      const dy = this.activePoints[1].pixel[1] - this.activePoints[0].pixel[1];
      this.onResult({
        mode: 'CALIBRATE',
        calibrationPixelDist: Math.hypot(dx, dy),
        pointCount: 2,
      });
      return;
    }

    if (this.mode === 'WIDTH' && this.activePoints.length === 2) {
      const wgsA = toWgs84(this.activePoints[0].mapCoord, projection);
      const wgsB = toWgs84(this.activePoints[1].mapCoord, projection);
      const widthMeasurement = this.engine.measurePointToPoint(wgsA, wgsB);
      this.onResult({
        mode: 'WIDTH',
        widthMeasurement,
        pointCount: 2,
      });
      return;
    }

    if (this.mode === 'POLYLINE' && this.activePoints.length >= 2) {
      const segments: LengthMeasurement[] = [];
      let totalMeters = 0;
      for (let i = 0; i < this.activePoints.length - 1; i++) {
        const wgsA = toWgs84(this.activePoints[i].mapCoord, projection);
        const wgsB = toWgs84(this.activePoints[i + 1].mapCoord, projection);
        const seg = this.engine.measurePointToPoint(wgsA, wgsB);
        segments.push(seg);
        totalMeters += seg.meters;
      }
      this.onResult({
        mode: 'POLYLINE',
        polylineReport: {
          segments,
          total: this.engine.convertLengthFromMeters(totalMeters),
        },
        pointCount: this.activePoints.length,
      });
      return;
    }

    if (
      (this.lastShapeWasPolygon ||
        this.mode === 'POLYGON' ||
        this.mode === 'RECTANGLE' ||
        this.mode === 'SQUARE' ||
        this.mode === 'MAGIC_WAND') &&
      this.activePoints.length >= 3
    ) {
      const mapRing = this.activePoints.map((p) => p.mapCoord);
      const wgsRing = ensureClosedRing(ringToWgs84(mapRing, projection));
      let polygonReport = this.engine.measurePolygon(wgsRing);

      const isClippedByViewport =
        this.mapState !== null &&
        this.activePoints.some((pt) => {
          const [px, py] = pt.pixel;
          const { width, height } = this.mapState!.viewportRect;
          return px <= 4 || py <= 4 || px >= width - 4 || py >= height - 4;
        });

      if (
        this.isOfficialPlotSelection &&
        !isClippedByViewport &&
        this.officialPlotInfo?.areaHectares !== undefined &&
        this.officialPlotInfo.areaHectares > 0
      ) {
        polygonReport = this.engine.scaleReportToTargetArea(
          polygonReport,
          this.officialPlotInfo.areaHectares * 10000
        );
        this.lastKhatauniScaleFactor = polygonReport.khatauniScaleFactor ?? 1;
      } else {
        this.lastKhatauniScaleFactor = 1;
      }

      this.onResult({
        mode: this.mode,
        polygonReport,
        khasraNo: this.selectedKhasraNo,
        pointCount: this.activePoints.length,
      });
      return;
    }

    this.onResult({
      mode: this.mode,
      pointCount: this.activePoints.length,
    });
  }

  private formatLengthLabel(len: LengthMeasurement): string {
    return formatLengthByUnit(len, this.displayUnit);
  }
}
