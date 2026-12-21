import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFunctions } from './load-functions.mjs';

const norm = (i) => ({ ...i, title: String(i.title || ''), lists: Array.isArray(i.lists) ? i.lists : [] });
const okCover = (u) => typeof u === 'string' && /^https:\/\/(image\.tmdb\.org|media\.rawg\.io)\//.test(u);
const s = loadFunctions(['lsEligible', 'lsPayload', 'lsSafe', 'lsHasItem'], { LS_MAX_LISTS: 10, LS_MAX_ITEMS: 40, tvNormalizeItem: norm, gmNormalizeItem: norm, tvPosterOk: okCover, gmCoverOk: okCover }, 'listas.js');
const J = (x) => JSON.parse(JSON.stringify(x));

test('lsEligible: fila, pausados e quero ver nunca saem', () => {
  assert.equal(s.lsEligible('screens', { status: 'seen' }), true);
  assert.equal(s.lsEligible('screens', { status: 'want' }), false);
  assert.equal(s.lsEligible('screens', { type: 's', status: 'watching' }), true);
  assert.equal(s.lsEligible('games', { status: 'queue' }), false);
  assert.equal(s.lsEligible('games', { status: 'dropped' }), false);
  assert.equal(s.lsEligible('games', { status: 'platinum' }), true);
});

test('lsPayload: só listas marcadas e itens liberados', () => {
  const lists = [{ id: 'a', name: 'Top', shared: true }, { id: 'b', name: 'Privada' }, { id: 'c', name: 'Fila', shared: true }];
  const items = [
    { title: 'Dark', type: 's', status: 'seen', rating: 9, lists: ['a', 'b'], review: 'segredo' },
    { title: 'Futuro', type: 'm', status: 'want', lists: ['a', 'c'] },
  ];
  const p = J(s.lsPayload('screens', lists, items));
  assert.equal(p.length, 1);
  assert.equal(p[0].n, 'Top');
  assert.deepEqual(p[0].i.map((i) => i.t), ['Dark']);
  assert.equal(JSON.stringify(p).includes('segredo'), false);
});

test('lsSafe: descarta capas inválidas e limita nota', () => {
  const r = J(s.lsSafe('games', [{ n: 'X', i: [{ t: 'Zelda', r: 99, c: 'https://evil.com/a.jpg' }, { t: '' }] }, { n: 'vazia', i: [] }]));
  assert.equal(r.length, 1);
  assert.equal(r[0].items.length, 1);
  assert.equal(r[0].items[0].rating, 10);
  assert.equal(r[0].items[0].cover, '');
});

test('lsHasItem: compara título e ano', () => {
  const mine = [{ title: 'Dark', year: 2017 }];
  assert.equal(s.lsHasItem(mine, ' dark ', 2017), true);
  assert.equal(s.lsHasItem(mine, 'Dark', 2020), false);
  assert.equal(s.lsHasItem(mine, 'Outro', 2017), false);
});
