import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFunctions } from './load-functions.mjs';

const f = loadFunctions(
  ['RV_FACTORS', 'rvAddDays', 'rvMonday', 'rvWeekDates', 'rvScale', 'rvCheckin', 'rvHabitDay', 'rvNum', 'rvAvg', 'rvWeekSummary', 'rvPatterns', 'rvMentorPrompt'],
  {},
  'review.js',
);

test('rvMonday / rvAddDays tratam semana (segunda a domingo) e virada de mês/ano', () => {
  assert.equal(f.rvMonday('2026-11-30'), '2026-11-30'); // segunda
  assert.equal(f.rvMonday('2026-12-06'), '2026-11-30'); // domingo
  assert.equal(f.rvMonday('2027-01-01'), '2026-12-28'); // sexta
  assert.equal(f.rvAddDays('2026-12-31', 1), '2027-01-01');
  assert.equal(f.rvAddDays('2024-02-28', 1), '2024-02-29');
  assert.equal(f.rvWeekDates('2026-11-30').length, 7);
});

test('rvCheckin só aceita valores inteiros de 1 a 5', () => {
  const data = { checkins: { '2026-11-30': { energy: 4, mood: '3', sleep: 9, x: 1 }, '2026-12-01': 'lixo' } };
  assert.deepEqual({ ...f.rvCheckin(data, '2026-11-30') }, { energy: 4, mood: 3 });
  assert.deepEqual({ ...f.rvCheckin(data, '2026-12-01') }, {});
  assert.deepEqual({ ...f.rvCheckin({}, '2026-12-01') }, {});
  assert.deepEqual({ ...f.rvCheckin({ checkins: [] }, '2026-12-01') }, {});
});

const base = () => ({
  habits: [
    { id: 'h1', name: 'Ler', frequency: 'daily', active: true },
    { id: 'h2', name: 'Correr', frequency: 'weekly', days: [1, 3], active: true },
    { id: 'h3', name: 'Pausado', frequency: 'daily', active: false },
  ],
  checks: {},
});

test('rvWeekSummary: taxa de hábitos, dias da semana, hábito que mais escapou', () => {
  const d = base();
  // semana 2026-11-30 (seg) .. 2026-12-06 (dom); "hoje" = quarta 2026-12-02
  d.checks['2026-11-30_h1'] = true;
  d.checks['2026-11-30_h2'] = true; // seg: h1+h2 feitos
  d.checks['2026-12-01_h1'] = true; // ter: só h1 (h2 não agendado)
  // qua: nada feito (h1 e h2 agendados)
  const s = f.rvWeekSummary(d, '2026-11-30', '2026-12-02');
  assert.equal(s.days, 3);
  assert.equal(s.habits.sched, 5); // seg 2 + ter 1 + qua 2
  assert.equal(s.habits.done, 3);
  assert.equal(s.habits.pct, 60);
  assert.equal(s.habits.best.date, '2026-11-30');
  assert.equal(s.habits.worst.date, '2026-12-02');
  assert.equal(s.habits.slipping.name, 'Correr'); // 1 de 2 perdido (50%) vs Ler 1 de 3 (33%)
});

test('rvWeekSummary: treinos, páginas, falhas, peso e check-ins dentro da semana', () => {
  const d = {
    ...base(),
    workoutSessions: [{ date: '2026-12-01' }, { date: '2026-11-29' }],
    readings: [{ date: '2026-12-01', pages: '12' }, { date: '2026-12-02', pages: 8 }, { date: '2026-11-20', pages: 99 }],
    failures: [{ date: '2026-12-02', status: 'Resolvida' }, { date: '2026-12-02' }],
    gratitude: [{ date: '2026-12-01' }],
    body: [
      { date: '2026-11-25', bodyWeight: '81,0' },
      { date: '2026-12-02', bodyWeight: '80.2' },
    ],
    checkins: { '2026-12-01': { energy: 4, sleep: 2 }, '2026-12-02': { energy: 2 } },
    water: { goalMl: 2000, daily: { '2026-12-01': 2500, '2026-12-02': 500 } },
  };
  const s = f.rvWeekSummary(d, '2026-11-30', '2026-12-02');
  assert.equal(s.workouts, 1);
  assert.equal(s.pages, 20);
  assert.equal(s.failures.total, 2);
  assert.equal(s.failures.resolved, 1);
  assert.equal(s.gratitude, 1);
  assert.equal(s.waterDays, 1);
  assert.equal(s.weight.last, 80.2);
  assert.ok(Math.abs(s.weight.delta - -0.8) < 1e-9);
  assert.equal(s.checkins.energy.avg, 3);
  assert.equal(s.checkins.sleep.n, 1);
  assert.equal(s.checkins.mood.avg, null);
});

test('rvWeekSummary tolera dados vazios ou corrompidos', () => {
  const s = f.rvWeekSummary({}, '2026-11-30', '2026-12-06');
  assert.equal(s.habits.pct, null);
  assert.equal(s.weight, null);
  assert.doesNotThrow(() => f.rvWeekSummary({ habits: [null], readings: [null, {}], failures: [null], body: [null, { date: 5 }] }, '2026-11-30', '2026-12-06'));
});

test('rvPatterns exige dias suficientes e calcula a diferença entre dias bons e ruins', () => {
  const d = base();
  d.habits = [{ id: 'h1', name: 'Ler', frequency: 'daily', active: true }];
  d.checkins = {};
  // 4 dias de sono bom com hábito feito; 4 dias de sono ruim sem hábito
  for (let i = 0; i < 4; i++) {
    const good = f.rvAddDays('2026-11-01', i), bad = f.rvAddDays('2026-11-10', i);
    d.checkins[good] = { sleep: 5 };
    d.checks[good + '_h1'] = true;
    d.checkins[bad] = { sleep: 1 };
  }
  const p = f.rvPatterns(d, '2026-11-30');
  assert.equal(p.checkinDays, 8);
  assert.equal(p.results.length, 1);
  assert.equal(p.results[0].key, 'sleep');
  assert.equal(p.results[0].diff, 100);
  // poucos dias: sem padrão
  assert.equal(f.rvPatterns({ ...d, checkins: { '2026-11-01': { sleep: 5 } } }, '2026-11-30').results.length, 0);
});

test('rvMentorPrompt resume a semana em texto', () => {
  const d = base();
  d.checks['2026-11-30_h1'] = true;
  const sum = f.rvWeekSummary(d, '2026-11-30', '2026-11-30');
  const txt = f.rvMentorPrompt(sum, f.rvWeekSummary(d, '2026-11-23', '2026-11-30'), { focus: 'Dormir antes das 23h' });
  assert.match(txt, /Hábitos: 1\/2/);
  assert.match(txt, /Dormir antes das 23h/);
});
