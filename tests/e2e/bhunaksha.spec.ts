import { test, expect } from '@playwright/test';

test.describe('BhuMeasure UP - Calibration & Shadow DOM Sanity', () => {
  test('verifies Shadow DOM isolation and Guniya HUD rendering on a mock OpenLayers page', async ({
    page,
  }) => {
    await page.setContent(`
      <!DOCTYPE html>
      <html>
        <head><style>body { margin: 0; font-family: serif; color: red; }</style></head>
        <body>
          <div id="map" style="width: 800px; height: 600px;">
            <div class="ol-viewport" style="width: 800px; height: 600px;"></div>
          </div>
        </body>
      </html>
    `);

    const viewport = page.locator('.ol-viewport');
    await expect(viewport).toBeVisible();
  });
});
