/* Sonhos: descreva um sonho com todos os detalhes (lei da atração), gere um JSON para uma IA criar a imagem,
   envie a imagem de volta e receba lembretes de visualização e dos compromissos que assumiu. */
const DR_CATS = [
  { id: "casa", icon: "🏡", name: "Casa" },
  { id: "carro", icon: "🚗", name: "Carro" },
  { id: "viagem", icon: "✈️", name: "Viagem" },
  { id: "negocio", icon: "💼", name: "Negócio / carreira" },
  { id: "corpo", icon: "💪", name: "Corpo e saúde" },
  { id: "outro", icon: "✨", name: "Outro" },
];
function drBaseQuestions() {
  return [
    {
      k: "why",
      g: "O sonho",
      label: "Por que esse sonho é importante para você?",
      ph: "O que muda na sua vida e na de quem você ama?",
    },
    {
      k: "when",
      g: "O sonho",
      label: "Quando você já vive isso? (data, escrita no presente)",
      ph: "Ex.: Em dezembro de 2028, eu moro na minha casa.",
    },
    {
      k: "where",
      g: "O cenário",
      label: "Onde isso acontece? Lugar, cidade, paisagem",
      ph: "Descreva como se estivesse lá agora.",
    },
    {
      k: "see",
      g: "O cenário",
      label: "O que você VÊ ao redor? Cores, formas, luz, materiais",
      ph: "Seja específico: tom da parede, tipo de piso, horário e cor da luz…",
    },
    { k: "hear", g: "Os sentidos", label: "O que você OUVE?", ph: "Sons do ambiente, vozes, música, silêncio…" },
    { k: "smell", g: "Os sentidos", label: "Que CHEIROS você sente?", ph: "Café, madeira, mar, perfume, comida…" },
    {
      k: "touch",
      g: "Os sentidos",
      label: "O que você TOCA e sente no corpo?",
      ph: "Texturas, temperatura, o peso das chaves na mão…",
    },
    {
      k: "people",
      g: "Quem está com você",
      label: "Quem está com você nesse momento?",
      ph: "Família, amigos, equipe. O que cada um está fazendo?",
    },
    {
      k: "feel",
      g: "A emoção",
      label: "O que você SENTE quando já conquistou? Em quais palavras?",
      ph: "Gratidão, paz, orgulho, leveza… onde você sente isso no corpo?",
    },
    {
      k: "day",
      g: "A emoção",
      label: "Descreva um dia comum nessa realidade, no presente",
      ph: "Acordo, vejo, faço, almoço, fecho o dia…",
    },
    {
      k: "thanks",
      g: "A emoção",
      label: "Frase de gratidão, como se já fosse real",
      ph: "Ex.: Sou grato por já morar na minha casa dos sonhos.",
    },
  ];
}
function drExtraQuestions(cat) {
  const q = (k, label, ph) => ({ k, g: "Detalhes específicos", label, ph });
  if (cat === "casa")
    return [
      q("h_place", "Onde fica? Bairro, cidade, vizinhança", "Rua, condomínio, perto de quê?"),
      q("h_style", "Estilo e arquitetura", "Moderna, rústica, térrea, sobrado… fachada e telhado"),
      q("h_rooms", "Cômodos: quantos e como é cada um", "Quartos, suíte, closet, escritório, sala, cozinha, tamanhos"),
      q("h_mat", "Cores e materiais", "Piso, paredes, madeira, pedra, vidro, tons"),
      q("h_out", "Área externa", "Quintal, piscina, churrasqueira, jardim, garagem"),
      q("h_view", "A vista da janela principal", "O que você enxerga ao abrir a janela?"),
      q("h_items", "Móveis e objetos marcantes", "O sofá, a mesa, a cama, quadros, a cozinha equipada…"),
    ];
  if (cat === "carro")
    return [
      q("c_model", "Marca, modelo, ano e cor", "O mais exato possível."),
      q("c_in", "Interior", "Bancos, volante, painel, cheiro de carro novo, som"),
      q("c_drive", "Como é dirigir", "Barulho do motor, conforto, para onde vai na primeira viagem"),
    ];
  if (cat === "viagem")
    return [
      q("v_dest", "Destino e roteiro", "Cidade, país, quantos dias"),
      q("v_stay", "Onde você fica", "Hotel, casa, vista do quarto"),
      q("v_act", "O que você faz lá", "Passeios, comidas, momentos marcantes"),
    ];
  if (cat === "negocio")
    return [
      q("b_what", "O que o negócio faz e para quem", "Produto, clientes, diferencial"),
      q("b_place", "Onde você trabalha", "Escritório, loja, casa. Como é o espaço"),
      q("b_team", "Equipe e parceiros", "Quem trabalha com você e em quê"),
      q("b_num", "Resultados que você vê", "Faturamento, clientes atendidos, tempo livre"),
    ];
  if (cat === "corpo")
    return [
      q("p_body", "Como é o seu corpo", "Peso, forma, postura, disposição"),
      q("p_move", "Como você se move e treina", "Corre, treina, brinca, dorme bem"),
      q("p_cloth", "Que roupa você usa e como se olha no espelho", "Detalhes da imagem que você vê"),
    ];
  return [];
}
function drQuestions(cat) {
  const base = drBaseQuestions(),
    extra = drExtraQuestions(cat);
  // As perguntas específicas vêm logo depois do cenário.
  const i = base.findIndex((x) => x.g === "Os sentidos");
  return base.slice(0, i).concat(extra, base.slice(i));
}
// Garante a forma de data.dreams, sem apagar nada que já exista.
function drNormalize(raw) {
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {},
    list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []),
    t = (v, n) => String(v || "").slice(0, n),
    time = (v, d) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(String(v || "")) ? String(v) : d),
    cats = DR_CATS.map((c) => c.id);
  const rm = r.remind && typeof r.remind === "object" && !Array.isArray(r.remind) ? r.remind : {};
  const log = r.log && typeof r.log === "object" && !Array.isArray(r.log) ? r.log : {};
  const outLog = {};
  for (const k of Object.keys(log).sort().slice(-120))
    if (/^\d{4}-\d{2}-\d{2}$/.test(k) && Array.isArray(log[k])) outLog[k] = log[k].map((x) => t(x, 30)).slice(0, 20);
  return {
    list: list(r.list).map((d) => {
      const a = d.a && typeof d.a === "object" && !Array.isArray(d.a) ? d.a : {},
        answers = {};
      for (const k of Object.keys(a).slice(0, 60)) answers[t(k, 20)] = t(a[k], 3000);
      return {
        id: t(d.id, 30) || "d" + Date.now(),
        title: t(d.title, 80),
        cat: cats.includes(d.cat) ? d.cat : "outro",
        a: answers,
        steps: list(d.steps).map((s) => ({
          id: t(s.id, 30),
          text: t(s.text, 200),
          due: /^\d{4}-\d{2}-\d{2}$/.test(String(s.due || "")) ? s.due : "",
          done: !!s.done,
        })),
        maps: list(d.maps),
        done: !!d.done,
        createdAt: t(d.createdAt, 10),
      };
    }),
    remind: { on: rm.on !== false, t1: time(rm.t1, "07:30"), t2: time(rm.t2, "21:30") },
    log: outLog,
  };
}
// Quantas perguntas já foram respondidas.
function drProgress(d) {
  const qs = drQuestions(d && d.cat),
    a = (d && d.a) || {},
    done = qs.filter((q) => String(a[q.k] || "").trim()).length;
  return { done, total: qs.length, pct: qs.length ? Math.round((done / qs.length) * 100) : 0 };
}
// Sonho do dia: alterna entre os sonhos ativos (não conquistados), um por dia.
function drPick(dreams, dateKey) {
  const act = (dreams || []).filter((d) => d && !d.done);
  if (!act.length) return null;
  const n = String(dateKey || "")
    .split("")
    .reduce((s, c) => s + c.charCodeAt(0), 0);
  return act[n % act.length];
}
function drNextStep(d) {
  return ((d && d.steps) || []).find((s) => !s.done) || null;
}
function drStreak(log, dateKey) {
  let n = 0,
    d = new Date(dateKey + "T12:00:00Z");
  const key = (x) => x.toISOString().slice(0, 10);
  if (!(log && log[key(d)] && log[key(d)].length)) d.setUTCDate(d.getUTCDate() - 1);
  while (log && log[key(d)] && log[key(d)].length) {
    n++;
    d.setUTCDate(d.getUTCDate() - 1);
  }
  return n;
}
// JSON para a IA: descrição organizada por tema, compromissos e a instrução para criar a imagem.
function drExport(d) {
  const a = d.a || {},
    qs = drQuestions(d.cat),
    groups = {};
  for (const q of qs) {
    const v = String(a[q.k] || "").trim();
    if (!v) continue;
    (groups[q.g] || (groups[q.g] = {}))[q.label.replace(/[?:]$/, "")] = v;
  }
  const cat = DR_CATS.find((c) => c.id === d.cat);
  return {
    sonho: d.title,
    categoria: cat ? cat.name : "Outro",
    descricao: groups,
    compromissos: (d.steps || []).map((s) => ({ acao: s.text, ...(s.due ? { prazo: s.due } : {}), feito: !!s.done })),
    instrucao_para_ia:
      `Com base neste JSON, crie UMA imagem realista do meu sonho «${d.title}» como se já fosse realidade, na primeira pessoa ou como uma foto da cena. ` +
      `Use todos os detalhes da descrição (lugar, cores, materiais, luz, pessoas, objetos). Não invente elementos que contradigam o que escrevi. ` +
      `Antes de gerar, se faltar algum detalhe visual importante, me faça até 3 perguntas rápidas. ` +
      `Se você não gera imagens, escreva um prompt detalhado em inglês pronto para colar numa ferramenta de imagem (Midjourney, DALL·E, Gemini ou outra), com estilo fotográfico, luz natural e proporção 3:2.`,
  };
}

