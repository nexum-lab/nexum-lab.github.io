// Lê o nível e os troféus da conta PlayStation do usuário. NÃO OFICIAL: a Sony não tem API pública.
// O código NPSSO que o app envia é usado só nesta chamada: não é salvo nem registrado. Só contas aprovadas.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { API, authorizeUrl, AUTH, cleanNpsso, codeFromLocation, REDIRECT, shapeSummary, shapeTitles } from "./logic.ts";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "content-type": "application/json" } });
// Credencial pública do próprio aplicativo da PlayStation (a mesma que as bibliotecas não oficiais usam).
const BASIC = "Basic " + btoa("09515159-7237-4370-9b40-3806e67c0891:ucPjka5tntB2KqsP");

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "method" }, 405);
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
  const npsso = cleanNpsso(body.npsso);
  if (!npsso) return json({ error: "bad_npsso" }, 400);
  try {
    // 1) NPSSO -> código de autorização (o endereço responde com um redirecionamento)
    const a = await fetch(authorizeUrl(), { headers: { cookie: `npsso=${npsso}` }, redirect: "manual" });
    const code = codeFromLocation(a.headers.get("location"));
    if (!code) return json({ error: "npsso_rejected" });
    // 2) código -> token de acesso
    const t = await fetch(`${AUTH}/token`, {
      method: "POST",
      headers: { authorization: BASIC, "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ code, redirect_uri: REDIRECT, grant_type: "authorization_code", token_format: "jwt" }),
    });
    if (!t.ok) return json({ error: "token_failed", status: t.status });
    const token = String((await t.json())?.access_token ?? "");
    if (!token) return json({ error: "token_failed" });
    const h = { authorization: `Bearer ${token}`, accept: "application/json" };
    // 3) resumo (nível e totais) e lista de jogos com troféus (até 3 páginas de 100)
    const sr = await fetch(`${API}/trophySummary`, { headers: h });
    if (!sr.ok) return json({ error: "upstream", status: sr.status }, 502);
    const summary = shapeSummary(await sr.json());
    if (!summary) return json({ error: "no_summary" });
    const titles = [];
    for (let off = 0; off < 300; off += 100) {
      const r = await fetch(`${API}/trophyTitles?limit=100&offset=${off}`, { headers: h });
      if (!r.ok) break;
      const page = await r.json();
      const got = shapeTitles(page);
      titles.push(...got);
      if (!page?.nextOffset || got.length < 100) break;
    }
    return json({ summary, titles });
  } catch {
    return json({ error: "upstream" }, 502);
  }
});
