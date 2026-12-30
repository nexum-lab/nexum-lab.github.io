import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFunctions } from './load-functions.mjs';

const s = loadFunctions(['nvNorm', 'nvCatalog', 'nvAllItems', 'nvDefaultPins', 'nvPins', 'nvTogglePin', 'nvFilter', 'nvCounts'], {}, 'navhub.js');
const J = (x) => JSON.parse(JSON.stringify(x));

test('nvCatalog: tudo à vista, Mentor só para o administrador, sem página repetida', () => {
  const user = J(s.nvAllItems(false)).map((i) => i.page);
  const adm = J(s.nvAllItems(true)).map((i) => i.page);
  assert.ok(!user.includes('mentor'));
  assert.ok(adm.includes('mentor'));
  assert.equal(new Set(adm).size, adm.length);
  for (const p of ['habits', 'training', 'nutrition', 'physical', 'goals', 'exec', 'study', 'books', 'dream', 'gratitude', 'review', 'failures', 'screens', 'games', 'independencia']) {
    assert.ok(user.includes(p), p + ' precisa aparecer em Explorar');
  }
});

test('nvPins: padrão, validação, limite de 6 e alternar', () => {
  assert.deepEqual(J(s.nvPins(undefined, false)), ['independencia', 'goals', 'study', 'screens']);
  assert.deepEqual(J(s.nvPins(['mentor', 'goals', 'goals', 'xx', 7], false)), ['goals']);
  assert.deepEqual(J(s.nvPins(['mentor', 'goals'], true)), ['mentor', 'goals']);
  assert.deepEqual(J(s.nvTogglePin(['goals'], 'study', false)), ['goals', 'study']);
  assert.deepEqual(J(s.nvTogglePin(['goals', 'study'], 'goals', false)), ['study']);
  assert.deepEqual(J(s.nvTogglePin(['goals'], 'mentor', false)), ['goals']);
  const six = ['goals', 'study', 'books', 'dream', 'exec', 'games'];
  assert.deepEqual(J(s.nvTogglePin(six, 'screens', false)), six);
  assert.deepEqual(J(s.nvPins([], false)), []);
});

test('nvFilter: busca sem acento, por nome ou grupo, e some o que não bate', () => {
  const g = s.nvCatalog(false);
  assert.deepEqual(J(s.nvFilter(g, 'alimentacao')).flatMap((x) => x.items.map((i) => i.page)), ['nutrition']);
  assert.deepEqual(J(s.nvFilter(g, 'FILMES')).flatMap((x) => x.items.map((i) => i.page)), ['screens']);
  assert.deepEqual(J(s.nvFilter(g, 'lazer')).flatMap((x) => x.items.map((i) => i.page)), ['screens', 'games', 'trophies']);
  assert.equal(s.nvFilter(g, 'zzz').length, 0);
  assert.equal(s.nvFilter(g, '  ').length, g.length);
});

test('nvCounts: treinos dos últimos 7 dias, livros lidos e jogos zerados no ano', () => {
  const d = {
    workoutSessions: [{ date: '2026-12-20' }, { date: '2026-12-10' }],
    books: [{ status: 'finished' }, { status: 'reading' }, null],
    games: { items: [{ status: 'done', date: '2026-03-01' }, { status: 'platinum', date: '2026-12-01' }, { status: 'done', date: '2025-01-01' }, { status: 'playing', date: '2026-12-01' }] },
  };
  assert.deepEqual(J(s.nvCounts(d, '2026-12-15', 2026)), { workouts: 1, books: 1, games: 2 });
  assert.deepEqual(J(s.nvCounts(null, '2026-12-15', 2026)), { workouts: 0, books: 0, games: 0 });
});
