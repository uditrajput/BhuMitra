import {
  BRIDGE_SOURCE_PAGE,
  type MapViewportState,
  type PlotFeatureData,
  type SelectedPlotInfo,
} from './bridgeTypes';

// Minimal structural types for untyped OpenLayers globals on window
interface OlGeometryLike {
  getType(): string;
  getCoordinates(): unknown;
}

interface OlFeatureLike {
  getId?(): string | number | undefined;
  getGeometry?(): OlGeometryLike | null | undefined;
  getProperties?(): Record<string, unknown>;
}

interface OlSourceLike {
  getFeatures?(): OlFeatureLike[];
}

interface OlLayerLike {
  getSource?(): OlSourceLike | null | undefined;
}

interface OlViewLike {
  getResolution(): number | undefined;
  getProjection(): { getCode(): string } | undefined;
  getCenter(): [number, number] | undefined;
  calculateExtent(size?: [number, number]): [number, number, number, number];
  on(event: string, listener: () => void): void;
}

interface OlMapLike {
  getView(): OlViewLike | undefined;
  getSize(): [number, number] | undefined;
  getViewport(): HTMLElement | undefined;
  getLayers(): { getArray(): OlLayerLike[] } | undefined;
  getPixelFromCoordinate(coord: [number, number]): [number, number] | null;
  on(event: string, listener: () => void): void;
}

function postToContent(
  type: 'MAP_STATE' | 'PLOT_FEATURES' | 'NETWORK_GEO' | 'SELECTED_PLOT_INFO',
  payload: unknown
): void {
  window.postMessage(
    {
      source: BRIDGE_SOURCE_PAGE,
      type,
      payload,
    },
    window.location.origin
  );
}

function isOlMapLike(val: unknown): val is OlMapLike {
  if (!val || typeof val !== 'object') return false;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const obj = val as any;
  return (
    typeof obj.getView === 'function' &&
    typeof obj.getViewport === 'function' &&
    typeof obj.getPixelFromCoordinate === 'function'
  );
}

/**
 * Search React Fiber trees on an element for an OpenLayers Map reference.
 */
function findMapInReactFiber(startEl: Element): OlMapLike | null {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const el = startEl as any;
  const fiberKey = Object.keys(el).find(
    (k) =>
      k.startsWith('__reactFiber$') ||
      k.startsWith('__reactInternalInstance$') ||
      k.startsWith('__reactProps$')
  );
  if (!fiberKey) return null;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let fiber: any = el[fiberKey];
  const visited = new Set<unknown>();
  let depth = 0;

  while (fiber && depth < 40) {
    if (visited.has(fiber)) break;
    visited.add(fiber);

    const candidates = [
      fiber.stateNode,
      fiber.memoizedProps,
    ];
    for (const c of candidates) {
      if (isOlMapLike(c)) return c;
      if (c && typeof c === 'object') {
        for (const k of Object.keys(c)) {
          try {
            const v = c[k];
            if (isOlMapLike(v)) return v;
            if (v && typeof v === 'object' && 'current' in v && isOlMapLike(v.current)) {
              return v.current;
            }
          } catch {
            // Ignore getter errors
          }
        }
      }
    }

    // Walk React hooks linked list (useRef / useState / useMemo)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let hook: any = fiber.memoizedState;
    let hookSteps = 0;
    while (hook && typeof hook === 'object' && hookSteps < 30) {
      const val = hook.memoizedState;
      if (isOlMapLike(val)) return val;
      if (val && typeof val === 'object' && 'current' in val && isOlMapLike(val.current)) {
        return val.current;
      }
      hook = hook.next;
      hookSteps += 1;
    }

    fiber = fiber.return;
    depth += 1;
  }

  return null;
}

/**
 * Locate an active OpenLayers Map instance on the page without mutating page state.
 */
