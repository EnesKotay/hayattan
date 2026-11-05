import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';

// Execute the actual handler with isolated auth/storage/cache dependencies; never touch live data.
const compiled = ts.transpileModule(readFileSync('src/app/api/yazarlar/[id]/route.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
function loadHandler(role = 'ADMIN', exists = true, mutationFails = false) {
  const invalidated: unknown[][] = [];
  const existing = { id: 'author-1', name: 'Old', slug: 'old' };
  const mutate = async () => { if (mutationFails) throw new Error('DB failure'); return existing; };
  const repository = {
    yazar: { findUnique: async () => exists ? existing : null, update: mutate },
    $transaction: async (fn: (tx: unknown) => Promise<void>) => fn({ yazi: { deleteMany: mutate }, yazar: { delete: mutate } }),
  };
  const dependencies: Record<string, unknown> = {
    'next/server': { NextResponse: Response },
    'next/cache': { revalidatePath: (...args: unknown[]) => invalidated.push(args) },
    '@/backend/modules/data/repository': { repository },
    '@/backend/modules/auth/auth': { auth: async () => ({ user: { role } }) },
    '@/backend/modules/content/text-case': { titleCase: (value: string) => value },
  };
  const isolatedModule = { exports: {} as Record<string, (req: Request, context: unknown) => Promise<Response>> };
  new Function('require', 'module', 'exports', compiled)((name: string) => {
    if (!(name in dependencies)) throw new Error(`Unexpected dependency: ${name}`);
    return dependencies[name];
  }, isolatedModule, isolatedModule.exports);
  return { handlers: isolatedModule.exports, invalidated };
}
const context = { params: Promise.resolve({ id: 'author-1' }) };
const request = () => new Request('http://localhost/api/yazarlar/author-1', { method: 'PATCH', body: JSON.stringify({ name: 'New', slug: 'new' }) });
for (const method of ['PATCH', 'DELETE']) {
  test(`${method} invalidates public author/article pages after a successful mutation`, async () => {
    const { handlers, invalidated } = loadHandler();
    assert.equal((await handlers[method](request(), context)).status, 200);
    assert.ok(invalidated.some(args => args[0] === '/yazilar/[slug]' && args[1] === 'page'));
    assert.ok(invalidated.some(args => args[0] === '/yazarlar/[slug]' && args[1] === 'page'));
    assert.ok(invalidated.some(args => args[0] === '/'));
  });
  test(`${method} never invalidates for denied, missing or failed writes`, async () => {
    for (const [role, exists, expected] of [['AUTHOR', true, 403], ['ADMIN', false, 404]] as const) {
      const { handlers, invalidated } = loadHandler(role, exists);
      assert.equal((await handlers[method](request(), context)).status, expected);
      assert.deepEqual(invalidated, []);
    }
    const { handlers, invalidated } = loadHandler('ADMIN', true, true);
    await assert.rejects(handlers[method](request(), context), /DB failure/);
    assert.deepEqual(invalidated, []);
  });
}
