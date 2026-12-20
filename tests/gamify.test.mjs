import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFunctions } from './load-functions.mjs';

const g = loadFunctions(
  ['GM_XP', 'gmLevelFloor', 'gmTitle', 'gmLevelInfo', 'gmDow', 'gmScheduledOn', 'gmTotalXp', 'gmQuests'],
  {},
  'gamify.js',
);

test('gmLevelInfo: nível 1 com 0 XP, sobe em 100, 300, 600', () => {
  assert.equal(g.gmLevelInfo(0).level, 1);
  assert.equal(g.gmLevelInfo(99).level, 1);
  assert.equal(g.gmLevelInfo(100).level, 2);
  assert.equal(g.gmLevelInfo(299).level, 2);
  assert.equal(g.gmLevelInfo(300).level, 3);
  const i = g.gmLevelInfo(150);
  assert.deepEqual([i.into, i.span, i.pct], [50, 200, 25]);
  assert.equal(g.gmLevelInfo(-5).xp, 0);
  assert.equal(g.gmLevelInfo('x').level, 1);
});

test('gmTitle: muda a cada 3 níveis e trava no último', () => {
  assert.equal(g.gmTitle(1), 'Iniciante');
  assert.equal(g.gmTitle(4), 'Aprendiz');
  assert.equal(g.gmTitle(999), 'Lenda');
});

// 2026-12-21 é segunda (dow 1), 2026-12-22 é terça.
const habits = [
  { id: 'a', frequency: 'daily', days: [] },
  { id: 'b', frequency: 'weekly', days: [1] },
];

test('gmTotalXp: hábitos, dia perfeito, treino e água', () => {
  const d = {
    habits,
    checks: { '2026-12-21_a': true, '2026-12-21_b': true, '2026-12-22_a': true, '2026-12-22_b': true, '2026-12-22_x': true, '2026-12-23_a': false },
    workoutSessions: [{ date: '2026-12-21' }],
    water: { goalMl: 3000, daily: { '2026-12-21': 3000, '2026-12-22': 1000 } },
  };
  // 21: a+b = 20 + perfeito 25; 22: a+b marcados = 20 (b não é agendado na terça, mas conta) + perfeito 25;
  // "x" não existe; treino 40; água 10
  assert.equal(g.gmTotalXp(d), 20 + 25 + 20 + 25 + 40 + 10);
  assert.equal(g.gmTotalXp({}), 0);
  assert.equal(g.gmTotalXp(null), 0);
});

test('gmQuests: progresso de hábitos, treino e água do dia', () => {
  const d = {
    habits,
    checks: { '2026-12-22_a': true },
    workoutSessions: [{ date: '2026-12-22' }],
    water: { goalMl: 2000, daily: { '2026-12-22': 1000 } },
  };
  const [h, w, a] = g.gmQuests(d, '2026-12-22');
  assert.deepEqual([h.progress, h.done], ['1/1', true]);
  assert.equal(w.done, true);
  assert.deepEqual([a.progress, a.done], ['50%', false]);
});
