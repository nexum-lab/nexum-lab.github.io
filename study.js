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
function stFileKind(name, type) {
  const t = String(type || "").toLowerCase(),
    n = String(name || "").toLowerCase();
  if (t.startsWith("image/") || /\.(png|jpe?g|webp|gif|heic)$/.test(n)) return "image";
  if (t === "application/pdf" || n.endsWith(".pdf")) return "pdf";
  return "";
}
// Caminho no Storage: <id do usuário>/<aula>-<hora>.<ext> (a política do bucket exige a pasta do usuário).
function stMapPath(userId, lessonId, kind, ts) {
  const safe = (s) =>
    String(s || "")
      .replace(/[^\w-]/g, "")
      .slice(0, 40);
  return safe(userId) + "/" + safe(lessonId) + "-" + Number(ts) + (kind === "pdf" ? ".pdf" : ".jpg");
}
// Garante a forma de data.study (listas e textos), sem apagar nada que já exista.
function stNormalize(raw) {
  const s = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {},
    list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []);
  s.courses = list(s.courses);
  s.lessons = list(s.lessons);
  s.sessions = list(s.sessions);
  s.lessons.forEach((l) => (l.maps = list(l.maps)));
  s.courses.forEach((c) => {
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
const stOpen = new Set(); // aulas abertas (a tela é redesenhada a cada salvamento)
document.addEventListener(
  "toggle",
  (e) => {
    const d = e.target;
    if (d && d.dataset && d.dataset.lesson) d.open ? stOpen.add(d.dataset.lesson) : stOpen.delete(d.dataset.lesson);
  },
  true,
);

function stLessonHtml(l) {
  const maps = l.maps
    .map(
      (m, i) =>
        `<span class="st-map"><button type="button" class="small" data-on-click="stViewMap('${l.id}',${i})">${m.kind === "pdf" ? "📄" : "🗺"} ${esc(m.name || "Mapa " + (i + 1))}</button><button type="button" class="small danger" data-on-click="stDeleteMap('${l.id}',${i})" aria-label="Excluir mapa">✕</button></span>`,
    )
    .join("");
  return (
    `<details class="st-lesson${l.done ? " done" : ""}" data-lesson="${l.id}"${stOpen.has(l.id) ? " open" : ""}><summary><label class="st-check"><input type="checkbox" ${l.done ? "checked" : ""} data-on-change="stToggleLesson('${l.id}',this.checked)"></label>` +
    `<b>${esc(l.title)}</b><small>${l.maps.length ? " · " + l.maps.length + " mapa(s)" : ""}${l.insights ? " · com insights" : ""}</small></summary>` +
    `<label>Insights da aula</label><textarea rows="4" maxlength="4000" placeholder="O que você entendeu, o que vai aplicar, dúvidas…" data-on-change="stSaveInsights('${l.id}',this.value)">${esc(l.insights || "")}</textarea>` +
    `<label>Mapa mental</label><div class="st-maps">${maps || '<small class="meta">Nenhum mapa ainda.</small>'}</div>` +
    `<label class="st-upload">⬆ Enviar mapa mental (imagem ou PDF)<input type="file" accept="image/*,application/pdf" data-on-change="stUpload(this,'${l.id}')"></label>` +
    `<div class="actions"><button type="button" class="small danger" data-on-click="stDeleteLesson('${l.id}')">Excluir aula</button></div></details>`
  );
}
function stRender() {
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
    timerHtml =
      `<div class="card st-timer running"><span class="as-eyebrow">ESTUDANDO · ${esc(c ? c.name : "")}</span>` +
      `<strong class="as-clock" id="stClock">${asClock(timer.endAt - Date.now())}</strong>` +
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
        `<div class="st-course${c.id === s.selected ? " on" : ""}"><div class="st-course-top"><button type="button" class="st-pick" data-on-click="stSelectCourse('${c.id}')"><b>${esc(c.name)}</b></button>` +
        (c.link ? `<a href="${esc(c.link)}" target="_blank" rel="noopener">abrir ↗</a>` : "") +
        `</div><div class="day-progress"><i style="width:${p.pct}%"></i></div><small class="meta">${p.done}/${p.total || "?"} aulas · ${stFmtMin(mins)} estudados</small>` +
        (paceTxt ? `<div class="st-pace${pace && pace.late ? " late" : ""}">${esc(paceTxt)}</div>` : "") +
        (c.impact ? `<small class="meta">Impacta: ${esc(c.impact)}</small>` : "") +
        `<div class="formgrid"><div><label>Prazo</label><input type="date" value="${esc(c.deadline || "")}" data-on-change="stSetDeadline('${c.id}',this.value)"></div><div><label>Impacta</label><select data-on-change="stSetImpact('${c.id}',this.value)">${["", "Aura Parfum", "Saúde", "Estudo/Carreira"].map((o) => `<option value="${o}"${o === (c.impact || "") ? " selected" : ""}>${o || "—"}</option>`).join("")}</select></div></div>` +
        `<div class="actions"><button type="button" class="small danger" data-on-click="stDeleteCourse('${c.id}')">Excluir curso</button></div></div>`
      );
    })
    .join("");
  const lessons = course ? s.lessons.filter((l) => l.courseId === course.id) : [];
  box.innerHTML =
    `<div class="st-week"><b>${stFmtMin(week.minutes)}</b> estudados nesta semana · ${week.sessions} sessão(ões)</div>` +
    timerHtml +
    `<div class="card"><h3>Meus cursos</h3>${courseCards || '<p class="meta">Nenhum curso ainda.</p>'}` +
    `<form class="st-form" data-on-submit="stAddCourse(event)"><label>Novo curso</label><input name="name" required maxlength="80" placeholder="Nome do curso">` +
    `<div class="formgrid"><div><input name="link" maxlength="300" placeholder="Link (opcional, https://…)"></div><div><input name="total" type="number" min="1" max="999" placeholder="Total de aulas (opcional)"></div></div>` +
    `<div class="formgrid"><div><label>Prazo para terminar</label><input name="deadline" type="date"></div><div><label>Impacta</label><select name="impact"><option value="">—</option><option>Aura Parfum</option><option>Saúde</option><option>Estudo/Carreira</option></select></div></div>` +
    `<button class="primary small" type="submit">+ Adicionar curso</button></form></div>` +
    (course
      ? `<div class="card"><h3>${esc(course.name)} · aulas</h3>` +
        `<label>Insights gerais do curso</label><textarea rows="3" maxlength="4000" placeholder="Ideias que valem para o curso inteiro…" data-on-change="stSaveCourseNotes(this.value)">${esc(course.notes || "")}</textarea>` +
        `${lessons.map(stLessonHtml).join("") || '<p class="meta">Nenhuma aula cadastrada.</p>'}` +
        `<form class="st-form" data-on-submit="stAddLesson(event)"><div class="row"><input name="title" required maxlength="120" placeholder="Nova aula (ex.: Aula 3 · Funil de vendas)"><button class="primary small" type="submit">+ Aula</button></div></form></div>`
      : "") +
    `<div class="card"><h3>Modo Foco do iPhone</h3><label>Nome do atalho</label><input value="${esc(s.shortcut)}" maxlength="60" data-on-change="stSetShortcut(this.value)"><small class="meta">Crie no app Atalhos uma ação «Definir Foco» com esse nome exato.</small></div>`;
}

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
      deadline: /^\d{4}-\d{2}-\d{2}$/.test(String(f.get("deadline") || "")) ? String(f.get("deadline")) : "",
      impact: String(f.get("impact") || "").slice(0, 30),
      createdAt: today(),
    };
  s.courses.push(c);
  s.selected = c.id;
  save();
  stRender();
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
  const paths = s.lessons.filter((l) => l.courseId === id).flatMap((l) => l.maps.map((m) => m.path));
  stRemoveFiles(paths);
  s.courses = s.courses.filter((x) => x.id !== id);
  s.lessons = s.lessons.filter((l) => l.courseId !== id);
  s.sessions = s.sessions.filter((x) => x.courseId !== id);
  save();
  stRender();
};
window.stAddLesson = (ev) => {
  ev.preventDefault();
  const s = stState(),
    title = String(new FormData(ev.target).get("title") || "")
      .trim()
      .slice(0, 120);
  if (!title || !s.selected) return;
  s.lessons.push({ id: uid(), courseId: s.selected, title, done: false, insights: "", maps: [], createdAt: today() });
  save();
  stRender();
};
// Aulas e livros (Biblioteca) compartilham insights e mapas mentais: ambos têm id, insights e maps.
const stLesson = (id) => {
  const o = stState().lessons.find((l) => l.id === id) || (data.books || []).find((b) => b.id === id);
  if (o && !Array.isArray(o.maps)) o.maps = [];
  return o;
};
window.stToggleLesson = (id, v) => {
  const l = stLesson(id);
  if (!l) return;
  l.done = !!v;
  save();
  stRender();
};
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
  stRemoveFiles(l.maps.map((m) => m.path));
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
  s.sessions.push({ id: uid(), courseId: t.courseId, date: t.date || today(), minutes, at: Date.now() });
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
