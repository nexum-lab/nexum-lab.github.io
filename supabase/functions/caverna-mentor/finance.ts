// Resumo financeiro enviado ao Mentor. Funções puras (sem rede), testadas em tests/finance.test.mjs.
// Os números são calculados aqui porque modelos de linguagem erram contas: o Mentor só interpreta.

const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const money = (n: number): number => Math.round(n * 100) / 100;
const clip = (v: unknown, n: number): string | undefined => (typeof v === "string" ? v.slice(0, n) : undefined);
const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
const arr = (v: unknown): any[] => (Array.isArray(v) ? v : []);

export function addMonths(ym: string, n: number): string {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
}

/** Meses (arredondados para cima, mínimo 1) entre duas datas AAAA-MM-DD; null se o prazo já passou. */
export function monthsUntil(today: string, deadline: string): number | null {
  const ms = new Date(deadline + "T00:00:00Z").getTime() - new Date(today + "T00:00:00Z").getTime();
  if (!(ms > 0)) return null;
  return Math.max(1, Math.ceil(ms / 86400000 / 30.4375));
}

export function summarizeFinance(ind: any, today: string) {
  const x = ind && typeof ind === "object" ? ind : {};
  const curMonth = today.slice(0, 7);

  const tx = arr(x.transactions).filter(
    (t) => t && (t.type === "income" || t.type === "expense") && isDate(t.date) && t.date <= today && num(t.amount) > 0,
  );

  // Últimos 4 meses (o atual é parcial).
  const months = [-3, -2, -1, 0].map((o) => addMonths(curMonth, o));
  const monthly = months.map((ym) => {
    const list = tx.filter((t) => t.date.slice(0, 7) === ym);
    const income = list.filter((t) => t.type === "income").reduce((a, t) => a + num(t.amount), 0);
    const expenses = list.filter((t) => t.type === "expense");
    const expense = expenses.reduce((a, t) => a + num(t.amount), 0);
    const byCat: Record<string, number> = {};
    for (const t of expenses) {
      const c = clip(t.category, 40) || "Outros";
      byCat[c] = (byCat[c] || 0) + num(t.amount);
    }
    const expenseByCategory = Object.entries(byCat)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([category, total]) => ({ category, total: money(total) }));
    return {
      month: ym,
      partial: ym === curMonth,
      records: list.length,
      income: money(income),
      expense: money(expense),
      balance: money(income - expense),
      expenseByCategory,
    };
  });

  // Média mensal: meses completos com registros; se não houver, usa o mês atual (parcial).
  const full = monthly.filter((m) => !m.partial && m.records > 0);
  const base = full.length ? full : monthly.filter((m) => m.partial && m.records > 0);
  const avg = (key: "income" | "expense") => (base.length ? money(base.reduce((a, m) => a + m[key], 0) / base.length) : null);
  const avgIncome = avg("income");
  const avgExpense = avg("expense");
  const averages = {
    basis: !base.length ? "sem dados" : full.length ? `${full.length} mês(es) completo(s)` : "mês atual (parcial)",
    income: avgIncome,
    expense: avgExpense,
    freeCashFlow: avgIncome !== null && avgExpense !== null ? money(avgIncome - avgExpense) : null,
  };

  const debts = arr(x.debts)
    .filter((d) => d && num(d.amount) > 0)
    .map((d) => ({
      name: clip(d.name, 60),
      amount: money(num(d.amount)),
      due: isDate(d.due) ? d.due : null,
      overdue: isDate(d.due) ? d.due < today : false,
      monthlyRatePercent: d.rate === undefined || d.rate === "" || d.rate === null ? null : num(d.rate),
      minMonthlyPayment: d.minPayment === undefined || d.minPayment === "" || d.minPayment === null ? null : money(num(d.minPayment)),
    }));
  const debtTotals = {
    total: money(debts.reduce((a, d) => a + d.amount, 0)),
    minMonthlyPayments: money(debts.reduce((a, d) => a + (d.minMonthlyPayment || 0), 0)),
    withoutInterestInfo: debts.filter((d) => d.monthlyRatePercent === null).length,
  };

  const goals = arr(x.goals)
    .filter((g) => g && num(g.target) > 0)
    .map((g) => {
      const target = num(g.target);
      const current = Math.max(0, num(g.current));
      const remaining = Math.max(0, target - current);
      const deadline = isDate(g.deadline) ? g.deadline : null;
      const left = deadline ? monthsUntil(today, deadline) : null;
      return {
        name: clip(g.name, 60),
        target: money(target),
        current: money(current),
        remaining: money(remaining),
        progressPercent: Math.min(100, Math.round((current / target) * 100)),
        deadline,
        monthsLeft: left,
        deadlinePassed: deadline ? deadline < today : false,
        neededPerMonth: left && remaining > 0 ? money(remaining / left) : null,
      };
    });

  const cards = arr(x.cards)
    .filter((c) => c && typeof c === "object")
    .map((c) => {
      const limit = num(c.limit),
        invoice = num(c.invoice);
      return {
        name: clip(c.name, 60),
        limit: money(limit),
        invoice: money(invoice),
        usagePercent: limit > 0 ? Math.round((invoice / limit) * 100) : null,
      };
    });

  const projects = arr(x.projects)
    .filter((p) => p && typeof p === "object")
    .slice(0, 10)
    .map((p) => ({
      name: clip(p.name, 70),
      target: num(p.target) > 0 ? money(num(p.target)) : null,
      deadline: isDate(p.deadline) ? p.deadline : null,
      goals: arr(p.goals)
        .slice(0, 10)
        .map((g) => ({ name: clip(g?.name, 60), target: money(num(g?.target)), current: money(num(g?.current)) })),
    }));

  const recentTransactions = tx
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 30)
    .map((t) => ({
      date: t.date,
      type: t.type,
      category: clip(t.category, 40) || "Outros",
      description: clip(t.description, 60),
      amount: money(num(t.amount)),
    }));

  return {
    hasData: tx.length + debts.length + goals.length + cards.length + projects.length > 0,
    currency: "BRL",
    monthly,
    averages,
    debts,
    debtTotals,
    goals,
    cards,
    cardInvoicesTotal: money(cards.reduce((a, c) => a + c.invoice, 0)),
    projects,
    recentTransactions,
  };
}
