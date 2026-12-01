import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dueNudges, nudgePrefs, missedYesterday, minutes, addDays, DEFAULT_PREFS } from '../supabase/functions/caverna-push-reminders/nudges.ts';

// 2026-12-01 é terça (2)
const at = (time, date = '2026-12-01', weekday = 2) => ({ date, time, weekday });
const H = (id, x = {}) => ({ id, name: 'H' + id, frequency: 'daily', ...x });
const none = new Set();

test('minutes e addDays', () => {
  assert.equal(minutes('08:30'), 510);
  assert.equal(minutes('24:00'), null);
  assert.equal(minutes('8:30'), null);
  assert.equal(minutes(undefined), null);
  assert.equal(addDays('2026-12-01', -1), '2026-11-30');
  assert.equal(addDays('2026-01-01', -1), '2025-12-31');
});

test('nudgePrefs: padrões e validação', () => {
  assert.deepEqual(nudgePrefs({}), DEFAULT_PREFS);
  assert.deepEqual(nudgePrefs(null), DEFAULT_PREFS);
  const p = nudgePrefs({ nudgePrefs: { plan: { on: false, time: '07:15' }, idle: { on: 'sim', time: '99:99' }, close: 'x' } });
  assert.deepEqual(p.plan, { on: false, time: '07:15' });
  assert.deepEqual(p.idle, DEFAULT_PREFS.idle);
  assert.deepEqual(p.close, DEFAULT_PREFS.close);
});

test('plano: sai na janela se não há prioridades; some se já definiu, desligado ou já enviado', () => {
  const pay = { habits: [H('a')], checks: {} };
  const prefs = nudgePrefs(pay);
  assert.equal(dueNudges(at('07:59'), pay, prefs, none).length, 0);
  assert.equal(dueNudges(at('08:00'), pay, prefs, none).map(n => n.kind).join(), 'plan');
  assert.equal(dueNudges(at('08:44'), pay, prefs, none).length, 1);
  assert.equal(dueNudges(at('08:45'), pay, prefs, none).length, 0);
  assert.equal(dueNudges(at('08:10'), { ...pay, plans: { '2026-12-01': { priorities: [{ text: 'x' }] } } }, prefs, none).length, 0);
  assert.equal(dueNudges(at('08:10'), pay, prefs, new Set(['plan'])).length, 0);
  assert.equal(dueNudges(at('08:10'), { ...pay, nudgePrefs: { plan: { on: false } } }, nudgePrefs({ nudgePrefs: { plan: { on: false } } }), none).length, 0);
});

test('plano cita o hábito que falhou ontem', () => {
  const pay = { habits: [H('a', { name: 'Ler' }), H('b')], checks: { '2026-11-30_b': true } };
  const [n] = dueNudges(at('08:00'), pay, nudgePrefs(pay), none);
  assert.match(n.body, /Ontem “Ler” ficou de fora/);
});

test('idle: só se há hábitos hoje e nenhum feito; usa a versão mínima quando existe', () => {
  const pay = { habits: [H('a', { minimal: 'ler 1 página', name: 'Ler' })], checks: {} };
  const [n] = dueNudges(at('14:05'), pay, nudgePrefs(pay), none);
  assert.equal(n.kind, 'idle');
  assert.match(n.body, /ler 1 página/);
  assert.equal(dueNudges(at('14:05'), { ...pay, checks: { '2026-12-01_a': true } }, nudgePrefs(pay), none).length, 0);
  assert.equal(dueNudges(at('14:05'), { habits: [], checks: {} }, nudgePrefs({}), none).length, 0);
  // hábito semanal de outro dia não conta
  assert.equal(dueNudges(at('14:05'), { habits: [H('w', { frequency: 'weekly', days: [1] })], checks: {} }, nudgePrefs({}), none).length, 0);
});

test('fechamento: some se o dia já foi fechado; horário configurável', () => {
  const pay = { habits: [], checks: {} };
  assert.equal(dueNudges(at('21:00'), pay, nudgePrefs(pay), none)[0].kind, 'close');
  assert.equal(dueNudges(at('21:10'), { closings: { '2026-12-01': { win: 'x' } } }, nudgePrefs({}), none).length, 0);
  const custom = { nudgePrefs: { close: { on: true, time: '22:30' } } };
  assert.equal(dueNudges(at('21:10'), custom, nudgePrefs(custom), none).length, 0);
  assert.equal(dueNudges(at('22:31'), custom, nudgePrefs(custom), none).length, 1);
});

test('missedYesterday respeita dias da semana, pausados e recém-criados', () => {
  const habits = [H('a'), H('c', { createdAt: '2026-12-01' }), H('d', { active: false }), H('e', { frequency: 'weekly', days: [2] })];
  assert.deepEqual(missedYesterday(habits, {}, at('08:00')).map(h => h.id), ['a']);
});

test('dados malformados não quebram', () => {
  assert.deepEqual(dueNudges(at('08:00'), null, DEFAULT_PREFS, none).map(n => n.kind), ['plan']);
  assert.deepEqual(dueNudges(at('xx'), {}, DEFAULT_PREFS, none), []);
  assert.deepEqual(dueNudges(at('14:00'), { habits: 'x', checks: 5 }, DEFAULT_PREFS, none), []);
});
