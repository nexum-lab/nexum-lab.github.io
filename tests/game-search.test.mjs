import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanQuery, coverUrl, searchUrl, shapeGenres, shapeResults } from '../supabase/functions/caverna-game-search/logic.ts';

test('cleanQuery e searchUrl', () => {
  assert.equal(cleanQuery('  Elden\nRing '), 'Elden Ring');
  assert.equal(cleanQuery('x'.repeat(200)).length, 80);
  assert.match(searchUrl('god of war', 'KEY123'), /search=god%20of%20war&key=KEY123$/);
});

test('coverUrl: só endereços do RAWG viram capa menor', () => {
  assert.equal(coverUrl('https://media.rawg.io/media/games/abc/abc.jpg'), 'https://media.rawg.io/media/crop/600/400/games/abc/abc.jpg');
  assert.equal(coverUrl('https://evil.com/media/games/a.jpg'), '');
  assert.equal(coverUrl(null), '');
});

test('shapeResults: título, ano, capa e plataforma; no máximo 8', () => {
  const raw = { results: [{ name: 'Hades', released: '2020-09-17', background_image: 'https://media.rawg.io/media/games/x/y.jpg', platforms: [{ platform: { slug: 'pc' } }, { platform: { slug: 'nintendo-switch' } }] }, { name: '' }, null, ...Array.from({ length: 12 }, (_, i) => ({ name: 'J' + i }))] };
  const r = shapeResults(raw);
  assert.equal(r.length, 8);
  assert.deepEqual(r[0], { title: 'Hades', year: 2020, cover: 'https://media.rawg.io/media/crop/600/400/games/x/y.jpg', platform: 'PC', genres: [] });
  assert.equal(r[1].cover, '');
  assert.deepEqual(shapeResults(null), []);
});

test('shapeGenres: nomes em português, só os conhecidos, sem repetir, no máximo 3', () => {
  assert.deepEqual(shapeGenres([{ slug: 'role-playing-games-rpg' }, { slug: 'action' }, { slug: 'xx' }, { slug: 'action' }, { slug: 'indie' }, { slug: 'puzzle' }]), ['RPG', 'Ação', 'Indie']);
  assert.deepEqual(shapeGenres(null), []);
  assert.deepEqual(shapeResults({ results: [{ name: 'Hades', genres: [{ slug: 'action' }, { slug: 'indie' }] }] })[0].genres, ['Ação', 'Indie']);
});
