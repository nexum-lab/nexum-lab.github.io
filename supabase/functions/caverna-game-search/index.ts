// Busca jogos no RAWG para o Stash do Nexum Lab. A chave fica no segredo RAWG_API_KEY (nunca vai ao app).
// Só contas logadas e aprovadas podem buscar. Devolve no máximo 8 resultados com título, ano, capa e plataforma.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { cleanQuery, searchUrl, shapeResults } from "./logic.ts";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "content-type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const key = Deno.env.get("RAWG_API_KEY");
  if (!key) return json({ error: "not_configured" }, 503);
  const auth = req.headers.get("authorization") ?? "";
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { authorization: auth } },
  });
  const { data: ok } = await sb.rpc("caverna_is_approved");
  if (ok !== true) return json({ error: "forbidden" }, 403);
  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  const q = cleanQuery(body.q);
  if (q.length < 2) return json({ results: [] });
  try {
    const r = await fetch(searchUrl(q, key), { headers: { accept: "application/json" } });
    if (!r.ok) return json({ error: "upstream", status: r.status }, 502);
    return json({ results: shapeResults(await r.json()) });
  } catch {
    return json({ error: "upstream" }, 502);
  }
});
