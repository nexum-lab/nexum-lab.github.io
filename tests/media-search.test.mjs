import { test } from 'node:test';
import assert from 'node:assert/strict';
import { authFor, cleanQuery, cleanType, posterUrl, searchUrl, shapeResults } from '../supabase/functions/caverna-media-search/logic.ts';

test('cleanQuery e cleanType', () => {
  assert.equal(cleanQuery('  Duna\n  '), 'Duna');
  assert.equal(cleanQuery('x'.repeat(200)).length, 80);
  assert.equal(cleanQuery(null), '');
  assert.equal(cleanType('s'), 's');
  assert.equal(cleanType('qualquer'), 'm');
});

test('authFor: chave curta vai na URL, token longo no cabeçalho', () => {
  const short = 'a'.repeat(32);
  assert.match(searchUrl('m', 'duna 2', short), /search\/movie\?.*query=duna%202&api_key=a{32}$/);
  assert.equal(authFor(short).headers.authorization, undefined);
  const long = 'eyJhbGciOi.payload.sig';
  assert.equal(searchUrl('s', 'x', long).includes('api_key'), false);
  assert.match(searchUrl('s', 'x', long), /search\/tv/);
  assert.equal(authFor(long).headers.authorization, 'Bearer ' + long);
});

test('posterUrl e shapeResults: só pôster no formato esperado, no máximo 8, sem título vazio', () => {
  assert.equal(posterUrl('/abc123.jpg'), 'https://image.tmdb.org/t/p/w342/abc123.jpg');
  assert.equal(posterUrl('/../evil'), '');
  assert.equal(posterUrl('http://x/a.jpg'), '');
  const raw = { results: [{ title: 'Duna', release_date: '2021-09-15', poster_path: '/p.jpg' }, { title: '', release_date: '2020-01-01' }, null, { title: 'X', poster_path: 'ruim' }, ...Array.from({ length: 12 }, (_, i) => ({ title: 'F' + i }))] };
  const r = shapeResults(raw, 'm');
  assert.equal(r.length, 8);
  assert.deepEqual(r[0], { title: 'Duna', year: 2021, poster: 'https://image.tmdb.org/t/p/w342/p.jpg', type: 'm' });
  assert.equal(r[1].poster, '');
  assert.equal(shapeResults({ results: [{ name: 'Dark', first_air_date: '2017-12-01' }] }, 's')[0].title, 'Dark');
  assert.deepEqual(shapeResults(null, 'm'), []);
});
