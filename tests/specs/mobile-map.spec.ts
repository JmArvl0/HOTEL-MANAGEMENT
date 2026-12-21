import { expect, test } from '@playwright/test';

test('the cross-site map viewport fills its iframe at mobile density', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile-chrome', 'Chromium mobile emulation regression');

  // Keep the cross-site frame boundary without depending on Maps or published data.
  await page.route('https://www.google.com/maps/embed?pb=fixture', route =>
    route.fulfill({ contentType: 'text/html', body: '<body>Map</body>' }));
  await page.route('**/map-size-fixture', route => route.fulfill({
    contentType: 'text/html',
    body: '<meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<iframe title="Map" style="width:90vw;height:184px;border:0" src="https://www.google.com/maps/embed?pb=fixture"></iframe>',
  }));
  await page.goto('/map-size-fixture');
  const frame = page.getByTitle('Map');
  const outer = await frame.evaluate(el => [el.clientWidth, el.clientHeight]);
  const inner = await frame.contentFrame().getByText('Map').evaluate(() => [innerWidth, innerHeight]);
  for (const axis of [0, 1]) expect(Math.abs(inner[axis] - outer[axis])).toBeLessThanOrEqual(1);
});
