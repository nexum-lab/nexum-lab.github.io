// Contas inativas: regras puras (testadas em tests/inactivity.test.mjs). O index.ts só busca e grava.
export const INACTIVE_DAYS = 10;
export const DAY_MS = 86400000;

export type AccessRow = {
  user_id: string;
  email?: string | null;
  status: string;
  requested_at?: string | null;
  decided_at?: string | null;
  last_seen_at?: string | null;
  kept_at?: string | null;
  warn_deadline?: string | null;
  warn_message?: string | null;
  warn_pushed_at?: string | null;
  admin_notified_at?: string | null;
};

const ms = (v?: string | null) => {
  const t = v ? Date.parse(v) : NaN;
  return Number.isFinite(t) ? t : 0;
};
// Momento de referência da inatividade: o mais recente entre acesso, «manter», aprovação e pedido.
export function inactiveBase(r: AccessRow): number {
  return Math.max(ms(r.last_seen_at), ms(r.kept_at), ms(r.decided_at), ms(r.requested_at));
}
export function daysInactive(r: AccessRow, nowMs: number): number {
  const b = inactiveBase(r);
  return b ? Math.floor((nowMs - b) / DAY_MS) : 0;
}
// Contas aprovadas, inativas há >= days, ainda não avisadas nem notificadas a você neste período.
export function adminAlerts(rows: AccessRow[], nowMs: number, adminIds: string[], days = INACTIVE_DAYS): AccessRow[] {
  return rows.filter(
    (r) =>
      r.status === "approved" &&
      !adminIds.includes(r.user_id) &&
      !r.warn_deadline &&
      daysInactive(r, nowMs) >= days &&
      ms(r.admin_notified_at) < inactiveBase(r),
  );
}
// Avisos cujo prazo venceu sem a pessoa tocar em «Continuar usando»: bloqueio automático.
export function dueBlocks(rows: AccessRow[], nowMs: number, adminIds: string[]): AccessRow[] {
  return rows.filter(
    (r) => r.status === "approved" && !adminIds.includes(r.user_id) && !!r.warn_deadline && ms(r.warn_deadline) <= nowMs,
  );
}
// Avisos ainda não enviados por push à própria pessoa.
export function pendingWarnPush(rows: AccessRow[], adminIds: string[]): AccessRow[] {
  return rows.filter(
    (r) => r.status === "approved" && !adminIds.includes(r.user_id) && !!r.warn_deadline && !r.warn_pushed_at,
  );
}
