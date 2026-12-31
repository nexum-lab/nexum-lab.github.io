// Lógica pura da importação da Steam (testada em tests/steam.test.mjs). Usa só a API web oficial da Steam.
export interface SteamGame {
  appid: number;
  name: string;
  hours: number; // horas totais (arredondadas)
  recent: number; // horas nas últimas duas semanas
  last: string; // AAAA-MM-DD do último jogo, ou ""
  cover: string;
}
export type SteamWho = { id64: string } | { vanity: string } | null;

// Aceita o ID de 17 dígitos, o nome do endereço personalizado ou o link do perfil.
export function parseSteamInput(raw: unknown): SteamWho {
  const s = String(raw ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 200);
  if (!s) return null;
  const link = /steamcommunity\.com\/(profiles|id)\/([A-Za-z0-9_-]{2,64})/i.exec(s);
  if (link) return link[1].toLowerCase() === "profiles" ? (/^\d{17}$/.test(link[2]) ? { id64: link[2] } : null) : { vanity: link[2] };
  if (/^\d{17}$/.test(s)) return { id64: s };
  if (/^[A-Za-z0-9_-]{2,32}$/.test(s)) return { vanity: s };
  return null;
}
const KEY = (k: string) => encodeURIComponent(k.trim());
export function vanityUrl(vanity: string, key: string): string {
  return `https://api.steampowered.com/ISteamUser/ResolveVanityURL/v1/?key=${KEY(key)}&vanityurl=${encodeURIComponent(vanity)}`;
}
export function ownedUrl(id64: string, key: string): string {
  return (
    `https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/?key=${KEY(key)}&steamid=${id64}` +
    `&include_appinfo=1&include_played_free_games=1&format=json`
  );
}
export function coverUrl(appid: number): string {
  return `https://cdn.cloudflare.steamstatic.com/steam/apps/${appid}/header.jpg`;
}
export function isoDay(unix: unknown): string {
  const n = Number(unix);
  if (!Number.isFinite(n) || n <= 86400) return "";
  return new Date(n * 1000).toISOString().slice(0, 10);
}
// Jogos mais recentes primeiro; sem jogos (perfil privado ou vazio) devolve null.
export function shapeOwned(raw: unknown, limit = 120): SteamGame[] | null {
  const r = (raw as { response?: { games?: unknown } } | null)?.response;
  if (!r || !Array.isArray(r.games)) return null;
  return (r.games as Record<string, unknown>[])
    .filter((g) => g && typeof g === "object" && Number.isInteger(g.appid) && String(g.name ?? "").trim())
    .map((g) => ({
      appid: g.appid as number,
      name: String(g.name).trim().slice(0, 120),
      hours: Math.max(0, Math.round((Number(g.playtime_forever) || 0) / 60)),
      recent: Math.max(0, Math.round((Number(g.playtime_2weeks) || 0) / 60)),
      last: isoDay(g.rtime_last_played),
      cover: coverUrl(g.appid as number),
      _t: Number(g.rtime_last_played) || 0,
    }))
    .sort((a, b) => b._t - a._t || b.hours - a.hours)
    .slice(0, limit)
    .map(({ _t, ...g }) => g);
}

