import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFunctions } from './load-functions.mjs';

const s = loadFunctions(['clActivities', 'clGoals', 'clNum', 'clValid', 'clBmr', 'clPlan', 'clLastWeight'], {}, 'calorias.js');
const J = (x) => JSON.parse(JSON.stringify(x));
const base = { sex: 'm', age: 30, height: 180, weight: 80, activity: 'moderado', goal: 'manter' };

test('TMB Mifflin-St Jeor: homem e mulher', () => {
  assert.equal(s.clBmr(base), 1780);
  assert.equal(s.clBmr({ ...base, sex: 'f', weight: 60, height: 165, age: 25 }), 1345);
});

test('plano: manter = gasto diário; perder −15%; ganhar +10%', () => {
  const m = J(s.clPlan(base));
  assert.equal(m.tdee, 2759);
  assert.equal(m.kcal, 2760);
  assert.equal(J(s.clPlan({ ...base, goal: 'perder' })).kcal, 2350);
  assert.equal(J(s.clPlan({ ...base, goal: 'ganhar' })).kcal, 3030);
});

test('macros: proteína 1,8 g/kg (2,0 no ganho), gordura 0,9 g/kg, carbo = resto', () => {
  const m = J(s.clPlan(base));
  assert.deepEqual([m.protein, m.fat], [144, 72]);
  assert.equal(m.carbs, Math.round((m.kcal - 144 * 4 - 72 * 9) / 4));
  assert.equal(J(s.clPlan({ ...base, goal: 'ganhar' })).protein, 160);
});

test('trava de segurança: meta nunca abaixo da TMB', () => {
  const p = J(s.clPlan({ ...base, activity: 'sedentario', goal: 'perder', weight: 50, height: 150, age: 60, sex: 'f' }));
  assert.ok(p.kcal >= p.bmr);
});

test('validação e dados incompletos', () => {
  assert.equal(s.clValid(base), '');
  assert.ok(s.clValid({ ...base, age: 5 }));
  assert.ok(s.clValid({ ...base, sex: '' }));
  assert.ok(s.clValid({ ...base, goal: 'x' }));
  assert.equal(s.clPlan({}), null);
  assert.equal(J(s.clPlan({ ...base, weight: '80,5' })) !== null, true);
});

test('último peso do Corpo', () => {
  assert.equal(s.clLastWeight([{ date: '2026-01-01', bodyWeight: '80' }, { date: '2026-03-01', weight: 78.5 }, { date: '2026-02-01', bodyWeight: '' }]), '78.5');
  assert.equal(s.clLastWeight([]), '');
});
