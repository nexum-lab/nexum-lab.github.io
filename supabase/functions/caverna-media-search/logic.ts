// Lógica pura da busca de filmes e séries (testada em tests/media-search.test.mjs).
export type MediaType = "m" | "s";
export interface MediaResult {
  title: string;
  year: number | null;
  poster: string;
  type: MediaType;
}
export function cleanQuery(q: unknown): string {
  return String(q ?? "")
    .replace(/[\u0000-\u001f]/g, " ")
    .trim()
    .slice(0, 80);
}
export function cleanType(t: unknown): MediaType {
  return t === "s" ? "s" : "m";
}
// Chave curta (32 hex) vai na URL; o token longo (eyJ...) vai no cabeçalho.
export function authFor(key: string): { query: string; headers: Record<string, string> } {
  const k = key.trim();
  return /^[0-9a-f]{32}$/i.test(k)
    ? { query: "&api_key=" + k, headers: { accept: "application/json" } }
    : { query: "", headers: { accept: "application/json", authorization: "Bearer " + k } };
}
export function searchUrl(type: MediaType, q: string, key: string): string {
  return (
    "https://api.themoviedb.org/3/search/" +
    (type === "s" ? "tv" : "movie") +
    "?language=pt-BR&include_adult=false&page=1&query=" +
    encodeURIComponent(q) +
    authFor(key).query
  );
}
// Só pôster no formato esperado vira endereço; o resto fica vazio (o app mostra a inicial).
export function posterUrl(path: unknown): string {
  return typeof path === "string" && /^\/[A-Za-z0-9_.-]+\.(jpg|png)$/.test(path)
    ? "https://image.tmdb.org/t/p/w342" + path
    : "";
}
export function shapeResults(raw: unknown, type: MediaType): MediaResult[] {
  const list = raw && typeof raw === "object" && Array.isArray((raw as { results?: unknown }).results)
    ? ((raw as { results: unknown[] }).results as Record<string, unknown>[])
    : [];
  return list
    .filter((r) => r && typeof r === "object")
    .map((r) => {
      const title = String((type === "s" ? r.name : r.title) ?? "").trim().slice(0, 120),
        date = String((type === "s" ? r.first_air_date : r.release_date) ?? ""),
        y = Number(date.slice(0, 4));
      return { title, year: y >= 1880 && y <= 2100 ? y : null, poster: posterUrl(r.poster_path), type };
    })
    .filter((r) => r.title)
    .slice(0, 8);
}