/* ---------- tela ---------- */
let drView = "";
const drUrls = new Map(); // caminho do arquivo -> URL local da imagem já baixada
function drState() {
  if (!data.dreams || !Array.isArray(data.dreams.list) || !data.dreams.remind || !data.dreams.log)
    data.dreams = drNormalize(data.dreams);
  return data.dreams;
}
const drDream = (id) => drState().list.find((d) => d.id === id);
const drImageOf = (d) => (d.maps || []).filter((m) => m.kind !== "pdf").slice(-1)[0] || null;
function drImgHtml(d, cls) {
  const m = drImageOf(d);
  return m
    ? `<img class="${cls}" alt="Imagem do sonho ${esc(d.title)}" data-path="${esc(m.path)}">`
    : `<div class="${cls} dr-noimg" aria-hidden="true">${(DR_CATS.find((c) => c.id === d.cat) || DR_CATS[5]).icon}</div>`;
}
async function drHydrate(root) {
  if (!root || !sb) return;
  for (const img of root.querySelectorAll("img[data-path]")) {
    const path = img.dataset.path;
    if (drUrls.has(path)) {
      img.src = drUrls.get(path);
      continue;
    }
    sb.storage
      .from(ST_BUCKET)
      .download(path)
      .then(({ data: blob, error }) => {
        if (error || !blob) return;
        const url = URL.createObjectURL(blob);
        drUrls.set(path, url);
        document.querySelectorAll("img[data-path]").forEach((i) => {
          if (i.dataset.path === path) i.src = url;
        });
      })
      .catch(() => {});
  }
}
function drQuestionsHtml(d) {
  let last = "";
  return drQuestions(d.cat)
    .map((q) => {
      const head = q.g !== last ? `<h4 class="dr-group">${esc(q.g)}</h4>` : "";
      last = q.g;
      return (
        head +
        `<label>${esc(q.label)}</label><textarea rows="3" maxlength="3000" placeholder="${esc(q.ph)}" data-on-change="drAnswer('${d.id}','${q.k}',this.value)">${esc((d.a || {})[q.k] || "")}</textarea>`
      );
    })
    .join("");
}
function drStepsHtml(d) {
  return (
    ((d.steps || []).length
      ? d.steps
          .map(
            (s) =>
              `<div class="dr-step${s.done ? " done" : ""}"><label class="as-check"><input type="checkbox" ${s.done ? "checked" : ""} data-on-change="drToggleStep('${d.id}','${s.id}',this.checked)"> <span>${esc(s.text)}${s.due ? ` <small class="meta">· até ${s.due.slice(8, 10)}/${s.due.slice(5, 7)}</small>` : ""}</span></label><button type="button" class="small danger" data-on-click="drDeleteStep('${d.id}','${s.id}')" aria-label="Excluir compromisso">✕</button></div>`,
          )
          .join("")
      : '<p class="meta">Nenhum compromisso ainda. O que você vai fazer, concretamente, para esse sonho acontecer?</p>') +
    `<form class="st-form" data-on-submit="drAddStep(event,'${d.id}')"><div class="row"><input name="text" required maxlength="200" placeholder="Ex.: Guardar R$ 500 por mês para a entrada"><button class="primary small" type="submit">+ Compromisso</button></div><label>Prazo (opcional)</label><input name="due" type="date"></form>`
  );
}
function drRender() {
  drTodayRender();
  const box = document.getElementById("drRoot");
  if (!box || typeof data === "undefined") return;
  const s = drState(),
    d = drView && drDream(drView);
  if (drView && !d) drView = "";
  if (d) {
    const p = drProgress(d),
      maps = (d.maps || [])
        .map(
          (m, i) =>
            `<span class="st-map"><button type="button" class="small" data-on-click="stViewMap('${d.id}',${i})">${m.kind === "pdf" ? "📄" : "🖼"} ${esc(m.name || "Imagem " + (i + 1))}</button><button type="button" class="small danger" data-on-click="stDeleteMap('${d.id}',${i})" aria-label="Excluir imagem">✕</button></span>`,
        )
        .join("");
    box.innerHTML =
      `<button type="button" class="small" data-on-click="drBack()">← Meus sonhos</button>` +
      `<div class="card dr-head">${drImgHtml(d, "dr-hero")}<div><h3>${esc(d.title)}${d.done ? " 🎉" : ""}</h3><small class="meta">${(DR_CATS.find((c) => c.id === d.cat) || DR_CATS[5]).name} · descrição ${p.pct}% (${p.done}/${p.total})</small><div class="day-progress"><i style="width:${p.pct}%"></i></div></div></div>` +
      `<div class="card"><h3>1 · Descreva com todos os detalhes</h3><p class="meta">Escreva sempre no presente, como se já tivesse acontecido, e use os cinco sentidos. Quanto mais específico, mais viva fica a imagem.</p>${drQuestionsHtml(d)}</div>` +
      `<div class="card"><h3>2 · Gere a imagem</h3><p class="meta">O app monta um JSON com a sua descrição e a instrução. Cole numa IA de imagem (ou de chat) para ela criar a cena do seu sonho.</p>` +
      `<div class="actions"><button type="button" class="small primary" data-on-click="drExportDream('${d.id}')">⬇ Exportar JSON</button><button type="button" class="small" data-on-click="drCopyDream('${d.id}')">📋 Copiar para a IA</button></div></div>` +
      `<div class="card"><h3>3 · Envie a imagem</h3><div class="st-maps">${maps || '<small class="meta">Nenhuma imagem ainda.</small>'}</div>` +
      `<div class="st-uprow"><label class="st-upload">⬆ Enviar imagem<input type="file" accept="image/*" data-on-change="stUpload(this,'${d.id}')"></label></div><small class="meta">A última imagem enviada aparece no topo e no lembrete diário.</small><div class="actions" style="margin-top:8px"><button type="button" class="small primary" data-on-click="soStoryOpen('dream','${d.id}')">📸 Story do sonho</button></div></div>` +
      `<div class="card"><h3>4 · O que eu me comprometo a fazer</h3>${drStepsHtml(d)}</div>` +
      `<div class="card"><div class="actions"><button type="button" class="small${d.done ? "" : " primary"}" data-on-click="drToggleDone('${d.id}')">${d.done ? "Reabrir sonho" : "🎉 Conquistei este sonho"}</button><button type="button" class="small danger" data-on-click="drDelete('${d.id}')">Excluir sonho</button></div></div>`;
    drHydrate(box);
    return;
  }
  box.innerHTML =
    `<div class="card"><h3>✨ Meus sonhos</h3><p class="meta">Escolha um sonho, descreva cada detalhe como se já fosse real, gere a imagem com uma IA e veja-a todos os dias. O app lembra você de visualizar e de cumprir o que prometeu.</p>` +
    (s.list.length
      ? `<div class="dr-list">${s.list
          .map((x) => {
            const p = drProgress(x),
              next = drNextStep(x);
            return `<button type="button" class="dr-item" data-on-click="drOpen('${x.id}')">${drImgHtml(x, "dr-thumb")}<span class="dr-info"><b>${esc(x.title)}${x.done ? " 🎉" : ""}</b><small class="meta">descrição ${p.pct}%${next ? " · próximo: " + esc(next.text) : ""}</small></span></button>`;
          })
          .join("")}</div>`
      : '<p class="meta">Nenhum sonho cadastrado. Comece pelo primeiro abaixo.</p>') +
    `<form class="st-form" data-on-submit="drAdd(event)"><label>Novo sonho</label><input name="title" required maxlength="80" placeholder="Ex.: Minha casa dos sonhos">` +
    `<label>Categoria</label><select name="cat">${DR_CATS.map((c) => `<option value="${c.id}">${c.icon} ${c.name}</option>`).join("")}</select>` +
    `<button class="primary small" type="submit">+ Criar e descrever</button></form></div>` +
    `<div class="card"><h3>🔔 Lembretes</h3><p class="meta">Dois avisos por dia para visualizar o sonho e lembrar do próximo compromisso. Precisam dos lembretes push ativados neste aparelho. Horário de Brasília.</p>` +
    `<label class="as-check"><input type="checkbox" ${s.remind.on ? "checked" : ""} data-on-change="drRemind('on',this.checked)"> Ativar lembretes de visualização</label>` +
    `<div class="formgrid"><div><label>Manhã</label><input type="time" value="${esc(s.remind.t1)}" data-on-change="drRemind('t1',this.value)"></div><div><label>Noite</label><input type="time" value="${esc(s.remind.t2)}" data-on-change="drRemind('t2',this.value)"></div></div></div>`;
  drHydrate(box);
}
function drTodayRender() {
  const box = document.getElementById("todayDream");
  if (!box || typeof data === "undefined") return;
  const s = drState(),
    d = drPick(s.list, today());
  if (!d) {
    box.innerHTML = "";
    return;
  }
  const seen = (s.log[today()] || []).includes(d.id),
    next = drNextStep(d),
    streak = drStreak(s.log, today());
  box.innerHTML =
    `<div class="card dr-today">${drImgHtml(d, "dr-hero")}<div class="dr-today-body"><span class="as-eyebrow">VISUALIZE SEU SONHO${streak ? " · 🔥 " + streak + " dia(s)" : ""}</span><h3>${esc(d.title)}</h3>` +
    `<p class="meta">${seen ? "✓ Visualizado hoje." : "Feche os olhos por 2 minutos. Veja a cena com todos os detalhes e sinta como se já fosse real."}</p>` +
    (next ? `<p class="dr-next">Meu compromisso: <b>${esc(next.text)}</b></p>` : "") +
    `<div class="actions">${seen ? "" : `<button type="button" class="small primary" data-on-click="drSeen('${d.id}')">Visualizei ✓</button>`}<button type="button" class="small" data-on-click="drOpen('${d.id}')">Abrir</button></div></div></div>`;
  drHydrate(box);
}
window.drOpen = (id) => {
  if (!drDream(id)) return;
  drView = id;
  showPage("dream");
  drRender();
  window.scrollTo(0, 0);
};
window.drBack = () => {
  drView = "";
  drRender();
};
window.drAdd = (ev) => {
  ev.preventDefault();
  const f = new FormData(ev.target),
    title = String(f.get("title") || "")
      .trim()
      .slice(0, 80);
  if (!title) return;
  const d = {
    id: uid(),
    title,
    cat: String(f.get("cat") || "outro"),
    a: {},
    steps: [],
    maps: [],
    done: false,
    createdAt: today(),
  };
  drState().list.push(d);
  data.dreams = drNormalize(data.dreams);
  save();
  drView = d.id;
  drRender();
  window.scrollTo(0, 0);
};
window.drAnswer = (id, k, v) => {
  const d = drDream(id);
  if (!d || !/^[\w]{1,20}$/.test(k)) return;
  d.a = d.a || {};
  d.a[k] = String(v || "").slice(0, 3000);
  save();
};
window.drAddStep = (ev, id) => {
  ev.preventDefault();
  const d = drDream(id),
    f = new FormData(ev.target),
    text = String(f.get("text") || "")
      .trim()
      .slice(0, 200);
  if (!d || !text) return;
  const due = String(f.get("due") || "");
  d.steps.push({ id: uid(), text, due: /^\d{4}-\d{2}-\d{2}$/.test(due) ? due : "", done: false });
  save();
  drRender();
};
window.drToggleStep = (id, sid, v) => {
  const s = ((drDream(id) || {}).steps || []).find((x) => x.id === sid);
  if (!s) return;
  s.done = !!v;
  save();
  drRender();
};
window.drDeleteStep = (id, sid) => {
  const d = drDream(id);
  if (!d) return;
  d.steps = d.steps.filter((x) => x.id !== sid);
  save();
  drRender();
};
window.drToggleDone = (id) => {
  const d = drDream(id);
  if (!d) return;
  d.done = !d.done;
  save();
  drRender();
  if (d.done) toast("Sonho conquistado! Que orgulho dessa caminhada. 🎉", "ok");
};
window.drDelete = async (id) => {
  const d = drDream(id);
  if (
    !d ||
    !(await askConfirm(`Excluir o sonho «${d.title}» e as imagens?`, { ok: "Excluir", cancel: "Voltar", danger: true }))
  )
    return;
  stRemoveFiles((d.maps || []).map((m) => m.path));
  const s = drState();
  s.list = s.list.filter((x) => x.id !== id);
  drView = "";
  save();
  drRender();
};
window.drSeen = (id) => {
  const s = drState(),
    day = (s.log[today()] = s.log[today()] || []);
  if (!day.includes(id)) day.push(id);
  save();
  drRender();
  toast("Visualização registrada. Continue vendo, sentindo e agindo. ✨", "ok");
};
window.drRemind = (k, v) => {
  const r = drState().remind;
  if (k === "on") r.on = !!v;
  else if (/^([01]\d|2[0-3]):[0-5]\d$/.test(String(v || ""))) r[k] = v;
  save();
};
function drJson(id) {
  const d = drDream(id);
  return d ? JSON.stringify(drExport(d), null, 2) : "";
}
window.drExportDream = async (id) => {
  const text = drJson(id),
    d = drDream(id);
  if (!text) return;
  const slug = String(d.title)
      .normalize("NFD")
      .replace(/[^\w]+/g, "-")
      .toLowerCase()
      .slice(0, 24),
    name = `sonho-${slug}.json`,
    file = new File([text], name, { type: "application/json" });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: "Meu sonho" });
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
window.drCopyDream = async (id) => {
  const text = drJson(id);
  if (!text) return;
  try {
    await navigator.clipboard.writeText("Segue o JSON do meu sonho. Siga a instrução que está dentro dele.\n\n" + text);
    toast("Copiado. Cole na IA.", "ok");
  } catch {
    toast("Não consegui copiar. Use Exportar JSON.");
  }
};
