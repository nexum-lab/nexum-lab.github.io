// Lógica pura da busca de jogos no RAWG (testada em tests/game-search.test.mjs).
export interface GameResult {
  title: string;
  year: number | null;
  cover: string;
  platform: string;
  genres: string[];
}
export function cleanQuery(q: unknown): string {
  return String(q ?? "")
    .replace(/[\u0000-\u001f]/g, " ")
    .trim()
    .slice(0, 80);
}
export function searchUrl(q: string, key: string): string {
  return (
    "https://api.rawg.io/api/games?page_size=8&search_precise=true&search=" +
    encodeURIComponent(q) +
    "&key=" +
    encodeURIComponent(key.trim())
  );
}
// Capa menor (600x400) quando o endereço é do RAWG; qualquer outro endereço vira vazio.
export function coverUrl(u: unknown): string {
  if (typeof u !== "string") return "";
  const m = /^https:\/\/media\.rawg\.io\/media\/(games\/[A-Za-z0-9_/.-]+\.(?:jpg|jpeg|png|webp))$/.exec(u);
  return m ? "https://media.rawg.io/media/crop/600/400/" + m[1] : "";
}
const GENRE: Record<string, string> = {
  action: "Ação",
  adventure: "Aventura",
  "role-playing-games-rpg": "RPG",
  shooter: "Tiro",
  strategy: "Estratégia",
  puzzle: "Quebra-cabeça",
  platformer: "Plataforma",
  racing: "Corrida",
  sports: "Esportes",
  simulation: "Simulação",
  fighting: "Luta",
  arcade: "Arcade",
  indie: "Indie",
  casual: "Casual",
};
export function shapeGenres(raw: unknown): string[] {
  const list = Array.isArray(raw) ? (raw as { slug?: string }[]) : [];
  const out: string[] = [];
  for (const g of list) {
    const n = GENRE[String(g?.slug ?? "")];
    if (n && !out.includes(n)) out.push(n);
  }
  return out.slice(0, 3);
}
const PLAT: Record<string, string> = {
  pc: "PC",
  playstation5: "PS5",
  playstation4: "PS4",
  "xbox-series-x": "Xbox Series",
  "xbox-one": "Xbox One",
  "nintendo-switch": "Switch",
};
export function shapeResults(raw: unknown): GameResult[] {
  const list = raw && typeof raw === "object" && Array.isArray((raw as { results?: unknown }).results)
    ? ((raw as { results: unknown[] }).results as Record<string, unknown>[])
    : [];
  return list
    .filter((r) => r && typeof r === "object")
    .map((r) => {
      const y = Number(String(r.released ?? "").slice(0, 4)),
        plats = Array.isArray(r.platforms) ? (r.platforms as { platform?: { slug?: string } }[]) : [],
        first = plats.map((p) => PLAT[String(p?.platform?.slug ?? "")]).find(Boolean) ?? "";
      return {
        title: String(r.name ?? "").trim().slice(0, 120),
        year: y >= 1950 && y <= 2100 ? y : null,
        cover: coverUrl(r.background_image),
        platform: first,
        genres: shapeGenres(r.genres),
      };
    })
    .filter((r) => r.title)
    .slice(0, 8);
}
