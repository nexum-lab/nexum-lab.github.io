import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFunctions } from './load-functions.mjs';

const a = loadFunctions(['AS_KINDS', 'AS_DAYS', 'asTimeMin', 'asDaysList', 'asCleanBlocks', 'asSafeUrl'], {}, 'assistant.js');
const s = loadFunctions(['exDow', 'exAddDays', 'exRoutine', 'exDayScore', 'exWeek', 'exCanSwitch', 'exNormalize'], { asDaysList: a.asDaysList }, 'exec.js');
const J = (x) => JSON.parse(JSON.stringify(x));

test('rotinas prontas passam pela limpeza de blocos e têm horários distintos', () => {
  for (const mode of ['turno', 'normal']) {
    const r = J(s.exRoutine(mode));
    assert.equal(J(a.asCleanBlocks(r)).length, r.length);
    assert.equal(new Set(r.map((b) => b.time)).size, r.length);
    assert.ok(r.some((b) => b.kind === 'sono') && r.some((b) => b.kind === 'projeto') && r.some((b) => b.kind === 'treino'));
  }
  const t = J(s.exRoutine('turno'));
  assert.equal(t.find((b) => b.kind === 'treino').time, '14:00');
  assert.equal(t.find((b) => b.kind === 'sono').time, '09:30');
});

test('placar do dia conta blocos concluídos', () => {
  const blocks = J(s.exRoutine('turno'));
  const log = { '2026-12-23': { 'as-treino': { doneAt: 1 }, 'as-sono': { doneAt: 2 }, 'as-estudo': { startedAt: 3 } } };
  assert.deepEqual(J(s.exDayScore(blocks, log, '2026-12-23')), { done: 2, total: 6, pct: 33 });
  assert.deepEqual(J(s.exDayScore([], log, '2026-12-23')), { done: 0, total: 0, pct: 0 });
});

test('média de 7 dias ignora dias sem blocos', () => {
  const blocks = [{ id: 'x', active: true, days: 'mwf' }];
  const log = { '2026-12-21': { x: { doneAt: 1 } } }; // segunda feita; quarta e sexta não
  const w = J(s.exWeek(blocks, log, '2026-12-23'));
  assert.equal(w.days.length, 7);
  assert.equal(w.days[6].key, '2026-12-23');
  assert.equal(w.avg, 33); // sex 0%, seg 100%, qua 0%
});

test('troca de projeto só no dia da revisão ou sem projeto', () => {
  assert.equal(s.exCanSwitch('2026-12-20', 0, true), true); // domingo
  assert.equal(s.exCanSwitch('2026-12-22', 0, true), false);
  assert.equal(s.exCanSwitch('2026-12-22', 0, false), true);
  assert.equal(s.exCanSwitch('2026-12-22', 2, true), true);
});

test('exNormalize sanitiza', () => {
  const n = J(s.exNormalize({ main: { name: 'Aura', pct: 150, why: 5 }, parking: [{ text: 'x'.repeat(300) }, null], reviewDay: 9 }));
  assert.equal(n.main.pct, 100);
  assert.equal(n.parking.length, 1);
  assert.equal(n.parking[0].text.length, 120);
  assert.equal(n.reviewDay, 0);
  assert.equal(J(s.exNormalize(null)).main, null);
});
