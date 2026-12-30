// Importa jogos da Steam para o módulo Games do Nexum Lab, pela API web oficial. A chave fica no segredo
// STEAM_API_KEY (nunca vai ao app). Só contas logadas e aprovadas; o app envia só o ID público do perfil.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { ownedUrl, parseSteamInput, shapeOwned, vanityUrl } from "./logic.ts";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "content-type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const key = Deno.env.get("STEAM_API_KEY");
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
  const who = parseSteamInput(body.id);
  if (!who) return json({ error: "bad_id" }, 400);
  try {
    let id64 = "id64" in who ? who.id64 : "";
    if (!id64) {
      const v = await fetch(vanityUrl((who as { vanity: string }).vanity, key), { headers: { accept: "application/json" } });
      if (!v.ok) return json({ error: "upstream", status: v.status }, 502);
      const vr = (await v.json())?.response;
      if (vr?.success !== 1 || !/^\d{17}$/.test(String(vr?.steamid ?? ""))) return json({ error: "not_found" });
      id64 = String(vr.steamid);
    }
    const r = await fetch(ownedUrl(id64, key), { headers: { accept: "application/json" } });
    if (!r.ok) return json({ error: "upstream", status: r.status }, 502);
    const games = shapeOwned(await r.json());
    if (!games) return json({ error: "private_or_empty", steamid: id64 });
    return json({ steamid: id64, games });
  } catch {
    return json({ error: "upstream" }, 502);
  }
});
