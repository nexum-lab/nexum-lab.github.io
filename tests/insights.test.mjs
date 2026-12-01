import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFunctions } from './load-functions.mjs';

const fc = loadFunctions(['fcAddDays'], {}, 'focus.js');
const f = loadFunctions(
  ['inWeekRituals', 'inHeadline', 'inFailurePattern', 'inGoalArea', 'inFinOverview'],
  { fcAddDays: fc.fcAddDays },
  'insights.js',
);
const J = v => JSON.parse(JSON.stringify(v));

test('inWeekRituals conta prioridades e dias fechados só até hoje', () => {
  const data = {
    plans: { '2026-11-30': { priorities: [{ done: true }, { done: false }] }, '2026-12-01': { priorities: [{ done: true }] }, '2026-12-04': { priorities: [{ done: true }] } },
    closings: { '2026-11-30': { win: 'x' }, '2026-12-03': { win: 'y' } },
  };
  assert.deepEqual(J(f.inWeekRituals(data, '2026-11-30', '2026-12-01')), { prioTotal: 3, prioDone: 2, closed: 1, days: 2 });
  assert.deepEqual(J(f.inWeekRituals({}, '2026-11-30', '2026-12-06')), { prioTotal: 0, prioDone: 0, closed: 0, days: 7 });
});

const sum = (pct, slipping = null) => ({ habits: { pct, slipping } });

test('inHeadline: tom, comparação, prioridades, fechamentos e o que escapou', () => {
  assert.match(f.inHeadline(sum(null), null, { prioTotal: 0, closed: 0, days: 3 }), /Ainda sem dados/);
  const s = f.inHeadline(sum(85, { name: 'Ler' }), sum(70), { prioTotal: 9, prioDone: 5, closed: 4, days: 7 });
  assert.equal(s, 'Semana forte. Você cumpriu 85% dos hábitos (15 pontos a mais que na anterior), concluiu 5 de 9 prioridades e fechou 4 de 7 dias. O que mais escapou: Ler.');
  assert.match(f.inHeadline(sum(40), sum(50), { prioTotal: 0, closed: 0, days: 5 }), /^Semana abaixo do combinado\. Você cumpriu 40% dos hábitos \(10 pontos a menos que na anterior\)\.$/);
  assert.match(f.inHeadline(sum(60), sum(62), { prioTotal: 0, closed: 0, days: 5 }), /^Você cumpriu 60% dos hábitos \(estável\)\.$/);
  assert.match(f.inHeadline(sum(null), null, { prioTotal: 2, prioDone: 1, closed: 0, days: 2 }), /^Você concluiu 1 de 2 prioridades\.$/);
});

test('inFailurePattern: área com 2+ falhas nos últimos 30 dias', () => {
  const fs = [
    { date: '2026-11-20', area: 'Treino' }, { date: '2026-11-25', area: 'Treino' }, { date: '2026-11-26', area: 'Casa' },
    { date: '2026-09-01', area: 'Casa' }, { date: '2026-09-02', area: 'Casa' },
  ];
  assert.deepEqual(J(f.inFailurePattern(fs, '2026-12-01')), { area: 'Treino', n: 2 });
  assert.equal(f.inFailurePattern([{ date: '2026-11-20', area: 'Treino' }], '2026-12-01'), null);
  assert.equal(f.inFailurePattern(null, '2026-12-01'), null);
});

test('inGoalArea mapeia áreas de falha para áreas da vida', () => {
  assert.equal(f.inGoalArea('Treino'), 'health');
  assert.equal(f.inGoalArea('Trabalho'), 'career');
  assert.equal(f.inGoalArea('Rotina'), 'mind');
});

test('inFinOverview: saldo do mês, próximo vencimento e dica', () => {
  const x = {
    transactions: [
      { date: '2026-12-02', type: 'income', amount: '3000' }, { date: '2026-12-05', type: 'expense', amount: 1200.5 },
      { date: '2026-11-30', type: 'expense', amount: 999 }, { date: '2026-12-06', type: 'expense', amount: 'lixo' },
    ],
    debts: [{ name: 'Cartão', due: '2026-12-10', rate: '12.5' }, { name: 'Banco', due: '2026-12-03', rate: 3 }, { name: 'Velha', due: '2026-11-01' }],
  };
  const o = f.inFinOverview(x, '2026-12-01');
  assert.equal(o.income, 3000);
  assert.equal(o.expense, 1200.5);
  assert.equal(o.balance, 1799.5);
  assert.equal(o.upcoming.name, 'Banco');
  assert.match(o.tip, /mais cara: Cartão \(12,5% a\.m\.\)/);
  assert.match(f.inFinOverview({ transactions: [], debts: [] }, '2026-12-01').tip, /primeira movimentação/);
  assert.match(f.inFinOverview({ transactions: [{ date: '2026-12-02', type: 'expense', amount: 10 }], debts: [] }, '2026-12-01').tip, /gastou mais/);
});
