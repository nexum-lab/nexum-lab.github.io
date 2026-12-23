/* NEXUM LAB — aba Estudo: cursos, sessões com Modo Foco, aulas com insights e mapas mentais (imagem ou PDF).
   Dados em data.study = { courses, lessons, sessions, shortcut, selected }. Os arquivos dos mapas ficam no Storage
   do Supabase (bucket privado "caverna-mapas", pasta = id do usuário); no JSON só vai o caminho.
   Parte 1: funções puras (tests/study.test.mjs). Parte 2: tela. Carrega depois de assistant.js. */

const ST_BUCKET = "caverna-mapas";
const ST_MAX_BYTES = 10 * 1024 * 1024;

function stUrl(u) {
  try {
    const x = new URL(String(u || "").trim());
    return x.protocol === "https:" ? x.href : "";
  } catch {
    return "";
  }
}
function stAddDays(dateKey, n) {
  const d = new Date(dateKey + "T12:00:00");
  d.setDate(d.getDate() + n);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
function stFmtMin(min) {
  const m = Math.max(0, Math.round(Number(min) || 0));
  return m >= 60 ? Math.floor(m / 60) + " h" + (m % 60 ? " " + (m % 60) + " min" : "") : m + " min";
}
// Minutos estudados na semana (segunda a hoje) e no total de um curso.
function stWeekStats(sessions, todayKey) {
  const dow = (new Date(todayKey + "T12:00:00").getDay() + 6) % 7,
    monday = stAddDays(todayKey, -dow),
    week = (sessions || []).filter((s) => s && s.date >= monday && s.date <= todayKey);
  return { minutes: week.reduce((a, s) => a + (Number(s.minutes) || 0), 0), sessions: week.length };
}
// Semana de segunda a domingo que contém a data.
function stWeekRange(todayKey) {
  const dow = (new Date(todayKey + "T12:00:00").getDay() + 6) % 7,
    start = stAddDays(todayKey, -dow);
  return { start, end: stAddDays(start, 6) };
}
// Edital: uma linha por tópico (aceita "1.", "-", "•" no começo). Mantém o "estudado" de tópicos que já existiam.
function stParseEdital(text, existing) {
  const old = Array.isArray(existing) ? existing : [],
    seen = new Set(),
    out = [];
  for (const raw of String(text || "").split("\n")) {
    const t = raw
      .replace(/^\s*(?:[-–•*]|\d+[.)])\s*/, "")
      .trim()
      .slice(0, 120);
    if (!t || seen.has(t.toLowerCase()) || out.length >= 300) continue;
    seen.add(t.toLowerCase());
    const prev = old.find((o) => o && o.text === t);
    out.push({
      id: prev ? prev.id : "e" + out.length + Math.random().toString(36).slice(2, 6),
      text: t,
      done: !!(prev && prev.done),
      at: prev ? prev.at || "" : "",
    });
  }
  return out;
}
function stEditalProgress(edital) {
  const list = Array.isArray(edital) ? edital : [],
    done = list.filter((e) => e && e.done).length;
  return { total: list.length, done, pct: list.length ? Math.round((done / list.length) * 100) : 0 };
}
// Tópicos digitados (vírgula, ponto e vírgula ou linha), sem repetir.
function stSplitTopics(text) {
  const seen = new Set(),
    out = [];
  for (const raw of String(text || "").split(/[\n;,]+/)) {
    const t = raw.trim().slice(0, 80);
    if (t && !seen.has(t.toLowerCase()) && out.length < 30) {
      seen.add(t.toLowerCase());
      out.push(t);
    }
  }
  return out;
}
// Instrução para a IA montar a prova de uma matéria no estilo da banca.
function stExamInstruction(exam, subject, n) {
  const e = exam || {},
    qn = Math.min(60, Math.max(5, Math.round(Number(n)) || 10)),
    banca = e.banca ? `no estilo da banca ${e.banca}` : "no estilo de provas de concurso",
    cargo = e.cargo ? ` para o cargo de ${e.cargo}` : "";
  return (
    `Com base neste JSON do que estudei de ${subject || "esta matéria"} na semana, monte uma prova de ${qn} questões ${banca}${cargo}. ` +
    `Use só os tópicos estudados (e os resumos e anotações como referência). Misture dificuldade e use alternativas plausíveis. ` +
    `Aplique uma questão por vez, espere minha resposta e só então diga se acertei. No final, dê o gabarito, a nota, o comentário de cada erro ` +
    `e a lista dos tópicos que preciso revisar. Se faltar conteúdo no JSON para alguma questão, avise em vez de inventar.`
  );
}
// Relatório da semana (para o resumo e para o JSON que vai ao chat): sessões, aulas trabalhadas e anotações.
function stWeekReport(study, todayKey, courseId, nQuestions) {
  const s = study || {},
    { start, end } = stWeekRange(todayKey),
    courses = Array.isArray(s.courses) ? s.courses : [],
    lessons = (Array.isArray(s.lessons) ? s.lessons : []).filter((l) => !courseId || (l && l.courseId === courseId)),
    inWeek = (d) => typeof d === "string" && d >= start && d <= end,
    sessions = (Array.isArray(s.sessions) ? s.sessions : []).filter(
      (x) => x && inWeek(x.date) && (!courseId || x.courseId === courseId),
    ),
    cname = (id) => (courses.find((c) => c.id === id) || {}).name || "",
    ltitle = (id) => (lessons.find((l) => l.id === id) || {}).title || "";
  const touched = new Set(sessions.map((x) => x.lessonId).filter(Boolean));
  for (const l of lessons) if (l && inWeek(l.doneAt)) touched.add(l.id);
  const worked = lessons.filter((l) => l && touched.has(l.id));
  const reviewsDone = lessons.reduce(
    (n, l) => n + (Array.isArray(l.rev) ? l.rev.filter((r) => r && r.done && inWeek(r.on)).length : 0),
    0,
  );
  const course = courseId ? courses.find((c) => c.id === courseId) : null,
    exam = s.exam && s.exam.name ? s.exam : null,
    studiedTopics = [...new Set(sessions.flatMap((x) => (Array.isArray(x.topics) ? x.topics : [])))],
    edital = course && Array.isArray(course.edital) && course.edital.length ? course.edital : null;
  const extra = {};
  if (exam)
    extra.concurso = { nome: exam.name, banca: exam.banca || "", cargo: exam.cargo || "", data_prova: exam.date || "" };
  if (course) {
    extra.materia = course.name;
    extra.topicos_estudados_na_semana = studiedTopics;
    extra.resumos_das_sessoes = sessions
      .filter((x) => x.summary)
      .map((x) => ({ data: x.date, topicos: x.topics || [], resumo: x.summary }));
    if (edital) {
      const p = stEditalProgress(edital);
      extra.edital = {
        total: p.total,
        estudados: p.done,
        pendentes: edital.filter((e) => !e.done).map((e) => e.text),
      };
    }
  }
  return {
    semana: { inicio: start, fim: end },
    ...extra,
    resumo: {
      minutos_estudados: sessions.reduce((a, x) => a + (Number(x.minutes) || 0), 0),
      sessoes: sessions.length,
      dias_com_estudo: new Set(sessions.map((x) => x.date)).size,
      aulas_concluidas: lessons.filter((l) => l && l.done && inWeek(l.doneAt)).length,
      revisoes_feitas: reviewsDone,
    },
    sessoes: sessions.map((x) => ({
      data: x.date,
      curso: cname(x.courseId),
      aula: ltitle(x.lessonId),
      minutos: Number(x.minutes) || 0,
      anotacoes: String(x.notes || ""),
      ...(Array.isArray(x.topics) && x.topics.length ? { topicos: x.topics } : {}),
      ...(x.summary ? { resumo: x.summary } : {}),
    })),
    aulas_trabalhadas: worked.map((l) => ({
      curso: cname(l.courseId),
      titulo: l.title,
      concluida: !!l.done,
      o_que_esperava: l.expect || "",
      ideia_principal: l.key || "",
      insights: l.insights || "",
      recordacao_sem_olhar: l.recall || "",
      acao_para_aplicar: l.action || "",
      resultado: l.result || "",
      mapas_mentais: (l.maps || []).length,
      audios: (l.audios || []).length,
    })),
    roteiros_praticados: courseId
      ? []
      : (Array.isArray(s.scripts) ? s.scripts : [])
          .filter((x) => x && x.practiced)
          .map((x) => ({ titulo: x.title, tipo: x.kind, vezes: x.practiced })),
    instrucao_para_ia: course
      ? stExamInstruction(exam, course.name, nQuestions)
      : "Com base neste JSON do meu estudo da semana, faça um questionário de 10 perguntas (misture múltipla escolha, resposta curta e um caso prático de venda). Faça uma pergunta por vez, espere minha resposta, corrija e explique. No final, dê uma nota e diga o que devo revisar.",
  };
}
// Relatório completo de um curso (tudo o que foi estudado, por módulo), com os mapas mentais em base64 quando carregados.
// Pedido para a IA: questionário, mapa mental ou os dois (padrão: questionário).
function stCourseInstruction(name, qn, goal) {
  const base = `Com base neste JSON do curso «${name}» (módulos, professor, assunto, anotações, resumos e os mapas mentais em imagem base64)`,
    quiz = `crie um questionário de ${qn} perguntas sobre o que estudei. Misture múltipla escolha, resposta curta e um caso prático. Faça uma pergunta por vez, espere minha resposta, corrija e explique. No final, dê uma nota e diga o que devo revisar.`,
    map = `monte um mapa mental do conteúdo: o tema do curso no centro, um ramo por módulo e, dentro de cada um, os conceitos, técnicas, exemplos e ações práticas que anotei. Entregue em dois formatos: (1) um bloco de código Mermaid com «mindmap» que eu possa colar em um visualizador e (2) o mesmo conteúdo em tópicos indentados.`,
    tail = " Se faltar conteúdo, avise em vez de inventar.";
  if (goal === "map") return `${base}, ${map}${tail}`;
  if (goal === "both") return `${base}, faça duas coisas. Primeiro, ${map} Depois, ${quiz}${tail}`;
  return `${base}, ${quiz}${tail}`;
}
function stCourseReport(study, courseId, nQuestions, goal) {
  const s = study || {},
    courses = Array.isArray(s.courses) ? s.courses : [],
    c = courses.find((x) => x && x.id === courseId);
  if (!c) return null;
  const lessons = (Array.isArray(s.lessons) ? s.lessons : []).filter((l) => l && l.courseId === courseId),
    sessions = (Array.isArray(s.sessions) ? s.sessions : []).filter((x) => x && x.courseId === courseId),
    exam = c.kind === "materia" && s.exam && s.exam.name ? s.exam : null,
    mods = [],
    ltitle = (id) => (lessons.find((l) => l.id === id) || {}).title || "";
  for (const l of lessons) {
    const name = String(l.module || "").trim();
    let g = mods.find((m) => m.modulo === name);
    if (!g) mods.push((g = { modulo: name, aulas: [] }));
    g.aulas.push({
      titulo: l.title,
      professor: l.teacher || "",
      assunto: l.subject || "",
      concluida: !!l.done,
      o_que_esperava: l.expect || "",
      ideia_principal: l.key || "",
      insights: l.insights || "",
      recordacao_sem_olhar: l.recall || "",
      acao_para_aplicar: l.action || "",
      resultado: l.result || "",
      mapas_mentais: (Array.isArray(l.maps) ? l.maps : []).map((m) => ({
        nome: m.name || "",
        tipo: m.kind === "pdf" ? "pdf" : "imagem",
        ...(m.data ? { imagem_base64: m.data } : { observacao: "arquivo não incluído" }),
      })),
    });
  }
  const edital = Array.isArray(c.edital) && c.edital.length ? c.edital : null,
    qn = Math.min(60, Math.max(5, Math.round(Number(nQuestions)) || 10));
  return {
    curso: {
      nome: c.name,
      tipo: c.kind === "materia" ? "matéria de concurso" : "curso",
      prazo: c.deadline || "",
      total_aulas: c.totalLessons || lessons.length,
      aulas_concluidas: lessons.filter((l) => l.done).length,
      minutos_estudados: sessions.reduce((a, x) => a + (Number(x.minutes) || 0), 0),
    },
    ...(exam
      ? { concurso: { nome: exam.name, banca: exam.banca || "", cargo: exam.cargo || "", data_prova: exam.date || "" } }
      : {}),
    ...(edital
      ? {
          edital: {
            estudados: edital.filter((e) => e.done).map((e) => e.text),
            pendentes: edital.filter((e) => !e.done).map((e) => e.text),
          },
        }
      : {}),
    anotacoes_gerais_do_curso: c.notes || "",
    modulos: mods,
    sessoes: sessions.map((x) => ({
      data: x.date,
      aula: ltitle(x.lessonId),
      minutos: Number(x.minutes) || 0,
      anotacoes: x.notes || "",
      ...(Array.isArray(x.topics) && x.topics.length ? { topicos: x.topics } : {}),
      ...(x.summary ? { resumo: x.summary } : {}),
    })),
    instrucao_para_ia: exam
      ? stExamInstruction(exam, c.name, qn).replace("na semana", "até agora")
      : stCourseInstruction(c.name, qn, goal),
  };
}
function stCourseMinutes(sessions, courseId) {
  return (sessions || []).filter((s) => s && s.courseId === courseId).reduce((a, s) => a + (Number(s.minutes) || 0), 0);
}
function stCourseProgress(lessons, courseId, totalLessons) {
  const mine = (lessons || []).filter((l) => l && l.courseId === courseId),
    done = mine.filter((l) => l.done).length,
    total = Math.max(Number(totalLessons) || 0, mine.length);
  return { done, total, pct: total ? Math.round((done / total) * 100) : 0 };
}
// Ritmo até o prazo do curso: aulas restantes por dia (inclui hoje). dateKey = AAAA-MM-DD.
function stPace(progress, deadline, todayKey) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(deadline || ""))) return null;
  const daysLeft = Math.round((new Date(deadline + "T12:00:00") - new Date(todayKey + "T12:00:00")) / 86400000) + 1,
    remaining = Math.max(0, (progress.total || 0) - (progress.done || 0));
  if (daysLeft < 1) return { daysLeft: 0, remaining, perDay: remaining, late: remaining > 0 };
  return { daysLeft, remaining, perDay: Math.round((remaining / daysLeft) * 10) / 10, late: false };
}
// Revisão espaçada: 1, 3 e 7 dias depois de concluir a aula.
const ST_REVIEW_GAPS = [1, 3, 7];
function stReviewPlan(doneDate) {
  return ST_REVIEW_GAPS.map((n) => ({ on: stAddDays(doneDate, n), done: false }));
}
// Revisões pendentes até hoje (aulas concluídas), da mais atrasada para a mais nova.
function stReviewsDue(lessons, todayKey) {
  const out = [];
  for (const l of lessons || []) {
    if (!l || !l.done) continue;
    (Array.isArray(l.rev) ? l.rev : []).forEach((r, i) => {
      if (r && !r.done && r.on <= todayKey)
        out.push({ lessonId: l.id, title: l.title, courseId: l.courseId, on: r.on, idx: i });
    });
  }
  return out.sort((a, b) => a.on.localeCompare(b.on));
}
// A aula só conta como concluída com a recordação (sem olhar) e a ação para aplicar preenchidas.
function stCanComplete(l) {
  return !!(l && String(l.recall || "").trim() && String(l.action || "").trim());
}
function stAudioExt(mime) {
  const m = String(mime || "").toLowerCase();
  return m.includes("mp4") || m.includes("aac")
    ? "m4a"
    : m.includes("ogg")
      ? "ogg"
      : m.includes("mpeg")
        ? "mp3"
        : "webm";
}
function stFileKind(name, type) {
  const t = String(type || "").toLowerCase(),
    n = String(name || "").toLowerCase();
  if (t.startsWith("image/") || /\.(png|jpe?g|webp|gif|heic)$/.test(n)) return "image";
  if (t === "application/pdf" || n.endsWith(".pdf")) return "pdf";
  return "";
}
// Caminho no Storage: <id do usuário>/<aula>-<hora>.<ext> (a política do bucket exige a pasta do usuário).
function stMapPath(userId, lessonId, kind, ts, ext) {
  const safe = (s) =>
      String(s || "")
        .replace(/[^\w-]/g, "")
        .slice(0, 40),
    safeExt = (e) => (["m4a", "webm", "ogg", "mp3"].includes(e) ? e : "webm");
  return (
    safe(userId) +
    "/" +
    safe(lessonId) +
    "-" +
    Number(ts) +
    (kind === "audio" ? "." + safeExt(ext) : kind === "pdf" ? ".pdf" : ".jpg")
  );
}
// Garante a forma de data.study (listas e textos), sem apagar nada que já exista.
function stNormalize(raw) {
  const s = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {},
    list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []);
  s.courses = list(s.courses);
  s.lessons = list(s.lessons);
  s.sessions = list(s.sessions);
  s.sessions.forEach((x) => {
    x.topics = Array.isArray(x.topics) ? x.topics.map((t) => String(t).slice(0, 80)).slice(0, 30) : [];
    x.summary = String(x.summary || "").slice(0, 4000);
  });
  s.lessons.forEach((l) => {
    l.maps = list(l.maps);
    for (const f of ["module", "teacher", "subject"]) l[f] = String(l[f] || "").slice(0, 80);
    l.audios = list(l.audios);
    l.rev = list(l.rev).filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(String(r.on || "")));
    for (const f of ["expect", "key", "recall", "action", "result"]) l[f] = String(l[f] || "").slice(0, 2000);
  });
  s.scripts = list(s.scripts);
  if (!/^\d{2}:\d{2}$/.test(String(s.reviewTime || ""))) s.reviewTime = "18:00";
  const ex = s.exam && typeof s.exam === "object" && !Array.isArray(s.exam) ? s.exam : {};
  s.exam = {
    name: String(ex.name || "").slice(0, 80),
    banca: String(ex.banca || "").slice(0, 40),
    cargo: String(ex.cargo || "").slice(0, 60),
    date: /^\d{4}-\d{2}-\d{2}$/.test(String(ex.date || "")) ? ex.date : "",
  };
  s.examQ = [10, 20, 30, 40].includes(s.examQ) ? s.examQ : 10;
  s.courses.forEach((c) => {
    c.kind = c.kind === "materia" ? "materia" : "curso";
    c.edital = list(c.edital).map((e) => ({
      id: String(e.id || "").slice(0, 20),
      text: String(e.text || "").slice(0, 120),
      done: !!e.done,
      at: String(e.at || "").slice(0, 10),
    }));
    c.deadline = /^\d{4}-\d{2}-\d{2}$/.test(String(c.deadline || "")) ? c.deadline : "";
    c.impact = String(c.impact || "").slice(0, 30);
  });
  if (typeof s.shortcut !== "string") s.shortcut = "Foco Estudo";
  if (typeof s.selected !== "string") s.selected = "";
  return s;
}

