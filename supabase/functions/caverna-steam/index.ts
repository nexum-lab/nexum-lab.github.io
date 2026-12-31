// Importa jogos da Steam para o módulo Games do Nexum Lab, pela API web oficial. A chave fica no segredo
// STEAM_API_KEY (nunca vai ao app). Só contas logadas e aprovadas; o app envia só o ID público do perfil.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  achUrl,
  mergeGames,
  ownedUrl,
  parseAppids,
  parseSteamInput,
  recentUrl,
  shapeAch,
  shapeOwned,
  schemaUrl,
  shapeRecent,
  shapeSchema,
  vanityUrl,
} from "./logic.ts";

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
  if (body.action === "schema") {
    // Lista de conquistas do jogo (pública, independe da conta).
    const appid = parseAppids([body.appid])[0];
    if (!appid) return json({ error: "bad_id" }, 400);
    try {
      const r = await fetch(schemaUrl(appid, key), { headers: { accept: "application/json" } });
      if (!r.ok) return json({ error: "upstream", status: r.status }, 502);
      const sc = shapeSchema(appid, await r.json());
      return sc ? json(sc) : json({ error: "no_achievements" });
    } catch {
      return json({ error: "upstream" }, 502);
    }
  }
  const who = parseSteamInput(body.id);
  if (!who) return json({ error: "bad_id" }, 400);
  try {
    let id64 = "id64" in who ? who.id64 : "";
    if (!id64) {
      const v = await fetch(vanityUrl((who as { vanity: string }).vanity, key), {
        headers: { accept: "application/json" },
      });
      if (!v.ok) return json({ error: "upstream", status: v.status }, 502);
      const vr = (await v.json())?.response;
      if (vr?.success !== 1 || !/^\d{17}$/.test(String(vr?.steamid ?? ""))) return json({ error: "not_found" });
      id64 = String(vr.steamid);
    }
    if (body.action === "achievements") {
      // Conquistas dos jogos pedidos (no máximo 40), em lotes de 5 para respeitar o limite da Steam.
      const ids = parseAppids(body.appids);
      const out = [];
      for (let i = 0; i < ids.length; i += 5) {
        const batch = await Promise.all(
          ids.slice(i, i + 5).map(async (appid) => {
            try {
              const a = await fetch(achUrl(id64, key, appid), { headers: { accept: "application/json" } });
              return a.ok ? shapeAch(appid, await a.json()) : null;
            } catch {
              return null;
            }
          }),
        );
        for (const b of batch) if (b) out.push(b);
      }
      return json({ steamid: id64, asked: ids.length, achievements: out });
    }
    const [r, rr] = await Promise.all([
      fetch(ownedUrl(id64, key), { headers: { accept: "application/json" } }),
      fetch(recentUrl(id64, key), { headers: { accept: "application/json" } }).catch(() => null),
    ]);
    if (!r.ok) return json({ error: "upstream", status: r.status }, 502);
    // Jogos da Família Steam não vêm na lista de jogos próprios: pegamos também os jogados recentemente.
    let recent: ReturnType<typeof shapeRecent> = [];
    try {
      if (rr && rr.ok) recent = shapeRecent(await rr.json());
    } catch {
      recent = [];
    }
    const games = mergeGames(shapeOwned(await r.json()), recent);
    if (!games) return json({ error: "private_or_empty", steamid: id64 });
    return json({ steamid: id64, games });
  } catch {
    return json({ error: "upstream" }, 502);
  }
});
