import type { GuniyaScale } from '../core/guniyaEngine';

export interface ExtensionSettings {
  scale: GuniyaScale;
  puccaBighaSqMeters: number;
  kachchaBighaSqMeters?: number;
  snapTolerancePx: number;
  showVirtualGuniya: boolean;
  hudVisible: boolean;
}

export const DEFAULT_SETTINGS: ExtensionSettings = {
  scale: 'METRIC_1_4000',
  puccaBighaSqMeters: 2529.285264,
  kachchaBighaSqMeters: 843.095088,
  snapTolerancePx: 14,
  showVirtualGuniya: false,
  hudVisible: true,
};

const STORAGE_KEY = 'bhumeasure_settings';
const ALLOWED_SCALES: ReadonlySet<GuniyaScale> = new Set([
  'METRIC_1_4000',
  'GUNTER_1_3960',
  'SHAHJAHANI_55GAJ',
]);

function sanitizeSettings(raw: unknown): ExtensionSettings | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const scale =
    typeof obj.scale === 'string' && ALLOWED_SCALES.has(obj.scale as GuniyaScale)
      ? (obj.scale as GuniyaScale)
      : DEFAULT_SETTINGS.scale;
  const puccaBighaSqMeters =
    typeof obj.puccaBighaSqMeters === 'number' &&
    Number.isFinite(obj.puccaBighaSqMeters) &&
    obj.puccaBighaSqMeters > 0 &&
    obj.puccaBighaSqMeters < 1_000_000
      ? obj.puccaBighaSqMeters
      : DEFAULT_SETTINGS.puccaBighaSqMeters;
  const kachchaBighaSqMeters =
    typeof obj.kachchaBighaSqMeters === 'number' &&
    Number.isFinite(obj.kachchaBighaSqMeters) &&
    obj.kachchaBighaSqMeters > 0 &&
    obj.kachchaBighaSqMeters < 1_000_000
      ? obj.kachchaBighaSqMeters
      : DEFAULT_SETTINGS.kachchaBighaSqMeters;
  const snapTolerancePx =
    typeof obj.snapTolerancePx === 'number' && Number.isFinite(obj.snapTolerancePx)
      ? Math.max(2, Math.min(40, Math.round(obj.snapTolerancePx)))
      : DEFAULT_SETTINGS.snapTolerancePx;

  return {
    scale,
    puccaBighaSqMeters,
    kachchaBighaSqMeters,
    snapTolerancePx,
    showVirtualGuniya:
      typeof obj.showVirtualGuniya === 'boolean'
        ? obj.showVirtualGuniya
        : DEFAULT_SETTINGS.showVirtualGuniya,
    hudVisible:
      typeof obj.hudVisible === 'boolean'
        ? obj.hudVisible
        : DEFAULT_SETTINGS.hudVisible,
  };
}

chrome.runtime.onInstalled.addListener(async () => {
  const existing = await chrome.storage.local.get(STORAGE_KEY);
  if (!existing[STORAGE_KEY]) {
    await chrome.storage.local.set({ [STORAGE_KEY]: DEFAULT_SETTINGS });
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id) {
    return false;
  }

  if (message?.type === 'GET_SETTINGS') {
    chrome.storage.local.get(STORAGE_KEY).then((data) => {
      sendResponse(data[STORAGE_KEY] ?? DEFAULT_SETTINGS);
    });
    return true;
  }

  if (message?.type === 'SAVE_SETTINGS' && message.payload) {
    const clean = sanitizeSettings(message.payload);
    if (!clean) {
      sendResponse({ ok: false, error: 'Invalid settings payload.' });
      return false;
    }
    chrome.storage.local.set({ [STORAGE_KEY]: clean }).then(() => {
      sendResponse({ ok: true });
    });
    return true;
  }

  if (message?.type === 'CAPTURE_MAP_SNAPSHOT') {
    const windowId = sender.tab?.windowId;
    const tabUrl = sender.tab?.url ?? '';
    if (windowId === undefined || !tabUrl.startsWith('https://upbhunaksha.gov.in/')) {
      sendResponse({ error: 'Snapshot capture is only permitted on UP Bhunaksha tabs.' });
      return false;
    }
    chrome.tabs
      .captureVisibleTab(windowId, { format: 'png' })
      .then((dataUrl) => sendResponse({ dataUrl }))
      .catch((err: unknown) =>
        sendResponse({
          error: err instanceof Error ? err.message : 'Capture failed',
        })
      );
    return true;
  }

  return false;
});
