import { expect, test } from '@playwright/test';

for (const width of [320, 390, 430]) {
  test(`first touch advances the headline without moving controls at ${width}px`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true });
    try {
      const page = await context.newPage();
      await page.goto('/');
      const slider = page.getByRole('region', { name: 'Öne çıkan içerikler' });
      await expect(slider.getByRole('button', { name: 'Otomatik manşet geçişini durdur', exact: true })).toBeEnabled();
      const active = slider.getByRole('button', { pressed: true });
      const initial = await active.getAttribute('aria-label');
      const next = slider.getByRole('button', { name: 'Sonraki manşet', exact: true });
      const before = await next.boundingBox();
      await next.tap();
      await expect(active).not.toHaveAttribute('aria-label', initial!);
      // active:scale feedback can still be finishing on touch screens.
      await expect.poll(async () => {
        const after = await next.boundingBox();
        return Math.abs(after!.x - before!.x) + Math.abs(after!.y - before!.y);
      }).toBeLessThan(2);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    } finally { await context.close(); }
  });
}
for (const viewport of [{ width: 844, height: 390 }, { width: 740, height: 320 }]) {
  test(`open book content fits a landscape phone ${viewport.width}x${viewport.height}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport, isMobile: true, hasTouch: true });
    try {
      const page = await context.newPage();
      await page.goto('/erisilebilirlik');
      await expect(page.getByRole('button', { name: 'Tema seçimi', exact: true })).toBeVisible();
      // Hold the data request so layout is measured in the open, non-rotating phase.
      let release!: () => void;
      const held = new Promise<void>(resolve => { release = resolve; });
      await page.route('**/gizlilik?**', async route => { await held; await route.continue(); });
      await page.getByRole('contentinfo').getByRole('link', { name: /Gizlilik/ }).tap({ noWaitAfter: true });
      const scene = page.locator('.book-scene');
      await expect(scene).toBeVisible();
      await expect(scene).toHaveAttribute('data-phase', 'waiting');
      const outOfBounds = await scene.evaluate(element => {
        const book = element.querySelector('.book-object')!.getBoundingClientRect();
        return [...element.querySelectorAll('.book-left > *, .book-right > *')].filter(item => {
          const rect = item.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0 && (rect.top < book.top - 1 || rect.bottom > book.bottom + 1 || rect.left < book.left - 1 || rect.right > book.right + 1 || rect.bottom > innerHeight);
        }).map(item => item.className);
      });
      await page.screenshot({ path: `tests/test-results/mobile-book-${viewport.width}.png` });
      release();
      expect(outOfBounds).toEqual([]);
      await expect(page).toHaveURL(/\/gizlilik$/);
    } finally { await context.close(); }
  });
}
test('article has exactly one follow control on phones and desktop', async ({ page }) => {
  test.setTimeout(60000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/yazilar');
  await page.locator('a[href^="/yazilar/"]').first().click();
  await expect(page.locator('#article-body')).toBeVisible({ timeout: 30000 });
  const follow = page.getByRole('button', { name: 'Yazarı Takip Et', exact: true });
  await expect(follow).toHaveCount(1);
  for (const width of [320, 820, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(follow).toHaveCount(1);
  }
});
