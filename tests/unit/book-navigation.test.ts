import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';

const compiled = ts.transpileModule(readFileSync('src/frontend/layout/book-navigation.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
function setup() {
  const exports: Record<string, (...args: string[]) => { phase: string; id: string }> = {};
  const location = { origin: 'http://localhost', pathname: '/fotografhane', search: '' };
  new Function('require', 'exports', 'window', compiled)(() => ({
    useSyncExternalStore: (_subscribe: unknown, snapshot: () => unknown) => snapshot(),
  }), exports, { location });
  return { nav: exports, read: exports.useBookNavigation, location };
}
test('fast navigation holds the open book, then allows a readable page turn', t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] });
  const { nav, read } = setup();
  nav.beginBookNavigation('one', '/fotografhane', 'Fotoğrafhane');
  nav.finishBookNavigation('one');
  t.mock.timers.tick(650);
  assert.equal(read().phase, 'waiting');
  t.mock.timers.tick(50);
  assert.equal(read().phase, 'turning');
  t.mock.timers.tick(1000);
  assert.equal(read().phase, 'turning');
  t.mock.timers.tick(100);
  assert.equal(read().phase, 'idle');
});
test('slow loading does not add another open-book hold after the response', t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] });
  const { nav, read } = setup();
  nav.beginBookNavigation('one', '/fotografhane', 'Fotoğrafhane');
  t.mock.timers.tick(2500);
  nav.finishBookNavigation('one');
  assert.equal(read().phase, 'turning');
  t.mock.timers.tick(1100);
  assert.equal(read().phase, 'idle');
});
test('a second navigation cancels the previous hold and old completion callbacks', t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] });
  const { nav, read, location } = setup();
  nav.beginBookNavigation('one', '/fotografhane', 'Fotoğrafhane');
  nav.finishBookNavigation('one');
  t.mock.timers.tick(300);
  location.pathname = '/gizlilik';
  nav.beginBookNavigation('two', '/gizlilik', 'Gizlilik');
  nav.finishBookNavigation('one');
  nav.finishBookNavigation('two');
  t.mock.timers.tick(400);
  assert.equal(read().phase, 'waiting');
  assert.equal(read().id, 'two');
  t.mock.timers.tick(300);
  assert.equal(read().phase, 'turning');
  t.mock.timers.tick(1100);
  assert.equal(read().phase, 'idle');
});
test('prefetched routes also show the open book before turning', t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] });
  const { nav, read } = setup();
  nav.showReadyBook('/fotografhane', 'Fotoğrafhane');
  assert.equal(read().phase, 'waiting');
  t.mock.timers.tick(700);
  assert.equal(read().phase, 'turning');
});
test('committed pathname-only notifications still animate routes with search parameters', t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] });
  const { nav, read, location } = setup();
  location.search = '?q=hayat';
  nav.showReadyBook('/fotografhane', 'Fotoğrafhane');
  assert.equal(read().phase, 'waiting');
  t.mock.timers.tick(700);
  assert.equal(read().phase, 'turning');
});
