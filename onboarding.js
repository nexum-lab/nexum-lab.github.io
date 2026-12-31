/* Boas-vindas: assistente de primeira vez (nome, 3 hábitos, meta de água, treinos por semana, perfil com foto e um tour). */
function obTrainDays(n) {
  const map = { 1: [3], 2: [1, 4], 3: [1, 3, 5], 4: [1, 2, 4, 5], 5: [1, 2, 3, 4, 5], 6: [1, 2, 3, 4, 5, 6] };
  return map[Math.max(0, Math.min(7, Math.round(Number(n) || 0)))] || [];
}
function obClean(v, max) {
  return String(v || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}
// Cria os objetos de hábito a partir do que a pessoa digitou (até 3, sem repetir nomes).
function obBuildHabits(names, tpw, makeTrain, makeWater, today) {
  const out = [],
    seen = new Set(),
    mk = (name, cat, extra) => ({
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7) + out.length,
      name,
      category: cat,
      frequency: "daily",
      days: [],
      time: "",
      target: "",
      minimal: "",
      active: true,
      createdAt: today,
      ...extra,
    });
  for (const raw of Array.isArray(names) ? names : []) {
    const n = obClean(raw, 60),
      k = n.toLowerCase();
    if (!n || seen.has(k) || out.length >= 3) continue;
    seen.add(k);
    out.push(mk(n, "Rotina"));
  }
  const days = obTrainDays(tpw),
    perWeek = Math.round(Number(tpw) || 0);
  if (makeTrain && perWeek > 0 && !seen.has("treinar"))
    out.push(mk("Treinar", "Saúde", perWeek >= 7 ? {} : { frequency: "weekly", days }));
  if (makeWater && !seen.has("beber a meta de água")) out.push(mk("Beber a meta de água", "Saúde"));
  return out;
}
// Conta nova = sem hábitos, registros nem treinos, e que ainda não passou pelas boas-vindas.
function obIsPristine(d) {
  const x = d || {};
  return (
    !(x.onboarding && (x.onboarding.done || x.onboarding.skipped)) &&
    !(x.habits || []).length &&
    !Object.keys(x.checks || {}).length &&
    !(x.workoutSessions || []).length &&
    !(x.workoutPrograms || []).length &&
    !(x.books || []).length &&
    !(x.body || []).length
  );
}
function obHabitSuggestions() {
  return ["Ler 10 páginas", "Treinar", "Meditar 5 minutos", "Dormir cedo", "Estudar 30 minutos", "Caminhar 20 minutos"];
}
function obTourItems() {
  return [
    ["☀️", "Hoje", "Seus hábitos do dia, a água e o placar, tudo num só lugar."],
    ["💪", "Treino", "Fichas, execução com cronômetro de descanso, histórico e progressão de cargas.", "training"],
    ["🥗", "Alimentação", "Refeições do dia com lembretes para você não esquecer de comer.", "nutrition"],
    ["💰", "Finanças", "Renda, despesas, dívidas e metas, com um plano para sair do aperto.", "finance"],
    ["📚", "Biblioteca", "Seus livros, páginas lidas, resenhas e mapas mentais.", "books"],
    ["🎓", "Estudo", "Cursos, sessões de foco, revisões espaçadas e modo concurso.", "study"],
    ["✨", "Sonhos", "Descreva seus sonhos, gere a imagem e lembre-se do que prometeu fazer.", "dream"],
    ["🎯", "Metas e revisão", "Objetivos com prazo e uma revisão semanal para ajustar a rota.", "goals"],
  ];
}

// Horário do aviso a partir da hora de dormir ("HH:MM" menos delta minutos, dando a volta na meia-noite). "" se inválido.
function obShiftTime(time, deltaMin) {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(time || ""));
  if (!m) return "";
  const t = (((+m[1] * 60 + +m[2] + deltaMin) % 1440) + 1440) % 1440;
  return String(Math.floor(t / 60)).padStart(2, "0") + ":" + String(t % 60).padStart(2, "0");
}

