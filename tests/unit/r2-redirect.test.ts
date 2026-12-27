import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import * as presigner from '@aws-sdk/s3-request-presigner';
import ts from 'typescript';

const compiled = ts.transpileModule(readFileSync('src/app/api/r2/file/[...key]/route.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
}).outputText;
const r2 = new S3Client({
  region: 'auto',
  endpoint: 'https://account.r2.cloudflarestorage.com',
  credentials: { accessKeyId: 'test', secretAccessKey: 'test' },
});
const mocks: Record<string, unknown> = {
  'next/server': { NextResponse: Response },
  '@aws-sdk/client-s3': { GetObjectCommand },
  '@aws-sdk/s3-request-presigner': presigner,
  '@/backend/infrastructure/storage/r2': { r2 },
};
type Handler = (request: Request, context: { params: Promise<{ key: string[] }> }) => Promise<Response>;
const isolated = { exports: {} as { GET: Handler } };
new Function('require', 'module', 'exports', 'process', compiled)((name: string) => {
  if (!(name in mocks)) throw new Error(`Unexpected dependency ${name}`);
  return mocks[name];
}, isolated, isolated.exports, { env: { R2_BUCKET_NAME: 'media' } });
const get = (...key: string[]) => isolated.exports.GET(new Request('http://localhost/'), { params: Promise.resolve({ key }) });

test('R2 files redirect to a signed URL that outlives every cached redirect', async () => {
  const response = await get('uploads', 'yaz ı.jpg');
  assert.equal(response.status, 302);
  const url = new URL(response.headers.get('location')!);
  assert.equal(url.hostname, 'media.account.r2.cloudflarestorage.com');
  assert.equal(decodeURIComponent(url.pathname), '/uploads/yaz ı.jpg');
  const cached = [...response.headers.get('cache-control')!.matchAll(/max-?age=(\d+)/g)].reduce((sum, m) => sum + Number(m[1]), 0);
  assert.ok(cached > 0 && Number(url.searchParams.get('X-Amz-Expires')) > cached);
});
test('R2 redirect refuses keys outside uploads', async () => {
  assert.equal((await get('private', 'a.jpg')).status, 400);
  assert.equal((await get('uploads', '..', 'private.jpg')).status, 400);
});
