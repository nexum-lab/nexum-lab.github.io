import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFunctions } from './load-functions.mjs';

const s = loadFunctions(['DP_CATALOG', 'dpDefault', 'DP_PAGES', 'dpNormalize', 'dpAllowed', 'dpIds', 'dpMove', 'dpLayout', 'dpFmt', 'dpSummary'], {}, 'dash.js');
const J = (x) => JSON.parse(JSON.stringify(x));

test('dpNormalize: nome curto e só ids conhecidos, sem repetição', () => {
  const p = J(s.dpNormalize({ name: '  Diego Nicolato com um nome gigante demais para caber  ', cards: ['agua', 'x', 'agua', 'treino'] }));
  assert.equal(p.name.length, 30);
  assert.deepEqual(p.cards, ['agua', 'treino']);
  assert.deepEqual(J(s.dpNormalize(null)), { name: '', cards: null });
  assert.deepEqual(J(s.dpNormalize({ cards: 'x' })).cards, null);
});

test('dpIds: padrão quando não escolheu; lista vazia é respeitada', () => {
  assert.deepEqual(J(s.dpIds({})), J(s.dpDefault()));
  assert.deepEqual(J(s.dpIds({ cards: [] })), []);
});

test('Mentor só aparece no painel para a conta administradora', () => {
  assert.equal(s.dpAllowed('mentor'), false);
  assert.equal(s.dpAllowed('agua'), true);
  assert.deepEqual(J(s.dpIds({ cards: ['mentor', 'agua'] })), ['agua']);
});

test('dpMove: sobe, desce e respeita os limites', () => {
  assert.deepEqual(J(s.dpMove(['a', 'b', 'c'], 'b', -1)), ['b', 'a', 'c']);
  assert.deepEqual(J(s.dpMove(['a', 'b', 'c'], 'c', 1)), ['a', 'b', 'c']);
  assert.deepEqual(J(s.dpMove(['a', 'b'], 'z', 1)), ['a', 'b']);
});

test('dpLayout por quantidade de cards', () => {
  assert.equal(s.dpLayout(1), 'n1');
  assert.equal(s.dpLayout(2), 'n2');
  assert.equal(s.dpLayout(3), 'n3');
  assert.equal(s.dpLayout(7), 'nx');
});

test('dpSummary: macros, água e hábitos', () => {
  const c = { kcal: 1100, kcalGoal: 2200, protein: 80, proteinGoal: 160, waterMl: 1500, waterGoalMl: 3000, waterLabel: '1,5 L', waterGoalLabel: '3 L', habitsDone: 2, habitsTotal: 4 };
  assert.equal(J(s.dpSummary('add_food', c)).pct, 50);
  assert.equal(J(s.dpSummary('macros', c)).main, '80 g prot.');
  assert.equal(J(s.dpSummary('agua', c)).pct, 50);
  assert.equal(J(s.dpSummary('habitos', c)).main, '2/4');
});

test('todo card do catálogo leva a algum lugar', () => {
  for (const c of J(s.DP_CATALOG)) assert.ok(s.DP_PAGES[c.id] || ['agua', 'habitos', 'recap', 'guia'].includes(c.id), c.id);
});
