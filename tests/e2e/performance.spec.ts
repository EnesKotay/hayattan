import { expect, test } from '@playwright/test';

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`public layout and deferred commands at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const sessions: string[] = [];
    page.on('request', request => { if (request.url().includes('/api/auth/session')) sessions.push(request.url()); });
    await page.goto('/erisilebilirlik');
    await expect(page.getByRole('heading', { level: 1, name: 'Erişilebilirlik' })).toBeVisible();
    await expect(page.locator('.book-scene')).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(sessions).toHaveLength(0);
    // ThemeSelector exposes its button after hydration, when keyboard handlers are installed.
    await expect(page.getByRole('button', { name: 'Tema seçimi', exact: true })).toBeVisible();
    if (viewport.width < 1024) {
      await page.getByRole('button', { name: 'Menüyü aç', exact: true }).click();
      await expect(page.getByRole('navigation', { name: 'Mobil navigasyon' })).toBeVisible();
      await page.getByRole('button', { name: 'Menüyü kapat', exact: true }).click();
      await expect(page.getByRole('navigation', { name: 'Mobil navigasyon' })).toHaveCount(0);
    }
    await page.keyboard.press('Control+k');
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect.poll(() => sessions.length).toBeGreaterThan(0);
    const input = dialog.getByRole('combobox');
    await input.fill('ha');
    await input.fill('');
    await expect(dialog.getByText('Aranıyor...', { exact: true })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await page.screenshot({ path: `tests/test-results/performance-${viewport.width}.png`, fullPage: true });
  });
}

test('home content remains visible without JavaScript', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Öne çıkanlar', exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Öne çıkan içerikler' })).toBeVisible();
  await context.close();
});

test('image processing endpoint requires authentication', async ({ request }) => {
  const response = await request.post('/api/r2/image', { multipart: { file: { name: 'test.png', mimeType: 'image/png', buffer: Buffer.from('invalid') } } });
  expect(response.status()).toBe(401);
});

for (const width of [390, 1440]) {
  test(`book turn remains readable and respects reduced motion at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/erisilebilirlik');
    await expect(page.getByRole('button', { name: 'Tema seçimi', exact: true })).toBeVisible();
    await page.getByRole('contentinfo').getByRole('link', { name: /Gizlilik/ }).click();
    await expect(page).toHaveURL(/\/gizlilik$/);
    const scene = page.locator('.book-scene');
    await expect(scene).toBeVisible();
    await expect(scene).toHaveAttribute('data-phase', 'turning', { timeout: 2000 });
    await expect.poll(() => scene.evaluate(element => getComputedStyle(element).animationDuration)).toBe('1.1s');
    // Capture a frame during the turn, after the initial open-book hold.
    await page.waitForTimeout(300);
    await expect(scene).toBeVisible();
    await page.screenshot({ path: `tests/test-results/book-turn-${width}.png` });
    await expect(scene).toBeHidden({ timeout: 3000 });
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.getByRole('contentinfo').getByRole('link', { name: 'Erişilebilirlik', exact: true }).click();
    await expect(page).toHaveURL(/\/erisilebilirlik$/);
    await expect(scene).toBeHidden();
  });
}

test('published article responses are reused from the ISR cache', async ({ page, request }) => {
  test.setTimeout(60000);
  await page.goto('/yazilar');
  const href = await page.locator('a[href^="/yazilar/"]').first().getAttribute('href');
  test.skip(!href, 'A published article is required.');
  const first = await request.get(href!);
  expect(first.ok()).toBe(true);
  // An expired entry can return STALE until background regeneration completes.
  await expect.poll(async () => {
    const response = await request.get(href!);
    expect(response.ok()).toBe(true);
    return response.headers()['x-nextjs-cache'];
  }, { timeout: 30000, intervals: [250, 500, 1000, 2000] }).toBe('HIT');
});
