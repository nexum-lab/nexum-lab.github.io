import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarizeFinance, addMonths, monthsUntil } from '../supabase/functions/caverna-mentor/finance.ts';

const TODAY = '2026-12-15';

test('addMonths / monthsUntil', () => {
  assert.equal(addMonths('2026-12', 1), '2027-01');
  assert.equal(addMonths('2026-01', -1), '2025-12');
  assert.equal(monthsUntil(TODAY, '2026-12-15'), null); // hoje ou passado
  assert.equal(monthsUntil(TODAY, '2026-12-20'), 1);
  assert.equal(monthsUntil(TODAY, '2027-12-15'), 12);
});

test('sem dados: hasData=false e nenhuma conta quebra', () => {
  for (const input of [undefined, null, {}, { transactions: 'x', debts: [null], goals: [{}], cards: [null] }]) {
    const s = summarizeFinance(input, TODAY);
    assert.equal(s.hasData, false);
    assert.equal(s.averages.freeCashFlow, null);
  }
});

test('médias usam meses completos e ignoram o mês atual parcial', () => {
  const s = summarizeFinance({
    transactions: [
      { type: 'income', date: '2026-10-05', category: 'Salário', amount: 5000 },
      { type: 'expense', date: '2026-10-10', category: 'Moradia', amount: 1500, description: 'Aluguel' },
      { type: 'expense', date: '2026-10-12', category: 'Alimentação', amount: 800 },
      { type: 'income', date: '2026-11-05', category: 'Salário', amount: 5000 },
      { type: 'expense', date: '2026-11-10', category: 'Moradia', amount: 1500 },
      { type: 'expense', date: '2026-11-20', category: 'Lazer', amount: 1100 },
      { type: 'income', date: '2026-12-05', category: 'Salário', amount: 5000 }, // mês atual (parcial)
      { type: 'expense', date: '2026-12-31', category: 'Futuro', amount: 999 }, // depois de hoje: ignorado
      { type: 'expense', date: '2026-12-01', category: 'Moradia', amount: -5 }, // inválido
    ],
  }, TODAY);
  assert.equal(s.averages.basis, '2 mês(es) completo(s)');
  assert.equal(s.averages.income, 5000);
  assert.equal(s.averages.expense, 2450); // (2300 + 2600) / 2
  assert.equal(s.averages.freeCashFlow, 2550);
  const nov = s.monthly.find((m) => m.month === '2026-11');
  assert.equal(nov.balance, 5000 - 2600);
  assert.deepEqual(nov.expenseByCategory.map((c) => c.category), ['Moradia', 'Lazer']);
  const dez = s.monthly.find((m) => m.month === '2026-12');
  assert.equal(dez.partial, true);
  assert.equal(dez.expense, 0, 'despesa futura e valor negativo não contam');
  assert.equal(s.recentTransactions.length, 7);
});

test('sem meses completos, usa o mês atual (parcial)', () => {
  const s = summarizeFinance({ transactions: [{ type: 'income', date: '2026-12-05', amount: 3000 }, { type: 'expense', date: '2026-12-06', amount: 1000 }] }, TODAY);
  assert.equal(s.averages.basis, 'mês atual (parcial)');
  assert.equal(s.averages.freeCashFlow, 2000);
});

test('dívidas: totais, vencidas, juros e parcela opcionais', () => {
  const s = summarizeFinance({
    debts: [
      { name: 'Cartão', amount: 4000, due: '2026-12-01', rate: '12,5'.replace(',', '.'), minPayment: 400 },
      { name: 'Empréstimo', amount: '1500.50', due: '2027-03-10' },
      { name: 'zerada', amount: 0 },
    ],
  }, TODAY);
  assert.equal(s.debts.length, 2);
  assert.equal(s.debtTotals.total, 5500.5);
  assert.equal(s.debtTotals.minMonthlyPayments, 400);
  assert.equal(s.debtTotals.withoutInterestInfo, 1);
  assert.equal(s.debts[0].overdue, true);
  assert.equal(s.debts[0].monthlyRatePercent, 12.5);
  assert.equal(s.debts[1].monthlyRatePercent, null);
});

test('metas: progresso, prazo e quanto guardar por mês', () => {
  const s = summarizeFinance({
    goals: [
      { name: 'Reserva', target: 12000, current: 3000, deadline: '2027-12-15' },
      { name: 'Sem prazo', target: 1000, current: 1500 },
      { name: 'Vencida', target: 500, current: 100, deadline: '2026-01-01' },
    ],
  }, TODAY);
  const [a, b, c] = s.goals;
  assert.equal(a.remaining, 9000);
  assert.equal(a.progressPercent, 25);
  assert.equal(a.monthsLeft, 12);
  assert.equal(a.neededPerMonth, 750);
  assert.equal(b.remaining, 0);
  assert.equal(b.progressPercent, 100);
  assert.equal(b.neededPerMonth, null);
  assert.equal(c.deadlinePassed, true);
  assert.equal(c.neededPerMonth, null);
});

test('cartões e textos longos/estranhos são limitados', () => {
  const s = summarizeFinance({
    cards: [{ name: 'X'.repeat(500), limit: 1000, invoice: 250 }, { name: 'Sem limite', limit: 0, invoice: 80 }],
    transactions: [{ type: 'expense', date: '2026-12-01', amount: 10, description: 'D'.repeat(500), category: { a: 1 } }],
  }, TODAY);
  assert.equal(s.cards[0].name.length, 60);
  assert.equal(s.cards[0].usagePercent, 25);
  assert.equal(s.cards[1].usagePercent, null);
  assert.equal(s.cardInvoicesTotal, 330);
  assert.equal(s.recentTransactions[0].description.length, 60);
  assert.equal(s.recentTransactions[0].category, 'Outros');
});