function findOpenLayersMap(): OlMapLike | null {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const win = window as any;
  const candidateKeys = ['map', 'olMap', 'bhunakshaMap', 'mainMap'];
  for (const key of candidateKeys) {
    if (isOlMapLike(win[key])) {
      return win[key];
    }
  }

  const viewport = document.querySelector('.ol-viewport');
  if (viewport) {
    let cur: Element | null = viewport;
    for (let i = 0; i < 25 && cur; i++) {
      for (const prop of Object.keys(cur)) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const val = (cur as any)[prop];
        if (isOlMapLike(val)) return val;
      }
      for (const sym of Object.getOwnPropertySymbols(cur)) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const val = (cur as any)[sym];
        if (isOlMapLike(val)) return val;
      }
      const fromFiber = findMapInReactFiber(cur);
      if (fromFiber) return fromFiber;
      cur = cur.parentElement;
    }
  }

  return null;
}

function extractExteriorRing(
  geom: OlGeometryLike
): [number, number][] | null {
  const type = geom.getType();
  const coords = geom.getCoordinates();
  if (type === 'Polygon' && Array.isArray(coords) && Array.isArray(coords[0])) {
    return coords[0] as [number, number][];
  }
  if (
    type === 'MultiPolygon' &&
    Array.isArray(coords) &&
    Array.isArray(coords[0]) &&
    Array.isArray(coords[0][0])
  ) {
    return coords[0][0] as [number, number][];
  }
  return null;
}

function emitMapSnapshot(map: OlMapLike): void {
  const view = map.getView();
  const viewport = map.getViewport();
  const size = map.getSize();
  if (!view || !viewport || !size) return;

  const resolution = view.getResolution();
  const center = view.getCenter();
  const projection = view.getProjection()?.getCode() ?? 'EPSG:3857';
  if (resolution === undefined || !center) return;

  const rect = viewport.getBoundingClientRect();
  const extent = view.calculateExtent(size);

  const features: PlotFeatureData[] = [];
  const layers = map.getLayers()?.getArray() ?? [];

  for (const layer of layers) {
    const source = layer.getSource?.();
    const rawFeatures = source?.getFeatures?.();
    if (!rawFeatures || rawFeatures.length === 0) continue;

    for (let idx = 0; idx < rawFeatures.length; idx++) {
      const feat = rawFeatures[idx];
      const geom = feat.getGeometry?.();
      if (!geom) continue;
      const ring = extractExteriorRing(geom);
      if (!ring || ring.length < 3) continue;

      const pixelRing: [number, number][] = [];
      let validPixels = true;
      for (const pt of ring) {
        const px = map.getPixelFromCoordinate(pt);
        if (!px || !Number.isFinite(px[0]) || !Number.isFinite(px[1])) {
          validPixels = false;
          break;
        }
        pixelRing.push([px[0], px[1]]);
      }
      if (!validPixels) continue;

      const rawProps = feat.getProperties?.() ?? {};
      const cleanProps: Record<string, string | number | boolean | null> = {};
      for (const [k, v] of Object.entries(rawProps)) {
        if (
          typeof v === 'string' ||
          typeof v === 'number' ||
          typeof v === 'boolean' ||
          v === null
        ) {
          cleanProps[k] = v;
        }
      }

      const khasraCandidate =
        cleanProps['khasra_no'] ??
        cleanProps['khasraNo'] ??
        cleanProps['plot_no'] ??
        cleanProps['gata_no'] ??
        cleanProps['label'];

      features.push({
        id: String(feat.getId?.() ?? `plot-${idx}`),
        khasraNo: khasraCandidate ? String(khasraCandidate) : undefined,
        projection,
        mapRing: ring,
        pixelRing,
        properties: cleanProps,
      });
    }
  }

  const state: MapViewportState = {
    resolution,
    projection,
    center,
    extent,
    size,
    viewportRect: {
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height,
    },
    hasVectorFeatures: features.length > 0,
    calibrationSource: 'openlayers',
  };

  postToContent('MAP_STATE', state);
  if (features.length > 0) {
    postToContent('PLOT_FEATURES', { projection, features });
  }
}

