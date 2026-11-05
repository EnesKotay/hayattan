import assert from 'node:assert/strict';
import { test } from 'node:test';
import { listAllMediaObjects, groupMediaObjects } from '../../src/backend/infrastructure/storage/media-objects';

const prefix = 'uploads/responsive/4c3f598b-80f3-4f1d-97db-5c6457f012fa/';
test('media bundles spanning R2 pages expose their largest original exactly once', async () => {
  const tokens: Array<string | undefined> = [];
  const contents = await listAllMediaObjects(async token => {
    tokens.push(token);
    return token === undefined
      ? { Contents: [{ Key: 'uploads/old.jpg' }, { Key: prefix + 'w320.webp' }], IsTruncated: true, NextContinuationToken: 'next' }
      : { Contents: [{ Key: prefix + 'w640.webp' }, { Key: prefix + 'w800.webp' }], IsTruncated: false };
  });
  assert.deepEqual(tokens, [undefined, 'next']);
  assert.deepEqual(groupMediaObjects(contents).map(item => item.Key), ['uploads/old.jpg', prefix + 'w800.webp']);
});
test('truncated media pages without a usable continuation token fail safely', async () => {
  await assert.rejects(listAllMediaObjects(async () => ({ IsTruncated: true })), /pagination/i);
});