// ---- Conquistas (módulo Troféus) ----
export const MAX_ACH_GAMES = 40;
export function parseAppids(raw: unknown): number[] {
  const out: number[] = [];
  for (const v of Array.isArray(raw) ? raw : []) {
    const n = Number(v);
    if (Number.isInteger(n) && n > 0 && n < 1e10 && !out.includes(n)) out.push(n);
  }
  return out.slice(0, MAX_ACH_GAMES);
}
export function achUrl(id64: string, key: string, appid: number): string {
  return (
    `https://api.steampowered.com/ISteamUserStats/GetPlayerAchievements/v1/?key=${KEY(key)}` +
    `&steamid=${id64}&appid=${appid}&format=json`
  );
}
export interface SteamAch {
  appid: number;
  earned: number;
  total: number;
  last: string;
}
// Jogo sem conquistas (ou sem permissão) devolve null.
export function shapeAch(appid: number, raw: unknown): SteamAch | null {
  const ps = (raw as { playerstats?: { success?: boolean; achievements?: unknown } } | null)?.playerstats;
  if (!ps || ps.success === false || !Array.isArray(ps.achievements) || !ps.achievements.length) return null;
  const list = ps.achievements as Record<string, unknown>[];
  const got = list.filter((a) => a && Number(a.achieved) === 1);
  const last = got.reduce((m, a) => Math.max(m, Number(a.unlocktime) || 0), 0);
  return { appid, earned: got.length, total: list.length, last: isoDay(last) };
}

// ---- Jogos da Família Steam ----
// GetOwnedGames não traz jogos emprestados pela Família Steam. GetRecentlyPlayedGames traz os jogados nas últimas
// duas semanas, inclusive os emprestados. Juntamos as duas listas (sem repetir).
export function recentUrl(id64: string, key: string): string {
  return `https://api.steampowered.com/IPlayerService/GetRecentlyPlayedGames/v1/?key=${KEY(key)}&steamid=${id64}&count=50&format=json`;
}
export function shapeRecent(raw: unknown): SteamGame[] {
  const list = (raw as { response?: { games?: unknown } } | null)?.response?.games;
  if (!Array.isArray(list)) return [];
  return (list as Record<string, unknown>[])
    .filter((g) => g && typeof g === "object" && Number.isInteger(g.appid) && String(g.name ?? "").trim())
    .map((g) => ({
      appid: g.appid as number,
      name: String(g.name).trim().slice(0, 120),
      hours: Math.max(0, Math.round((Number(g.playtime_forever) || 0) / 60)),
      recent: Math.max(1, Math.round((Number(g.playtime_2weeks) || 0) / 60)),
      last: "",
      cover: coverUrl(g.appid as number),
    }));
}
// Os da biblioteca própria vêm primeiro (com data); os emprestados entram no topo, pois foram jogados há pouco.
export function mergeGames(owned: SteamGame[] | null, recent: SteamGame[], limit = 120): SteamGame[] | null {
  if (!owned && !recent.length) return null;
  const have = new Set((owned ?? []).map((g) => g.appid));
  const extra = recent.filter((g) => !have.has(g.appid));
  return [...extra, ...(owned ?? [])].slice(0, limit);
}

// ---- Lista oficial de conquistas de um jogo (para marcar à mão) ----
// O esquema do jogo é público e não depende da conta: serve para jogos que a Steam não devolve pelo perfil.
export function schemaUrl(appid: number, key: string): string {
  return `https://api.steampowered.com/ISteamUserStats/GetSchemaForGame/v2/?key=${KEY(key)}&appid=${appid}&l=brazilian&format=json`;
}
export interface SchemaAch {
  id: string;
  title: string;
  desc: string;
  hidden: boolean;
}
export function shapeSchema(appid: number, raw: unknown, limit = 300) {
  const g = (raw as { game?: { gameName?: unknown; availableGameStats?: { achievements?: unknown } } } | null)?.game;
  const list = g?.availableGameStats?.achievements;
  if (!g || !Array.isArray(list) || !list.length) return null;
  const clean = (v: unknown, n: number) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
  const achievements: SchemaAch[] = (list as Record<string, unknown>[])
    .filter((a) => a && typeof a === "object" && clean(a.name, 80))
    .slice(0, limit)
    .map((a) => ({
      id: clean(a.name, 80),
      title: clean(a.displayName, 120) || clean(a.name, 80),
      desc: clean(a.description, 240),
      hidden: Number(a.hidden) === 1,
    }));
  return achievements.length ? { appid, name: clean(g.gameName, 120), achievements } : null;
}