/**
 * Infer CRS from coordinate magnitudes shown on UP Bhunaksha's mouse-position readout.
 */
function inferProjectionFromCoord(x: number, y: number): string {
  if (Math.abs(x) <= 180 && Math.abs(y) <= 90) {
    return 'EPSG:4326';
  }
  if (x > 100000 && x < 900000 && y > 2400000 && y < 3600000) {
    // UP UTM coordinates (e.g. 259364, 3228902 in Bijnor = UTM 44N)
    return 'EPSG:32644';
  }
  return 'EPSG:3857';
}

function parseCoordinateText(text: string | null | undefined): [number, number] | null {
  if (!text) return null;
  const match = text.match(/(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/);
  if (!match) return null;
  const x = Number(match[1]);
  const y = Number(match[2]);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return [x, y];
}

/**
 * Fallback calibration when OpenLayers Map object is encapsulated in a closure:
 * calibrates live resolution & extent from `.ol-mouse-position` + pointer movement.
 */
function installMousePositionFallback(): () => void {
  let isProbing = false;
  let lastClientX: number | null = null;
  let lastClientY: number | null = null;
  let probeTimer: number | null = null;
  let isPointerDown = false;

  const probeCalibration = (): void => {
    const viewport = document.querySelector<HTMLElement>('.ol-viewport');
    const mousePosEl = document.querySelector<HTMLElement>('.ol-mouse-position');
    if (!viewport || !mousePosEl) return;

    const rect = viewport.getBoundingClientRect();
    if (rect.width < 100 || rect.height < 100) return;

    const marginX = Math.min(80, Math.round(rect.width * 0.15));
    const marginY = Math.min(80, Math.round(rect.height * 0.15));
    const p1ClientX = rect.left + marginX;
    const p1ClientY = rect.top + marginY;
    const p2ClientX = rect.right - marginX;
    const p2ClientY = rect.bottom - marginY;

    isProbing = true;
    try {
      viewport.dispatchEvent(
        new PointerEvent('pointermove', {
          bubbles: true,
          cancelable: true,
          clientX: p1ClientX,
          clientY: p1ClientY,
          pointerId: 1,
          pointerType: 'mouse',
        })
      );
      const coord1 = parseCoordinateText(mousePosEl.textContent);

      viewport.dispatchEvent(
        new PointerEvent('pointermove', {
          bubbles: true,
          cancelable: true,
          clientX: p2ClientX,
          clientY: p2ClientY,
          pointerId: 1,
          pointerType: 'mouse',
        })
      );
      const coord2 = parseCoordinateText(mousePosEl.textContent);

      if (lastClientX !== null && lastClientY !== null) {
        viewport.dispatchEvent(
          new PointerEvent('pointermove', {
            bubbles: true,
            cancelable: true,
            clientX: lastClientX,
            clientY: lastClientY,
            pointerId: 1,
            pointerType: 'mouse',
          })
        );
      }

      if (!coord1 || !coord2) return;
      const dxPx = p2ClientX - p1ClientX;
      const dyPx = p2ClientY - p1ClientY;
      const resX = Math.abs(coord2[0] - coord1[0]) / Math.max(1, dxPx);
      const resY = Math.abs(coord2[1] - coord1[1]) / Math.max(1, dyPx);
      const inferredProj = inferProjectionFromCoord(coord1[0], coord1[1]);
      const minValidRes = inferredProj === 'EPSG:4326' ? 1e-9 : 0.001;

      if (
        !Number.isFinite(resX) ||
        !Number.isFinite(resY) ||
        resX <= minValidRes ||
        resY <= minValidRes
      ) {
        return;
      }

      const res = (resX + resY) / 2;
      const minX = Math.min(coord1[0], coord2[0]) - marginX * resX;
      const maxX = minX + rect.width * resX;
      const maxY = Math.max(coord1[1], coord2[1]) + marginY * resY;
      const minY = maxY - rect.height * resY;

      const state: MapViewportState = {
        resolution: res,
        projection: inferredProj,
        center: [(minX + maxX) / 2, (minY + maxY) / 2],
        extent: [minX, minY, maxX, maxY],
        size: [rect.width, rect.height],
        viewportRect: {
          left: rect.left,
          top: rect.top,
          width: rect.width,
          height: rect.height,
        },
        hasVectorFeatures: false,
        calibrationSource: 'mouse-position',
      };

      postToContent('MAP_STATE', state);
    } finally {
      isProbing = false;
    }
  };

  let settleTimer: number | null = null;

  const scheduleProbe = (delayMs: number, settleMs?: number): void => {
    if (probeTimer !== null) {
      window.clearTimeout(probeTimer);
    }
    if (settleTimer !== null) {
      window.clearTimeout(settleTimer);
      settleTimer = null;
    }
    probeTimer = window.setTimeout(() => {
      probeTimer = null;
      probeCalibration();
    }, delayMs);
    if (settleMs !== undefined) {
      settleTimer = window.setTimeout(() => {
        settleTimer = null;
        probeCalibration();
      }, settleMs);
    }
  };

  const onPointerMove = (e: PointerEvent): void => {
    if (isProbing) return;
    lastClientX = e.clientX;
    lastClientY = e.clientY;
  };

  const onPointerDown = (): void => {
    isPointerDown = true;
  };

  const onPointerUp = (): void => {
    if (isPointerDown) {
      isPointerDown = false;
      // Re-sync extent after panning the map
      scheduleProbe(260);
    }
  };

  const onWheel = (): void => {
    // Re-sync resolution & extent during and after OpenLayers zoom animation
    scheduleProbe(300, 650);
  };

  const onClick = (e: MouseEvent): void => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('.ol-zoom-in, .ol-zoom-out, .ol-zoom')) {
      scheduleProbe(300, 650);
    }
  };

  const onResize = (): void => {
    scheduleProbe(220);
  };

  const onDblClick = (): void => {
    scheduleProbe(300, 650);
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.key === '+' || e.key === '=' || e.key === '-') {
      scheduleProbe(300, 650);
    }
  };

  let resizeObserver: ResizeObserver | null = null;
  const viewportEl = document.querySelector<HTMLElement>('.ol-viewport');
  if (viewportEl && typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => scheduleProbe(220));
    resizeObserver.observe(viewportEl);
  }

  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('pointerdown', onPointerDown, { passive: true });
  window.addEventListener('pointerup', onPointerUp, { passive: true });
  window.addEventListener('wheel', onWheel, { passive: true });
  window.addEventListener('click', onClick, { passive: true });
  window.addEventListener('dblclick', onDblClick, { passive: true });
  window.addEventListener('keydown', onKeyDown, { passive: true });
  window.addEventListener('resize', onResize, { passive: true });

  // Initial calibration once map renders
  scheduleProbe(500);
  window.setTimeout(() => probeCalibration(), 1600);

  return () => {
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('wheel', onWheel);
    window.removeEventListener('click', onClick);
    window.removeEventListener('dblclick', onDblClick);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('resize', onResize);
    resizeObserver?.disconnect();
    if (probeTimer !== null) window.clearTimeout(probeTimer);
    if (settleTimer !== null) window.clearTimeout(settleTimer);
  };
}

