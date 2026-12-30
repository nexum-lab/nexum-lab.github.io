// Lógica pura da leitura de troféus da PlayStation (testada em tests/psn.test.mjs).
// ATENÇÃO: a Sony não tem API pública oficial. Isto usa os mesmos endereços do aplicativo da PlayStation.
export const AUTH = "https://ca.account.sony.com/api/authz/v3/oauth";
export const API = "https://m.np.playstation.com/api/trophy/v1/users/me";
export const CLIENT_ID = "09515159-7237-4370-9b40-3806e67c0891";
export const REDIRECT = "com.scee.psxandroid.scecompcall://redirect";

// O NPSSO tem 64 letras e números. Qualquer outra coisa é recusada antes de sair do servidor.
export function cleanNpsso(raw: unknown): string {
  const s = String(raw ?? "").trim();
  const m = /"npsso"\s*:\s*"([A-Za-z0-9]{64})"/.exec(s); // aceita colar o texto inteiro da página
  const v = m ? m[1] : s;
  return /^[A-Za-z0-9]{64}$/.test(v) ? v : "";
}
export function authorizeUrl(): string {
  const q = new URLSearchParams({
    access_type: "offline",
    client_id: CLIENT_ID,
    response_type: "code",
    scope: "psn:mobile.v2.core psn:clientapp",
    redirect_uri: REDIRECT,
  });
  return `${AUTH}/authorize?${q}`;
}
export function codeFromLocation(loc: unknown): string {
  const m = /[?&]code=([A-Za-z0-9._-]{4,200})/.exec(String(loc ?? ""));
  return m ? m[1] : "";
}
const n = (v: unknown) => Math.max(0, Math.round(Number(v) || 0));
const tiers = (t: unknown) => {
  const o = (t && typeof t === "object" ? t : {}) as Record<string, unknown>;
  return { b: n(o.bronze), s: n(o.silver), g: n(o.gold), p: n(o.platinum) };
};
export interface PsnSummary {
  level: number;
  progress: number;
  tier: number;
  earned: { b: number; s: number; g: number; p: number };
}
export function shapeSummary(raw: unknown): PsnSummary | null {
  const r = raw as Record<string, unknown> | null;
  if (!r || typeof r !== "object" || r.trophyLevel === undefined) return null;
  return {
    level: n(r.trophyLevel),
    progress: Math.min(100, n(r.progress)),
    tier: n(r.tier),
    earned: tiers(r.earnedTrophies),
  };
}
export interface PsnTitle {
  id: string;
  name: string;
  platform: string;
  def: { b: number; s: number; g: number; p: number };
  earned: { b: number; s: number; g: number; p: number };
  progress: number;
  last: string;
}
export function shapeTitles(raw: unknown, limit = 300): PsnTitle[] {
  const list = (raw as { trophyTitles?: unknown } | null)?.trophyTitles;
  if (!Array.isArray(list)) return [];
  return (list as Record<string, unknown>[])
    .filter((t) => t && typeof t === "object" && String(t.npCommunicationId ?? "") && String(t.trophyTitleName ?? "").trim())
    .map((t) => ({
      id: String(t.npCommunicationId).slice(0, 40),
      name: String(t.trophyTitleName).trim().slice(0, 120),
      platform: String(t.trophyTitlePlatform ?? "").slice(0, 20),
      def: tiers(t.definedTrophies),
      earned: tiers(t.earnedTrophies),
      progress: Math.min(100, n(t.progress)),
      last: /^\d{4}-\d{2}-\d{2}/.test(String(t.lastUpdatedDateTime ?? "")) ? String(t.lastUpdatedDateTime).slice(0, 10) : "",
    }))
    .slice(0, limit);
}
