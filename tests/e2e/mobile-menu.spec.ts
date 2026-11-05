import { expect, test } from '@playwright/test';
for (const width of [390, 820]) {
  test(`mobile menu traps focus, closes on Escape and restores its trigger at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/erisilebilirlik');
    await expect(page.getByRole('button', { name: 'Tema seçimi', exact: true })).toBeVisible();
    const trigger = page.getByRole('button', { name: 'Menüyü aç', exact: true });
    await trigger.click();
    const dialog = page.getByRole('dialog', { name: 'Site menüsü' });
    await expect(dialog).toBeVisible();
    const first = dialog.getByRole('button', { name: 'Menüyü kapat', exact: true });
    await expect(first).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(dialog.getByRole('link', { name: 'YouTube', exact: true })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(first).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.body).overflow)).not.toBe('hidden');
    await trigger.click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole('navigation', { name: 'Mobil navigasyon' }).getByRole('link', { name: 'Erişilebilirlik özellikleri ve geri bildirim' }).click();
    await expect(dialog).toHaveCount(0);
    await trigger.click();
    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(dialog).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.body).overflow)).not.toBe('hidden');
  });
}
