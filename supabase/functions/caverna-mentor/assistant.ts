// Resumo do Assistente (blocos do dia, Aura Parfum) enviado ao Mentor. Funções puras, testadas em tests/mentor-assistant.test.mjs.
// O Mentor usa os ids daqui para propor ações de um toque no app (ver "AÇÕES" no prompt).

const DAYS: Record<string, number[]> = {
  all: [0, 1, 2, 3, 4, 5, 6],
  week: [1, 2, 3, 4, 5],
  mwf: [1, 3, 5],
  weekend: [0, 6],
};
const clip = (v: unknown, n: number) => String(v ?? "").slice(0, n);
const mins = (t: unknown): number | null => {
  const m = /^(\d{2}):(\d{2})$/.exec(String(t ?? ""));
  if (!m) return null;
  const h = Number(m[1]), mi = Number(m[2]);
  return h < 24 && mi < 60 ? h * 60 + mi : null;
};
function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function summarizeAssistant(payload: any, today: string, nowTime: string, weekday: number) {
  const a = payload?.assistant;
  const blocks: any[] = Array.isArray(a?.blocks) ? a.blocks : [];
  if (!blocks.length) return { hasData: false };
  const log = a?.log && typeof a.log === "object" ? a.log : {};
  const cur = mins(nowTime) ?? 0;
  const dayLog = log[today] && typeof log[today] === "object" ? log[today] : {};
  const idOk = (id: unknown) => /^[\w-]{1,40}$/.test(String(id ?? ""));

  const blocksToday = blocks
    .filter((b) => b && b.active !== false && idOk(b.id) && mins(b.time) !== null && (DAYS[b.days] ?? DAYS.all).includes(weekday))
    .sort((x, y) => mins(x.time)! - mins(y.time)!)
    .map((b) => {
      const e0 = dayLog[b.id] || {};
      const start = mins(e0.movedTo) ?? mins(b.time)!;
      const minutes = Math.min(480, Math.max(5, Number(b.minutes) || 30));
      const e = dayLog[b.id] || {};
      const status = e.doneAt ? "done" : e.skippedAt ? "skipped" : e.startedAt ? "started" : cur >= start + minutes ? "missed" : cur >= start ? "due_now" : "upcoming";
      return { id: String(b.id), name: clip(b.name, 40), kind: clip(b.kind, 12), time: e.movedTo && mins(e.movedTo) !== null ? String(e.movedTo) : String(b.time), minutes, status };
    });

  const auraIds = blocks.filter((b) => b?.kind === "aura" && idOk(b.id)).map((b) => String(b.id));
  const did = (date: string) => auraIds.some((id) => log[date]?.[id]?.doneAt);
  const doneToday = did(today);
  let gap = 0;
  if (auraIds.length && !doneToday) {
    for (let i = 1; i <= 30; i++) {
      if (did(addDays(today, -i))) break;
      gap++;
    }
  }
  const allTasks: any[] = (Array.isArray(a?.aura?.tasks) ? a.aura.tasks : []).filter((t: any) => t);
  const isDue = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
  const tasks = allTasks
    .filter((t: any) => !t.done)
    .sort((x: any, y: any) => (isDue(x.due) ? x.due : "9999").localeCompare(isDue(y.due) ? y.due : "9999"));
  // Semana (segunda a hoje): entregas feitas x meta.
  const dow = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
  const monday = addDays(today, -dow);
  const weekDelivered = allTasks.filter((t: any) => t.done && typeof t.doneAt === "string" && t.doneAt >= monday && t.doneAt <= today).length;
  const weekTarget = Math.min(14, Math.max(1, Math.round(Number(a?.aura?.weekTarget)) || 3));
  const expectedByNow = Math.ceil((weekTarget * Math.min(5, dow + 1)) / 5);
  let doneLast7 = 0;
  for (let i = 0; i < 7; i++) for (const e of Object.values(log[addDays(today, -i)] ?? {}) as any[]) if (e?.doneAt) doneLast7++;

  // Motivos que o usuário deu nos últimos 14 dias quando um bloco travou.
  const reasons = Object.entries(a?.reasons && typeof a.reasons === "object" ? a.reasons : {})
    .map(([id, r]: [string, any]) => ({ id, r }))
    .filter(({ id, r }) => idOk(id) && typeof r?.date === "string" && r.date >= addDays(today, -14) && typeof r?.reason === "string")
    .map(({ id, r }) => ({ block: clip(blocks.find((b) => b?.id === id)?.name ?? id, 40), reason: clip(r.reason, 20), date: r.date }));

  return {
    hasData: true,
    stuckReasons: reasons,
    nowTime,
    blocksToday,
    aura: auraIds.length ? {
          doneToday,
          daysSinceLastBlock: gap,
          pendingTasks: tasks.slice(0, 5).map((t: any) => ({
            text: clip(t.text, 100),
            due: isDue(t.due) ? t.due : null,
            overdue: isDue(t.due) ? t.due < today : false,
          })),
          week: { delivered: weekDelivered, target: weekTarget, expectedByNow, behind: weekDelivered < expectedByNow && dow >= 1 },
        } : null,
    blocksDoneLast7Days: doneLast7,
  };
}
