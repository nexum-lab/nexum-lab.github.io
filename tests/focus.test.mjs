import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFunctions } from './load-functions.mjs';

const f = loadFunctions(
  ['FC_QUOTES', 'fcPeriod', 'fcMinutes', 'fcGreeting', 'fcQuote', 'fcAddDays', 'fcDow', 'fcIsScheduled', 'fcPending', 'fcPick', 'fcHabitStreak', 'fcMentorPrompt'],
  {},
  'focus.js',
);

test('períodos do dia e saudação', () => {
  assert.equal(f.fcPeriod('07:30'), 'morning');
  assert.equal(f.fcPeriod('12:00'), 'afternoon');
  assert.equal(f.fcPeriod('18:00'), 'night');
  assert.equal(f.fcPeriod(''), 'any');
  assert.equal(f.fcPeriod('lixo'), 'any');
  assert.equal(f.fcGreeting(3), 'Boa madrugada.');
  assert.equal(f.fcGreeting(9), 'Bom dia.');
  assert.equal(f.fcGreeting(15), 'Boa tarde.');
  assert.equal(f.fcGreeting(21), 'Boa noite.');
  assert.ok(f.FC_QUOTES.includes(f.fcQuote('2026-12-01')));
});

const H = (id, extra = {}) => ({ id, name: id, frequency: 'daily', days: [], time: '', ...extra });

test('fcPending respeita dias da semana, pausados e checks', () => {
  // 2026-12-01 é terça (2)
  const habits = [H('a'), H('b', { frequency: 'weekly', days: [1, 3] }), H('c', { frequency: 'weekly', days: [2] }), H('d', { active: false }), H('e')];
  const checks = { '2026-12-01_e': true };
  assert.deepEqual(f.fcPending(habits, checks, '2026-12-01').map(h => h.id), ['a', 'c']);
});

test('fcPick: horário chegado primeiro, depois sem horário, depois os mais tarde; pular funciona', () => {
  const p = [H('tarde', { time: '20:00' }), H('livre'), H('cedo', { time: '07:00' })];
  assert.equal(f.fcPick(p, 8 * 60).id, 'cedo');
  assert.equal(f.fcPick(p.filter(h => h.id !== 'cedo'), 8 * 60).id, 'livre');
  assert.equal(f.fcPick([H('tarde', { time: '20:00' })], 8 * 60).id, 'tarde');
  assert.equal(f.fcPick(p, 8 * 60, ['cedo']).id, 'livre');
  assert.equal(f.fcPick(p, 8 * 60, ['cedo', 'livre', 'tarde']), null);
  assert.equal(f.fcPick([], 0), null);
});

test('fcHabitStreak: conta dias seguidos, hoje pendente não quebra, falha quebra, semanal pula dias fora', () => {
  const h = H('x');
  const mk = days => Object.fromEntries(days.map(d => [d + '_x', true]));
  assert.equal(f.fcHabitStreak(h, mk(['2026-11-29', '2026-11-30']), '2026-12-01'), 2); // hoje pendente
  assert.equal(f.fcHabitStreak(h, mk(['2026-11-29', '2026-11-30', '2026-12-01']), '2026-12-01'), 3);
  assert.equal(f.fcHabitStreak(h, mk(['2026-11-28', '2026-11-30']), '2026-12-01'), 1); // 29 falhou
  // semanal seg/qua/sex: 30/11 seg e 27/11 sex cumpridos, 28-29 fora do programa
  const w = H('x', { frequency: 'weekly', days: [1, 3, 5] });
  assert.equal(f.fcHabitStreak(w, mk(['2026-11-27', '2026-11-30']), '2026-12-01'), 2);
  // createdAt limita a contagem
  assert.equal(f.fcHabitStreak({ ...h, createdAt: '2026-11-30' }, mk(['2026-11-28', '2026-11-29', '2026-11-30']), '2026-12-01'), 1);
});

test('fcMentorPrompt inclui o contexto do dia', () => {
  const ctx = { pending: [H('Ler'), H('Orar')], done: 1, total: 3 };
  assert.match(f.fcMentorPrompt('start', ctx), /1 de 3.*Ler, Orar/);
  assert.match(f.fcMentorPrompt('plan', { pending: [], done: 3, total: 3 }), /Pendentes: nenhum/);
});
