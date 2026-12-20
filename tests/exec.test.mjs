import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFunctions } from './load-functions.mjs';

const a = loadFunctions(['AS_KINDS', 'AS_DAYS', 'asTimeMin', 'asDaysList', 'asCleanBlocks', 'asSafeUrl'], {}, 'assistant.js');
const s = loadFunctions(['exDow', 'exAddDays', 'exRoutine', 'exDayScore', 'exWeek', 'exCanSwitch', 'exNormalize', 'exTriggerCounts', 'exFailedYesterday', 'exDayOk'], { asDaysList: a.asDaysList }, 'exec.js');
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

const s2 = loadFunctions(['exDow', 'exAddDays', 'exDayScore', 'exKindDays', 'exDayOk', 'exStreak'], { asDaysList: a.asDaysList }, 'exec.js');
test('Dia difícil mantém a sequência e treinos são contados', () => {
  const blocks = [{ id: 't', kind: 'treino', active: true, days: 'all' }, { id: 'e', kind: 'estudo', active: true, days: 'all' }];
  const log = {
    '2026-12-21': { t: { doneAt: 1 }, e: { doneAt: 1 } },
    '2026-12-23': { t: { doneAt: 1 } },
  };
  const hard = { '2026-12-22': true };
  assert.equal(s2.exDayOk(blocks, log, hard, '2026-12-22'), true); // dia difícil cumprido
  assert.equal(s2.exDayOk(blocks, log, {}, '2026-12-22'), false);
  assert.equal(s2.exStreak(blocks, log, hard, '2026-12-23'), 2); // 23 está em 50%: não conta ainda; 22 (difícil) e 21 contam
  assert.equal(s2.exKindDays(blocks, log, '2026-12-23', 'treino', 7), 2);
});

test('retrospectiva: gatilhos e "ontem falhou"', () => {
  assert.deepEqual(J(s.exTriggerCounts([{ trigger: 'A' }, { trigger: 'B' }, { trigger: 'A' }, {}])), [['A', 2], ['B', 1]]);
  const blocks = [{ id: 't', active: true, days: 'all' }];
  assert.equal(s.exFailedYesterday(blocks, {}, {}, '2026-12-23'), true);
  assert.equal(s.exFailedYesterday(blocks, { '2026-12-22': { t: { doneAt: 1 } } }, {}, '2026-12-23'), false);
  assert.equal(s.exFailedYesterday(blocks, {}, { '2026-12-22': true }, '2026-12-23'), false);
  assert.equal(s.exFailedYesterday([], {}, {}, '2026-12-23'), false);
});

test('exNormalize: regras, próxima ação e quedas', () => {
  const n = J(s.exNormalize({ rules: [{ id: 'a b', when: 'x', then: 'y', time: '9:5' }, { id: '', when: 'x', then: 'y' }], next: { for: '2026-12-02', text: 'z' }, autopsies: [{ project: 'P', pct: 200 }] }));
  assert.equal(n.rules.length, 1);
  assert.equal(n.rules[0].id, 'ab');
  assert.equal(n.rules[0].time, '');
  assert.equal(n.next.text, 'z');
  assert.equal(n.autopsies[0].pct, 100);
});
