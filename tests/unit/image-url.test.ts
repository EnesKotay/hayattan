import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizeImageUrl } from '../../src/shared/media/image';

test('only canonical site hosts are converted to relative image paths', () => {
  for (const host of ['hayattan.net', 'www.hayattan.net', 'HAYATTAN.NET']) {
    assert.equal(normalizeImageUrl(`https://${host}/uploads/photo.webp?size=320`), '/uploads/photo.webp?size=320');
  }
  for (const url of ['https://media.hayattan.net/uploads/photo.webp', 'https://cdn.example.com/hayattan.net/photo.webp', 'https://cdn.example.com/photo.webp?site=hayattan.net', 'https://hayattan.net.example.com/photo.webp', 'ftp://hayattan.net/photo.webp']) {
    assert.equal(normalizeImageUrl(url), url);
  }
});
test('relative, missing and malformed image addresses retain existing behavior', () => {
  for (const url of [null, undefined, '', '/uploads/photo.webp', 'invalid hayattan.net']) assert.equal(normalizeImageUrl(url), url);
});
