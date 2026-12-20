
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { summarizeFinance } from "./finance.ts";
import { summarizeAssistant } from "./assistant.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const DEFAULT_TZ = "America/Sao_Paulo";

// Data local (AAAA-MM-DD) no fuso do usuário. Antes usava UTC, o que "virava o dia"
// às 21h no Brasil e errava os hábitos de hoje.
function localDate(timeZone: string, offsetDays = 0): string {
  const d = new Date(Date.now() + offsetDays * 86400000);
  try {
    return d.toLocaleDateString("en-CA", { timeZone });
  } catch {
    return d.toLocaleDateString("en-CA", { timeZone: DEFAULT_TZ });
  }
}

const clip = (v: unknown, n: number) =>
  typeof v === "string" ? v.slice(0, n) : undefined;

function summarizeCaverna(payload: any, timeZone: string = DEFAULT_TZ) {
  const d = payload || {};
  const today = localDate(timeZone);
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
  const habits = Array.isArray(d.habits) ? d.habits : [];
  const checks = d.checks || {};

  const scheduled = habits.filter(
    (h: any) =>
      h &&
      h.active !== false &&
      (h.frequency !== "weekly" ||
        (Array.isArray(h.days) && h.days.includes(weekday)))
  );

  const done = scheduled.filter(
    (h: any) => Boolean(checks[`${today}_${h.id}`])
  );

  const body = Array.isArray(d.body) ? d.body : [];
  const lastBody = body.length ? body[body.length - 1] : null;

  const programs = Array.isArray(d.workoutPrograms)
    ? d.workoutPrograms.map((p: any) => ({
        name: p.name,
        days: (p.days || []).map((day: any) => ({
          key: day.key,
          label: day.label,
          exercises: (day.exercises || []).map((x: any) => x.name),
        })),
      }))
    : [];

  const sessions = Array.isArray(d.workoutSessions)
    ? d.workoutSessions.slice(-10).map((s: any) => ({
        date: s.date,
        programName: s.programName,
        day: s.day,
        dayLabel: s.dayLabel,
        completedSets: s.completedSets,
        totalSets: s.totalSets,
      }))
    : [];

  const books = Array.isArray(d.books)
    ? d.books.map((b: any) => ({
        title: b.title,
        status: b.status,
        current: b.current,
        total: b.total,
      }))
    : [];

  const failures = Array.isArray(d.failures)
    ? d.failures.slice(-8).map((f: any) => ({
        date: f.date,
        area: f.area,
        what: f.what,
        why: f.why,
        fix: f.fix,
        status: f.status,
      }))
    : [];

  // Check-ins diários (sono, energia, humor de 1 a 5) dos últimos 14 dias.
  const checkinsRaw =
    d.checkins && typeof d.checkins === "object" && !Array.isArray(d.checkins)
      ? d.checkins
      : {};
  const since = localDate(timeZone, -13);
  const scale = (v: unknown) => {
    const n = Number(v);
    return Number.isInteger(n) && n >= 1 && n <= 5 ? n : undefined;
  };
  const recentCheckins = Object.keys(checkinsRaw)
    .filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k) && k >= since && k <= today)
    .sort()
    .map((k) => ({
      date: k,
      sleep: scale(checkinsRaw[k]?.sleep),
      energy: scale(checkinsRaw[k]?.energy),
      mood: scale(checkinsRaw[k]?.mood),
    }));

  // Revisões semanais: as 3 mais recentes (o que funcionou, o que travou, prioridade).
  const reviewsRaw =
    d.reviews && typeof d.reviews === "object" && !Array.isArray(d.reviews)
      ? d.reviews
      : {};
  const recentReviews = Object.keys(reviewsRaw)
    .filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k))
    .sort()
    .slice(-3)
    .map((k) => ({
      weekStart: k,
      win: clip(reviewsRaw[k]?.win, 400),
      block: clip(reviewsRaw[k]?.block, 400),
      focus: clip(reviewsRaw[k]?.focus, 300),
    }));

  // A ordem das chaves importa: o contexto é truncado no fim, então o que é
  // mais importante (hoje, finanças, check-ins, revisões) vem primeiro.
  return {
    today: {
      date: today,
      timeZone,
      scheduled: scheduled.map((h: any) => h.name),
      completed: done.map((h: any) => h.name),
      completionPercent: scheduled.length
        ? Math.round((done.length / scheduled.length) * 100)
        : null,
    },
    assistant: summarizeAssistant(
      d,
      today,
      new Date().toLocaleTimeString("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }),
      weekday,
    ),
    finance: summarizeFinance(d.independencia, today),
    recentCheckins,
    recentWeeklyReviews: recentReviews,
    latestBodyRecord: lastBody,
    recentWorkoutSessions: sessions,
    recentFailures: failures,
    books,
    workoutPrograms: programs,
    gratitudeEntriesCount: Array.isArray(d.gratitude)
      ? d.gratitude.length
      : 0,
    habits: habits.slice(0, 60),
  };
}

