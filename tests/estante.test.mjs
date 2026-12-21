import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadFunctions } from './load-functions.mjs';

const BOOK_COVER_RE = /^https:\/\/(covers\.openlibrary\.org\/b\/(id\/\d+|isbn\/[\dX]+)-[SML]\.jpg(\?default=false)?)$/;
const s = loadFunctions(['shPayload', 'shSafeBooks'], { BOOK_COVER_RE, SH_MAX_READING: 10, SH_MAX_DONE: 30 }, 'estante.js');
const J = (x) => JSON.parse(JSON.stringify(x));
const books = [
  { id: '1', title: 'A', author: 'X', status: 'reading', total: 200, current: 50, cover: 'https://covers.openlibrary.org/b/id/1-M.jpg', note: 'segredo' },
  { id: '2', title: 'B', status: 'finished', total: 100, current: 100, cover: 'http://evil.com/x.jpg' },
  { id: '3', title: 'C', status: 'queue' },
  { id: '4', title: ' ', status: 'reading' },
];

test('shPayload: sem permissão nada sai; sem % não envia progresso; fila e campos extras ficam de fora', () => {
  assert.deepEqual(J(s.shPayload(books, {})), []);
  assert.deepEqual(J(s.shPayload(books, { books: 'true' })), []);
  const r = J(s.shPayload(books, { books: true, booksdone: true }));
  assert.deepEqual(r, [{ t: 'A', a: 'X', s: 'r', c: 'https://covers.openlibrary.org/b/id/1-M.jpg' }, { t: 'B', a: '', s: 'f' }]);
  assert.deepEqual(J(s.shPayload(books, { books: true })).map((b) => b.s), ['r']);
  assert.equal(JSON.stringify(r).includes('segredo'), false);
  assert.equal(J(s.shPayload(books, { books: true, booksdone: true, bookpct: true }))[0].p, 25);
});

test('shSafeBooks: ignora lixo e capa de endereço desconhecido', () => {
  const r = J(s.shSafeBooks([{ t: 'A', s: 'r', p: 40, c: 'https://x.com/a.jpg' }, { s: 'r' }, null, { t: 'B', s: 'x' }, { t: 'C', s: 'f' }]));
  assert.deepEqual(r.map((b) => [b.title, b.cover, b.pct]), [['A', '', 40], ['C', '', null]]);
  assert.deepEqual(J(s.shSafeBooks(null)), []);
});

test('SQL das estantes: RLS, anon sem acesso e nada de insights', () => {
  const sql = fs.readFileSync(new URL('../docs/supabase/2026-12-26-estantes.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '');
  assert.match(sql, /enable row level security/);
  for (const f of ['caverna_shelf_put', 'caverna_shelf_clear', 'caverna_shelves']) assert.match(sql, new RegExp('revoke all on function public\\.' + f));
  assert.doesNotMatch(sql, /insight|note|reading_|mentor|finance|dream/i);
});