/**
 * Observe the UP Bhunaksha Plot Details panel for official Khata/Plot/Area info.
 */
function installPlotDetailsObserver(): void {
  let lastKey = '';

  const scan = (): void => {
    const bodyText = document.body.innerText;
    const plotMatch = bodyText.match(/Plot\s*No\s*:\s*([^\s\n]+)/i);
    const khataMatch = bodyText.match(/Khata\s*No\s*:\s*([^\s\n]+)/i);
    const areaMatch = bodyText.match(/Area\s*:\s*([\d.]+)\s*Hectare/i);

    if (!plotMatch && !areaMatch) return;

    const info: SelectedPlotInfo = {
      plotNo: plotMatch?.[1],
      khataNo: khataMatch?.[1],
      areaHectares: areaMatch ? Number(areaMatch[1]) : undefined,
    };
    const key = `${info.khataNo ?? ''}|${info.plotNo ?? ''}|${info.areaHectares ?? ''}`;
    if (key !== lastKey) {
      lastKey = key;
      postToContent('SELECTED_PLOT_INFO', info);
    }
  };

  window.setInterval(scan, 1200);
}

/**
 * Read-only network interceptor for GeoJSON / plot geometry responses.
 */
function installReadOnlyNetworkHooks(): void {
  const originalFetch = window.fetch.bind(window);
  window.fetch = async (...args: Parameters<typeof fetch>) => {
    const response = await originalFetch(...args);
    try {
      const url = typeof args[0] === 'string' ? args[0] : (args[0] as Request).url;
      const contentType = response.headers.get('content-type') ?? '';
      if (
        contentType.includes('json') &&
        /(geojson|plot|khasra|gata|feature|wfs|bhunaksha)/i.test(url)
      ) {
        const cloned = response.clone();
        cloned
          .json()
          .then((data: unknown) => {
            if (data && typeof data === 'object') {
              postToContent('NETWORK_GEO', { url, geojson: data });
            }
          })
          .catch(() => {
            // Ignore non-JSON payloads
          });
      }
    } catch {
      // Never interfere with page fetch
    }
    return response;
  };

  const originalOpen = XMLHttpRequest.prototype.open;
  const originalSend = XMLHttpRequest.prototype.send;

  XMLHttpRequest.prototype.open = function (
    method: string,
    url: string | URL,
    async?: boolean,
    username?: string | null,
    password?: string | null
  ) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (this as any).__bhumeasureUrl = String(url);
    return originalOpen.call(
      this,
      method,
      url,
      async ?? true,
      username ?? null,
      password ?? null
    );
  };

  XMLHttpRequest.prototype.send = function (
    body?: Document | XMLHttpRequestBodyInit | null
  ) {
    this.addEventListener('load', () => {
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const url: string = (this as any).__bhumeasureUrl ?? '';
        if (
          this.responseType === '' ||
          this.responseType === 'text' ||
          this.responseType === 'json'
        ) {
          if (/(geojson|plot|khasra|gata|feature|wfs|bhunaksha)/i.test(url)) {
            const payload =
              this.responseType === 'json'
                ? this.response
                : JSON.parse(this.responseText);
            if (payload && typeof payload === 'object') {
              postToContent('NETWORK_GEO', { url, geojson: payload });
            }
          }
        }
      } catch {
        // Ignore parse errors
      }
    });
    return originalSend.call(this, body);
  };
}

function bootstrapBridge(): void {
  installReadOnlyNetworkHooks();
  installPlotDetailsObserver();

  let hookedMap: OlMapLike | null = null;
  let stopFallback: (() => void) | null = installMousePositionFallback();
  let attempts = 0;

  const tryHook = (): void => {
    const map = findOpenLayersMap();
    if (map && map !== hookedMap) {
      hookedMap = map;
      if (stopFallback) {
        stopFallback();
        stopFallback = null;
      }
      emitMapSnapshot(map);

      const view = map.getView();
      let renderScheduled = false;
      const scheduleSnapshot = (): void => {
        if (renderScheduled) return;
        renderScheduled = true;
        window.requestAnimationFrame(() => {
          renderScheduled = false;
          emitMapSnapshot(map);
        });
      };

      view?.on('change:resolution', scheduleSnapshot);
      view?.on('change:center', scheduleSnapshot);
      view?.on('propertychange', scheduleSnapshot);
      map.on('moveend', scheduleSnapshot);
      window.addEventListener('resize', scheduleSnapshot);
      return;
    }

    attempts += 1;
    if (attempts < 60) {
      window.setTimeout(tryHook, 500);
    }
  };

  tryHook();
}

bootstrapBridge();
