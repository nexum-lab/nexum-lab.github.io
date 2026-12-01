// Avisos do dia (plano da manhã, dia parado, fechamento): lógica pura, sem rede nem banco.
// Testada em tests/nudges.test.mjs. O app grava as preferências em payload.nudgePrefs.

export type NudgeKind = "plan" | "idle" | "close";
export type NudgePrefs = Record<NudgeKind, { on: boolean; time: string }>;
export type Now = { date: string; time: string; weekday: number };
export type Nudge = { kind: NudgeKind; title: string; body: string };

export const DEFAULT_PREFS: NudgePrefs = {
  plan: { on: true, time: "08:00" },
  idle: { on: true, time: "14:00" },
  close: { on: true, time: "21:00" },
};
// Tolerância para o Cron perder um minuto: o aviso vale por até 45 min depois do horário.
export const WINDOW_MIN = 45;

const KINDS: NudgeKind[] = ["plan", "idle", "close"];

export function minutes(time: unknown): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(String(time ?? ""));
  if (!m) return null;
  const h = Number(m[1]), mi = Number(m[2]);
  return h < 24 && mi < 60 ? h * 60 + mi : null;
}

// Preferências com padrões seguros: valores inválidos voltam ao padrão.
export function nudgePrefs(payload: any): NudgePrefs {
  const raw = payload?.nudgePrefs && typeof payload.nudgePrefs === "object" ? payload.nudgePrefs : {};
  const out = {} as NudgePrefs;
  for (const k of KINDS) {
    const r = raw[k] && typeof raw[k] === "object" ? raw[k] : {};
    out[k] = {
      on: typeof r.on === "boolean" ? r.on : DEFAULT_PREFS[k].on,
      time: minutes(r.time) !== null ? String(r.time) : DEFAULT_PREFS[k].time,
    };
  }
  return out;
}

function isScheduled(habit: any, weekday: number): boolean {
  if (habit?.active === false) return false;
  if (habit?.frequency === "weekly") return Array.isArray(habit.days) && habit.days.includes(weekday);
  return true;
}

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// Hábitos programados ontem e hoje, não feitos ontem nem hoje (regra: nunca falhe duas vezes).
export function missedYesterday(habits: any[], checks: Record<string, unknown>, now: Now): any[] {
  const y = addDays(now.date, -1);
  const yWeekday = (now.weekday + 6) % 7;
  return (habits ?? []).filter((h) =>
    isScheduled(h, yWeekday) && isScheduled(h, now.weekday) &&
    !checks?.[`${y}_${h.id}`] && !checks?.[`${now.date}_${h.id}`] &&
    !(typeof h.createdAt === "string" && h.createdAt > y)
  );
}

const clip = (s: unknown, n: number) => String(s ?? "").slice(0, n);

// Quais avisos devem sair agora. `alreadySent` = tipos já enviados hoje (idempotência).
export function dueNudges(now: Now, payload: any, prefs: NudgePrefs, alreadySent: Set<string>): Nudge[] {
  const cur = minutes(now.time);
  if (cur === null) return [];
  const habits: any[] = Array.isArray(payload?.habits) ? payload.habits : [];
  const checks = payload?.checks && typeof payload.checks === "object" ? payload.checks : {};
  const inWindow = (k: NudgeKind) => {
    const t = minutes(prefs[k].time);
    return prefs[k].on && t !== null && cur >= t && cur < t + WINDOW_MIN && !alreadySent.has(k);
  };
  const out: Nudge[] = [];

  if (inWindow("plan")) {
    const planned = payload?.plans?.[now.date]?.priorities;
    if (!(Array.isArray(planned) && planned.length)) {
      const missed = missedYesterday(habits, checks, now);
      out.push({
        kind: "plan",
        title: "NEXUM LAB — Plano do dia",
        body: missed.length
          ? `Ontem “${clip(missed[0].name, 40)}” ficou de fora. Hoje não pode falhar de novo. Defina suas 3 prioridades em 1 minuto.`
          : "Quais 3 coisas fazem hoje valer a pena? Defina suas prioridades em 1 minuto, antes que o dia decida por você.",
      });
    }
  }

  if (inWindow("idle")) {
    const scheduled = habits.filter((h) => isScheduled(h, now.weekday));
    const anyDone = scheduled.some((h) => !!checks[`${now.date}_${h.id}`]);
    if (scheduled.length > 0 && !anyDone) {
      const next = scheduled[0];
      out.push({
        kind: "idle",
        title: "NEXUM LAB — O dia está passando",
        body: next.minimal
          ? `Nada marcado ainda. Comece pelo mínimo: ${clip(next.minimal, 60)} (${clip(next.name, 40)}).`
          : `Nada marcado ainda. Comece pela menor coisa possível: ${clip(next.name, 40)}. Só 2 minutos.`,
      });
    }
  }

  if (inWindow("close")) {
    if (!payload?.closings?.[now.date]) {
      out.push({
        kind: "close",
        title: "NEXUM LAB — Feche o dia",
        body: "1 minuto: o que foi bom hoje e qual é a primeira coisa de amanhã? Deixe decidido agora.",
      });
    }
  }
  return out;
}