/* ---------- Parte 2: tela ---------- */
const ST_TIMER_KEY = "nexumStudyTimer";
function stState() {
  data.study = stNormalize(data.study);
  const s = data.study;
  if (!s.courses.some((c) => c.id === s.selected)) s.selected = s.courses[0] ? s.courses[0].id : "";
  return s;
}
function stReadTimer() {
  try {
    const t = JSON.parse(localStorage.getItem(ST_TIMER_KEY) || "null");
    return t && t.courseId && Number.isFinite(t.endAt) ? t : null;
  } catch {
    return null;
  }
}
function stWriteTimer(t) {
  try {
    if (t) localStorage.setItem(ST_TIMER_KEY, JSON.stringify(t));
    else localStorage.removeItem(ST_TIMER_KEY);
  } catch {}
}
let stDuration = 45;
let stGoal = "both"; // o que a IA deve gerar ao exportar o curso: quiz | map | both
let stView = ""; // id do curso aberto na página exclusiva (vazio = lista de cursos)
const stOpen = new Set(); // aulas abertas (a tela é redesenhada a cada salvamento)
document.addEventListener(
  "toggle",
  (e) => {
    const d = e.target;
    if (d && d.dataset && d.dataset.lesson) d.open ? stOpen.add(d.dataset.lesson) : stOpen.delete(d.dataset.lesson);
  },
  true,
);

