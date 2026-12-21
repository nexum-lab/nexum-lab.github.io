import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFunctions } from './load-functions.mjs';

const s = loadFunctions(['obTrainDays', 'obClean', 'obBuildHabits', 'obIsPristine'], {}, 'onboarding.js');
const J = (x) => JSON.parse(JSON.stringify(x));

test('obTrainDays: dias espalhados na semana', () => {
  assert.deepEqual(J(s.obTrainDays(3)), [1, 3, 5]);
  assert.deepEqual(J(s.obTrainDays(0)), []);
  assert.deepEqual(J(s.obTrainDays(7)), []);
  assert.deepEqual(J(s.obTrainDays(99)), []);
});

test('obBuildHabits: no máximo 3 digitados, sem repetir, e hábitos de treino e água', () => {
  const r = J(s.obBuildHabits(['Ler', 'ler', '  Meditar  ', '', 'Dormir cedo', 'Extra'], 3, true, true, '2026-12-21'));
  assert.deepEqual(r.map((h) => h.name), ['Ler', 'Meditar', 'Dormir cedo', 'Treinar', 'Beber a meta de água']);
  const t = r.find((h) => h.name === 'Treinar');
  assert.equal(t.frequency, 'weekly');
  assert.deepEqual(t.days, [1, 3, 5]);
  assert.equal(r[0].createdAt, '2026-12-21');
  assert.equal(new Set(r.map((h) => h.id)).size, r.length);
});

test('obBuildHabits: treino diário (7x) e sem treino/água', () => {
  const d = J(s.obBuildHabits([], 7, true, false, '2026-12-21'));
  assert.equal(d.length, 1);
  assert.equal(d[0].frequency, 'daily');
  assert.deepEqual(J(s.obBuildHabits(['A'], 0, true, false, 'x')).map((h) => h.name), ['A']);
});

test('obIsPristine: só conta nova sem histórico e sem boas-vindas feitas', () => {
  assert.equal(s.obIsPristine({ habits: [], checks: {} }), true);
  assert.equal(s.obIsPristine({ habits: [{ id: 'a' }] }), false);
  assert.equal(s.obIsPristine({ habits: [], onboarding: { done: true } }), false);
  assert.equal(s.obIsPristine({ habits: [], onboarding: { skipped: true } }), false);
  assert.equal(s.obIsPristine({ habits: [], workoutSessions: [{}] }), false);
});
