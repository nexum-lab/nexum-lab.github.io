import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFunctions } from './load-functions.mjs';

const r = loadFunctions(['RT_NUDGES', 'rtNudgePrefs', 'rtCleanPriorities', 'rtProgress', 'rtShouldClose', 'rtCarry'], {}, 'rituals.js');
const fc = loadFunctions(['fcAddDays', 'fcDow', 'fcIsScheduled', 'fcMissed'], {}, 'focus.js');

test('rtCleanPriorities: máx. 3, sem vazios, corta em 80 e preserva "feito" de textos iguais', () => {
  const out = r.rtCleanPriorities(['  A  ', '', 'B', 'C', 'D', 'x'.repeat(200)], []);
  assert.deepEqual([...out.map(p => p.text)], ['A', 'B', 'C']);
  assert.equal(new Set(out.map(p => p.id)).size, 3);
  const again = r.rtCleanPriorities(['B', 'novo'], [{ id: 'keep', text: 'B', done: true }]);
  assert.equal(again[0].id, 'keep');
  assert.equal(again[0].done, true);
  assert.equal(again[1].done, false);
  assert.equal(r.rtCleanPriorities(['y'.repeat(200)])[0].text.length, 80);
  assert.equal(r.rtCleanPriorities(null).length, 0);
});

test('rtProgress', () => {
  assert.deepEqual({ ...r.rtProgress({ priorities: [{ done: true }, { done: false }] }) }, { total: 2, done: 1 });
  assert.deepEqual({ ...r.rtProgress(undefined) }, { total: 0, done: 0 });
});

test('rtShouldClose: à noite ou com tudo feito, e nunca se já fechado', () => {
  assert.equal(r.rtShouldClose(17, false, false), false);
  assert.equal(r.rtShouldClose(18, false, false), true);
  assert.equal(r.rtShouldClose(10, true, false), true);
  assert.equal(r.rtShouldClose(22, true, true), false);
});

test('rtCarry: amanhã + pendentes de ontem, sem duplicar, máx. 3', () => {
  const plans = { '2026-11-30': { priorities: [{ text: 'A', done: true }, { text: 'B', done: false }, { text: 'C', done: false }, { text: 'D', done: false }] } };
  const closings = { '2026-11-30': { tomorrow: 'B' } };
  assert.deepEqual([...r.rtCarry(plans, closings, '2026-11-30')], ['B', 'C', 'D']);
  assert.deepEqual([...r.rtCarry({}, { '2026-11-30': { tomorrow: ' X ' } }, '2026-11-30')], ['X']);
  assert.deepEqual([...r.rtCarry(null, null, '2026-11-30')], []);
});

test('fcMissed: programado ontem e hoje, não feito ontem; ignora recém-criados e pausados', () => {
  const H = (id, x = {}) => ({ id, frequency: 'daily', days: [], ...x });
  const habits = [H('a'), H('b'), H('c', { createdAt: '2026-12-01' }), H('d', { active: false }), H('e', { frequency: 'weekly', days: [2] })];
  const checks = { '2026-11-30_b': true };
  assert.deepEqual([...fc.fcMissed(habits, checks, '2026-12-01').map(h => h.id)], ['a']);
  assert.equal(fc.fcMissed(habits, { ...checks, '2026-12-01_a': true }, '2026-12-01').length, 0);
});

test('rtNudgePrefs: padrões ligados e horários validados (iguais aos do servidor)', () => {
  const d = r.rtNudgePrefs(undefined);
  assert.deepEqual(JSON.parse(JSON.stringify(d)), {
    plan: { on: true, time: '08:00' }, idle: { on: true, time: '14:00' }, close: { on: true, time: '21:00' },
  });
  const p = r.rtNudgePrefs({ plan: { on: false, time: '07:30' }, idle: { on: 'x', time: '25:00' }, close: [] });
  assert.deepEqual(JSON.parse(JSON.stringify(p.plan)), { on: false, time: '07:30' });
  assert.deepEqual(JSON.parse(JSON.stringify(p.idle)), { on: true, time: '14:00' });
  assert.equal(p.close.time, '21:00');
});