const ST_SCRIPT_KINDS = ["Abordagem", "Objeção", "Fechamento", "Pós-venda", "Outro"];
let stRec = null; // gravação em andamento: { lessonId, recorder, startedAt, timer }
function stField(l, f, label, rows, ph) {
  return `<label>${label}</label><textarea rows="${rows}" maxlength="2000" placeholder="${esc(ph)}" data-on-change="stSaveField('${l.id}','${f}',this.value)">${esc(l[f] || "")}</textarea>`;
}
function stLessonHtml(l) {
  const maps = l.maps
      .map(
        (m, i) =>
          `<span class="st-map"><button type="button" class="small" data-on-click="stViewMap('${l.id}',${i})">${m.kind === "pdf" ? "📄" : "🗺"} ${esc(m.name || "Mapa " + (i + 1))}</button><button type="button" class="small danger" data-on-click="stDeleteMap('${l.id}',${i})" aria-label="Excluir mapa">✕</button></span>`,
      )
      .join(""),
    audios = (l.audios || [])
      .map(
        (m, i) =>
          `<span class="st-map"><button type="button" class="small" data-on-click="stPlayAudio('${l.id}',${i})">▶ ${esc(m.name || "Áudio " + (i + 1))}${m.secs ? " · " + Math.floor(m.secs / 60) + ":" + String(m.secs % 60).padStart(2, "0") : ""}</button><button type="button" class="small danger" data-on-click="stDeleteAudio('${l.id}',${i})" aria-label="Excluir áudio">✕</button></span>`,
      )
      .join(""),
    recording = stRec && stRec.lessonId === l.id,
    revs = (l.rev || [])
      .map((r) => (r.done ? "✔" : r.on <= today() ? "●" : "○") + " " + r.on.slice(8, 10) + "/" + r.on.slice(5, 7))
      .join(" · ");
  return (
    `<details class="st-lesson${l.done ? " done" : ""}" data-lesson="${l.id}"${stOpen.has(l.id) ? " open" : ""}><summary><label class="st-check"><input type="checkbox" ${l.done ? "checked" : ""} data-on-change="stToggleLesson('${l.id}',this.checked)"></label>` +
    `<b>${esc(l.title)}</b><small>${l.teacher ? " · " + esc(l.teacher) : ""}${l.maps.length ? " · " + l.maps.length + " mapa(s)" : ""}${l.insights ? " · com insights" : ""}</small></summary>` +
    `<div class="formgrid"><div><label>Módulo</label><input maxlength="80" value="${esc(l.module || "")}" placeholder="Ex.: Módulo 2" data-on-change="stSaveMeta('${l.id}','module',this.value)"></div><div><label>Professor</label><input maxlength="80" value="${esc(l.teacher || "")}" data-on-change="stSaveMeta('${l.id}','teacher',this.value)"></div></div>` +
    `<label>Assunto tratado</label><input maxlength="80" value="${esc(l.subject || "")}" placeholder="Ex.: Funil de vendas" data-on-change="stSaveMeta('${l.id}','subject',this.value)">` +
    `<div class="st-step"><b>1 · Antes de assistir</b>${stField(l, "expect", "O que espero aprender? Como isso ajuda a Aura Parfum?", 2, "Em 1 ou 2 linhas…")}</div>` +
    `<div class="st-step"><b>2 · Durante</b>${stField(l, "key", "Ideia principal (nas suas palavras)", 2, "Pause a cada 10 min e escreva sem copiar")}` +
    `<label>Insights da aula</label><textarea rows="4" maxlength="4000" placeholder="O que você entendeu, o que vai aplicar, dúvidas…" data-on-change="stSaveInsights('${l.id}',this.value)">${esc(l.insights || "")}</textarea></div>` +
    `<div class="st-step"><b>3 · Recordar sem olhar</b>${stField(l, "recall", "Feche o vídeo e escreva tudo o que lembra *", 4, "O que você não lembrar é o que precisa rever")}</div>` +
    `<div class="st-step"><b>4 · Explicar e treinar</b><small class="meta">Grave 1 a 2 minutos explicando a aula como se ensinasse alguém. Depois faça um role-play de venda em voz alta.</small>` +
    `<div class="st-maps">${audios || '<small class="meta">Nenhum áudio ainda.</small>'}</div>` +
    `<button type="button" class="small ${recording ? "danger" : "primary"}" data-on-click="stRecToggle('${l.id}')">${recording ? '⏹ Parar <span id="stRecClock">0:00</span>' : "🎙 Gravar explicação"}</button></div>` +
    `<div class="st-step"><b>5 · Aplicar</b>${stField(l, "action", "Ação para fazer no mundo real hoje *", 2, "Ex.: mandar a abordagem nova para 3 clientes")}` +
    (l.action && !l.auraTaskAt
      ? `<button type="button" class="small" data-on-click="stSendAura('${l.id}')">➕ Enviar para as tarefas da Aura</button>`
      : l.auraTaskAt
        ? `<small class="meta">Enviada à Aura em ${esc(l.auraTaskAt)}.</small>`
        : "") +
    stField(l, "result", "Resultado (depois de aplicar)", 2, "O que aconteceu?") +
    `</div>` +
    `<label>Mapa mental</label><div class="st-maps">${maps || '<small class="meta">Nenhum mapa ainda.</small>'}</div>` +
    `<label class="st-upload">⬆ Enviar mapa mental (imagem ou PDF)<input type="file" accept="image/*,application/pdf" data-on-change="stUpload(this,'${l.id}')"></label>` +
    (revs ? `<small class="meta">Revisões: ${revs}</small>` : "") +
    `<div class="actions"><button type="button" class="small danger" data-on-click="stDeleteLesson('${l.id}')">Excluir aula</button></div></details>`
  );
}
function stReviewHtml(s) {
  const due = stReviewsDue(s.lessons, today());
  if (!due.length) return "";
  return (
    `<div class="card st-review"><h3>🔁 Revisar hoje · ${due.length}</h3><p class="meta">Sem olhar: o que você lembra de cada aula? Depois confira e marque.</p>` +
    due
      .map(
        (r) =>
          `<div class="st-rev-row"><span><b>${esc(r.title)}</b><small class="meta"> · ${r.on.slice(8, 10)}/${r.on.slice(5, 7)}</small></span><span><button type="button" class="small" data-on-click="stOpenLesson('${r.lessonId}')">Abrir</button><button type="button" class="small primary" data-on-click="stReviewDone('${r.lessonId}',${r.idx})">Revisei ✔</button></span></div>`,
      )
      .join("") +
    `</div>`
  );
}
function stExamHtml(s) {
  const e = s.exam,
    left = e.date ? Math.round((new Date(e.date + "T12:00:00") - new Date(today() + "T12:00:00")) / 86400000) : null;
  return (
    `<div class="card"><h3>🎯 Meu concurso</h3>` +
    (left !== null
      ? `<p class="st-pace${left < 0 ? " late" : ""}">${left < 0 ? "Prova já passou." : left === 0 ? "A prova é hoje!" : `Faltam ${left} dia(s) para a prova.`}</p>`
      : "") +
    `<label>Concurso</label><input maxlength="80" value="${esc(e.name)}" placeholder="Ex.: TRT 2ª Região" data-on-change="stSetExam('name',this.value)">` +
    `<div class="formgrid"><div><label>Banca</label><input maxlength="40" value="${esc(e.banca)}" placeholder="Ex.: FCC" data-on-change="stSetExam('banca',this.value)"></div><div><label>Cargo</label><input maxlength="60" value="${esc(e.cargo)}" placeholder="Ex.: Analista" data-on-change="stSetExam('cargo',this.value)"></div></div>` +
    `<label>Data da prova</label><input type="date" value="${esc(e.date)}" data-on-change="stSetExam('date',this.value)"></div>`
  );
}
function stEditalHtml(course) {
  if (!course || course.kind !== "materia") return "";
  const list = course.edital || [],
    p = stEditalProgress(list);
  return (
    `<div class="card"><h3>📋 Edital · ${esc(course.name)}</h3>` +
    (p.total
      ? `<div class="day-progress"><i style="width:${p.pct}%"></i></div><small class="meta">${p.done}/${p.total} tópicos estudados (${p.pct}%)</small>` +
        `<div class="st-picks">${list.map((e) => `<label class="as-check"><input type="checkbox" ${e.done ? "checked" : ""} data-on-change="stToggleEdital('${e.id}',this.checked)"> ${e.done ? "<s>" + esc(e.text) + "</s>" : esc(e.text)}</label>`).join("")}</div>`
      : '<p class="meta">Cole abaixo os tópicos do edital desta matéria, um por linha.</p>') +
    `<details${p.total ? "" : " open"}><summary>${p.total ? "Editar a lista" : "Colar o edital"}</summary><textarea id="stEditalText" rows="8" maxlength="20000" placeholder="1. Compreensão de textos&#10;2. Ortografia oficial&#10;3. Crase…">${esc(list.map((e) => e.text).join("\n"))}</textarea><button type="button" class="small primary" data-on-click="stSaveEdital()">Salvar lista</button></details></div>`
  );
}
function stScriptsHtml(s) {
  return (
    `<div class="card"><h3>Roteiros e objeções</h3><p class="meta">Guarde scripts de venda e respostas a objeções. Pratique em voz alta e conte as repetições.</p>` +
    s.scripts
      .map(
        (x) =>
          `<details class="st-script"><summary><b>${esc(x.title)}</b><small class="meta"> · ${esc(x.kind)} · praticado ${x.practiced || 0}×</small></summary>` +
          `<textarea rows="5" maxlength="2000" data-on-change="stSaveScript('${x.id}',this.value)">${esc(x.text || "")}</textarea>` +
          `<div class="actions"><button type="button" class="small primary" data-on-click="stScriptPracticed('${x.id}')">Pratiquei +1</button><button type="button" class="small danger" data-on-click="stDeleteScript('${x.id}')">Excluir</button></div></details>`,
      )
      .join("") +
    `<form class="st-form" data-on-submit="stAddScript(event)"><div class="formgrid"><div><input name="title" required maxlength="80" placeholder="Título (ex.: «Está caro»)"></div><div><select name="kind">${ST_SCRIPT_KINDS.map((k) => `<option>${k}</option>`).join("")}</select></div></div><textarea name="text" rows="3" maxlength="2000" placeholder="Roteiro ou resposta"></textarea><button class="primary small" type="submit">+ Salvar roteiro</button></form></div>`
  );
}
function stRender() {
  stTodayRender();
  const box = document.getElementById("studyRoot");
  if (!box || typeof data === "undefined") return;
  const s = stState(),
    timer = stReadTimer(),
    week = stWeekStats(s.sessions, today()),
    course = s.courses.find((c) => c.id === s.selected) || null,
    opts = s.courses
      .map((c) => `<option value="${c.id}"${c.id === s.selected ? " selected" : ""}>${esc(c.name)}</option>`)
      .join("");
  let timerHtml;
  if (timer) {
    const c = s.courses.find((x) => x.id === timer.courseId);
    const myLessons = s.lessons.filter((l) => l.courseId === timer.courseId),
      cur = myLessons.find((l) => l.id === timer.lessonId);
    timerHtml =
      `<div class="card st-timer running"><span class="as-eyebrow">ESTUDANDO · ${esc(c ? c.name : "")}</span>` +
      `<strong class="as-clock" id="stClock">${asClock(timer.endAt - Date.now())}</strong>` +
      `<label>Aula desta sessão</label><select data-on-change="stTimerLesson(this.value)"><option value="">— escolha a aula —</option>${myLessons.map((l) => `<option value="${l.id}"${l.id === timer.lessonId ? " selected" : ""}>${esc(l.title)}</option>`).join("")}</select>` +
      `<form class="row" data-on-submit="stQuickLesson(event)"><input name="title" maxlength="120" placeholder="ou crie a aula agora (ex.: Aula 3 · Funil)"><button class="small" type="submit">+ Aula</button></form>` +
      (c && c.edital && c.edital.some((e) => !e.done)
        ? `<label>Tópicos do edital que estudei hoje</label><div class="st-picks">${c.edital
            .filter((e) => !e.done)
            .slice(0, 80)
            .map(
              (e) =>
                `<label class="as-check"><input type="checkbox" class="st-edital-pick" value="${e.id}"${(timer.picks || []).includes(e.id) ? " checked" : ""} data-on-change="stTimerNotes()"> ${esc(e.text)}</label>`,
            )
            .join("")}</div>`
        : "") +
      `<label>Outros tópicos estudados (separe por vírgula)</label><input id="stTopics" maxlength="300" placeholder="Ex.: crase, concordância verbal" value="${esc(timer.topics || "")}" data-on-change="stTimerNotes()">` +
      `<label>Resumo do que estudei</label><textarea id="stSummary" rows="5" maxlength="4000" placeholder="Em poucas linhas, com as suas palavras: regras, exceções, exemplos…" data-on-change="stTimerNotes()">${esc(timer.summary || "")}</textarea>` +
      `<label>Anotações da sessão</label><textarea id="stNotes" rows="9" maxlength="4000" placeholder="Anote aqui enquanto assiste, com as suas palavras…" data-on-change="stTimerNotes(this.value)">${esc(timer.notes || "")}</textarea>` +
      `<div class="st-uprow"><label class="st-upload">📷 Fotografar o mapa<input type="file" accept="image/*" capture="environment" data-on-change="stUploadSession(this)"></label>` +
      `<label class="st-upload">⬆ Subir imagem ou PDF<input type="file" accept="image/*,application/pdf" data-on-change="stUploadSession(this)"></label></div>` +
      (cur && cur.maps.length ? `<small class="meta">${cur.maps.length} mapa(s) nesta aula.</small>` : "") +
      `<div class="as-actions"><button class="primary" data-on-click="stFinish()">Concluir sessão</button><button data-on-click="stCancel()">Cancelar</button></div></div>`;
  } else if (!s.courses.length) {
    timerHtml = `<div class="card"><h3>Sessão de estudo</h3><p class="meta">Cadastre um curso abaixo para iniciar uma sessão com Modo Foco.</p></div>`;
  } else {
    timerHtml =
      `<form class="card st-timer" data-on-submit="stStart(event)"><h3>Sessão de estudo</h3><label>Curso</label>` +
      `<select name="course" data-on-change="stSelectCourse(this.value)">${opts}</select><label>Tempo</label><div class="st-chips">` +
      [25, 45, 60, 90]
        .map(
          (m) =>
            `<button type="button" class="small${m === stDuration ? " primary" : ""}" data-on-click="stDur(${m})">${m} min</button>`,
        )
        .join("") +
      `<input name="minutes" type="number" min="5" max="480" value="${stDuration}" aria-label="Minutos"></div>` +
      `<label class="as-check"><input type="checkbox" name="focus" checked> Ligar o Modo Foco do iPhone (atalho «${esc(s.shortcut)}»)</label>` +
      `<button class="primary" type="submit">Começar a estudar</button></form>`;
  }
  const view = stView && s.courses.find((c) => c.id === stView);
  if (stView && !view) stView = "";
  const courseCards = s.courses
    .map((c) => {
      const p = stCourseProgress(s.lessons, c.id, c.totalLessons),
        mins = stCourseMinutes(s.sessions, c.id),
        pace = stPace(p, c.deadline, today()),
        paceTxt = pace
          ? !p.total
            ? "Cadastre as aulas para calcular o ritmo."
            : pace.late
              ? `Prazo vencido com ${pace.remaining} aula(s) pendente(s).`
              : pace.remaining
                ? `Faltam ${pace.daysLeft} dia(s) · ritmo: ${pace.perDay} aula(s)/dia para fechar em ${c.deadline.slice(8, 10)}/${c.deadline.slice(5, 7)}.`
                : "Curso concluído. 🏁"
          : "";
      return (
        `<div class="st-course"><div class="st-course-top"><button type="button" class="st-pick" data-on-click="stOpenCourse('${c.id}')"><b>${esc(c.name)}</b>${c.kind === "materia" ? ' <small class="meta">· concurso</small>' : ""}</button>` +
        `<button type="button" class="small primary" data-on-click="stOpenCourse('${c.id}')">Abrir ›</button></div>` +
        `<div class="day-progress"><i style="width:${p.pct}%"></i></div><small class="meta">${p.done}/${p.total || "?"} aulas · ${stFmtMin(mins)} estudados${c.edital && c.edital.length ? ` · edital ${stEditalProgress(c.edital).pct}%` : ""}</small>` +
        (paceTxt ? `<div class="st-pace${pace && pace.late ? " late" : ""}">${esc(paceTxt)}</div>` : "") +
        `</div>`
      );
    })
    .join("");
  const settingsHtml =
    `<div class="card"><h3>Revisão espaçada</h3><label>Horário do aviso de revisão (push)</label><input type="time" value="${esc(s.reviewTime)}" data-on-change="stSetReviewTime(this.value)"><small class="meta">Ao concluir uma aula, o app agenda revisões para 1, 3 e 7 dias depois.</small></div>` +
    `<div class="card"><h3>Modo Foco do iPhone</h3><label>Nome do atalho</label><input value="${esc(s.shortcut)}" maxlength="60" data-on-change="stSetShortcut(this.value)"><small class="meta">Crie no app Atalhos uma ação «Definir Foco» com esse nome exato.</small></div>`;
  if (view) {
    const lessons = s.lessons.filter((l) => l.courseId === view.id),
      p = stCourseProgress(s.lessons, view.id, view.totalLessons),
      pace = stPace(p, view.deadline, today()),
      mods = [...new Set(lessons.map((l) => l.module || ""))],
      lessonsHtml = mods
        .map(
          (m) =>
            (mods.length > 1 || m ? `<h4 class="st-mod">${esc(m || "Sem módulo")}</h4>` : "") +
            lessons
              .filter((l) => (l.module || "") === m)
              .map(stLessonHtml)
              .join(""),
        )
        .join(""),
      startHtml = timer
        ? ""
        : `<form class="card st-timer" data-on-submit="stStart(event)"><h3>Estudar agora</h3><input type="hidden" name="course" value="${view.id}"><div class="st-chips">` +
          [25, 45, 60, 90]
            .map(
              (m) =>
                `<button type="button" class="small${m === stDuration ? " primary" : ""}" data-on-click="stDur(${m})">${m} min</button>`,
            )
            .join("") +
          `<input name="minutes" type="number" min="5" max="480" value="${stDuration}" aria-label="Minutos"></div>` +
          `<label class="as-check"><input type="checkbox" name="focus" checked> Ligar o Modo Foco do iPhone (atalho «${esc(s.shortcut)}»)</label>` +
          `<button class="primary" type="submit">Começar a estudar</button></form>`;
    box.innerHTML =
      `<button type="button" class="small" data-on-click="stCloseCourse()">← Meus cursos</button>` +
      `<div class="card"><h3>${esc(view.name)}${view.kind === "materia" ? ' <small class="meta">· concurso</small>' : ""}</h3>` +
      (view.link ? `<a href="${esc(view.link)}" target="_blank" rel="noopener">abrir o curso ↗</a>` : "") +
      `<div class="day-progress"><i style="width:${p.pct}%"></i></div><small class="meta">${p.done}/${p.total || "?"} aulas · ${stFmtMin(stCourseMinutes(s.sessions, view.id))} estudados</small>` +
      (pace && p.total
        ? `<div class="st-pace${pace.late ? " late" : ""}">${pace.late ? `Prazo vencido com ${pace.remaining} aula(s) pendente(s).` : pace.remaining ? `Faltam ${pace.daysLeft} dia(s) · ritmo: ${pace.perDay} aula(s)/dia.` : "Curso concluído. 🏁"}</div>`
        : "") +
      `<div class="formgrid"><div><label>Prazo</label><input type="date" value="${esc(view.deadline || "")}" data-on-change="stSetDeadline('${view.id}',this.value)"></div><div><label>Impacta</label><select data-on-change="stSetImpact('${view.id}',this.value)">${["", "Aura Parfum", "Saúde", "Estudo/Carreira"].map((o) => `<option value="${o}"${o === (view.impact || "") ? " selected" : ""}>${o || "—"}</option>`).join("")}</select></div></div></div>` +
      (timer && timer.courseId === view.id
        ? timerHtml
        : timer
          ? '<div class="card"><p class="meta">Há uma sessão em andamento em outro curso.</p></div>'
          : startHtml) +
      (view.kind === "materia" ? stExamHtml(s) + stEditalHtml(view) : "") +
      `<div class="card"><h3>Módulos e aulas</h3>` +
      `<label>Insights gerais do curso</label><textarea rows="3" maxlength="4000" placeholder="Ideias que valem para o curso inteiro…" data-on-change="stSaveCourseNotes(this.value)">${esc(view.notes || "")}</textarea>` +
      `${lessonsHtml || '<p class="meta">Nenhum módulo cadastrado ainda.</p>'}` +
      `<form class="st-form" data-on-submit="stAddLesson(event)"><label>Novo módulo / aula</label><div class="formgrid"><div><input name="module" maxlength="80" list="stModList" placeholder="Módulo (ex.: Módulo 2)"></div><div><input name="teacher" maxlength="80" placeholder="Professor"></div></div>` +
      `<datalist id="stModList">${mods
        .filter(Boolean)
        .map((m) => `<option value="${esc(m)}">`)
        .join("")}</datalist>` +
      `<div class="row"><input name="subject" required maxlength="120" placeholder="Assunto tratado (ex.: Funil de vendas)"><button class="primary small" type="submit">+ Aula</button></div></form></div>` +
      `<div class="card"><h3>📤 Exportar para uma IA</h3><p class="meta">Gera um JSON com tudo o que você estudou neste curso (módulos, professor, assunto, anotações, resumos) e os mapas mentais em imagem, para a IA montar o mapa mental e o questionário. Anote tudo nos campos de cada aula («Insights», «Ideia principal», «Recordar sem olhar»).</p>` +
      `<label>O que a IA deve gerar</label><select data-on-change="stSetGoal(this.value)">${[
        ["both", "Mapa mental + questionário"],
        ["map", "Só o mapa mental"],
        ["quiz", "Só o questionário"],
      ]
        .map(([v, t]) => `<option value="${v}"${v === stGoal ? " selected" : ""}>${t}</option>`)
        .join("")}</select>` +
      `<label>Questões</label><select data-on-change="stSetExamQ(this.value)">${[10, 20, 30, 40].map((n) => `<option value="${n}"${n === s.examQ ? " selected" : ""}>${n}</option>`).join("")}</select>` +
      `<label class="as-check"><input type="checkbox" id="stIncMaps" checked> Incluir os mapas mentais (imagens)</label>` +
      `<div class="actions"><button type="button" class="small primary" data-on-click="stExportCourse()">⬇ Exportar JSON</button><button type="button" class="small" data-on-click="stCopyCourse()">📋 Copiar para o chat</button><button type="button" class="small" data-on-click="stExportPdf()">📄 PDF das minhas anotações</button></div><p class="meta">O PDF reúne tudo o que você anotou, em ordem de módulo e aula, para reler e relembrar o conteúdo. Para a IA, envie o JSON (ele já leva as mesmas anotações em texto); se quiser, anexe o PDF também.</p></div>` +
      `<div class="card"><div class="actions"><button type="button" class="small danger" data-on-click="stDeleteCourse('${view.id}')">Excluir curso</button></div></div>`;
    return;
  }
  box.innerHTML =
    `<div class="st-week"><b>${stFmtMin(week.minutes)}</b> estudados nesta semana · ${week.sessions} sessão(ões)${week.sessions ? ` <button type="button" class="small" data-on-click="soStoryOpen('study')">📸 Story</button>` : ""}</div>` +
    stReviewHtml(s) +
    (timer ? timerHtml : "") +
    `<div class="card"><h3>Meus cursos</h3>${courseCards || '<p class="meta">Nenhum curso ainda. Cadastre o primeiro abaixo.</p>'}` +
    `<form class="st-form" data-on-submit="stAddCourse(event)"><label>Novo curso</label><input name="name" required maxlength="80" placeholder="Nome do curso">` +
    `<label>É para concurso?</label><select name="kind" data-on-change="stKindToggle(this.value)"><option value="curso">Não</option><option value="materia">Sim, é uma matéria de concurso</option></select>` +
    `<div id="stExamFields" class="hidden"><label>Concurso</label><input name="examName" maxlength="80" value="${esc(s.exam.name)}" placeholder="Ex.: TRT 2ª Região">` +
    `<div class="formgrid"><div><label>Banca</label><input name="examBanca" maxlength="40" value="${esc(s.exam.banca)}" placeholder="Ex.: FCC"></div><div><label>Data da prova</label><input name="examDate" type="date" value="${esc(s.exam.date)}"></div></div></div>` +
    `<div class="formgrid"><div><input name="link" maxlength="300" placeholder="Link (opcional, https://…)"></div><div><input name="total" type="number" min="1" max="999" placeholder="Total de aulas (opcional)"></div></div>` +
    `<div class="formgrid"><div><label>Prazo para terminar</label><input name="deadline" type="date"></div><div><label>Impacta</label><select name="impact"><option value="">—</option><option>Aura Parfum</option><option>Saúde</option><option>Estudo/Carreira</option></select></div></div>` +
    `<button class="primary small" type="submit">+ Criar curso</button></form></div>` +
    (timer ? "" : s.courses.length ? timerHtml : "") +
    stWeekSummaryHtml(s) +
    stScriptsHtml(s) +
    settingsHtml;
}
window.stOpenCourse = (id) => {
  const s = stState();
  if (!s.courses.some((c) => c.id === id)) return;
  stView = id;
  s.selected = id;
  stRender();
  window.scrollTo(0, 0);
};
window.stCloseCourse = () => {
  stView = "";
  stRender();
  window.scrollTo(0, 0);
};
window.stKindToggle = (v) => {
  const el = document.getElementById("stExamFields");
  if (el) el.classList.toggle("hidden", v !== "materia");
};
window.stSaveMeta = (id, f, v) => {
  const l = stState().lessons.find((x) => x.id === id);
  if (!l || !["module", "teacher", "subject"].includes(f)) return;
  l[f] = String(v || "")
    .trim()
    .slice(0, 80);
  save();
  stRender();
};
async function stBlobToDataUrl(blob) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });
}
// ---------- PDF das anotações (gerado no aparelho, sem biblioteca) ----------
// Linhas do PDF a partir do relatório do curso: [{ t: texto, k: "title" | "h1" | "h2" | "label" | "body" | "gap" }].
function stNotesLines(rep) {
  const out = [],
    add = (k, t) => out.push({ k, t: String(t || "") }),
    field = (label, v) => {
      const t = String(v || "").trim();
      if (!t) return;
      add("label", label);
      t.split(/\r?\n/).forEach((p) => add("body", p));
    };
  if (!rep || !rep.curso) return out;
  add("title", rep.curso.nome || "Curso");
  add(
    "body",
    `${rep.curso.aulas_concluidas || 0} de ${rep.curso.total_aulas || 0} aulas concluídas · ${rep.curso.minutos_estudados || 0} min estudados`,
  );
  if (String(rep.anotacoes_gerais_do_curso || "").trim()) {
    add("h1", "Anotações gerais");
    String(rep.anotacoes_gerais_do_curso)
      .split(/\r?\n/)
      .forEach((p) => add("body", p));
  }
  for (const m of rep.modulos || []) {
    add("h1", m.modulo || "Aulas");
    for (const a of m.aulas || []) {
      add("h2", a.titulo + (a.concluida ? "  (concluída)" : ""));
      if (a.professor || a.assunto) add("body", [a.professor, a.assunto].filter(Boolean).join(" · "));
      field("Ideia principal", a.ideia_principal);
      field("Insights", a.insights);
      field("O que lembro sem olhar", a.recordacao_sem_olhar);
      field("Ação para aplicar", a.acao_para_aplicar);
      field("Resultado", a.resultado);
    }
  }
  const ses = (rep.sessoes || []).filter((x) => x.anotacoes || x.resumo || (x.topicos && x.topicos.length));
  if (ses.length) {
    add("h1", "Sessões de estudo");
    for (const x of ses) {
      add("h2", `${x.data || ""} · ${x.aula || "sessão"} · ${x.minutos || 0} min`);
      if (x.topicos && x.topicos.length) field("Tópicos", x.topicos.join(", "));
      field("Resumo", x.resumo);
      field("Anotações", x.anotacoes);
    }
  }
  return out;
}
// Texto Unicode → bytes WinAnsi (um caractere por byte); o que não existe vira «?» e emojis somem.
function stPdfText(s) {
  const map = { "–": 150, "—": 151, "‘": 145, "’": 146, "“": 147, "”": 148, "•": 149, "…": 133, "€": 128 };
  let o = "";
  for (const ch of String(s || "").normalize("NFC")) {
    const c = ch.codePointAt(0);
    if (c === 9) o += "    ";
    else if (c < 32) o += " ";
    else if (map[ch]) o += String.fromCharCode(map[ch]);
    else if (c < 127 || (c >= 160 && c < 256)) o += ch;
    else if (c > 0xffff || (c >= 0x2190 && c <= 0x2bff) || (c >= 0xfe00 && c <= 0xfe0f) || c === 0x200d) continue;
    else o += "?";
  }
  return o;
}
// Monta o PDF (A4, Helvetica) e devolve uma string «binária» (cada caractere = 1 byte).
function stPdfBuild(lines, measure) {
  const W = 595,
    H = 842,
    M = 50,
    maxW = W - 2 * M,
    st = {
      title: { f: "F2", s: 20, lead: 26, before: 0, after: 6 },
      h1: { f: "F2", s: 14, lead: 20, before: 16, after: 4 },
      h2: { f: "F2", s: 11.5, lead: 16, before: 10, after: 2 },
      label: { f: "F2", s: 9.5, lead: 13, before: 5, after: 0 },
      body: { f: "F1", s: 10.5, lead: 14, before: 0, after: 0 },
    },
    width = (t, s, bold) => (typeof measure === "function" ? measure(t, s, bold) : t.length * s * (bold ? 0.56 : 0.5)),
    pages = [];
  let cur = [],
    y = H - M;
  const newPage = () => {
    if (cur.length) pages.push(cur);
    cur = [];
    y = H - M;
  };
  for (const ln of lines) {
    const k = st[ln.k];
    if (!k) continue;
    const txt = stPdfText(ln.t),
      bold = k.f === "F2",
      words = txt.split(/ +/),
      rows = [];
    let row = "";
    for (const w of words) {
      const t = row ? row + " " + w : w;
      if (width(t, k.s, bold) <= maxW || !row) row = t;
      else {
        rows.push(row);
        row = w;
      }
    }
    rows.push(row);
    if (y - k.before - k.lead < M + (ln.k === "h1" || ln.k === "h2" || ln.k === "label" ? 2 * k.lead : 0)) newPage();
    else y -= k.before;
    for (const r of rows) {
      if (y - k.lead < M) newPage();
      y -= k.lead;
      if (r) cur.push(`BT /${k.f} ${k.s} Tf ${M} ${y.toFixed(1)} Td (${r.replace(/([\\()])/g, "\\$1")}) Tj ET`);
    }
    y -= k.after;
  }
  if (cur.length || !pages.length) pages.push(cur);
  const objs = [];
  objs[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  const kids = pages.map((_, i) => `${5 + i * 2} 0 R`).join(" ");
  objs[2] = `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`;
  objs[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
  objs[4] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>";
  pages.forEach((p, i) => {
    const body = p.join("\n");
    objs[5 + i * 2] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`;
    objs[6 + i * 2] = `<< /Length ${body.length} >>\nstream\n${body}\nendstream`;
  });
  let pdf = "%PDF-1.4\n";
  const offs = [];
  for (let i = 1; i < objs.length; i++) {
    offs[i] = pdf.length;
    pdf += `${i} 0 obj\n${objs[i]}\nendobj\n`;
  }
  const xref = pdf.length;
  pdf += `xref\n0 ${objs.length}\n0000000000 65535 f \n`;
  for (let i = 1; i < objs.length; i++) pdf += String(offs[i]).padStart(10, "0") + " 00000 n \n";
  pdf += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return pdf;
}
// Monta o JSON do curso; baixa as imagens dos mapas (até ~12 MB no total) e as incorpora em base64.
async function stCourseJson(withMaps) {
  const s = stState(),
    id = stView || s.selected,
    rep = stCourseReport(s, id, s.examQ, stGoal);
  if (!rep) return null;
  if (withMaps && sb) {
    let budget = 12 * 1024 * 1024;
    const lessons = s.lessons.filter((l) => l.courseId === id);
    for (const l of lessons) {
      for (const m of l.maps || []) {
        if (m.kind === "pdf") continue;
        const { data: blob, error } = await sb.storage.from(ST_BUCKET).download(m.path);
        if (error || !blob || blob.size > budget) continue;
        budget -= blob.size;
        const url = await stBlobToDataUrl(blob);
        const tgt = rep.modulos
          .flatMap((g) => g.aulas)
          .find((a) => a.titulo === l.title && a.mapas_mentais.some((x) => x.nome === (m.name || "")));
        const slot = tgt && tgt.mapas_mentais.find((x) => x.nome === (m.name || "") && !x.imagem_base64);
        if (slot) {
          delete slot.observacao;
          slot.imagem_base64 = url;
        }
      }
    }
  }
  return JSON.stringify(rep, null, 2);
}
window.stExportCourse = async () => {
  const inc = document.getElementById("stIncMaps");
  toast("Montando o arquivo…");
  const text = await stCourseJson(!inc || inc.checked);
  if (!text) return;
  const c = stState().courses.find((x) => x.id === stView),
    slug = String((c && c.name) || "curso")
      .normalize("NFD")
      .replace(/[^\w]+/g, "-")
      .toLowerCase()
      .slice(0, 24),
    name = `curso-${slug}-${today()}.json`,
    file = new File([text], name, { type: "application/json" });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: "Estudo do curso" });
      return;
    }
  } catch (e) {
    if (e && e.name === "AbortError") return;
  }
  const url = URL.createObjectURL(file),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  toast("JSON baixado.", "ok");
};
window.stExportPdf = async () => {
  const s = stState(),
    id = stView || s.selected,
    rep = stCourseReport(s, id, s.examQ, stGoal);
  if (!rep) return;
  const ctx = document.createElement("canvas").getContext("2d"),
    measure = (t, size, bold) => {
      ctx.font = `${bold ? "bold " : ""}${size}px Helvetica, Arial, sans-serif`;
      return ctx.measureText(t).width;
    },
    pdf = stPdfBuild(stNotesLines(rep), measure),
    bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i++) bytes[i] = pdf.charCodeAt(i) & 255;
  const slug = String(rep.curso.nome || "curso")
      .normalize("NFD")
      .replace(/[^\w]+/g, "-")
      .toLowerCase()
      .slice(0, 24),
    file = new File([bytes], `anotacoes-${slug}-${today()}.pdf`, { type: "application/pdf" });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: "Anotações do curso" });
      return;
    }
  } catch (e) {
    if (e && e.name === "AbortError") return;
  }
  const url = URL.createObjectURL(file),
    a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  toast("PDF baixado.", "ok");
};
window.stCopyCourse = async () => {
  const inc = document.getElementById("stIncMaps"),
    text = await stCourseJson(!!(inc && inc.checked));
  if (!text) return;
  try {
    await navigator.clipboard.writeText(
      "Segue o JSON do que estudei neste curso. Siga a instrução dentro dele.\n\n" + text,
    );
    toast("Copiado. Cole na IA.", "ok");
  } catch {
    toast("Não consegui copiar (pode ser grande). Use Exportar JSON.");
  }
};

window.stDur = (m) => {
  stDuration = m;
  stRender();
};
window.stSelectCourse = (id) => {
  const s = stState();
  if (!s.courses.some((c) => c.id === id)) return;
  s.selected = id;
  save();
  stRender();
};
window.stSetShortcut = (v) => {
  stState().shortcut =
    String(v || "")
      .trim()
      .slice(0, 60) || "Foco Estudo";
  save();
};
window.stAddCourse = (ev) => {
  ev.preventDefault();
  const f = new FormData(ev.target),
    name = String(f.get("name") || "")
      .trim()
      .slice(0, 80);
  if (!name) return;
  const s = stState(),
    c = {
      id: uid(),
      name,
      link: stUrl(f.get("link")),
      totalLessons: Math.max(0, Math.min(999, Number(f.get("total")) || 0)),
      notes: "",
      kind: f.get("kind") === "materia" ? "materia" : "curso",
      edital: [],
      deadline: /^\d{4}-\d{2}-\d{2}$/.test(String(f.get("deadline") || "")) ? String(f.get("deadline")) : "",
      impact: String(f.get("impact") || "").slice(0, 30),
      createdAt: today(),
    };
  s.courses.push(c);
  s.selected = c.id;
  if (c.kind === "materia") {
    const en = String(f.get("examName") || "")
      .trim()
      .slice(0, 80);
    if (en) {
      s.exam.name = en;
      s.exam.banca = String(f.get("examBanca") || "")
        .trim()
        .slice(0, 40);
      const d = String(f.get("examDate") || "");
      s.exam.date = /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : "";
    }
  }
  stView = c.id;
  save();
  stRender();
  window.scrollTo(0, 0);
};
window.stSetDeadline = (id, v) => {
  const c = stState().courses.find((x) => x.id === id);
  if (!c) return;
  c.deadline = /^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? v : "";
  save();
  stRender();
};
window.stSetImpact = (id, v) => {
  const c = stState().courses.find((x) => x.id === id);
  if (!c) return;
  c.impact = String(v || "").slice(0, 30);
  save();
  stRender();
};
window.stDeleteCourse = async (id) => {
  const s = stState(),
    c = s.courses.find((x) => x.id === id);
  if (
    !c ||
    !(await askConfirm(`Excluir «${c.name}», com aulas, insights e mapas?`, {
      ok: "Excluir",
      cancel: "Voltar",
      danger: true,
    }))
  )
    return;
  const paths = s.lessons
    .filter((l) => l.courseId === id)
    .flatMap((l) => l.maps.concat(l.audios || []).map((m) => m.path));
  stRemoveFiles(paths);
  s.courses = s.courses.filter((x) => x.id !== id);
  s.lessons = s.lessons.filter((l) => l.courseId !== id);
  s.sessions = s.sessions.filter((x) => x.courseId !== id);
  if (stView === id) stView = "";
  save();
  stRender();
};
window.stAddLesson = (ev) => {
  ev.preventDefault();
  const s = stState(),
    f = new FormData(ev.target),
    t = (k, n) =>
      String(f.get(k) || "")
        .trim()
        .slice(0, n),
    subject = t("subject", 80),
    module = t("module", 80),
    id = stView || s.selected;
  if (!subject || !id) return;
  s.lessons.push({
    id: uid(),
    courseId: id,
    title: module ? `${module} · ${subject}` : subject,
    module,
    teacher: t("teacher", 80),
    subject,
    done: false,
    insights: "",
    maps: [],
    createdAt: today(),
  });
  save();
  stRender();
};
// Aulas e livros (Biblioteca) compartilham insights e mapas mentais: ambos têm id, insights e maps.
const stLesson = (id) => {
  const o =
    stState().lessons.find((l) => l.id === id) ||
    (data.books || []).find((b) => b.id === id) ||
    ((data.dreams && data.dreams.list) || []).find((x) => x.id === id);
  if (o && !Array.isArray(o.maps)) o.maps = [];
  return o;
};
function stAuraTask(l) {
  if (!l.action || l.auraTaskAt) return false;
  const a = asState();
  a.aura.tasks.push({
    id: "t" + uid().slice(0, 6),
    text: ("Aplicar: " + l.action).slice(0, 100),
    done: false,
    due: stAddDays(today(), 1),
  });
  l.auraTaskAt = today();
  return true;
}
window.stToggleLesson = (id, v) => {
  const l = stLesson(id);
  if (!l) return;
  if (v && !stCanComplete(l)) {
    stOpen.add(id);
    stRender();
    return toast("Antes de concluir: escreva o que lembra sem olhar (passo 3) e a ação para aplicar (passo 5).");
  }
  l.done = !!v;
  if (v) {
    l.doneAt = today();
    l.rev = stReviewPlan(l.doneAt);
    const course = stState().courses.find((c) => c.id === l.courseId);
    if (course && course.impact === "Aura Parfum" && stAuraTask(l))
      toast("Ação enviada às tarefas da Aura Parfum.", "ok");
    else toast("Aula concluída. Revisões agendadas para 1, 3 e 7 dias.", "ok");
  } else l.rev = [];
  save();
  stRender();
};
window.stSaveField = (id, f, v) => {
  const l = stLesson(id);
  if (!l || !["expect", "key", "recall", "action", "result"].includes(f)) return;
  l[f] = String(v || "").slice(0, 2000);
  save();
  if (f === "action") stRender();
};
window.stSendAura = (id) => {
  const l = stLesson(id);
  if (l && stAuraTask(l)) {
    save();
    stRender();
    toast("Ação enviada às tarefas da Aura Parfum.", "ok");
  }
};
window.stReviewDone = (id, idx) => {
  const l = stLesson(id);
  if (!l || !l.rev || !l.rev[idx]) return;
  l.rev[idx].done = true;
  save();
  stRender();
  toast("Revisão feita. 🔁", "ok");
};
window.stOpenLesson = (id) => {
  const l = stLesson(id);
  if (!l) return;
  stOpen.add(id);
  stState().selected = l.courseId;
  stRender();
  const el = document.querySelector(`[data-lesson="${id}"]`);
  if (el) el.scrollIntoView({ block: "start" });
};
window.stSetReviewTime = (v) => {
  if (/^\d{2}:\d{2}$/.test(String(v || ""))) {
    stState().reviewTime = v;
    save();
  }
};

window.stSetExam = (f, v) => {
  const e = stState().exam;
  if (!["name", "banca", "cargo", "date"].includes(f)) return;
  e[f] =
    f === "date"
      ? /^\d{4}-\d{2}-\d{2}$/.test(String(v || ""))
        ? v
        : ""
      : String(v || "")
          .trim()
          .slice(0, f === "name" ? 80 : 60);
  save();
  stRender();
};
window.stSaveEdital = () => {
  const s = stState(),
    c = s.courses.find((x) => x.id === s.selected),
    el = document.getElementById("stEditalText");
  if (!c || !el) return;
  c.edital = stParseEdital(el.value, c.edital);
  save();
  stRender();
  toast(`Edital salvo: ${c.edital.length} tópico(s).`, "ok");
};
window.stToggleEdital = (id, v) => {
  const s = stState(),
    c = s.courses.find((x) => x.id === s.selected),
    e = c && (c.edital || []).find((x) => x.id === id);
  if (!e) return;
  e.done = !!v;
  e.at = v ? today() : "";
  save();
  stRender();
};
window.stSetGoal = (v) => {
  if (["both", "map", "quiz"].includes(v)) stGoal = v;
};
window.stSetExamQ = (v) => {
  const n = Number(v);
  stState().examQ = [10, 20, 30, 40].includes(n) ? n : 10;
  save();
};

/* Banco de roteiros e objeções */
window.stAddScript = (ev) => {
  ev.preventDefault();
  const f = new FormData(ev.target),
    title = String(f.get("title") || "")
      .trim()
      .slice(0, 80);
  if (!title) return;
  const kind = ST_SCRIPT_KINDS.includes(f.get("kind")) ? f.get("kind") : "Outro";
  stState().scripts.push({
    id: uid(),
    title,
    kind,
    text: String(f.get("text") || "").slice(0, 2000),
    practiced: 0,
    at: today(),
  });
  save();
  stRender();
};
const stScript = (id) => stState().scripts.find((x) => x.id === id);
window.stSaveScript = (id, v) => {
  const x = stScript(id);
  if (x) x.text = String(v || "").slice(0, 2000);
  save();
};
window.stScriptPracticed = (id) => {
  const x = stScript(id);
  if (!x) return;
  x.practiced = (x.practiced || 0) + 1;
  save();
  stRender();
  toast(`Praticado ${x.practiced}×. Repetição constrói a fala.`, "ok");
};
window.stDeleteScript = async (id) => {
  const x = stScript(id);
  if (!x || !(await askConfirm(`Excluir «${x.title}»?`, { ok: "Excluir", cancel: "Voltar", danger: true }))) return;
  stState().scripts = stState().scripts.filter((y) => y.id !== id);
  save();
  stRender();
};

/* Treino falado: gravação de áudio guardada na aula (mesmo bucket dos mapas) */
window.stRecToggle = async (lessonId) => {
  if (stRec) {
    stRec.recorder.stop();
    return;
  }
  if (!navigator.mediaDevices || !window.MediaRecorder) return toast("Este navegador não grava áudio.");
  if (!sb || !currentUser) return toast("Entre na sua conta para gravar.");
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    return toast("Permita o uso do microfone para gravar.");
  }
  const rec = new MediaRecorder(stream),
    chunks = [];
  rec.ondataavailable = (e) => e.data && e.data.size && chunks.push(e.data);
  rec.onstop = async () => {
    stream.getTracks().forEach((t) => t.stop());
    const info = stRec;
    clearTimeout(info.timer);
    stRec = null;
    const secs = Math.round((Date.now() - info.startedAt) / 1000),
      mime = rec.mimeType || "audio/mp4",
      blob = new Blob(chunks, { type: mime });
    stRender();
    await stUploadAudio(lessonId, blob, mime, secs);
  };
  rec.start();
  stRec = {
    lessonId,
    recorder: rec,
    startedAt: Date.now(),
    timer: setTimeout(() => rec.state === "recording" && rec.stop(), 180000),
  };
  stOpen.add(lessonId);
  stRender();
};
async function stUploadAudio(lessonId, blob, mime, secs) {
  const l = stLesson(lessonId);
  if (!l || !blob.size) return;
  if (blob.size > ST_MAX_BYTES) return toast("O áudio passou de 10 MB. Grave um trecho menor.");
  const ext = stAudioExt(mime),
    path = stMapPath(currentUser.id, lessonId, "audio", Date.now(), ext);
  toast("Salvando áudio…");
  const { error } = await sb.storage
    .from(ST_BUCKET)
    .upload(path, blob, { contentType: mime.split(";")[0] || "audio/mp4" });
  if (error) {
    console.error(error);
    return toast("Não foi possível salvar o áudio agora (" + (error.message || "erro") + ").");
  }
  l.audios = l.audios || [];
  l.audios.push({ path, kind: "audio", name: "Explicação " + (l.audios.length + 1), at: Date.now(), secs, ext });
  save();
  stRender();
  toast("Áudio salvo. Agora faça o role-play de venda em voz alta.", "ok");
}
window.stPlayAudio = async (lessonId, i) => {
  const m = ((stLesson(lessonId) || {}).audios || [])[i];
  if (!m || !sb) return;
  const { data: blob, error } = await sb.storage.from(ST_BUCKET).download(m.path);
  if (error || !blob) return toast("Não foi possível abrir o áudio agora.");
  const url = URL.createObjectURL(blob),
    v = document.getElementById("stViewer");
  v.innerHTML = `<button type="button" class="small st-viewer-close" data-on-click="stCloseViewer()">✕ Fechar</button><audio controls autoplay src="${url}"></audio>`;
  v.dataset.url = url;
  v.classList.remove("hidden");
};
window.stDeleteAudio = async (lessonId, i) => {
  const l = stLesson(lessonId),
    m = l && (l.audios || [])[i];
  if (!m || !(await askConfirm("Excluir este áudio?", { ok: "Excluir", cancel: "Voltar", danger: true }))) return;
  stRemoveFiles([m.path]);
  l.audios.splice(i, 1);
  save();
  stRender();
};

// Cartão na tela Hoje: revisões de aulas pendentes.
function stTodayRender() {
  const box = document.getElementById("todayStudy");
  if (!box || typeof data === "undefined") return;
  const due = stReviewsDue(stState().lessons, today()),
    sunday =
      new Date().getDay() === 0 && new Date().getHours() >= 18 && stWeekReport(stState(), today()).resumo.sessoes > 0;
  box.innerHTML = sunday
    ? `<div class="ex-card"><span class="as-eyebrow">ESTUDO · SEMANA</span><strong>Resumo da semana pronto</strong><small class="meta">Exporte o JSON e peça o questionário.</small><button type="button" class="small primary" data-on-click="showPage('study')">Abrir resumo</button></div>`
    : due.length
      ? `<div class="ex-card"><span class="as-eyebrow">ESTUDO · REVISÃO</span><strong>${due.length} aula(s) para revisar hoje</strong><small class="meta">5 min cada, sem olhar. Comece por «${esc(due[0].title)}».</small><button type="button" class="small primary" data-on-click="showPage('study')">Revisar agora</button></div>`
      : "";
}
window.stSaveInsights = (id, v) => {
  const l = stLesson(id);
  if (!l) return;
  l.insights = String(v || "").slice(0, 4000);
  save();
};
window.stSaveCourseNotes = (v) => {
  const s = stState(),
    c = s.courses.find((x) => x.id === s.selected);
  if (!c) return;
  c.notes = String(v || "").slice(0, 4000);
  save();
};
window.stDeleteLesson = async (id) => {
  const l = stLesson(id);
  if (
    !l ||
    !(await askConfirm(`Excluir a aula «${l.title}» e seus mapas?`, { ok: "Excluir", cancel: "Voltar", danger: true }))
  )
    return;
  stRemoveFiles(l.maps.concat(l.audios || []).map((m) => m.path));
  const s = stState();
  s.lessons = s.lessons.filter((x) => x.id !== id);
  save();
  stRender();
};

/* Sessão com Modo Foco */
window.stStart = (ev) => {
  ev.preventDefault();
  const s = stState(),
    f = new FormData(ev.target),
    courseId = String(f.get("course") || s.selected),
    minutes = Math.max(5, Math.min(480, Math.round(Number(f.get("minutes")) || stDuration)));
  if (!s.courses.some((c) => c.id === courseId)) return;
  s.selected = courseId;
  const now = Date.now();
  stWriteTimer({ courseId, startedAt: now, endAt: now + minutes * 60000, minutes, date: today() });
  save();
  stRender();
  if (f.get("focus") && typeof asShortcutUrl === "function") {
    const url = asShortcutUrl(s.shortcut, location.href.split("#")[0]);
    if (url) setTimeout(() => (location.href = url), 150);
  }
};
window.stCancel = () => {
  stWriteTimer(null);
  stRender();
};
window.stFinish = () => {
  const t = stReadTimer();
  if (!t) return;
  const s = stState(),
    minutes = Math.max(1, Math.min(t.minutes, Math.round((Date.now() - t.startedAt) / 60000)));
  stSyncNotes();
  const notes = String((stReadTimer() || t).notes || "")
      .trim()
      .slice(0, 4000),
    fin0 = stReadTimer() || t;
  let lesson = stState().lessons.find((l) => l.id === t.lessonId);
  const fin = fin0,
    course = s.courses.find((c) => c.id === t.courseId),
    picked = (course && course.edital ? course.edital : []).filter((e) => (fin.picks || []).includes(e.id)),
    topics = [...new Set([...picked.map((e) => e.text), ...stSplitTopics(fin.topics)])].slice(0, 30),
    summary = String(fin.summary || "")
      .trim()
      .slice(0, 4000);
  picked.forEach((e) => {
    e.done = true;
    e.at = today();
  });
  // Sem aula escolhida mas com conteúdo: guarda tudo na aula do dia ("Português · 21/12").
  if (!lesson && (notes || summary || topics.length)) lesson = stDailyLesson(t.courseId);
  const sessionId = uid();
  s.sessions.push({
    id: sessionId,
    courseId: t.courseId,
    lessonId: lesson ? lesson.id : "",
    date: t.date || today(),
    minutes,
    notes,
    topics,
    summary,
    at: Date.now(),
  });
  // Resumo e anotações da sessão entram também nos insights da aula, com a data.
  const block = [topics.length ? "Tópicos: " + topics.join(", ") : "", summary ? "Resumo: " + summary : "", notes]
    .filter(Boolean)
    .join("\n");
  if (lesson && block)
    lesson.insights = (
      (lesson.insights ? lesson.insights + "\n\n" : "") + `[${today().slice(8, 10)}/${today().slice(5, 7)}] ${block}`
    ).slice(0, 4000);
  stWriteTimer(null);
  // Se há um bloco de Estudo do assistente hoje e ele ainda não foi concluído, conta como feito.
  try {
    const a = asState(),
      key = today(),
      b = a.blocks.find((x) => x.kind === "estudo" && !(a.log[key] && a.log[key][x.id] && a.log[key][x.id].doneAt));
    if (b) {
      a.log[key] = a.log[key] || {};
      a.log[key][b.id] = { ...(a.log[key][b.id] || {}), doneAt: Date.now() };
    }
  } catch {}
  save();
  toast(`Sessão registrada: ${stFmtMin(minutes)} de estudo.`, "ok");
  stRender();
  if (typeof asRender === "function") asRender();
  if (minutes >= 15 && typeof soStudyAsk === "function") soStudyAsk(sessionId);
};

/* Modo de estudo: anotações, aula e mapa mental dentro da sessão */
function stSyncNotes() {
  const el = document.getElementById("stNotes"),
    t = stReadTimer();
  if (!el || !t) return;
  const val = (id) => {
      const x = document.getElementById(id);
      return x ? x.value : null;
    },
    picks = [...document.querySelectorAll(".st-edital-pick")];
  stWriteTimer({
    ...t,
    notes: el.value.slice(0, 4000),
    topics: val("stTopics") ?? t.topics ?? "",
    summary: (val("stSummary") ?? t.summary ?? "").slice(0, 4000),
    picks: picks.length ? picks.filter((x) => x.checked).map((x) => x.value) : t.picks || [],
  });
}
window.stTimerNotes = () => stSyncNotes();
window.stTimerLesson = (id) => {
  stSyncNotes();
  const t = stReadTimer();
  if (t) stWriteTimer({ ...t, lessonId: id });
  stRender();
};
window.stQuickLesson = (ev) => {
  ev.preventDefault();
  const title = String(new FormData(ev.target).get("title") || "")
      .trim()
      .slice(0, 120),
    t = stReadTimer();
  if (!title || !t) return;
  stSyncNotes();
  const l = { id: uid(), courseId: t.courseId, title, done: false, insights: "", maps: [], createdAt: today() };
  stState().lessons.push(l);
  stWriteTimer({ ...stReadTimer(), lessonId: l.id });
  save();
  stRender();
};
function stDailyLesson(courseId) {
  const s = stState(),
    c = s.courses.find((x) => x.id === courseId),
    title = `${c ? c.name : "Estudo"} · ${today().slice(8, 10)}/${today().slice(5, 7)}`;
  let l = s.lessons.find((x) => x.courseId === courseId && x.title === title);
  if (!l) {
    l = { id: uid(), courseId, title, done: false, insights: "", maps: [], createdAt: today() };
    s.lessons.push(l);
  }
  return l;
}
window.stUploadSession = (input) => {
  stSyncNotes();
  let t = stReadTimer();
  if (!t) return;
  if (!t.lessonId) {
    // Sem aula escolhida: cria (ou reaproveita) a aula do dia, ex.: "Português · 21/12".
    const l = stDailyLesson(t.courseId);
    stWriteTimer({ ...t, lessonId: l.id });
    save();
    t = stReadTimer();
  }
  return stUpload(input, t.lessonId);
};

/* Resumo da semana + JSON para o questionário */
function stWeekSummaryHtml(s) {
  const r = stWeekReport(s, today()),
    sun = new Date().getDay() === 0 && new Date().getHours() >= 18,
    byCourse = s.courses
      .map((c) => ({ c, m: r.sessoes.filter((x) => x.curso === c.name).reduce((a, x) => a + x.minutos, 0) }))
      .filter((x) => x.m);
  return (
    `<div class="card${sun ? " st-review" : ""}"><h3>📅 Resumo da semana</h3>` +
    `<div class="ex-score"><div><strong>${stFmtMin(r.resumo.minutos_estudados)}</strong><small>estudados</small></div><div><strong>${r.resumo.dias_com_estudo}</strong><small>dias</small></div><div><strong>${r.resumo.aulas_concluidas}</strong><small>aulas concluídas</small></div><div><strong>${r.resumo.revisoes_feitas}</strong><small>revisões</small></div></div>` +
    (byCourse.length
      ? `<div class="meta">${byCourse.map((x) => `${esc(x.c.name)}: ${stFmtMin(x.m)}`).join(" · ")}</div>`
      : '<p class="meta">Nenhuma sessão registrada nesta semana.</p>') +
    `<p class="meta">${sun ? "Domingo à noite: hora de fechar a semana. " : ""}Escolha a matéria, exporte o JSON e cole numa IA para ela montar a prova.</p>` +
    `<label>Matéria / curso</label><select id="stExpCourse"><option value="">Todos juntos</option>${s.courses.map((c) => `<option value="${c.id}"${c.id === s.selected ? " selected" : ""}>${esc(c.name)}</option>`).join("")}</select>` +
    `<label>Questões da prova</label><select data-on-change="stSetExamQ(this.value)">${[10, 20, 30, 40].map((n) => `<option value="${n}"${n === s.examQ ? " selected" : ""}>${n}</option>`).join("")}</select>` +
    `<div class="actions"><button type="button" class="small primary" data-on-click="stExportWeek()">⬇ Exportar JSON</button><button type="button" class="small" data-on-click="stCopyWeek()">📋 Copiar para o chat</button></div></div>`
  );
}
function stWeekJson() {
  const sel = document.getElementById("stExpCourse"),
    cid = sel ? sel.value : "",
    s = stState();
  return JSON.stringify(stWeekReport(s, today(), cid, s.examQ), null, 2);
}
function stExportName() {
  const sel = document.getElementById("stExpCourse"),
    c = sel && stState().courses.find((x) => x.id === sel.value),
    slug = c
      ? "-" +
        c.name
          .normalize("NFD")
          .replace(/[^\w]+/g, "-")
          .toLowerCase()
          .slice(0, 24)
      : "";
  return `estudo-semana${slug}-${stWeekRange(today()).start}.json`;
}
window.stExportWeek = async () => {
  const text = stWeekJson(),
    name = stExportName(),
    file = new File([text], name, { type: "application/json" });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: "Estudo da semana" });
      return;
    }
  } catch (e) {
    if (e && e.name === "AbortError") return;
  }
  const url = URL.createObjectURL(file),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  toast("JSON baixado.", "ok");
};
window.stCopyWeek = async () => {
  const text = "Segue o JSON do meu estudo da semana. Siga a instrução que está dentro dele.\n\n" + stWeekJson();
  try {
    await navigator.clipboard.writeText(text);
    toast("Copiado. Cole na IA.", "ok");
  } catch {
    toast("Não consegui copiar. Use Exportar JSON.");
  }
};

/* Mapas mentais (Storage) */
function stRemoveFiles(paths) {
  const list = (paths || []).filter(Boolean);
  if (list.length && sb)
    sb.storage
      .from(ST_BUCKET)
      .remove(list)
      .catch(() => {});
}
async function stPrepareImage(file) {
  if (typeof createImageBitmap !== "function") return file;
  try {
    const bmp = await createImageBitmap(file),
      scale = Math.min(1, 2400 / Math.max(bmp.width, bmp.height)),
      cv = document.createElement("canvas");
    cv.width = Math.round(bmp.width * scale);
    cv.height = Math.round(bmp.height * scale);
    const ctx = cv.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.drawImage(bmp, 0, 0, cv.width, cv.height);
    return (await new Promise((r) => cv.toBlob(r, "image/jpeg", 0.88))) || file;
  } catch {
    return file;
  }
}
window.stUpload = async (input, lessonId) => {
  stSyncNotes();
  const file = input.files && input.files[0],
    l = stLesson(lessonId);
  input.value = "";
  if (!file || !l) return;
  const kind = stFileKind(file.name, file.type);
  if (!kind) return toast("Envie uma imagem ou um PDF.");
  if (!sb || !currentUser) return toast("Entre na sua conta para enviar mapas.");
  if (file.size > ST_MAX_BYTES * 3) return toast("Arquivo grande demais (máximo de 30 MB).");
  toast("Enviando mapa…");
  const body = kind === "image" ? await stPrepareImage(file) : file;
  if (body.size > ST_MAX_BYTES) return toast("O arquivo passou de 10 MB depois de reduzido. Envie uma versão menor.");
  const path = stMapPath(currentUser.id, lessonId, kind, Date.now()),
    { error } = await sb.storage
      .from(ST_BUCKET)
      .upload(path, body, { contentType: kind === "pdf" ? "application/pdf" : "image/jpeg" });
  if (error) {
    console.error(error);
    return toast("Não foi possível enviar o mapa agora (" + (error.message || "erro") + ").");
  }
  l.maps.push({
    path,
    kind,
    name: String(file.name || "Mapa")
      .replace(/\.[^.]+$/, "")
      .slice(0, 40),
    at: Date.now(),
  });
  save();
  stRender();
  bkNotesRender();
  if (typeof drRender === "function") drRender();
  toast("Mapa mental enviado.", "ok");
};
window.stViewMap = async (lessonId, i) => {
  const m = (stLesson(lessonId) || { maps: [] }).maps[i];
  if (!m || !sb) return;
  const { data: blob, error } = await sb.storage.from(ST_BUCKET).download(m.path);
  if (error || !blob) return toast("Não foi possível abrir o mapa agora.");
  const url = URL.createObjectURL(blob);
  if (m.kind === "pdf") {
    const a = document.createElement("a");
    a.href = url;
    a.download = (m.name || "mapa") + ".pdf";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return;
  }
  const v = document.getElementById("stViewer");
  v.innerHTML = `<button type="button" class="small st-viewer-close" data-on-click="stCloseViewer()">✕ Fechar</button><img alt="${esc(m.name || "Mapa mental")}" src="${url}">`;
  v.dataset.url = url;
  v.classList.remove("hidden");
};
window.stCloseViewer = () => {
  const v = document.getElementById("stViewer");
  if (v.dataset.url) URL.revokeObjectURL(v.dataset.url);
  v.dataset.url = "";
  v.classList.add("hidden");
  v.innerHTML = "";
};
window.stDeleteMap = async (lessonId, i) => {
  const l = stLesson(lessonId),
    m = l && l.maps[i];
  if (!m || !(await askConfirm("Excluir este mapa mental?", { ok: "Excluir", cancel: "Voltar", danger: true }))) return;
  stRemoveFiles([m.path]);
  l.maps.splice(i, 1);
  save();
  stRender();
  bkNotesRender();
  if (typeof drRender === "function") drRender();
};

/* Insights e mapas mentais dos livros (Biblioteca) */
let bkNotesId = "";
function bkNotesRender() {
  const box = document.getElementById("bkNotes");
  if (!box) return;
  const b = bkNotesId && (data.books || []).find((x) => x.id === bkNotesId);
  if (!b) {
    box.classList.add("hidden");
    box.innerHTML = "";
    return;
  }
  const maps = (Array.isArray(b.maps) ? b.maps : [])
    .map(
      (m, i) =>
        `<span class="st-map"><button type="button" class="small" data-on-click="stViewMap('${b.id}',${i})">${m.kind === "pdf" ? "📄" : "🗺"} ${esc(m.name || "Mapa " + (i + 1))}</button><button type="button" class="small danger" data-on-click="stDeleteMap('${b.id}',${i})" aria-label="Excluir mapa">✕</button></span>`,
    )
    .join("");
  box.innerHTML =
    `<div class="bk-notes-card"><div class="pv-card-head"><h3>${esc(b.title)}</h3><button type="button" class="small" data-on-click="bkCloseNotes()">✕ Fechar</button></div>` +
    `<label>Insights do livro</label><textarea rows="8" maxlength="4000" placeholder="Ideias, trechos, o que vai aplicar…" data-on-change="stSaveInsights('${b.id}',this.value)">${esc(b.insights || "")}</textarea>` +
    `<label>Mapas mentais</label><div class="st-maps">${maps || '<small class="meta">Nenhum mapa ainda.</small>'}</div>` +
    `<label class="st-upload">⬆ Enviar mapa mental (imagem ou PDF)<input type="file" accept="image/*,application/pdf" data-on-change="stUpload(this,'${b.id}')"></label></div>`;
  box.classList.remove("hidden");
}
window.bkOpenNotes = (id) => {
  bkNotesId = id;
  bkNotesRender();
};
window.bkCloseNotes = () => {
  bkNotesId = "";
  bkNotesRender();
  if (typeof renderBooks === "function") renderBooks();
};

// Relógio da sessão: atualiza a cada segundo e avisa quando o tempo acaba.
setInterval(() => {
  if (typeof data === "undefined") return;
  const rc = document.getElementById("stRecClock");
  if (rc && stRec) {
    const sec = Math.floor((Date.now() - stRec.startedAt) / 1000);
    rc.textContent = Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0");
  }
  const t = stReadTimer(),
    el = document.getElementById("stClock");
  if (!t || !el) return;
  const left = t.endAt - Date.now();
  el.textContent = asClock(left);
  if (left <= 0 && !t.notified) {
    stWriteTimer({ ...t, notified: true });
    try {
      playRestBeep();
    } catch {}
    toast("Tempo de estudo acabou. Conclua a sessão para registrar.", "ok");
  }
}, 1000);
