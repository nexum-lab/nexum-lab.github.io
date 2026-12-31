/* NEXUM LAB — Personalizar o app: cada módulo tem uma explicação e um interruptor. Desligar só ESCONDE o módulo
   (telas, atalhos, cartões da Hoje, ＋ rápido, painel, guia) e para os avisos push dele; os dados continuam
   guardados e voltam quando você religa. A lista fica em data.modules.off (vai junto com os seus dados; a Edge
   Function lê para não mandar push de módulo desligado). Carrega depois de navhub.js. */

/* ---------- Parte 1: funções puras (testadas em tests/modulos.test.mjs) ---------- */
// Cada módulo: páginas, cartões do painel da Hoje (dp), atalhos do ＋ (quick), «quests» do placar e chaves de
// compartilhamento com amigos (share). Hoje, Explorar, Amigos, Você e Configurações ficam sempre ligados.
const MO_MODULES = [
  {
    id: "habits",
    icon: "✅",
    title: "Hábitos",
    desc: "Seus compromissos diários, com marcação, constância dos últimos 30 dias e lembretes push.",
    pages: ["habits"],
    dp: ["habitos"],
    quick: ["habit"],
    quests: ["habits"],
    share: ["streak", "habits"],
    push: "Os lembretes e as cobranças de hábitos param.",
  },
  {
    id: "training",
    icon: "💪",
    title: "Treinos",
    desc: "Fichas, execução com cronômetro de descanso, histórico e progressão de cargas.",
    pages: ["training"],
    dp: ["treino"],
    quick: ["workout"],
    quests: ["workout"],
    share: ["trainstreak", "workouts"],
  },
  {
    id: "nutrition",
    icon: "🍽️",
    title: "Alimentação e água",
    desc: "Diário alimentar com calorias e macros, banco de alimentos, refeições planejadas e meta de água.",
    pages: ["nutrition"],
    dp: ["add_food", "macros", "agua"],
    quick: ["food", "water"],
    quests: ["water"],
    share: [],
  },
  {
    id: "meds",
    icon: "💊",
    title: "Medicação",
    desc: "Remédios seus ou de outra pessoa, com aviso no horário e cobrança a cada 5 minutos até marcar.",
    pages: ["meds"],
    dp: [],
    quick: [],
    quests: [],
    share: [],
    push: "Os avisos de remédio param, inclusive a cobrança das doses.",
  },
  {
    id: "physical",
    icon: "📏",
    title: "Evolução física",
    desc: "Peso, gordura e medidas do corpo, com gráfico da evolução e histórico.",
    pages: ["physical"],
    dp: ["peso"],
    quick: [],
    quests: [],
    share: [],
  },
  {
    id: "goals",
    icon: "🎯",
    title: "Metas",
    desc: "Metas por área da vida, a Roda da vida e a ligação de cada meta com os seus hábitos.",
    pages: ["goals"],
    dp: ["metas"],
    quick: [],
    quests: [],
    share: [],
  },
  {
    id: "exec",
    icon: "⚑",
    title: "Execução",
    desc: "Projeto principal, próxima ação mínima, regras «se → então» e foco do dia.",
    pages: ["exec"],
    dp: ["execucao"],
    quick: [],
    quests: [],
    share: [],
    push: "Os avisos das regras «se → então» param.",
  },
  {
    id: "vision",
    icon: "🧭",
    title: "Plano de vida",
    desc: "Quem você quer ser, trilhas de estudo, manhã protegida, auditoria de tempo e trocas graduais.",
    pages: ["vision"],
    dp: ["plano"],
    quick: [],
    quests: [],
    share: [],
  },
  {
    id: "study",
    icon: "📖",
    title: "Estudo",
    desc: "Cursos, sessões de foco, anotações, revisões espaçadas e exportação para a IA.",
    pages: ["study"],
    dp: ["estudo"],
    quick: [],
    quests: [],
    share: ["study"],
    push: "Os avisos de revisão e o resumo semanal de estudo param.",
  },
  {
    id: "books",
    icon: "📚",
    title: "Biblioteca",
    desc: "Seus livros, páginas lidas, resenhas, mapas mentais e estantes.",
    pages: ["books"],
    dp: ["leitura"],
    quick: ["book"],
    quests: [],
    share: ["books", "booksdone", "bookpct"],
  },
  {
    id: "dream",
    icon: "✨",
    title: "Sonhos",
    desc: "Seus sonhos com imagem, compromissos e lembrete diário de visualização.",
    pages: ["dream"],
    dp: ["sonhos"],
    quick: [],
    quests: [],
    share: [],
    push: "Os lembretes de visualização dos sonhos param.",
  },
  {
    id: "gratitude",
    icon: "💛",
    title: "Gratidão",
    desc: "Um diário curto do que você agradece, com registro rápido na tela Hoje.",
    pages: ["gratitude"],
    dp: ["gratidao"],
    quick: ["gratitude"],
    quests: [],
    share: [],
  },
  {
    id: "review",
    icon: "🔁",
    title: "Revisão semanal",
    desc: "Para onde a semana foi: o que funcionou, o que travou e o ajuste da próxima.",
    pages: ["review"],
    dp: ["revisao"],
    quick: [],
    quests: [],
    share: [],
  },
  {
    id: "failures",
    icon: "↗️",
    title: "Falhas",
    desc: "Registre o que deu errado, entenda o motivo e escolha a correção.",
    pages: ["failures"],
    dp: ["falhas"],
    quick: [],
    quests: [],
    share: [],
  },
  {
    id: "screens",
    icon: "🎬",
    title: "Filmes e séries",
    desc: "O que você já viu e quer ver, com nota, resenha, pôster e listas.",
    pages: ["screens"],
    dp: [],
    quick: ["movie"],
    quests: [],
    share: ["screens", "screenreviews"],
  },
  {
    id: "games",
    icon: "🎮",
    title: "Games",
    desc: "Sua coleção de jogos: horas, nota, resenha, fila e listas, com resumo do ano.",
    pages: ["games"],
    dp: [],
    quick: ["game"],
    quests: [],
    share: ["games", "gamereviews"],
  },
  {
    id: "trophies",
    icon: "🏆",
    title: "Troféus",
    desc: "Nível e troféus da PlayStation (leitura não oficial) e conquistas da Steam, com o progresso de cada jogo.",
    pages: ["trophies"],
    dp: [],
    quick: [],
    quests: [],
    share: ["trophies"],
  },
  {
    id: "finance",
    icon: "💰",
    title: "Finanças",
    desc: "Renda, despesas, dívidas e metas, com um plano para sair do aperto.",
    pages: ["independencia"],
    dp: ["financas"],
    quick: [],
    quests: [],
    share: [],
  },
];
// Garante a forma de data.modules: só ids conhecidos, sem repetir.
function moNormalize(raw) {
  const s = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {},
    known = new Set(MO_MODULES.map((m) => m.id)),
    off = Array.isArray(s.off) ? [...new Set(s.off.map(String).filter((id) => known.has(id)))] : [];
  return { off };
}
function moIsOn(mods, id) {
  return !moNormalize(mods).off.includes(id);
}
// Página liberada? Páginas que não pertencem a nenhum módulo (Hoje, Explorar, Amigos, Você...) sempre são.
function moPageOk(mods, page) {
  const m = MO_MODULES.find((x) => x.pages.includes(page));
  return !m || moIsOn(mods, m.id);
}
function moDpOk(mods, id) {
  const m = MO_MODULES.find((x) => x.dp.includes(id));
  return !m || moIsOn(mods, m.id);
}
function moQuickOk(mods, kind) {
  const m = MO_MODULES.find((x) => x.quick.includes(kind));
  return !m || moIsOn(mods, m.id);
}
function moQuestOk(mods, id) {
  const m = MO_MODULES.find((x) => x.quests.includes(id));
  return !m || moIsOn(mods, m.id);
}
// Liga ou desliga um módulo (devolve um objeto novo; id desconhecido não muda nada).
function moSet(mods, id, on) {
  const cur = moNormalize(mods);
  if (!MO_MODULES.some((m) => m.id === id)) return cur;
  const rest = cur.off.filter((x) => x !== id);
  return { off: on ? rest : rest.concat([id]) };
}

