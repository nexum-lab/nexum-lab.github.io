import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFunctions } from './load-functions.mjs';

const fc = loadFunctions(['fcAddDays', 'fcDow', 'fcIsScheduled'], {}, 'focus.js');
const g = loadFunctions(
  ['GL_AREAS', 'glAreaName', 'glScore', 'glAssessments', 'glWeakest', 'glRadarPoints', 'glDaysLeft', 'glProgress', 'glFocusGoal', 'glMentorPrompt'],
  { fcAddDays: fc.fcAddDays, fcIsScheduled: fc.fcIsScheduled },
  'goals.js',
);

test('glAssessments valida notas, ignora lixo e datas futuras e ordena', () => {
  const src = {
    '2026-12-01': { health: 7, career: 11, money: '4', mind: 2.5, fun: 0 },
    '2026-11-01': { health: 3 },
    '2027-01-01': { health: 9 },
    lixo: { health: 5 },
    '2026-10-01': 'x',
  };
  const a = g.glAssessments(src, '2026-12-01');
  assert.deepEqual([...a.map(x => x.date)], ['2026-11-01', '2026-12-01']);
  assert.deepEqual({ ...a[1].scores }, { health: 7, money: 4, fun: 0 });
  assert.equal(g.glAssessments(null, '2026-12-01').length, 0);
  assert.equal(g.glAssessments([], '2026-12-01').length, 0);
});

test('glWeakest escolhe a menor nota (empate: primeira da ordem) e null sem notas', () => {
  assert.equal(g.glWeakest({ health: 5, career: 2, money: 2 }), 'career');
  assert.equal(g.glWeakest({}), null);
});

test('glRadarPoints: topo para nota máxima e centro para zero', () => {
  const p = g.glRadarPoints({ health: 10 }, 100, 150, 150).split(' ');
  assert.equal(p.length, 6);
  assert.equal(p[0], '150,50');
  assert.equal(p[1], '150,150');
});

test('glDaysLeft', () => {
  assert.equal(g.glDaysLeft('2026-12-10', '2026-12-01'), 9);
  assert.equal(g.glDaysLeft('2026-11-30', '2026-12-01'), -1);
  assert.equal(g.glDaysLeft('', '2026-12-01'), null);
});

test('glProgress conta só hábitos vinculados e programados nos últimos 7 dias', () => {
  const habits = [
    { id: 'a', frequency: 'daily' },
    { id: 'b', frequency: 'weekly', days: [2] }, // terça
    { id: 'c', frequency: 'daily' },
  ];
  const goal = { habitIds: ['a', 'b', 'zzz'] };
  const checks = { '2026-12-01_a': true, '2026-11-30_a': true, '2026-12-01_b': true, '2026-12-01_c': true };
  // 7 dias (25/11 a 01/12): a=7 programados, b=1 (só 01/12), c ignorado
  const p = g.glProgress(goal, habits, checks, '2026-12-01');
  assert.deepEqual({ ...p }, { linked: 2, sched: 8, done: 3, pct: 38 });
  assert.equal(g.glProgress({ habitIds: [] }, habits, checks, '2026-12-01').pct, null);
});

test('glFocusGoal: prazo mais próximo entre as abertas', () => {
  const goals = [{ id: 1, done: true, deadline: '2026-01-01' }, { id: 2 }, { id: 3, deadline: '2026-12-20' }, { id: 4, deadline: '2026-12-05' }];
  assert.equal(g.glFocusGoal(goals).id, 4);
  assert.equal(g.glFocusGoal([{ done: true }]), null);
});

test('glMentorPrompt lista metas e notas', () => {
  const t = g.glMentorPrompt([{ title: 'Correr 5 km', area: 'health', deadline: '2026-12-11', next: 'caminhar' }], { scores: { health: 4 } }, '2026-12-01');
  assert.match(t, /Correr 5 km \(Saúde\), prazo em 10 dias, próximo passo: caminhar/);
  assert.match(t, /Saúde 4\/10/);
});
