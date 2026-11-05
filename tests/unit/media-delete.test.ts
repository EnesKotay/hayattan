import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import ts from 'typescript';
import * as responsive from '../../src/shared/media/responsive-image';

const compiled = ts.transpileModule(readFileSync('src/app/api/media/route.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
}).outputText;
function setup(env: Record<string, string> = {}, role = 'ADMIN', redirectedParent?: string) {
  const deletedKeys: string[] = [];
  const deletedFiles: string[] = [];
  class Command { constructor(public input: { Key?: string; Delete?: { Objects: { Key: string }[] } }) {} }
  const mocks: Record<string, unknown> = {
    'next/server': { NextResponse: Response },
    'fs/promises': {
      unlink: async (file: string) => { deletedFiles.push(file); },
      realpath: async (file: string) => file === '/app/public/uploads' ? file : redirectedParent ?? file,
    },
    path,
    '@vercel/blob': {},
    '@/backend/modules/auth/auth': { auth: async () => ({ user: { role } }) },
    '@/backend/infrastructure/storage/r2': { r2: { send: async (command: Command) => { deletedKeys.push(...(command.input.Key ? [command.input.Key] : command.input.Delete!.Objects.map(item => item.Key))); return {}; } } },
    '@aws-sdk/client-s3': { DeleteObjectCommand: Command, DeleteObjectsCommand: Command },
    '@/backend/infrastructure/storage/media-objects': {},
    '@/shared/media/responsive-image': responsive,
  };
  const isolated = { exports: {} as { DELETE: (request: Request) => Promise<Response> } };
  new Function('require', 'module', 'exports', 'process', compiled)((name: string) => {
    if (!(name in mocks)) throw new Error(`Unexpected dependency ${name}`);
    return mocks[name];
  }, isolated, isolated.exports, { env, cwd: () => '/app' });
  return { deletedKeys, deletedFiles, remove: (body: unknown) => isolated.exports.DELETE(new Request('http://localhost/api/media', { method: 'DELETE', body: JSON.stringify(body) })) };
}
for (const base of ['https://cdn.example.com', 'https://cdn.example.com/']) {
  test(`R2 URL deletion works with base ${base}`, async () => {
    const fixture = setup({ R2_BUCKET_NAME: 'test', R2_PUBLIC_BASE_URL: base });
    assert.equal((await fixture.remove({ url: 'https://cdn.example.com/uploads/photo.webp' })).status, 200);
    assert.deepEqual(fixture.deletedKeys, ['uploads/photo.webp']);
  });
}
test('R2 deletion supports proxy URLs and removes every generated size', async () => {
  const fixture = setup({ R2_BUCKET_NAME: 'test' });
  const key = 'uploads/responsive/4c3f598b-80f3-4f1d-97db-5c6457f012fa/w1200.webp';
  assert.equal((await fixture.remove({ url: `/api/r2/file/${key}` })).status, 200);
  assert.deepEqual(fixture.deletedKeys, [320, 640, 960, 1200].map(width => key.replace('w1200', `w${width}`)));
});
test('R2 rejects lookalike hosts and paths outside its configured prefix', async () => {
  for (const url of ['https://cdn.example.com.evil.test/uploads/a.jpg', 'https://evil.test/uploads/a.jpg', 'https://cdn.example.com/not-uploads/a.jpg']) {
    const fixture = setup({ R2_BUCKET_NAME: 'test', R2_PUBLIC_BASE_URL: 'https://cdn.example.com' });
    assert.equal((await fixture.remove({ url })).status, 400);
    assert.deepEqual(fixture.deletedKeys, []);
    assert.deepEqual(fixture.deletedFiles, []);
  }
});
test('local deletion rejects traversal, sibling-prefix directories and the upload directory itself', async () => {
  for (const filename of ['../uploads_backup/important.jpg', '../secrets.txt', '.', '/tmp/file']) {
    const fixture = setup();
    assert.equal((await fixture.remove({ filename })).status, 400);
    assert.deepEqual(fixture.deletedFiles, []);
  }
});
test('local deletion and legacy R2 filenames keep working inside uploads', async () => {
  const local = setup();
  assert.equal((await local.remove({ filename: 'nested/photo.jpg' })).status, 200);
  assert.deepEqual(local.deletedFiles, ['/app/public/uploads/nested/photo.jpg']);
  const remote = setup({ R2_BUCKET_NAME: 'test' });
  assert.equal((await remote.remove({ filename: 'photo.jpg' })).status, 200);
  assert.deepEqual(remote.deletedKeys, ['uploads/photo.jpg']);
});
test('local deletion rejects a symlinked parent leading outside the upload root', async () => {
  const fixture = setup({}, 'ADMIN', '/app/public/uploads_backup');
  assert.equal((await fixture.remove({ filename: 'linked/photo.jpg' })).status, 400);
  assert.deepEqual(fixture.deletedFiles, []);
});
test('non-admin requests and malformed fields never reach deletion', async () => {
  const denied = setup({}, 'AUTHOR');
  assert.equal((await denied.remove({ filename: 'photo.jpg' })).status, 403);
  assert.deepEqual(denied.deletedFiles, []);
  for (const body of [{ filename: 123 }, { url: {} }, {}]) {
    const fixture = setup();
    assert.equal((await fixture.remove(body)).status, 400);
    assert.deepEqual(fixture.deletedFiles, []);
  }
});
