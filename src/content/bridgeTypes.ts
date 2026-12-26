export const BRIDGE_SOURCE_PAGE = 'bhumeasure-page-bridge' as const;
export const BRIDGE_SOURCE_CONTENT = 'bhumeasure-content-script' as const;

export interface MapViewportState {
  resolution: number;
  projection: string;
  center: [number, number];
  extent: [number, number, number, number];
  size: [number, number];
  viewportRect: {
    left: number;
    top: number;
    width: number;
    height: number;
  };
  hasVectorFeatures: boolean;
  calibrationSource?: 'openlayers' | 'mouse-position';
}

export interface PlotFeatureData {
  id: string;
  khasraNo?: string;
  projection: string;
  /** Exterior ring in map CRS coordinates */
  mapRing: [number, number][];
  /** Exterior ring in viewport-relative screen pixels */
  pixelRing: [number, number][];
  properties: Record<string, string | number | boolean | null>;
}

export interface SelectedPlotInfo {
  plotNo?: string;
  khataNo?: string;
  areaHectares?: number;
}

export type BridgeMessage =
  | {
      source: typeof BRIDGE_SOURCE_PAGE;
      type: 'MAP_STATE';
      payload: MapViewportState;
    }
  | {
      source: typeof BRIDGE_SOURCE_PAGE;
      type: 'PLOT_FEATURES';
      payload: {
        projection: string;
        features: PlotFeatureData[];
      };
    }
  | {
      source: typeof BRIDGE_SOURCE_PAGE;
      type: 'NETWORK_GEO';
      payload: {
        url: string;
        geojson: unknown;
      };
    }
  | {
      source: typeof BRIDGE_SOURCE_PAGE;
      type: 'SELECTED_PLOT_INFO';
      payload: SelectedPlotInfo;
    };
