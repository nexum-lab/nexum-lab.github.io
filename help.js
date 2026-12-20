/* Guia "Como usar o app": tutorial por função, aberto da tela inicial, do menu Mais e da tela de login. */
const HELP_SECTIONS = [
  {
    id: "comecar",
    icon: "🚀",
    title: "Comece por aqui",
    where: "",
    what: "O Nexum Lab é o seu painel pessoal de rotina: hábitos, treino, alimentação, estudo, leitura, metas e revisão. Tudo fica salvo na sua conta e sincroniza entre aparelhos.",
    steps: [
      "Crie a conta com e-mail e senha (ou entre, se já tiver). Esqueceu a senha? Use «Recuperar senha».",
      "Instalar no iPhone: abra o endereço no Safari, toque em Compartilhar → «Adicionar à Tela de Início» → «Adicionar».",
      "Instalar no Android: abra o endereço no Chrome, toque nos três pontinhos (⋮) → «Instalar app» (ou «Adicionar à tela inicial») → «Instalar». Assim ele abre como um aplicativo, sem barra do navegador.",
      "Vá em Mais → Configurações e toque em «Ativar lembretes push» para receber avisos no celular.",
      "Em Hábitos, crie de 3 a 5 hábitos simples. É melhor começar pequeno e manter do que começar grande e desistir.",
      "Volte para Hoje todos os dias: é a tela principal, onde você marca o que fez.",
    ],
    tip: "Os botões da barra inferior levam às áreas principais. O botão «Mais» abre as demais telas. Tudo funciona igual no iPhone e no Android; a única diferença é o Modo Foco (veja a seção Assistente).",
  },
  {
    id: "hoje",
    icon: "☀️",
    title: "Hoje",
    page: "today",
    where: "Barra inferior → Hoje",
    what: "A tela do dia: seus rituais (hábitos), a água, o placar e os atalhos para tudo o que importa agora.",
    steps: [
      "Toque num ritual para marcá-lo como feito. A barra mostra quanto do dia você já concluiu.",
      "A sequência (chama no topo) conta os dias seguidos em que você cumpriu o essencial.",
      "Água: use +250 ml, +500 ml ou +1 litro. Ao bater a meta diária (3 L por padrão), o hábito de beber água é marcado sozinho. Dá para mudar a meta em «Alterar minha meta diária».",
      "O botão «Recap do mês» mostra um resumo do mês em histórias (treino, corpo e hábitos). Dá para escolher meses anteriores.",
      "Blocos do assistente, Execução e Estudo aparecem aqui quando estiverem ativos.",
    ],
    tip: "Abrir o app todo dia e marcar o que fez, mesmo que seja pouco, vale mais do que um dia perfeito isolado.",
  },
  {
    id: "habitos",
    icon: "✅",
    title: "Hábitos",
    page: "habits",
    where: "Barra inferior → Hábitos",
    what: "Onde você cria e ajusta os compromissos diários que aparecem em Hoje.",
    steps: [
      "Preencha o nome, escolha a categoria e a frequência (todos os dias ou dias específicos).",
      "Horário é opcional e serve de lembrete. A «Versão mínima» é o plano B para dias ruins (ex.: 5 min em vez de 30).",
      "Toque em «Salvar hábito». Para editar ou excluir, use os botões na lista «Seus hábitos».",
      "Iniciar um treino marca automaticamente o hábito de treino do dia.",
    ],
    tip: "Escreva a versão mínima de cada hábito. Em dia difícil, cumprir o mínimo mantém a sequência viva.",
  },
  {
    id: "metas",
    icon: "🎯",
    title: "Metas e Roda da vida",
    page: "goals",
    where: "Mais → Metas",
    what: "Avalie as áreas da vida e ligue cada meta aos hábitos que a sustentam.",
    steps: [
      "Em «Avaliar minhas áreas», dê uma nota de 0 a 10 para cada área (Saúde, Carreira, Finanças, Relações, Mente, Lazer) e salve. Seja honesto: só você vê.",
      "Em «Nova meta», escreva o que quer conquistar, a área, um prazo opcional e o menor próximo passo possível.",
      "Marque os hábitos que sustentam a meta. Assim o progresso dela acompanha seus hábitos.",
    ],
    tip: "A roda mostra onde você está mais fraco. Escolha no máximo uma ou duas áreas para melhorar por vez.",
  },
  {
    id: "corpo",
    icon: "💪",
    title: "Corpo: evolução, alimentação e treino",
    page: "training",
    where: "Barra inferior → Corpo",
    what: "Três áreas: Treino (fichas e execução), Alimentação (diário, calorias e macros) e Evolução física (peso e medidas).",
    steps: [
      "Treino: crie uma ficha em «Criar uma ficha» (dias, exercícios, séries, repetições, carga e descanso). Em «Treino», toque em «Iniciar este treino»; o cronômetro de descanso corre sozinho entre as séries. Ao finalizar, o treino vai para o Histórico e a Progressão.",
      "Treino avulso: registre uma sessão sem ficha, ou carregue os exercícios de uma ficha existente.",
      "Alimentação: escolha o dia, toque em «Adicionar alimento», busque na base TACO ou leia o código de barras. Defina suas metas de calorias e macros em «Metas».",
      "Evolução física: em «Nova avaliação», só a data é obrigatória. Registre peso, gordura e medidas quando quiser e veja o gráfico no tempo.",
    ],
    tip: "Você pode importar fichas de treino em JSON no botão «Importar JSON» da tela de fichas.",
  },
  {
    id: "execucao",
    icon: "⚑",
    title: "Execução: um projeto por vez",
    page: "exec",
    where: "Mais → Execução",
    what: "Uma tela para você não se dispersar: um projeto principal, rotina com horário e um placar do dia.",
    steps: [
      "Defina seu projeto principal. Ideias novas vão para o «estacionamento», sem tirar o foco.",
      "Trocar de projeto só é permitido no dia da revisão semanal. Isso evita começar dez coisas e terminar nenhuma.",
      "Aplique uma rotina pronta (turno da noite ou dia normal) e ajuste os horários dos blocos.",
      "Defina a «próxima ação» do projeto e crie regras do tipo «se acontecer X, então faço Y».",
      "O botão «Dia difícil» reduz o dia ao essencial, sem quebrar a sequência.",
    ],
    tip: "O placar diário avalia sono, treino, projeto e foco. Olhe o placar da semana, não só o de hoje.",
  },
  {
    id: "estudo",
    icon: "✎",
    title: "Estudo",
    page: "study",
    where: "Mais → Estudo",
    what: "Cada curso tem uma página própria, com módulos, aulas, anotações, mapas mentais e exportação para uma IA montar seu questionário.",
    steps: [
      "Em «Novo curso», informe o nome e responda «É para concurso?». Se sim, informe concurso, banca e data da prova. O curso abre numa página exclusiva.",
      "Cadastre módulos e aulas com módulo, professor e assunto tratado.",
      "Toque em «Estudar agora» para uma sessão com cronômetro e Modo Foco. Durante a sessão, anote, liste os tópicos, escreva um resumo e envie o mapa mental (foto do caderno ou arquivo).",
      "Ao concluir uma aula, recorde sem olhar e defina uma ação prática. O app agenda revisões em 1, 3 e 7 dias.",
      "Em «Exportar para uma IA», gere o JSON do curso (inclui os mapas em imagem) e cole numa IA para ela criar um questionário ou prova.",
      "Matérias de concurso têm checklist do edital: cole os tópicos e marque o que já estudou.",
    ],
    tip: "O «Resumo da semana», na lista de cursos, exporta um JSON da semana por matéria, ótimo para fechar o domingo.",
  },
  {
    id: "sonhos",
    icon: "✨",
    title: "Sonhos",
    page: "dream",
    where: "Mais → Sonhos",
    what: "Um espaço para descrever cada sonho com todos os detalhes, como na lei da atração, e visualizá-lo todos os dias.",
    steps: [
      "Toque em «Novo sonho», dê um nome (ex.: Minha casa dos sonhos) e escolha a categoria.",
      "Responda às perguntas no presente, como se já tivesse acontecido: o que você vê, ouve, cheira e sente, quem está com você e como é um dia nessa realidade. Cada categoria tem perguntas específicas.",
      "Toque em «Exportar JSON» ou «Copiar para a IA» e cole numa IA para ela criar a imagem do seu sonho.",
      "Envie a imagem de volta em «Enviar imagem». Ela aparece no topo do sonho e no lembrete diário.",
      "Em «O que eu me comprometo a fazer», liste as ações concretas, com prazo se quiser, e marque conforme cumprir.",
      "Em Hoje, o card «Visualize seu sonho» mostra a imagem e o próximo compromisso. Toque em «Visualizei» para manter a sequência. Os lembretes push avisam de manhã e à noite (ajuste os horários em Sonhos → Lembretes).",
    ],
    tip: "Visualizar por 2 minutos, com emoção, todos os dias, vale mais do que uma hora uma vez por mês.",
  },
  {
    id: "biblioteca",
    icon: "📚",
    title: "Biblioteca",
    page: "books",
    where: "Mais → Biblioteca",
    what: "Controle de leitura: livro atual, páginas, sessões de leitura com foco e notas por livro.",
    steps: [
      "Em «Adicionar livro», informe título, autor, páginas e status (Lendo agora, Na fila, Concluído). A capa é buscada sozinha; o ISBN ajuda.",
      "Inicie o Modo Foco de leitura, leia e finalize informando as páginas lidas.",
      "Em «Insights», registre ideias do livro e envie mapas mentais.",
    ],
    tip: "Ler 10 páginas por dia já fecha dezenas de livros por ano. O app mostra seu ritmo.",
  },
  {
    id: "assistente",
    icon: "🤖",
    title: "Assistente e Modo Foco",
    page: "settings",
    where: "Mais → Configurações → Assistente",
    what: "Blocos de tempo do dia (estudo, leitura, treino, projeto, sono). Ao iniciar um bloco, o app abre um atalho do iPhone que liga o Modo Foco.",
    steps: [
      "Em Configurações → Assistente, ajuste seus blocos e horários e toque em «Salvar assistente».",
      "iPhone: abra o app Atalhos → «+» → ação «Definir Foco» (escolha o Foco e «Ativar»). Dê ao atalho o mesmo nome do campo no app (ex.: Foco Estudo).",
      "Android: o app não liga o Não Perturbe sozinho. Ative o modo manualmente (Configurações → Bem-estar digital / Modos e rotinas → Não perturbe ou Modo de foco), ou crie uma rotina no app «Modos e Rotinas» (Samsung) ou «Bixby Routines» que ligue o modo no horário do bloco. Os avisos do app continuam funcionando.",
      "Ative os lembretes push para o assistente avisar na hora de cada bloco e cobrar quando você deixar passar.",
      "O botão «Inverter o dia» ajusta a rotina para quem trabalha à noite.",
    ],
    tip: "Um site não consegue ligar o Modo Foco do celular sozinho. No iPhone o atalho resolve; no Android use o Não perturbe ou uma rotina do aparelho.",
  },
  {
    id: "mentor",
    icon: "🕯️",
    title: "Mentor",
    page: "mentor",
    where: "Barra inferior → Mentor",
    what: "Uma conversa franca que cobra e orienta. Escreva o que está travando e receba uma resposta direta.",
    steps: [
      "Abra Mentor e escreva o que você precisa enfrentar hoje.",
      "Use o botão de recarregar (↻) para começar uma nova conversa.",
      "Na Revisão semanal, o botão «Pedir análise ao Mentor» usa seus números da semana.",
    ],
    tip: "Quanto mais específico você for, mais útil é a resposta.",
  },
  {
    id: "revisao",
    icon: "🔁",
    title: "Revisão semanal e Falhas",
    page: "review",
    where: "Mais → Revisão semanal / Falhas",
    what: "A Revisão mostra para onde a semana foi e define a prioridade da próxima. Falhas ajuda a aprender com o que deu errado.",
    steps: [
      "Revisão: veja hábitos por dia e padrões dos últimos 60 dias, responda o que funcionou, o que travou e qual é a única prioridade da próxima semana. Salve.",
      "Falhas: registre o que aconteceu, a área, por que aconteceu e qual será a correção. O histórico mostra padrões repetidos.",
    ],
    tip: "Faça a revisão sempre no mesmo dia da semana (por exemplo, domingo à noite).",
  },
  {
    id: "gratidao",
    icon: "♡",
    title: "Gratidão",
    page: "gratitude",
    where: "Mais → Gratidão",
    what: "Um diário curto para lembrar do que foi bom.",
    steps: ["Escolha a data, escreva «Hoje sou grato por…» e toque em «Guardar no diário»."],
    tip: "Uma frase por dia já muda o foco da sua semana.",
  },
  {
    id: "financas",
    icon: "💰",
    title: "Finanças",
    page: "independencia",
    where: "Barra inferior → Finanças",
    what: "Gestão pessoal do dinheiro e dos seus planos.",
    steps: [
      "Toque em «Criar projeto», dê um nome e uma descrição.",
      "Cada projeto é seu: nenhum vem pronto. Acompanhe seus planos dentro dele.",
    ],
    tip: "Comece com um único projeto financeiro claro, como reserva de emergência.",
  },
  {
    id: "config",
    icon: "⚙️",
    title: "Configurações e dados",
    page: "settings",
    where: "Mais → Configurações",
    what: "Lembretes, avisos do dia, cores do app e backup dos seus dados.",
    steps: [
      "Lembretes: toque em «Permitir notificações» e depois em «Ativar lembretes push» (uma vez em cada aparelho). No iPhone, as notificações só funcionam com o app instalado na Tela de Início (iOS 16.4 ou mais novo). No Android funcionam também no Chrome, mas instalar o app é mais confiável.",
      "Avisos do dia: escolha quais mensagens quer receber e em que horário (horário de Brasília).",
      "Cores do app: monte seu tema e toque em «Aplicar».",
      "Dados: «Exportar dados» baixa um backup .json; «Importar dados» restaura um backup.",
    ],
    tip: "Faça um backup de vez em quando. Seus dados também ficam sincronizados na conta.",
  },
];
function helpMatches(sec, q) {
  const t = String(q || "")
    .trim()
    .toLowerCase();
  if (!t) return true;
  return (sec.title + " " + sec.what + " " + sec.steps.join(" ") + " " + (sec.tip || "")).toLowerCase().includes(t);
}
let helpQuery = "";
function helpHtml(openId) {
  const shell = document.getElementById("appShell"),
    logged = !!shell && getComputedStyle(shell).display !== "none",
    list = HELP_SECTIONS.filter(
      (s) =>
        (s.id !== "mentor" || (typeof adminAuthorized !== "undefined" && adminAuthorized)) && helpMatches(s, helpQuery),
    );
  return (
    `<div class="hp-head"><div><span class="as-eyebrow">GUIA</span><h2>Como usar o app</h2></div>` +
    `<button type="button" class="small rc-close" data-on-click="helpClose()" aria-label="Fechar">✕</button></div>` +
    `<input type="search" class="hp-search" placeholder="Buscar uma função (ex.: água, treino, estudo)" value="${esc(helpQuery)}" data-on-change="helpSearch(this.value)">` +
    (list.length
      ? list
          .map(
            (s) =>
              `<details class="hp-sec" id="hp-${s.id}"${s.id === openId || (helpQuery && list.length < 4) ? " open" : ""}><summary><span class="hp-ico" aria-hidden="true">${s.icon}</span><b>${esc(s.title)}</b></summary>` +
              (s.where ? `<small class="meta">📍 ${esc(s.where)}</small>` : "") +
              `<p>${esc(s.what)}</p><ol>${s.steps.map((t) => `<li>${esc(t)}</li>`).join("")}</ol>` +
              (s.tip ? `<p class="hp-tip">💡 ${esc(s.tip)}</p>` : "") +
              (s.page && logged
                ? `<button type="button" class="small primary" data-on-click="helpGo('${s.page}')">Abrir esta área ›</button>`
                : "") +
              `</details>`,
          )
          .join("")
      : '<p class="meta">Nada encontrado. Tente outra palavra.</p>')
  );
}
window.helpOpen = (id) => {
  const box = document.getElementById("helpOverlay");
  if (!box) return;
  helpQuery = "";
  box.innerHTML = helpHtml(id || "comecar");
  box.classList.remove("hidden");
  box.scrollTop = 0;
};
window.helpClose = () => document.getElementById("helpOverlay").classList.add("hidden");
window.helpSearch = (v) => {
  helpQuery = String(v || "");
  const box = document.getElementById("helpOverlay");
  box.innerHTML = helpHtml("");
  const inp = box.querySelector(".hp-search");
  if (inp) inp.focus();
};
window.helpGo = (page) => {
  helpClose();
  if (typeof showPage === "function") showPage(page);
  window.scrollTo(0, 0);
};