/* ---------- Parte 2: tela e aplicação ---------- */
function moState() {
  data.modules = moNormalize(data.modules);
  return data.modules;
}
const moOn = (id) => moIsOn(typeof data === "undefined" ? null : data.modules, id);
const moPageOn = (page) => moPageOk(typeof data === "undefined" ? null : data.modules, page);
const moDpOn = (id) => moDpOk(typeof data === "undefined" ? null : data.modules, id);
const moQuickOn = (kind) => moQuickOk(typeof data === "undefined" ? null : data.modules, kind);
const moQuestOn = (id) => moQuestOk(typeof data === "undefined" ? null : data.modules, id);
// Marca o <html> com mo-off-<id>: o CSS esconde todo elemento com data-mod="<id>".
function moApply() {
  if (typeof data === "undefined") return;
  const off = moNormalize(data.modules).off,
    root = document.documentElement;
  for (const m of MO_MODULES) root.classList.toggle("mo-off-" + m.id, off.includes(m.id));
}
function moRender() {
  const root = document.getElementById("moRoot");
  if (!root || typeof data === "undefined") return;
  const off = moState().off,
    cards = MO_MODULES.map((m) => {
      const on = !off.includes(m.id);
      return (
        `<label class="card mo-card${on ? "" : " mo-off"}"><div class="mo-ic" aria-hidden="true">${m.icon}</div>` +
        `<div class="mo-txt"><strong>${esc(m.title)}</strong><p class="meta">${esc(m.desc)}</p></div>` +
        `<input type="checkbox" class="mo-sw" role="switch" aria-label="${esc(m.title)}" ${on ? "checked" : ""} data-on-change="moToggle('${m.id}',this.checked)"></label>`
      );
    }).join("");
  root.innerHTML =
    `<div class="card"><p class="meta">Escolha o que você quer usar. Ao desligar, o módulo some do app (telas, atalhos, cartões da Hoje e botão ＋) e os avisos dele param. <b>Nada é apagado</b>: tudo o que você já registrou continua guardado e volta quando você ligar de novo. Hoje, Explorar, Amigos e Você ficam sempre ligados.</p></div>` +
    `<div class="mo-list">${cards}</div>`;
}
async function moStopSharing(m) {
  if (!m.share || !m.share.length || typeof pfProfile === "undefined" || !pfProfile || !pfProfile.share) return;
  if (!m.share.some((k) => pfProfile.share[k] === true)) return;
  const next = { ...pfProfile.share };
  for (const k of m.share) next[k] = false;
  if (typeof pfApplyShare === "function") await pfApplyShare(next);
}
window.moToggle = async (id, on) => {
  const m = MO_MODULES.find((x) => x.id === id);
  if (!m) return;
  if (!on) {
    const sharing =
      m.share.length &&
      typeof pfProfile !== "undefined" &&
      pfProfile &&
      m.share.some((k) => pfProfile.share && pfProfile.share[k] === true);
    const extra = [m.push, sharing ? "Você deixa de compartilhar isto com os amigos." : ""].filter(Boolean).join(" ");
    const ok = await askConfirm(
      `Ocultar «${m.title}»? Seus dados ficam guardados e voltam quando você ligar de novo.${extra ? " " + extra : ""}`,
      { ok: "Ocultar" },
    );
    if (!ok) return moRender();
  }
  data.modules = moSet(data.modules, id, on);
  if (!on) await moStopSharing(m);
  moApply();
  save();
  moRender();
  if (typeof nvQuickRefresh === "function") nvQuickRefresh();
  toast(on ? `«${m.title}» voltou ao app.` : `«${m.title}» foi ocultado. Seus dados continuam guardados.`, "ok");
};
