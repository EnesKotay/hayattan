import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createUploadPreparation } from '../../src/frontend/admin/media/upload-preparation';

test('small images reach server processing without running the browser encoder', async () => {
  const file = new File(['photo'], 'photo.jpg', { type: 'image/jpeg' });
  let encoded = 0;
  const preparation = createUploadPreparation(file, async () => { encoded++; return new Blob(['webp'], { type: 'image/webp' }); });
  assert.equal(await preparation.getVariantInput(), file);
  assert.equal(encoded, 0);
  const fallback = await preparation.getDirectUploadFile();
  assert.equal(fallback.name, 'photo.webp');
  assert.equal(fallback.type, 'image/webp');
  assert.equal(await preparation.getDirectUploadFile(), fallback);
  assert.equal(encoded, 1);
});
test('large files are compressed once and reused for server and fallback upload', async () => {
  const file = new File([new Uint8Array(4 * 1024 * 1024 + 1)], 'large.png', { type: 'image/png' });
  let encoded = 0;
  const preparation = createUploadPreparation(file, async () => { encoded++; return new Blob(['webp'], { type: 'image/webp' }); });
  const variant = await preparation.getVariantInput();
  assert.equal(variant, await preparation.getDirectUploadFile());
  assert.equal(variant.name, 'large.webp');
  assert.equal(encoded, 1);
});
test('unsupported/animated originals survive direct upload unchanged', async () => {
  const file = new File(['gif'], 'animated.gif', { type: 'image/gif' });
  const preparation = createUploadPreparation(file, async input => input);
  assert.equal(await preparation.getDirectUploadFile(), file);
});