/* ---------- tela ---------- */
// Etapas na ordem; as que dependem de um módulo desligado em «O que você quer usar?» são puladas.
function obOrder() {
  const on = (id) => typeof ob === "undefined" || !ob || !ob.off.includes(id);
  return [
    "name",
    "mods",
    on("habits") && "habits",
    on("nutrition") && "water",
    on("training") && "train",
    "sleep",
    on("nutrition") && "cal",
    "profile",
    "tour",
  ].filter(Boolean);
}
const obKey = () => obOrder()[ob.step];
let ob = null;
function obFresh() {
  return {
    step: 0,
    off: [],
    name: (typeof dpState === "function" && dpState().name) || "",
    habits: ["", "", ""],
    waterL: 3,
    tpw: 3,
    mkTrain: true,
    mkWater: true,
    username: "",
    emoji: "🔥",
    color: "#7c3aed",
    photoPath: "",
    sleep: "",
    cl: { sex: "", age: "", height: "", weight: "", activity: "", goal: "" },
    busy: false,
  };
}
function obSync() {
  const g = (id) => document.getElementById(id);
  if (!ob) return;
  if (g("obName")) ob.name = obClean(g("obName").value, 30);
  [0, 1, 2].forEach((i) => {
    if (g("obH" + i)) ob.habits[i] = g("obH" + i).value;
  });
  if (g("obWaterIn")) {
    const v = Number(String(g("obWaterIn").value).replace(",", "."));
    if (Number.isFinite(v) && v >= 0.5 && v <= 10) ob.waterL = v;
  }
  if (g("obMkTrain")) ob.mkTrain = g("obMkTrain").checked;
  if (g("obMkWater")) ob.mkWater = g("obMkWater").checked;
  if (g("obUser")) ob.username = pfCleanUsername(g("obUser").value);
  if (g("obSleep")) ob.sleep = g("obSleep").value;
  if (g("obClSex"))
    ob.cl = {
      sex: g("obClSex").value,
      age: g("obClAge").value,
      height: g("obClHeight").value,
      weight: g("obClWeight").value,
      activity: g("obClActivity").value,
      goal: g("obClGoal").value,
    };
}
function obRender() {
  const box = document.getElementById("obOverlay");
  if (!box) return;
  if (!ob) {
    box.classList.add("hidden");
    box.innerHTML = "";
    return;
  }
  const order = obOrder(),
    key = order[ob.step];
  const dots = Array.from(
    { length: order.length },
    (_, i) => `<i class="${i === ob.step ? "on" : i < ob.step ? "done" : ""}"></i>`,
  ).join("");
  const chips = (arr, cur, fn) =>
    `<div class="st-chips">${arr.map((n) => `<button type="button" class="small${n === cur ? " primary" : ""}" data-on-click="${fn}(${n})">${n}</button>`).join("")}</div>`;
  let body = "";
  if (key === "name")
    body =
      `<div class="ob-emoji">👋</div><h2>Bem-vindo ao Nexum Lab</h2>` +
      `<p class="sub">Em 1 minuto vamos deixar o app com a sua cara: o que você quer usar, 3 hábitos, sua meta de água, seus treinos e o seu perfil.</p>` +
      `<label for="obName">Como você quer ser chamado?</label><input id="obName" maxlength="30" placeholder="Seu nome" value="${esc(ob.name)}">`;
  else if (key === "mods")
    body =
      `<div class="ob-emoji">🧩</div><h2>O que você quer usar?</h2>` +
      `<p class="sub">Deixe ligado só o que faz sentido para você. O que você desligar fica escondido, e dá para mudar quando quiser em Você → Personalizar o app.</p>` +
      (typeof MO_MODULES !== "undefined"
        ? MO_MODULES.map(
            (m) =>
              `<label class="as-check ob-mod"><input type="checkbox" ${ob.off.includes(m.id) ? "" : "checked"} data-on-change="obMod('${m.id}',this.checked)"> <span><b>${m.icon} ${esc(m.title)}</b><small class="meta">${esc(m.desc)}</small></span></label>`,
          ).join("")
        : "");
  else if (key === "habits")
    body =
      `<div class="ob-emoji">✅</div><h2>Quais 3 hábitos você quer cultivar?</h2>` +
      `<p class="sub">Comece pequeno: é melhor manter 3 hábitos simples do que desistir de 10.</p>` +
      [0, 1, 2]
        .map(
          (i) =>
            `<input id="obH${i}" maxlength="60" placeholder="Hábito ${i + 1}" value="${esc(ob.habits[i])}" aria-label="Hábito ${i + 1}">`,
        )
        .join("") +
      `<small class="meta">Sugestões (toque para usar):</small><div class="st-chips">${obHabitSuggestions()
        .map((t) => `<button type="button" class="small" data-on-click="obSuggest('${esc(t)}')">${esc(t)}</button>`)
        .join("")}</div>`;
  else if (key === "water")
    body =
      `<div class="ob-emoji">💧</div><h2>Qual é a sua meta de água por dia?</h2>` +
      `<p class="sub">Uma referência comum é cerca de 35 ml por kg de peso. Escolha uma meta que você consiga cumprir.</p>` +
      chips([2, 2.5, 3, 3.5, 4], ob.waterL, "obWater") +
      `<label for="obWaterIn">Ou digite em litros</label><input id="obWaterIn" inputmode="decimal" value="${esc(String(ob.waterL).replace(".", ","))}">` +
      `<label class="as-check"><input type="checkbox" id="obMkWater" ${ob.mkWater ? "checked" : ""}> Criar o hábito «Beber a meta de água» (marca sozinho quando você bater a meta)</label>`;
  else if (key === "train")
    body =
      `<div class="ob-emoji">💪</div><h2>Quantas vezes por semana você treina?</h2>` +
      `<p class="sub">Use o número que você realmente consegue manter.</p>` +
      chips([0, 1, 2, 3, 4, 5, 6, 7], ob.tpw, "obTpw") +
      (ob.tpw > 0
        ? `<label class="as-check"><input type="checkbox" id="obMkTrain" ${ob.mkTrain ? "checked" : ""}> Criar o hábito «Treinar» nesses dias da semana</label>`
        : "");
  else if (key === "sleep")
    body =
      `<div class="ob-emoji">🌙</div><h2>A que horas você costuma dormir?</h2>` +
      `<p class="sub">O resumo do seu dia chega 30 minutos antes de dormir, e o «Feche o dia» 1 hora antes. Quem trabalha à noite pode colocar o horário de manhã.</p>` +
      `<label for="obSleep">Hora de dormir</label><input id="obSleep" type="time" value="${esc(ob.sleep)}">`;
  else if (key === "cal") {
    const c = ob.cl,
      opt = (list, cur) =>
        `<option value="">Selecione</option>` +
        list.map((x) => `<option value="${x[0]}"${x[0] === cur ? " selected" : ""}>${esc(x[1])}</option>`).join("");
    body =
      `<div class="ob-emoji">🥗</div><h2>Calorias sob medida</h2>` +
      `<p class="sub">Responda e o app calcula sua meta diária de calorias e macros. Se preferir, pule e faça depois em Alimentação.</p>` +
      `<label for="obClSex">Sexo</label><select id="obClSex"><option value="">Selecione</option><option value="m"${c.sex === "m" ? " selected" : ""}>Masculino</option><option value="f"${c.sex === "f" ? " selected" : ""}>Feminino</option></select>` +
      `<label for="obClAge">Idade</label><input id="obClAge" type="number" inputmode="numeric" value="${esc(c.age)}">` +
      `<label for="obClHeight">Altura (cm)</label><input id="obClHeight" type="number" inputmode="numeric" value="${esc(c.height)}">` +
      `<label for="obClWeight">Peso (kg)</label><input id="obClWeight" type="number" inputmode="decimal" step="0.1" value="${esc(c.weight)}">` +
      `<label for="obClActivity">Nível de atividade</label><select id="obClActivity">${opt(clActivities(), c.activity)}</select>` +
      `<label for="obClGoal">Objetivo</label><select id="obClGoal">${opt(clGoals(), c.goal)}</select>`;
  } else if (key === "profile")
    body =
      `<div class="ob-emoji">🙂</div><h2>Seu perfil</h2>` +
      `<p class="sub">Uma foto e um @ para seus amigos te encontrarem. Só amigos aceitos veem, e tudo começa ligado (menos finanças, sonhos, anotações, peso, humor, Mentor e remédios, que nunca são compartilhados). Dá para desligar quando quiser, em cada módulo.</p>` +
      `<div class="pf-head">${pfAvatarHtml({ avatar_path: ob.photoPath, avatar_emoji: ob.emoji, avatar_color: ob.color, display_name: ob.name }, 88)}<div class="pf-actions"><label class="st-upload">📷 Tirar foto<input type="file" accept="image/*" capture="user" data-on-change="obPhoto(this)"></label><label class="st-upload">🖼 Escolher da galeria<input type="file" accept="image/*" data-on-change="obPhoto(this)"></label></div></div>` +
      `<label>Ou use um avatar</label><div class="st-chips pf-emojis">${pfEmojis()
        .map(
          (e) =>
            `<button type="button" class="small${!ob.photoPath && ob.emoji === e ? " primary" : ""}" data-on-click="obEmoji('${e}')">${e}</button>`,
        )
        .join("")}</div>` +
      `<label for="obUser">@usuário</label><input id="obUser" maxlength="20" autocomplete="off" autocapitalize="none" placeholder="seunome" value="${esc(ob.username)}"><small class="meta">Seus amigos aceitos já poderão ver os livros que você está lendo, seu % de hábitos e sua sequência de dias treinados (só esses números). Você desliga quando quiser em cada módulo, e finanças, sonhos, anotações, cargas, peso, humor e Mentor nunca são compartilhados.</small>`;
  else
    body =
      `<div class="ob-emoji">🚀</div><h2>O que você encontra no app</h2>` +
      obTourItems()
        .filter((x) => !x[3] || !ob.off.includes(x[3]))
        .map(
          ([i, t, d]) =>
            `<div class="ob-tour"><span>${i}</span><div><b>${esc(t)}</b><small class="meta">${esc(d)}</small></div></div>`,
        )
        .join("") +
      `<p class="meta">Dúvida em qualquer tela? Toque em «Como usar» para ver o guia.</p>`;
  const last = ob.step === order.length - 1;
  box.innerHTML =
    `<div class="ob-card"><div class="ob-dots">${dots}</div><div class="ob-body">${body}</div>` +
    `<div class="actions ob-actions">${ob.step > 0 ? '<button type="button" data-on-click="obBack()">← Voltar</button>' : '<button type="button" class="small" data-on-click="obSkipAll()">Pular tudo</button>'}` +
    `<button type="button" class="primary" data-on-click="${last ? "obFinish()" : "obNext()"}"${ob.busy ? " disabled" : ""}>${last ? "Começar 🚀" : "Continuar"}</button></div>` +
    `${ob.step > 0 && !last ? '<button type="button" class="ob-skip" data-on-click="obNext(true)">Pular esta etapa</button>' : ""}</div>`;
  box.classList.remove("hidden");
}
window.obOpen = () => {
  ob = obFresh();
  obRender();
};
window.obNext = (skip) => {
  if (!skip) obSync();
  else if (obKey() === "habits") ob.habits = ["", "", ""];
  if (!skip && obKey() === "cal") {
    const c = ob.cl;
    const filled = c.sex || c.age || c.height || c.weight || c.activity || c.goal;
    if (filled && clValid(c)) return toast(clValid(c) + " Ou toque em «Pular esta etapa».");
  }
  if (!skip && obKey() === "profile" && ob.username && pfUsernameError(ob.username))
    return toast(pfUsernameError(ob.username));
  if (ob.step < obOrder().length - 1) ob.step++;
  obRender();
};
window.obBack = () => {
  obSync();
  if (ob.step > 0) ob.step--;
  obRender();
};
window.obMod = (id, on) => {
  obSync();
  ob.off = on ? ob.off.filter((x) => x !== id) : [...new Set([...ob.off, id])];
};
window.obSuggest = (t) => {
  obSync();
  const i = ob.habits.findIndex((h) => !h.trim());
  if (i >= 0 && !ob.habits.some((h) => h.trim().toLowerCase() === t.toLowerCase())) ob.habits[i] = t;
  obRender();
};
window.obWater = (n) => {
  obSync();
  ob.waterL = n;
  obRender();
};
window.obTpw = (n) => {
  obSync();
  ob.tpw = n;
  obRender();
};
window.obEmoji = (e) => {
  obSync();
  ob.emoji = e;
  ob.photoPath = "";
  obRender();
};
window.obPhoto = async (input) => {
  const file = input.files && input.files[0];
  input.value = "";
  if (!file) return;
  if (!/^image\//.test(file.type || "")) return toast("Escolha uma imagem.");
  if (!sb || !currentUser) return;
  obSync();
  const blob = await pfSquare(file);
  if (!blob) return toast("Não consegui abrir essa foto.");
  const path = `${currentUser.id}/avatar-${Date.now()}.jpg`,
    { error } = await sb.storage.from("caverna-avatars").upload(path, blob, { contentType: "image/jpeg" });
  if (error) return toast("Não consegui enviar a foto agora. Você pode tentar depois, em Configurações.");
  pfUrls.set(path, URL.createObjectURL(blob));
  ob.photoPath = path;
  obRender();
};
window.obSkipAll = async () => {
  if (
    !(await askConfirm("Pular a configuração inicial? Você pode fazer tudo depois, nas telas do app.", {
      ok: "Pular",
      cancel: "Voltar",
    }))
  )
    return;
  data.onboarding = { skipped: true, at: today() };
  save();
  ob = null;
  obRender();
};
window.obFinish = async () => {
  if (!ob || ob.busy) return;
  obSync();
  ob.busy = true;
  obRender();
  // 1) nome, hábitos, água e treinos
  if (ob.name && typeof dpState === "function") dpState().name = ob.name;
  data.habits = data.habits || [];
  const useHabits = !ob.off.includes("habits"),
    useTrain = !ob.off.includes("training"),
    useNutrition = !ob.off.includes("nutrition");
  if (typeof moNormalize === "function") data.modules = moNormalize({ off: ob.off }); // o que ficou desligado só some; nada é apagado
  if (useHabits)
    for (const h of obBuildHabits(ob.habits, ob.tpw, useTrain && ob.mkTrain, useNutrition && ob.mkWater, today()))
      if (!data.habits.some((x) => String(x.name).toLowerCase() === h.name.toLowerCase())) data.habits.push(h);
  data.water = data.water || { goalMl: 3000, daily: {} };
  if (useNutrition) data.water.goalMl = Math.round(ob.waterL * 1000);
  data.profile = data.profile || {};
  if (useTrain) data.profile.trainingPerWeek = ob.tpw;
  if (obShiftTime(ob.sleep, 0)) {
    data.profile.sleepTime = ob.sleep;
    const prefs = rtNudgePrefs(data.nudgePrefs);
    prefs.close = { on: true, time: obShiftTime(ob.sleep, -60) };
    data.nudgePrefs = prefs;
  }
  if (useNutrition && !clValid(ob.cl)) {
    data.nutritionProfile = { ...ob.cl };
    clApply(ob.cl);
  }
  data.onboarding = { done: true, at: today() };
  save();
  // 2) perfil (só se escolheu um @ válido)
  let msg = "Tudo pronto! Bom começo. 🚀";
  if (ob.username && !pfUsernameError(ob.username) && sb && currentUser) {
    await pfLoad();
    if (pfStatus === "ready" && !pfProfile) {
      pfDraft = pfNormalize({
        username: ob.username,
        display_name: ob.name || ob.username,
        avatar_path: ob.photoPath,
        avatar_emoji: ob.photoPath ? "" : ob.emoji,
        avatar_color: ob.color,
        share: pfDefaultShare(),
      });
      await pfSave();
      if (!pfProfile) msg = "Tudo pronto! O perfil não foi salvo (talvez o @ já exista): ajuste em Configurações.";
    }
  }
  ob = null;
  obRender();
  showPage("today");
  toast(msg, "ok");
};
// Abre sozinho só para conta nova.
function obMaybeStart() {
  if (ob || typeof data === "undefined" || !obIsPristine(data)) return;
  setTimeout(() => {
    if (!ob && obIsPristine(data)) window.obOpen();
  }, 400);
}
