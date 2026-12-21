import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFunctions } from './load-functions.mjs';

const s = loadFunctions(['WK_STYLES', 'wkNum', 'wkStats', 'wkFmtDuration', 'wkFmtKg', 'wkFmtDate', 'wkCoverRect', 'wkCaption'], {}, 'tstory.js');
const J = (x) => JSON.parse(JSON.stringify(x));

test('wkStats: volume só das séries concluídas, com carga e reps reais', () => {
  const r = J(s.wkStats({
    duration: 62, totalSets: 7,
    exercises: [
      { name: 'Supino', doneSets: [0, 1], actualLoads: { 0: '80', 1: '82.5', 2: '90' }, actualReps: { 0: 10, 1: 8 }, repsMin: 8 },
      { name: 'Agachamento', doneSets: [0], actualLoads: {}, currentLoad: '100', repsMin: 5 },
      { name: 'Rosca', doneSets: [], load: 20 },
    ],
  }));
  assert.equal(r.volume, 80 * 10 + 82.5 * 8 + 100 * 5);
  assert.equal(r.sets, 3);
  assert.equal(r.duration, 62);
  assert.equal(r.exercises.length, 2);
  assert.equal(r.exercises[0].top, 82.5);
});

test('wkStats: dados faltando não quebram', () => {
  assert.deepEqual(J(s.wkStats(null)), { volume: 0, sets: 0, totalSets: 0, duration: 0, effort: 0, exercises: [] });
  assert.equal(J(s.wkStats({ exercises: [{ name: 'X', doneSets: [0], actualLoads: { 0: 'abc' } }] })).volume, 0);
  assert.equal(J(s.wkStats({ exercises: [{ name: 'X', doneSets: [0], actualLoads: { 0: '12,5' }, repsMin: 10 }] })).volume, 125);
});

test('formatação de duração, kg e data', () => {
  assert.equal(s.wkFmtDuration(45), '45 min');
  assert.equal(s.wkFmtDuration(60), '1h');
  assert.equal(s.wkFmtDuration(75), '1h15');
  assert.equal(s.wkFmtDuration(65), '1h05');
  assert.match(s.wkFmtKg(12450), /^12[.\u00a0]?450 kg$/);
  assert.equal(s.wkFmtDate('2026-12-21'), '21/12/2026');
  assert.equal(s.wkFmtDate('x'), '');
});

test('wkCoverRect cobre o quadro sem distorcer', () => {
  const r = J(s.wkCoverRect(4000, 3000, 1080, 1920));
  assert.equal(Math.round(r.h), 1920);
  assert.ok(r.w >= 1080);
  assert.ok(r.x <= 0);
  const sq = J(s.wkCoverRect(1080, 1920, 1080, 1920));
  assert.deepEqual(sq, { x: 0, y: 0, w: 1080, h: 1920 });
});

test('wkCaption: grupos, duração, volume, séries e esforço', () => {
  const t = s.wkCaption({ dayLabel: 'Peito e tríceps', duration: 68, effort: 8, exercises: [{ name: 'Supino', doneSets: [0, 1], actualLoads: { 0: 80, 1: 80 }, actualReps: { 0: 10, 1: 10 } }] });
  assert.match(t, /Treino concluído: Peito e tríceps/);
  assert.match(t, /1h08/);
  assert.match(t, /1\.600 kg|1600 kg/);
  assert.match(t, /2 séries · esforço 8\/10/);
});
