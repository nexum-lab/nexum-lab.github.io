// Regras do aviso de recado no mural (testadas em tests/wallpush.test.mjs). Funções puras.
export const WALL_FRESH_MS = 90_000; // o recado precisa ter acabado de ser enviado
export const WALL_THROTTLE_MS = 600_000; // no máximo um aviso de mural a cada 10 minutos por pessoa

export type WallDecision = "send" | "stale" | "already" | "off" | "throttled" | "missing";

export function wallPushDecision(
  msg: { created_at: string; pushed_at: string | null } | null,
  recipientPush: boolean | null | undefined,
  lastPushedAt: string | null | undefined,
  nowMs: number,
): WallDecision {
  if (!msg) return "missing";
  const created = Date.parse(msg.created_at);
  if (!Number.isFinite(created) || nowMs - created > WALL_FRESH_MS || created - nowMs > 60_000) return "stale";
  if (msg.pushed_at) return "already";
  if (recipientPush === false) return "off";
  const last = lastPushedAt ? Date.parse(lastPushedAt) : NaN;
  if (Number.isFinite(last) && nowMs - last < WALL_THROTTLE_MS) return "throttled";
  return "send";
}

// Nunca inclui o texto do recado: a tela bloqueada mostra só quem escreveu.
export function wallPushText(name: unknown): string {
  const n = String(name ?? "")
    .replace(/[\u0000-\u001f]/g, " ")
    .trim()
    .slice(0, 40);
  return n ? `💬 ${n} deixou um recado no seu mural` : "💬 Você recebeu um recado no seu mural";
}
