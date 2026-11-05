import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import { createImageVariants } from '../../src/backend/infrastructure/storage/image-variants';
import { responsiveImageLoader, isResponsiveImage, responsiveImageSources } from '../../src/shared/media/responsive-image';
import { getQueryConcurrency, runInBatches } from '../../src/backend/infrastructure/database/query-batches';

const imageUrl = 'https://cdn.example.com/uploads/responsive/4c3f598b-80f3-4f1d-97db-5c6457f012fa/w1200.webp';
test('responsive images select an existing size and preserve legacy URLs', () => {
  assert.equal(responsiveImageLoader({ src: imageUrl, width: 400 }), imageUrl.replace('w1200', 'w640'));
  assert.equal(responsiveImageLoader({ src: imageUrl, width: 2000 }), imageUrl);
  assert.equal(responsiveImageLoader({ src: '/uploads/old.jpg', width: 320 }), '/uploads/old.jpg');
  assert.equal(isResponsiveImage('/uploads/old.jpg'), false);
  assert.equal(isResponsiveImage(imageUrl), true);
  assert.equal(isResponsiveImage('https://cdn.example.com/other/w1200.webp'), false);
});
test('small originals never reference variants larger than the source', () => {
  const small = imageUrl.replace('w1200', 'w500');
  assert.equal(responsiveImageLoader({ src: small, width: 400 }), small);
  assert.equal(responsiveImageLoader({ src: small, width: 200 }), small.replace('w500', 'w320'));
});
test('bundle deletion addresses exactly the generated sizes', () => {
  assert.deepEqual(responsiveImageSources(imageUrl), [320, 640, 960, 1200].map(width => imageUrl.replace('w1200', `w${width}`)));
  assert.deepEqual(responsiveImageSources(imageUrl.replace('w1200', 'w500')), [320, 500].map(width => imageUrl.replace('w1200', `w${width}`)));
  assert.deepEqual(responsiveImageSources('/uploads/old.jpg'), ['/uploads/old.jpg']);
});
test('image processing creates bounded WebP variants with the correct aspect ratio', async () => {
  const original = await sharp({ create: { width: 1600, height: 800, channels: 4, background: '#8b1538' } }).png().toBuffer();
  const variants = await createImageVariants(original);
  assert.deepEqual(variants.map(v => v.width), [320, 640, 960, 1200]);
  for (const variant of variants) {
    const info = await sharp(variant.body).metadata();
    assert.equal(info.format, 'webp');
    assert.equal(info.width, variant.width);
    assert.equal(info.height, variant.width / 2);
  }
});
test('small transparent images are not enlarged', async () => {
  const original = await sharp({ create: { width: 100, height: 50, channels: 4, background: '#00000000' } }).png().toBuffer();
  const variants = await createImageVariants(original);
  assert.deepEqual(variants.map(v => v.width), [100]);
  assert.equal((await sharp(variants[0].body).metadata()).hasAlpha, true);
});
test('invalid image data rejects instead of publishing a broken image', async () => {
  await assert.rejects(createImageVariants(Buffer.from('not an image')));
});
test('EXIF portrait orientation is applied before selecting image widths', async () => {
  const original = await sharp({ create: { width: 800, height: 400, channels: 3, background: '#8b1538' } }).jpeg().withMetadata({ orientation: 6 }).toBuffer();
  const variants = await createImageVariants(original);
  assert.deepEqual(variants.map(v => v.width), [320, 400]);
  const info = await sharp(variants[1].body).metadata();
  assert.equal(info.width, 400);
  assert.equal(info.height, 800);
});
test('query concurrency respects explicit pool limits and rejects unsafe values', () => {
  assert.equal(getQueryConcurrency('postgresql://localhost/db?connection_limit=1', '2'), 1);
  assert.equal(getQueryConcurrency('postgresql://localhost/db?connection_limit=4', '2'), 2);
  assert.equal(getQueryConcurrency('postgresql://localhost/db?connection_limit=4', '99'), 2);
  assert.equal(getQueryConcurrency('postgresql://localhost/db?connection_limit=4', '1'), 1);
  assert.equal(getQueryConcurrency('postgresql://localhost/db', undefined), 1);
  assert.equal(getQueryConcurrency('invalid', '2'), 1);
  assert.equal(getQueryConcurrency(undefined, 'NaN'), 1);
});
test('batch execution bounds parallel work and preserves result order', async () => {
  let active = 0;
  let peak = 0;
  const tasks = [30, 5, 10, 2].map((ms, index) => async () => {
    active++; peak = Math.max(peak, active);
    await new Promise(resolve => setTimeout(resolve, ms));
    active--; return index;
  });
  assert.deepEqual(await runInBatches(tasks, 2), [0, 1, 2, 3]);
  assert.equal(peak, 2);
  await assert.rejects(runInBatches(tasks, 0), /batch/i);
  await assert.rejects(runInBatches([async () => { throw new Error('db unavailable'); }], 1), /db unavailable/);
});