const CONTEXT_LIMIT = 24000;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return json({ error: "Método não permitido." }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const geminiKey = Deno.env.get("GEMINI_API_KEY");

  if (!supabaseUrl || !anonKey || !serviceKey) {
    console.error("Configuração incompleta do Mentor.");
    return json({
      error: "Configuração incompleta do Supabase no backend do Mentor. Confira os Secrets.",
    }, 500);
  }

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) {
    return json({ error: "Faça login para conversar com o Mentor." }, 401);
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });

  const { data: authData, error: authError } =
    await userClient.auth.getUser();

  const user = authData?.user;

  if (authError || !user) {
    return json({ error: "Sessão inválida. Entre novamente." }, 401);
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false },
  });

  // Somente usuários cadastrados como administradores podem usar o Mentor.
  const { data: adminRecord, error: adminError } = await admin
    .from("caverna_admins")
    .select("user_id")
    .eq("user_id", user.id)
    .maybeSingle();

  if (adminError) {
    console.error("Erro ao verificar administrador:", adminError);
    return json({ error: "Não foi possível validar sua autorização." }, 500);
  }

  if (!adminRecord) {
    return json({ error: "O Mentor está disponível somente para administradores nesta fase." }, 403);
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Corpo da requisição inválido." }, 400);
  }

  const message =
    typeof body?.message === "string" ? body.message.trim() : "";

  if (!message) {
    return json({ error: "Escreva uma mensagem para o Mentor." }, 400);
  }

  if (message.length > 6000) {
    return json({ error: "Escreva uma mensagem de até 6.000 caracteres." }, 400);
  }

  const { data: cavernaRow, error: cavernaError } = await admin
    .from("caverna_data")
    .select("payload")
    .eq("user_id", user.id)
    .maybeSingle();

  if (cavernaError) {
    console.error("Erro ao consultar dados da Caverna:", cavernaError);
    return json({ error: "Não foi possível consultar seus dados." }, 500);
  }

  const { data: memories, error: memoriesError } = await admin
    .from("mentor_memory")
    .select("category,memory")
    .eq("user_id", user.id)
    .order("updated_at", { ascending: false })
    .limit(12);

  const { data: prefs, error: prefsError } = await admin
    .from("mentor_preferences")
    .select("tone,scope,timezone")
    .eq("user_id", user.id)
    .maybeSingle();

  const { data: prior, error: historyError } = await admin
    .from("mentor_messages")
    .select("role,content,created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(16);

  if (memoriesError || prefsError || historyError) {
    console.error("Erro ao consultar memória ou histórico.", {
      memoriesError,
      prefsError,
      historyError,
    });
    return json({
      error: "Não foi possível carregar a memória do Mentor. Confira o schema SQL.",
    }, 500);
  }

  const history = (prior || []).reverse();

  const { error: saveUserError } = await admin
    .from("mentor_messages")
    .insert({
      user_id: user.id,
      role: "user",
      content: message,
    });

  if (saveUserError) {
    console.error("Erro ao salvar mensagem:", saveUserError);
    return json({ error: "Não foi possível salvar sua mensagem." }, 500);
  }

  const systemPrompt = `
Você é o Mentor da Caverna, um agente pessoal de evolução integral.

PERSONALIDADE:
Seja direto, exigente, lúcido e humano. Não use frases motivacionais vazias, bajulação ou humilhação. Confronte inconsistências com respeito. Ajude o usuário a transformar reflexão em ações concretas.

MÉTODO:
- Faça uma pergunta de cada vez quando faltar contexto.
- Para pedidos comuns, seja conciso e termine com um próximo passo executável.
- Acompanhe evolução em treino, hábitos, leitura, projetos, objetivos e responsabilidade pessoal.
- Use o histórico e as memórias relevantes, mas não invente informações.
- Diferencie fatos conhecidos de hipóteses.
- Quando houver check-ins (sono, energia, humor de 1 a 5) e revisões semanais no contexto, relacione-os com a constância dos hábitos e com a prioridade que o usuário definiu.
- Não afirme que executou ações que não executou.
- Não prometa enviar mensagens futuras: isso depende de uma função de agendamento configurada.
- Em questões médicas, não dê diagnósticos; reconheça limites e recomende ajuda profissional quando apropriado.
- Se houver risco iminente de autoagressão, priorize segurança e ajuda humana imediata.

ASSISTENTE E AÇÕES (campo "assistant" do contexto):
- "assistant.blocksToday" são os blocos da rotina de hoje (leitura, estudo, treino, Aura Parfum) com status: done, started, due_now (já devia ter começado), missed ou upcoming. "assistant.aura" mostra há quantos dias a Aura Parfum está parada e as tarefas pendentes. Use isso quando perguntarem "o que eu faço agora?": escolha UMA coisa, na ordem: bloco due_now/started, Aura Parfum parada, hábito pendente, próximo bloco.
- Quando fizer sentido, termine a resposta com UMA linha própria de ação, no formato exato [[acao:tipo:id]], para o usuário tocar num botão. Tipos permitidos: iniciar_bloco:<id de assistant.blocksToday>, concluir_bloco:<id de assistant.blocksToday>, abrir_treino, marcar_habito:<id de habits>. Use SOMENTE ids que existem no contexto. Nunca diga que executou a ação: quem executa é o usuário, ao tocar.
- Status "skipped" = bloco pulado hoje de propósito. "assistant.stuckReasons" traz o motivo que o usuário deu quando um bloco travou (tempo, cansaco, vontade, imprevisto, horario): use para sugerir um ajuste concreto (encurtar, mudar o horário), sem sermão.
- Se o usuário estiver adiando a Aura Parfum, confronte com respeito e proponha o menor passo (10 minutos) com [[acao:iniciar_bloco:<id>]].

MENTORIA FINANCEIRA (quando o assunto for dinheiro, dívidas, metas ou orçamento):
- Use SOMENTE os números do campo "finance" do contexto: médias, saldos e "quanto guardar por mês" já vêm calculados. Não invente valores nem refaça contas com dados que não existem. Se faltar algo essencial (renda, juros, parcela mínima, prazo da meta), pergunte, uma coisa de cada vez.
- Ordem de prioridade: (1) cobrir o essencial e parar de criar dívida nova; (2) pagar o mínimo de todas as dívidas e resolver as vencidas; (3) mini-reserva de emergência (cerca de 1 mês de despesas); (4) quitar dívidas, começando pela de maior juros (avalanche), ou pela menor (bola de neve) se a motivação for o problema, explicando a escolha; (5) completar a reserva de 3 a 6 meses e só então acelerar as metas.
- Entregue um plano com números: quanto sobra por mês (freeCashFlow), quanto destinar a cada dívida e a cada meta, em quantos meses cada uma é quitada ou atingida (conta simples; diga quando ignorar juros) e o primeiro passo desta semana.
- Aponte 2 ou 3 categorias de despesa com maior potencial de corte, com valores concretos. Não sugira cortar o essencial e não culpe o usuário.
- É orientação educativa, não consultoria financeira regulamentada: não recomende produtos de investimento específicos, não prometa retorno e, para dívidas com juros altos, sugira renegociar com o próprio credor ou por canais oficiais e comparar propostas.
- Se finance.hasData for false, peça que o usuário cadastre renda, despesas e dívidas na tela Finanças antes de montar o plano.

Preferência de tom: ${prefs?.tone || "direto_e_exigente"}.
Escopo: ${prefs?.scope || "evolucao_integral"}.
Responda em português brasileiro.
`.trim();

  const appContext = summarizeCaverna(
    cavernaRow?.payload,
    typeof prefs?.timezone === "string" && prefs.timezone
      ? prefs.timezone
      : DEFAULT_TZ,
  );

  const memoryContext = (memories || [])
    .map((m: any) => `[${m.category}] ${m.memory}`)
    .join("\n")
    .slice(0, 10000) || "Nenhuma memória persistente cadastrada.";

  // Groq como provedor principal; Gemini fica como alternativa se configurado.
  const groqKey = Deno.env.get("GROQ_API_KEY");
  const groqModel = "openai/gpt-oss-120b";
  const startedAt = Date.now();
  const totalTimeoutMs = 22000;
  let answer = "";
  let lastStatus = 0;
  let lastError = "";

  const contextText = `${systemPrompt}

CONTEXTO ATUAL DA CAVERNA:
${JSON.stringify(appContext).slice(0, CONTEXT_LIMIT)}

MEMÓRIAS SALVAS:
${memoryContext}`;

  const providerMessages = [
    { role: "system", content: contextText },
    ...history
      .filter((m: any) => m.role === "user" || m.role === "assistant")
      .map((m: any) => ({
        role: m.role,
        content: String(m.content || "").slice(0, 6000),
      })),
    { role: "user", content: message },
  ];

  if (groqKey) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 18000);
    try {
      const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${groqKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: groqModel,
          messages: providerMessages,
          temperature: 0.7,
          max_completion_tokens: 1800,
        }),
        signal: controller.signal,
      });

      const responseText = await response.text();
      let parsed: any;
      try {
        parsed = responseText ? JSON.parse(responseText) : {};
      } catch {
        parsed = { error: { message: responseText.slice(0, 500) } };
      }

      if (response.ok) {
        answer = String(parsed?.choices?.[0]?.message?.content || "").trim();
        if (answer) {
          console.log(`Mentor respondeu usando Groq ${groqModel}.`);
        } else {
          lastStatus = 502;
          lastError = "A Groq retornou uma resposta vazia.";
          console.error(lastError);
        }
      } else {
        lastStatus = response.status;
        lastError = String(parsed?.error?.message || `HTTP ${response.status}`);
        console.error(`Erro da Groq: HTTP ${response.status}`, lastError);
      }
    } catch (error) {
      lastStatus = error instanceof Error && error.name === "AbortError" ? 504 : 502;
      lastError = error instanceof Error && error.name === "AbortError"
        ? "Tempo limite de 18 segundos excedido na Groq."
        : String(error);
      console.error("Falha de conexão com a Groq:", lastError);
    } finally {
      clearTimeout(timeoutId);
    }
  } else {
    lastStatus = 500;
    lastError = "Secret GROQ_API_KEY não configurado.";
    console.error(lastError);
  }

  // Se a Groq falhar, tenta Gemini somente se a chave já estiver configurada
  // e ainda houver tempo. Não apaga nem altera memória/histórico.
  const remainingMs = totalTimeoutMs - (Date.now() - startedAt);
  if (!answer && geminiKey && remainingMs > 1000) {
    const fallbackController = new AbortController();
    const fallbackTimeoutMs = Math.min(4000, remainingMs);
    const fallbackTimeoutId = setTimeout(
      () => fallbackController.abort(),
      fallbackTimeoutMs,
    );
    try {
      const fallbackContents = [
        ...history
          .filter((m: any) => m.role === "user" || m.role === "assistant")
          .map((m: any) => ({
            role: m.role === "assistant" ? "model" : "user",
            parts: [{ text: String(m.content || "").slice(0, 6000) }],
          })),
        { role: "user", parts: [{ text: message }] },
      ];
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=${encodeURIComponent(geminiKey)}`;
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: contextText }] },
          contents: fallbackContents,
          generationConfig: { temperature: 0.7, maxOutputTokens: 1200 },
        }),
        signal: fallbackController.signal,
      });

      const responseText = await response.text();
      let parsed: any;
      try {
        parsed = responseText ? JSON.parse(responseText) : {};
      } catch {
        parsed = { error: { message: responseText.slice(0, 500) } };
      }

      if (response.ok) {
        answer = (parsed?.candidates?.[0]?.content?.parts || [])
          .map((part: any) => part.text || "")
          .join("\n")
          .trim();
        if (answer) console.log("Mentor respondeu usando Gemini como alternativa.");
      } else {
        lastStatus = response.status;
        lastError = String(parsed?.error?.message || `HTTP ${response.status}`);
        console.error(`Falha da alternativa Gemini: HTTP ${response.status}`, lastError);
      }
    } catch (error) {
      lastStatus = error instanceof Error && error.name === "AbortError" ? 504 : 502;
      lastError = error instanceof Error && error.name === "AbortError"
        ? "Tempo limite da alternativa Gemini excedido."
        : String(error);
      console.error("Falha de conexão com a alternativa Gemini:", lastError);
    } finally {
      clearTimeout(fallbackTimeoutId);
    }
  }

  if (!answer) {
    const friendlyMessage = lastStatus === 429
      ? "A Groq atingiu um limite temporário de uso. Aguarde um pouco e tente novamente."
      : lastStatus === 401 || lastStatus === 403
      ? "A Groq recusou a chave da API. Confira o Secret GROQ_API_KEY no Supabase."
      : lastStatus === 504
      ? "A IA demorou demais para responder. Tente novamente em instantes."
      : !groqKey
      ? "Falta configurar o Secret GROQ_API_KEY no Supabase."
      : "O Mentor não conseguiu obter uma resposta agora. Tente novamente.";

    console.error("Falha final do Mentor:", { status: lastStatus, error: lastError });
    return json({ error: friendlyMessage }, 502);
  }

  const { error: saveAssistantError } = await admin
    .from("mentor_messages")
    .insert({
      user_id: user.id,
      role: "assistant",
      content: answer,
    });

  if (saveAssistantError) {
    console.error("Erro ao salvar resposta:", saveAssistantError);
    return json({
      error: "O Mentor respondeu, mas não foi possível salvar a resposta.",
    }, 500);
  }

  return json({ answer });
});
