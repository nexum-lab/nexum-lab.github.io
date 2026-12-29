import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import webpush from "https://esm.sh/web-push@3.6.7";
import { dueNudges, nudgePrefs } from "./nudges.ts";
import { summaryTime } from "./sleep.ts";
import { wallPushDecision, wallPushText } from "./wall.ts";
import { newSignups, signupPushText } from "./signups.ts";
import { dueMedNudges } from "./meds.ts";
import { offModules } from "./modules.ts";
import { adminAlerts, daysInactive, dueBlocks, pendingWarnPush } from "./inactivity.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const TIME_ZONE = "America/Sao_Paulo";

function getBrazilDateTime() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
    weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const weekdayMap: Record<string, number> = {
    Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
  };
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    time: `${get("hour")}:${get("minute")}`,
    weekday: weekdayMap[get("weekday")],
  };
}

function isScheduledToday(habit: any, weekday: number) {
  if (habit?.active === false) return false;
  if (habit?.frequency === "weekly") {
    return Array.isArray(habit.days) && habit.days.includes(weekday);
  }
  return true;
}

function checkKey(habitId: unknown, date: string) {
  return `${date}_${habitId}`;
}

function minutesOfDay(value: string) {
  const match = /^(\d{2}):(\d{2})/.exec(value || "");
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function messageForStage(stage: number, habitName: string) {
  const messages = [
    `Já passaram 15 minutos: ${habitName} continua pendente. Comece agora, mesmo sem vontade.`,
    `${habitName} ainda está pendente. Você combinou consigo mesmo — cumpra o combinado.`,
    `Mais uma hora passou e ${habitName} segue sem conclusão. Pare de adiar e faça o próximo passo.`,
    `Você está deixando o tempo decidir por você. Resolva ${habitName} agora.`,
    `${habitName} continua pendente. Chega de negociar com o compromisso: aja agora.`,
    `Último lembrete desta sequência: ${habitName} ainda não foi marcado como concluído. Faça ou assuma conscientemente a pendência.`,
  ];
  return messages[Math.min(Math.max(stage - 1, 0), messages.length - 1)];
}

function completionMessage(habitName: string) {
  const messages = [
    `Boa! Você cumpriu: ${habitName}. Uma promessa a menos quebrada — continue assim.`,
    `Compromisso honrado: ${habitName}. Disciplina é agir, não esperar vontade.`,
    `Você fez o que precisava ser feito: ${habitName}. Registre essa vitória e siga em frente.`,
    `Mais uma ação concluída: ${habitName}. É assim que se constrói consistência.`,
  ];
  return messages[Math.floor(Math.random() * messages.length)];
}

async function sendToUser(sb: any, userId: string, subscriptions: any[], title: string, body: string) {
  let delivered = 0;
  for (const sub of subscriptions) {
    try {
      await webpush.sendNotification(
        sub.subscription,
        JSON.stringify({ title, body, url: "./" }),
      );
      delivered++;
    } catch (e) {
      console.error("Falha no envio push:", e);
      const statusCode = (e as { statusCode?: number }).statusCode;
      if (statusCode === 404 || statusCode === 410) {
        await sb.from("caverna_push_subscriptions").delete().eq("id", sub.id);
      }
    }
  }
  return delivered;
}

async function pushTo(sb: any, userId: string, title: string, body: string) {
  const { data: subs } = await sb.from("caverna_push_subscriptions").select("id, subscription").eq("user_id", userId);
  if (!subs?.length) return 0;
  return await sendToUser(sb, userId, subs, title, body);
}

async function inactivityRoutine(sb: any) {
  const { data: rows, error } = await sb.from("caverna_access").select("*");
  if (error) {
    if (/column|does not exist/i.test(String(error.message))) return; // migração ainda não aplicada
    throw error;
  }
  const { data: admins } = await sb.from("caverna_admins").select("user_id");
  const adminIds: string[] = (admins ?? []).map((a: any) => String(a.user_id));
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const label = (r: any) => r.email || "uma conta";

  // Cadastros novos que o app não conseguiu avisar na hora (rede, app fechado): o Cron avisa.
  for (const r of newSignups(rows ?? [], adminIds)) {
    const { data: claimed } = await sb.from("caverna_access").update({ signup_notified_at: nowIso })
      .eq("user_id", r.user_id).is("signup_notified_at", null).select("user_id");
    if (!claimed?.length) continue;
    let delivered = 0;
    for (const id of adminIds) delivered += await pushTo(sb, id, "Novo cadastro", signupPushText(r.email));
    if (!delivered) await sb.from("caverna_access").update({ signup_notified_at: null }).eq("user_id", r.user_id);
  }

  for (const r of dueBlocks(rows ?? [], nowMs, adminIds)) {
    await sb.from("caverna_access").update({ status: "blocked", blocked_at: nowIso }).eq("user_id", r.user_id).eq("status", "approved");
    for (const id of adminIds) await pushTo(sb, id, "Conta bloqueada", `${label(r)} foi bloqueada por inatividade (o prazo do aviso venceu).`);
  }
  for (const r of pendingWarnPush(rows ?? [], adminIds)) {
    await pushTo(sb, r.user_id, "Nexum Lab", String(r.warn_message || "Sua conta está inativa. Abra o app e toque em «Continuar usando»."));
    await sb.from("caverna_access").update({ warn_pushed_at: nowIso }).eq("user_id", r.user_id);
  }
  for (const r of adminAlerts(rows ?? [], nowMs, adminIds)) {
    for (const id of adminIds) {
      await pushTo(sb, id, "Conta inativa", `${label(r)} está sem entrar há ${daysInactive(r, nowMs)} dias. Abra Admin para manter, avisar ou bloquear.`);
    }
    await sb.from("caverna_access").update({ admin_notified_at: nowIso }).eq("user_id", r.user_id);
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const publicKey = Deno.env.get("VAPID_PUBLIC_KEY")!;
    const privateKey = Deno.env.get("VAPID_PRIVATE_KEY")!;
    const subject = Deno.env.get("VAPID_SUBJECT")!;
    webpush.setVapidDetails(subject, publicKey, privateKey);

    const sb = createClient(url, serviceKey);
    const now = getBrazilDateTime();

    let body: any = {};
    try { body = await req.json(); } catch { body = {}; }

    // Recado no mural: o app avisa depois de enviar. Conferimos no banco que o recado existe, é recente,
    // veio de quem chamou e ainda não gerou aviso. O texto do recado nunca vai na notificação.
    if (body?.action === "wall_message") {
      const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), {
        status, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
      const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
      if (!token) return json({ error: "Autenticação necessária." }, 401);
      const { data: authData, error: authError } = await sb.auth.getUser(token);
      if (authError || !authData?.user) return json({ error: "Sessão inválida." }, 401);
      const from = authData.user.id;
      const to = String(body.to ?? "");
      if (!/^[0-9a-f-]{36}$/i.test(to) || to === from) return json({ error: "Dados inválidos." }, 400);
      const { data: msg } = await sb.from("caverna_wall").select("id, created_at, pushed_at")
        .eq("from_user", from).eq("to_user", to).order("created_at", { ascending: false }).limit(1).maybeSingle();
      const { data: prof } = await sb.from("caverna_profiles").select("wall_push").eq("user_id", to).maybeSingle();
      const { data: last } = await sb.from("caverna_wall").select("pushed_at").eq("to_user", to)
        .not("pushed_at", "is", null).order("pushed_at", { ascending: false }).limit(1).maybeSingle();
      const decision = wallPushDecision(msg, prof?.wall_push, last?.pushed_at, Date.now());
      if (decision !== "send") return json({ ok: true, skipped: decision });
      const { data: claimed } = await sb.from("caverna_wall").update({ pushed_at: new Date().toISOString() })
        .eq("id", msg!.id).is("pushed_at", null).select("id");
      if (!claimed?.length) return json({ ok: true, skipped: "already" });
      const { data: me } = await sb.from("caverna_profiles").select("display_name, username").eq("user_id", from).maybeSingle();
      const delivered = await pushTo(sb, to, "Nexum Lab", wallPushText(me?.display_name || (me?.username ? "@" + me.username : "")));
      if (!delivered) await sb.from("caverna_wall").update({ pushed_at: null }).eq("id", msg!.id);
      return json({ ok: true, delivered });
    }

    // Cadastro novo: a conta pendente avisa o administrador assim que abre a tela de espera. Conferimos no banco
    // que quem chamou tem um pedido pendente ainda não avisado; o aviso nunca depende do que o app enviar.
    if (body?.action === "signup_request") {
      const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), {
        status, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
      const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
      if (!token) return json({ error: "Autenticação necessária." }, 401);
      const { data: authData, error: authError } = await sb.auth.getUser(token);
      if (authError || !authData?.user) return json({ error: "Sessão inválida." }, 401);
      const uid = authData.user.id;
      const { data: row, error: rowError } = await sb.from("caverna_access").select("user_id, email, status, signup_notified_at")
        .eq("user_id", uid).maybeSingle();
      if (rowError) return json({ ok: true, skipped: "no_column" });
      const { data: admins } = await sb.from("caverna_admins").select("user_id");
      const adminIds: string[] = (admins ?? []).map((a: any) => String(a.user_id));
      if (!row || !newSignups([row], adminIds).length) return json({ ok: true, skipped: "nothing_to_notify" });
      const { data: claimed } = await sb.from("caverna_access").update({ signup_notified_at: new Date().toISOString() })
        .eq("user_id", uid).is("signup_notified_at", null).eq("status", "pending").select("user_id");
      if (!claimed?.length) return json({ ok: true, skipped: "already" });
      let delivered = 0;
      for (const id of adminIds) delivered += await pushTo(sb, id, "Novo cadastro", signupPushText(row.email));
      if (!delivered) await sb.from("caverna_access").update({ signup_notified_at: null }).eq("user_id", uid);
      return json({ ok: true, delivered });
    }

    // A conclusão é solicitada pelo app autenticado. Validamos o JWT e
    // confirmamos no banco que o hábito realmente foi marcado como concluído.
    if (body?.action === "habit_completed") {
      const authHeader = req.headers.get("Authorization") || "";
      const token = authHeader.replace(/^Bearer\s+/i, "");
      if (!token) return new Response(JSON.stringify({ error: "Autenticação necessária." }), {
        status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });

      const { data: authData, error: authError } = await sb.auth.getUser(token);
      if (authError || !authData?.user) return new Response(JSON.stringify({ error: "Sessão inválida." }), {
        status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });

      const userId = authData.user.id;
      const habitId = String(body.habit_id ?? "");
      const date = String(body.date ?? "");
      if (!habitId || date !== now.date) return new Response(JSON.stringify({ error: "Dados de conclusão inválidos." }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });

      const { data: row, error: dataError } = await sb.from("caverna_data")
        .select("payload").eq("user_id", userId).maybeSingle();
      if (dataError) throw dataError;
      const payload = row?.payload ?? {};
      if (!payload.checks?.[checkKey(habitId, date)]) {
        return new Response(JSON.stringify({ ok: true, skipped: "not_completed" }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const { data: subscriptions, error: subError } = await sb.from("caverna_push_subscriptions")
        .select("id, subscription").eq("user_id", userId);
      if (subError) throw subError;
      if (!subscriptions?.length) return new Response(JSON.stringify({ ok: true, skipped: "no_subscriptions" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });

      const { error: logError } = await sb.from("caverna_push_completion_log")
        .insert({ user_id: userId, habit_id: habitId, completion_date: date });
      if (logError?.code === "23505") return new Response(JSON.stringify({ ok: true, skipped: "already_sent" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
      if (logError) throw logError;

      const habit = (payload.habits ?? []).find((h: any) => String(h.id) === habitId);
      const delivered = await sendToUser(
        sb, userId, subscriptions, "CAVERNA — Compromisso cumprido",
        completionMessage(habit?.name || "seu hábito"),
      );
      if (!delivered) {
        await sb.from("caverna_push_completion_log").delete()
          .eq("user_id", userId).eq("habit_id", habitId).eq("completion_date", date);
      } else {
        await sb.from("caverna_push_completion_log").update({ sent_at: new Date().toISOString() })
          .eq("user_id", userId).eq("habit_id", habitId).eq("completion_date", date);
      }
      return new Response(JSON.stringify({ ok: true, delivered }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Rotina do Cron: lembrete inicial, cobranças progressivas e fechamento diário.
    const { data: users, error: usersError } = await sb.from("caverna_data").select("user_id, payload");
    if (usersError) throw usersError;

    let sent = 0, skipped = 0, failed = 0;

    for (const user of users ?? []) {
      const payload = user.payload ?? {};
      const habits = payload.habits ?? [];
      const checks = payload.checks ?? {};
      const { data: subscriptions, error: subError } = await sb.from("caverna_push_subscriptions")
        .select("id, subscription").eq("user_id", user.user_id);
      if (subError) { console.error("Erro ao buscar inscrições:", subError); failed++; continue; }
      if (!subscriptions?.length) continue;

      // Avisos do dia (plano da manhã, dia parado, fechamento). Isolado em try/catch:
      // uma falha aqui nunca pode impedir os lembretes de hábitos abaixo.
      try {
        const prefs = nudgePrefs(payload);
        if (dueNudges(now, payload, prefs, new Set()).length) {
          const { data: sentRows } = await sb.from("caverna_push_nudge_log")
            .select("kind").eq("user_id", user.user_id).eq("nudge_date", now.date);
          const already = new Set<string>((sentRows ?? []).map((r: any) => String(r.kind)));
          for (const nudge of dueNudges(now, payload, prefs, already)) {
            const { error: nudgeLogError } = await sb.from("caverna_push_nudge_log")
              .insert({ user_id: user.user_id, nudge_date: now.date, kind: nudge.kind });
            if (nudgeLogError) {
              if (nudgeLogError.code === "23505") { skipped++; continue; }
              console.error("Erro ao registrar aviso do dia:", nudgeLogError); failed++; continue;
            }
            const delivered = await sendToUser(sb, user.user_id, subscriptions, nudge.title, nudge.body);
            sent += delivered;
            if (!delivered) {
              await sb.from("caverna_push_nudge_log").delete()
                .eq("user_id", user.user_id).eq("nudge_date", now.date).eq("kind", nudge.kind);
            } else {
              await sb.from("caverna_push_nudge_log").update({ sent_at: new Date().toISOString() })
                .eq("user_id", user.user_id).eq("nudge_date", now.date).eq("kind", nudge.kind);
            }
          }
        }
      } catch (e) {
        console.error("Erro nos avisos do dia:", e); failed++;
      }

      // Medicação: aviso no horário e cobrança a cada 5 minutos até marcar. Isolado: nunca derruba os lembretes abaixo.
      try {
        if (dueMedNudges(now, payload, new Set()).length) {
          const { data: medRows } = await sb.from("caverna_push_med_log")
            .select("dose_key, stage").eq("user_id", user.user_id).eq("dose_date", now.date);
          const medSent = new Set<string>((medRows ?? []).map((r: any) => `${r.dose_key}|${r.stage}`));
          for (const n of dueMedNudges(now, payload, medSent)) {
            const { error: medLogError } = await sb.from("caverna_push_med_log")
              .insert({ user_id: user.user_id, dose_date: now.date, dose_key: n.key, stage: n.stage });
            if (medLogError) {
              if (medLogError.code === "23505") { skipped++; continue; }
              console.error("Erro ao registrar aviso de medicação:", medLogError); failed++; continue;
            }
            const delivered = await sendToUser(sb, user.user_id, subscriptions, n.title, n.body);
            sent += delivered;
            if (!delivered) {
              await sb.from("caverna_push_med_log").delete()
                .eq("user_id", user.user_id).eq("dose_date", now.date).eq("dose_key", n.key).eq("stage", n.stage);
            } else {
              await sb.from("caverna_push_med_log").update({ sent_at: new Date().toISOString() })
                .eq("user_id", user.user_id).eq("dose_date", now.date).eq("dose_key", n.key).eq("stage", n.stage);
            }
          }
        }
      } catch (e) {
        console.error("Erro nos avisos de medicação:", e); failed++;
      }

      // Hábitos ocultos em «Personalizar o app»: sem lembrete, cobrança nem fechamento do dia.
      if (offModules(payload).has("habits")) continue;

      // Envia o lembrete original exatamente no horário configurado.
      for (const habit of habits) {
        if (!habit?.time || !isScheduledToday(habit, now.weekday)) continue;
        if (String(habit.time).slice(0, 5) !== now.time) continue;
        if (checks[checkKey(habit.id, now.date)]) continue;

        const { error: logError } = await sb.from("caverna_push_reminder_log").insert({
          user_id: user.user_id, habit_id: String(habit.id), reminder_date: now.date,
          reminder_time: `${now.time}:00`,
        });
        if (logError) {
          if (logError.code === "23505") { skipped++; continue; }
          console.error("Erro ao registrar lembrete inicial:", logError); failed++; continue;
        }

        const delivered = await sendToUser(
          sb, user.user_id, subscriptions, "CAVERNA — Hora do compromisso",
          `Está na hora de: ${habit.name}`,
        );
        sent += delivered;
        if (!delivered) {
          await sb.from("caverna_push_reminder_log").delete()
            .eq("user_id", user.user_id).eq("habit_id", String(habit.id))
            .eq("reminder_date", now.date).eq("reminder_time", `${now.time}:00`);
        } else {
          await sb.from("caverna_push_reminder_log").update({ sent_at: new Date().toISOString() })
            .eq("user_id", user.user_id).eq("habit_id", String(habit.id))
            .eq("reminder_date", now.date).eq("reminder_time", `${now.time}:00`);
        }
      }

      // Cobranças: primeira em +15 min; seguintes em +75, +135, +195... min.
      const currentMinute = minutesOfDay(now.time);
      if (currentMinute !== null && currentMinute < 23 * 60 + 30) {
        for (const habit of habits) {
          if (!habit?.time || !isScheduledToday(habit, now.weekday)) continue;
          if (checks[checkKey(habit.id, now.date)]) continue;
          const startMinute = minutesOfDay(String(habit.time).slice(0, 5));
          if (startMinute === null || currentMinute < startMinute + 15) continue;

          const elapsed = currentMinute - startMinute;
          const stage = Math.floor((elapsed - 15) / 60) + 1;
          const { data: initialLog } = await sb.from("caverna_push_reminder_log")
            .select("sent_at").eq("user_id", user.user_id).eq("habit_id", String(habit.id))
            .eq("reminder_date", now.date).eq("reminder_time", `${String(habit.time).slice(0, 5)}:00`)
            .maybeSingle();
          // Não começa a cobrar se o lembrete inicial nunca foi entregue.
          if (!initialLog?.sent_at) continue;

          const { error: stepError } = await sb.from("caverna_push_reminder_steps").insert({
            user_id: user.user_id, habit_id: String(habit.id), reminder_date: now.date,
            reminder_time: `${String(habit.time).slice(0, 5)}:00`, stage,
          });
          if (stepError) {
            if (stepError.code === "23505") { skipped++; continue; }
            console.error("Erro ao registrar etapa:", stepError); failed++; continue;
          }

          const delivered = await sendToUser(
            sb, user.user_id, subscriptions, "CAVERNA — Compromisso pendente",
            messageForStage(stage, habit.name || "seu hábito"),
          );
          sent += delivered;
          if (!delivered) {
            await sb.from("caverna_push_reminder_steps").delete()
              .eq("user_id", user.user_id).eq("habit_id", String(habit.id))
              .eq("reminder_date", now.date).eq("reminder_time", `${String(habit.time).slice(0, 5)}:00`)
              .eq("stage", stage);
          } else {
            await sb.from("caverna_push_reminder_steps").update({ sent_at: new Date().toISOString() })
              .eq("user_id", user.user_id).eq("habit_id", String(habit.id))
              .eq("reminder_date", now.date).eq("reminder_time", `${String(habit.time).slice(0, 5)}:00`)
              .eq("stage", stage);
          }
        }
      }

      // Fechamento 30 min antes de dormir (23h30 se a pessoa não informou): somente hábitos ativos previstos para hoje.
      if (now.time === summaryTime(payload)) {
        const { data: dailyLog, error: dailyCheckError } = await sb.from("caverna_push_daily_log")
          .select("user_id").eq("user_id", user.user_id).eq("summary_date", now.date).maybeSingle();
        if (dailyCheckError) { console.error("Erro ao consultar fechamento:", dailyCheckError); failed++; continue; }
        if (dailyLog) { skipped++; continue; }

        const scheduled = habits.filter((h: any) => isScheduledToday(h, now.weekday));
        const completed = scheduled.filter((h: any) => !!checks[checkKey(h.id, now.date)]);
        let title = "CAVERNA — Fechamento do dia";
        let message = "";
        if (scheduled.length > 0 && completed.length === scheduled.length) {
          message = `Vitória do dia: ${completed.length}/${scheduled.length} compromissos cumpridos. Você honrou o que prometeu. Amanhã, repita.`;
        } else if (completed.length > 0) {
          message = `Você cumpriu ${completed.length} de ${scheduled.length} compromissos hoje. Reconheça o progresso e retome o que ficou pendente amanhã.`;
        } else if (scheduled.length > 0) {
          message = `Hoje os compromissos ficaram pendentes. Sem se atacar nem inventar desculpas: identifique o obstáculo e recomece amanhã.`;
        } else {
          message = "Hoje não havia hábitos programados. Prepare seus compromissos para amanhã.";
        }

        const { error: dailyInsertError } = await sb.from("caverna_push_daily_log")
          .insert({ user_id: user.user_id, summary_date: now.date });
        if (dailyInsertError) {
          if (dailyInsertError.code === "23505") { skipped++; continue; }
          console.error("Erro ao registrar fechamento:", dailyInsertError); failed++; continue;
        }
        const delivered = await sendToUser(sb, user.user_id, subscriptions, title, message);
        sent += delivered;
        if (!delivered) {
          await sb.from("caverna_push_daily_log").delete()
            .eq("user_id", user.user_id).eq("summary_date", now.date);
        } else {
          await sb.from("caverna_push_daily_log").update({ sent_at: new Date().toISOString() })
            .eq("user_id", user.user_id).eq("summary_date", now.date);
        }
      }
    }

    // Contas inativas: aviso a você, push do aviso à pessoa e bloqueio automático após o prazo.
    // Isolado: uma falha aqui nunca derruba os lembretes acima. Tudo é idempotente (colunas de controle).
    try {
      await inactivityRoutine(sb);
    } catch (e) {
      console.error("Erro na rotina de inatividade:", e); failed++;
    }

    return new Response(JSON.stringify({ ok: true, sent, skipped, failed }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error(e);
    return new Response(JSON.stringify({ error: String(e) }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
