import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFunctions } from './load-functions.mjs';

let n = 0;
const globals = {
  uid: () => 'gen' + ++n,
  defaultHabits: [{ name: 'Beber água', frequency: 'daily' }],
};
const f = loadFunctions(
  ['NUM_KEYS', 'sanitizeData', 'migrateWorkoutPrograms', 'plainObject', 'freshData', 'normalizeDataRaw', 'normalizeData', 'esc'],
  globals,
);

test('esc escapa HTML e trata null/undefined', () => {
  assert.equal(f.esc('<img src=x onerror="a">&\''), '&lt;img src=x onerror=&quot;a&quot;&gt;&amp;&#39;');
  assert.equal(f.esc(null), '');
  assert.equal(f.esc(undefined), '');
  assert.equal(f.esc(0), '0');
});

test('sanitizeData remove caracteres perigosos de ids (inclusive aninhados e em arrays)', () => {
  const d = f.sanitizeData({
    id: `a'); alert(1);//`,
    habits: [{ id: 'ok-1', bookId: '"><b>x' }],
    nested: { deep: { programId: "x'y" } },
  });
  assert.equal(d.id, 'aalert1');
  assert.equal(d.habits[0].id, 'ok-1');
  assert.equal(d.habits[0].bookId, 'bx');
  assert.equal(d.nested.deep.programId, 'xy');
});

test('sanitizeData zera campos numéricos com texto malicioso e preserva números válidos', () => {
  const d = f.sanitizeData({ sets: '3', reps: 'x', repsMin: '<b>', pages: '12,5', load: 'abc', rest: ' 90 ', total: 5 });
  assert.equal(d.sets, '3');
  assert.equal(d.repsMin, 0);
  assert.equal(d.pages, '12,5');
  assert.equal(d.load, '');
  assert.equal(d.rest, ' 90 ');
  assert.equal(d.total, 5);
});

test('sanitizeData não estoura a pilha com estruturas muito profundas', () => {
  const root = {};
  let cur = root;
  for (let i = 0; i < 500; i++) cur = cur.x = {};
  assert.doesNotThrow(() => f.sanitizeData(root));
});

test('normalizeData completa backup vazio/antigo com todos os campos', () => {
  for (const input of [null, undefined, {}, { habits: 'quebrado', water: 5, checks: null }]) {
    const d = f.normalizeData(input);
    for (const k of ['habits', 'body', 'workouts', 'workoutPrograms', 'workoutSessions', 'books', 'readings', 'gratitude', 'failures', 'nutritionMeals'])
      assert.ok(Array.isArray(d[k]), `${k} deve ser array`);
    assert.equal(typeof d.checks, 'object');
    assert.deepEqual({ ...d.checkins }, {});
    assert.deepEqual({ ...d.reviews }, {});
    assert.equal(d.water.goalMl, 3000);
    assert.ok(d.habits.length >= 1, 'hábitos padrão');
  }
});

test('normalizeData preserva dados válidos e higieniza ids', () => {
  const d = f.normalizeData({
    habits: [{ id: "h'1", name: 'Ler' }],
    water: { goalMl: 2500, daily: { '2026-11-30': 500 } },
    workoutSessions: [{ day: 'A"x' }],
  });
  assert.equal(d.habits[0].id, 'h1');
  assert.equal(d.water.goalMl, 2500);
  assert.equal(d.water.daily['2026-11-30'], 500);
  assert.equal(d.workoutSessions[0].day, 'Ax');
});

test('migrateWorkoutPrograms agrupa fichas antigas por nome em dias e mantém as novas', () => {
  const out = f.migrateWorkoutPrograms([
    { id: 'n1', name: 'Nova', days: [{ key: 'A', exercises: [] }] },
    { id: 'o1', name: 'Antiga', day: 'A', exercises: [{ name: 'Supino' }] },
    { id: 'o2', name: 'Antiga', day: 'B', exercises: [{ name: 'Remada' }] },
    { id: 'o3', name: 'Antiga', day: 'A', exercises: [{ name: 'Crucifixo' }] },
  ]);
  assert.equal(out.length, 2);
  const old = out.find(p => p.name === 'Antiga');
  assert.deepEqual([...old.days.map(d => d.key)], ['A', 'B']);
  assert.equal(old.days[0].exercises.length, 2);
  assert.equal(f.migrateWorkoutPrograms(undefined).length, 0);
});
