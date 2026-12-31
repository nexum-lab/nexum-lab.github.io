/* Guia "Como usar o app": tutorial por função, aberto da tela inicial, da aba Você e da tela de login. */
const HELP_SECTIONS = [
  {
    id: "navegacao",
    icon: "🧭",
    title: "Como navegar",
    where: "Barra de baixo",
    what: "A barra tem cinco lugares: Hoje, Explorar, ＋, Amigos e Você. Nada fica escondido: Explorar mostra todas as telas do app.",
    steps: [
      "«Hoje» é o seu dia. Na fileira de atalhos no topo estão as telas que você fixou; toque em ✎ para mudar.",
      "«Explorar» lista tudo, por grupo (Rotina, Corpo, Mente, Lazer, Dinheiro), com busca. Toque em «✎ Editar fixados» e marque ⭐ até 6 telas.",
      "O botão ＋ registra rápido: alimento, água, treino, hábito, livro, filme, jogo ou gratidão.",
      "«Amigos» mostra um selo vermelho quando chega um pedido ou recado.",
      "«Você» é o seu perfil: números, diários, Finanças, Configurações, Como usar e Sair. Sua foto no topo leva para lá também.",
    ],
    tip: "Procurando algo? Abra Explorar e digite o nome na busca.",
  },
  {
    id: "comecar",
    icon: "🚀",
    title: "Comece por aqui",
    where: "",
    what: "O Nexum Lab é o seu painel pessoal de rotina: hábitos, treino, alimentação, estudo, leitura, metas e revisão. Tudo fica salvo na sua conta e sincroniza entre aparelhos.",
    steps: [
      "Crie a conta com e-mail e senha (ou entre, se já tiver). Esqueceu a senha? Use «Recuperar senha».",
      "Conta nova espera a aprovação do administrador: aparece «Aguardando aprovação» até ela ser liberada. Depois, toque em «Verificar de novo».",
      "Na primeira vez, as boas-vindas perguntam seu nome, 3 hábitos, meta de água, treinos por semana, hora de dormir, dados para calcular suas calorias e o perfil. Dá para pular qualquer etapa e refazer depois em Configurações.",
      "Instalar no iPhone: abra o endereço no Safari, toque em Compartilhar → «Adicionar à Tela de Início» → «Adicionar».",
      "Instalar no Android: abra o endereço no Chrome, toque nos três pontinhos (⋮) → «Instalar app» (ou «Adicionar à tela inicial») → «Instalar». Assim ele abre como um aplicativo, sem barra do navegador.",
      "Vá em Você → Configurações e toque em «Ativar lembretes push» para receber avisos no celular.",
      "Em Hábitos, crie de 3 a 5 hábitos simples. É melhor começar pequeno e manter do que começar grande e desistir.",
      "Volte para Hoje todos os dias: é a tela principal, onde você marca o que fez.",
    ],
    tip: "Conta sem uso por mais de 10 dias pode receber um aviso do administrador. Toque em «Continuar usando» no banner da tela Hoje para manter a conta; sem resposta em 3 dias, ela é bloqueada (nada é apagado, e o administrador pode reativar). Os botões da barra inferior levam às áreas principais. O botão «Mais» abre as demais telas. Tudo funciona igual no iPhone e no Android; a única diferença é o Modo Foco (veja a seção Assistente).",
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
      "Com a meta de calorias calculada, a linha «Calorias de hoje» mostra quanto você já registrou no diário alimentar.",
      "Blocos do assistente, Execução e Estudo aparecem aqui quando estiverem ativos. Conta nova começa sem blocos: crie os seus em Configurações → Assistente.",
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
    where: "Explorar → Metas",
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
      "Alimentação: escolha o dia, toque em «Adicionar alimento», busque na base TACO, no catálogo brasileiro (Mc Quarteirão, coxinha, pizza, açaí… com valores aproximados) ou nos seus alimentos salvos; para produtos de mercado use «Buscar em produtos industrializados» ou leia o código de barras. O que você cadastra à mão fica salvo em «Meus alimentos».",
      "Calorias automáticas: no topo de Alimentação, informe sexo, idade, altura, peso (já vem do último registro em Evolução física), nível de atividade e objetivo (perder peso, manter ou ganhar massa). O app calcula sua taxa metabólica basal, o gasto diário, a meta de calorias e os macros, e usa isso nas barras do diário. Toque em «Refazer cálculo» quando mudar de objetivo. Você ainda pode ajustar os números à mão em «Metas».",
      "Esforço e Story do treino: ao finalizar, escolha o nível de esforço (1 a 10). Em «Story de treino», monte uma imagem com duração, volume, séries e esforço (veja a seção Stories).",
      "Evolução física: em «Nova avaliação», só a data é obrigatória. Registre peso, gordura e medidas quando quiser e veja o gráfico no tempo.",
    ],
    tip: "As calorias são uma estimativa educativa (fórmula de Mifflin-St Jeor); nutricionista ou médico ajustam melhor para o seu caso. Você pode importar fichas de treino em JSON no botão «Importar JSON».",
  },
  {
    id: "execucao",
    icon: "⚑",
    title: "Execução: um projeto por vez",
    page: "exec",
    where: "Explorar → Execução",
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
    where: "Explorar → Estudo",
    what: "Cada curso tem uma página própria, com módulos, aulas, anotações, mapas mentais e exportação para uma IA montar seu questionário.",
    steps: [
      "Em «Novo curso», informe o nome e responda «É para concurso?». Se sim, informe concurso, banca e data da prova. O curso abre numa página exclusiva.",
      "Cadastre módulos e aulas com módulo, professor e assunto tratado.",
      "Toque em «Estudar agora» para uma sessão com cronômetro e Modo Foco. Durante a sessão, anote, liste os tópicos, escreva um resumo e envie o mapa mental (foto do caderno ou arquivo).",
      "Ao concluir uma aula, recorde sem olhar e defina uma ação prática. O app agenda revisões em 1, 3 e 7 dias.",
      "Em «Exportar para uma IA», gere o JSON do curso (inclui os mapas em imagem) e escolha o que a IA deve gerar (mapa mental, questionário ou os dois) e cole o JSON numa IA. O pedido já vai escrito dentro do arquivo. O botão «PDF das minhas anotações» gera um resumo para reler e relembrar o conteúdo.",
      "Matérias de concurso têm checklist do edital: cole os tópicos e marque o que já estudou.",
    ],
    tip: "O «Resumo da semana», na lista de cursos, exporta um JSON da semana por matéria, ótimo para fechar o domingo.",
  },
  {
    id: "sonhos",
    icon: "✨",
    title: "Sonhos",
    page: "dream",
    where: "Explorar → Sonhos",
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
    where: "Explorar → Biblioteca",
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
    where: "Você → Configurações → Assistente",
    what: "Blocos de tempo do dia (estudo, leitura, treino, projeto, sono). Ao iniciar um bloco, o app abre um atalho do iPhone que liga o Modo Foco.",
    steps: [
      "Em Configurações → Assistente, toque em «+ Novo bloco», defina nome, horário e dias, e toque em «Salvar assistente». Conta nova começa sem blocos.",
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
    where: "Explorar → Revisão semanal / Falhas",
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
    where: "Explorar → Gratidão",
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
    id: "visao",
    icon: "🧭",
    title: "Plano de vida",
    page: "vision",
    where: "Explorar → Plano de vida",
    what: "Organize a rotina em torno de quem você quer ser: visão de longo prazo, trilhas de estudo, manhã protegida, auditoria de tempo e trocas graduais.",
    steps: [
      "Em «Quem eu quero ser», escreva onde quer estar daqui a alguns anos. Em «Trilhas de estudo», crie uma trilha por habilidade, ligue a um curso de Estudo e defina a meta de minutos da semana. Guarde playlists e perfis de referência (links https) em cada trilha.",
      "«Manhã protegida»: marque «Sem celular ao acordar» e os demais itens. O cartão aparece na tela Hoje de manhã e conta os dias seguidos.",
      "«Auditoria de tempo»: uma vez por semana (o app lembra no domingo), marque o que mais roubou seu tempo, escreva o que vai cortar e o que fará no lugar e toque em «Virar troca gradual».",
      "«Trocas graduais»: marque a troca todo dia. Só depois de uma boa semana (5 de 7 dias) o app sugere subir 5 minutos.",
    ],
    tip: "Tudo fica no seu aparelho e na sua conta. Nada disso é compartilhado com amigos.",
  },
  {
    id: "medicacao",
    icon: "💊",
    title: "Medicação",
    page: "meds",
    where: "Explorar → Corpo → Medicação",
    what: "Cadastre remédios seus ou de outra pessoa, com dose, horários e estoque. O app avisa no horário e cobra a cada 5 minutos até você marcar.",
    steps: [
      "Em «Novo remédio», informe o nome, a dose, quantos comprimidos por vez, os horários e os dias da semana. Para dar o remédio a outra pessoa, escreva o nome dela em «Para quem».",
      "No horário chega um push. Marque «Tomei» (ou «Dei»), «Adiar 15 min» ou «Pular hoje» na tela Hoje ou na tela Medicação. Enquanto você não marcar, o aviso se repete a cada 5 minutos, por até 1 hora.",
      "Informe o estoque para o app descontar a cada dose e avisar quando restarem poucos dias.",
    ],
    tip: "Ative as notificações em Configurações. É um lembrete, não orientação médica. Remédios nunca são compartilhados com amigos; se quiser, esconda o nome do remédio no aviso.",
  },
  {
    id: "jogos",
    icon: "🎮",
    title: "Games",
    page: "games",
    where: "Explorar → Games",
    what: "Sua coleção de jogos: plataforma, horas, nota de 0,5 a 5 estrelas, resenha curta, fila e listas, com um resumo do ano.",
    steps: [
      "Toque em «＋ Adicionar», use «Buscar pelo título» para trazer capa e ano (ou digite à mão) e escolha a situação: jogando, zerado, 100%, fila, pausado ou abandonei.",
      "As abas separam Jogando, Zerados, Fila, Todos e Listas. Toque numa capa para editar, excluir ou criar um Story.",
      "«📸 Story» gera uma imagem 9:16 «ZEREI UM JOGO» com capa, horas, nota e resenha para o Instagram (o app não posta sozinho).",
      "«🎁 Meu recap» monta cartas do mês ou do ano com seus jogos zerados (jogo do mês, horas, plataforma e gênero favoritos) e um perfil gamer divertido. É calculado no aparelho e você pode postar cada carta como Story.",
      "O cartão «Mostrar para amigos» começa ligado em perfis novos: amigos aceitos veem jogando, zerados e 100%, com nota, horas e capa. As resenhas têm um interruptor separado. Fila, pausados e abandonados nunca são compartilhados.",
    ],
    tip: "Cada lista tem o próprio «Mostrar para amigos» (desligado). Amigos veem só jogos/títulos já jogados ou vistos e podem copiar um para a própria fila.",
  },
  {
    id: "telas",
    icon: "🎬",
    title: "Filmes e séries",
    page: "screens",
    where: "Explorar → Filmes e séries",
    what: "Um diário estilo Letterboxd: o que você assistiu, nota de 0,5 a 5 estrelas, resenha curta, séries em andamento, «quero ver» e listas.",
    steps: [
      "Toque em «＋ Adicionar», escolha Filme ou Série, escreva o título, a nota e (se quiser) uma resenha de até 280 caracteres.",
      "Dentro do formulário, «Buscar pelo título» traz título, ano e pôster automaticamente. Se não achar, é só digitar à mão.",
      "As abas separam Filmes, Séries, «Quero ver» e Listas. Toque num cartão para editar, excluir ou criar um Story.",
      "«📸 Story» gera uma imagem 9:16 com a nota e a resenha para compartilhar no Instagram (o app não posta sozinho).",
      "O cartão «Mostrar para amigos» (no topo) começa desligado: amigos só veem título, nota e pôster do que você liberar. As resenhas têm um interruptor separado. «Quero ver» e abandonados nunca são compartilhados.",
    ],
    tip: "Cada lista tem o próprio «Mostrar para amigos» (desligado). Amigos veem só jogos/títulos já jogados ou vistos e podem copiar um para a própria fila.",
  },
  {
    id: "amigos",
    icon: "👥",
    title: "Amigos",
    page: "friends",
    where: "aba Amigos",
    what: "Adicione pessoas pelo @ e veja quem são seus amigos no Nexum Lab. Também tem o «Placar da semana»: sequência, treinos, estudo e % de hábitos (segunda a domingo).",
    steps: [
      "Primeiro crie seu perfil em Configurações (@, nome e foto ou avatar). Sem perfil não dá para adicionar nem ser encontrado.",
      "Na aba Amigos, digite o @ exato ou o e-mail completo da pessoa e toque em «Buscar». Não existe busca por nome nem por parte do e-mail: ela só aparece se você souber o dado exato e se o perfil dela estiver visível. Quem preferir pode desligar a busca por e-mail em «Meu mural e perfil».",
      "Toque em «Enviar pedido». Quem recebe vê um aviso na tela Hoje e escolhe «Aceitar», «Recusar» ou «Bloquear».",
      "«Convidar por link» copia ou compartilha um convite com o seu @. Quem abrir o link já cai na aba Amigos com você buscado.",
      "O «Placar da semana» mostra você e seus amigos em 4 abas (Sequência, Treinos, Estudo, Hábitos). Só entra quem liberou o item. Cada controle fica no módulo (cartão «Mostrar para amigos» em Hábitos, Treino, Estudo e Biblioteca); em perfis novos já vêm ligados só livros que estou lendo, % de hábitos e dias treinados. Não há nota geral nem ranking de «pior».",
      "Só o número da semana é enviado (nunca cargas, exercícios, peso, humor, finanças, sonhos ou anotações). Desligou o item, o número some do servidor na hora.",
      "«Estantes» mostra os livros que seus amigos estão lendo e já leram (título, autor e capa; a % lida só se a pessoa liberar). Os controles ficam no cartão «Mostrar para amigos» da Biblioteca (lendo, já li e % lida). Insights, anotações, sessões de leitura e a fila nunca são compartilhados.",
      "Em «Meus amigos», toque em «Ver perfil» para abrir a página do amigo: o que ele liberou (semana, livros, atividades recentes). Lá você reage com 🔥 💪 👏 ❤️ nas atividades e deixa uma mensagem motivadora (frase pronta ou até 140 caracteres, sem links).",
      "«👀 Como meus amigos me veem» mostra uma prévia do seu perfil como seus amigos aceitos o enxergam. «Meu mural e perfil» mostra as mensagens que você recebeu, deixa apagar qualquer uma, deixa reagir com um emoji (só quem escreveu vê a reação) e tem a opção «Não receber mensagens». Remover ou bloquear alguém apaga as mensagens entre vocês.",
      "Em «Meus amigos» dá para «Remover» ou «Bloquear». Quem é bloqueado não te encontra nem consegue pedir amizade, e você pode desbloquear depois.",
    ],
    tip: "Amigos veem foto, nome, @, bio e só os números da semana que você liberar. Finanças, sonhos, anotações, cargas, peso, humor e Mentor nunca são compartilhados. Limites: 50 amigos e 20 pedidos pendentes.",
  },
  {
    id: "stories",
    icon: "📸",
    title: "Stories e legendas",
    where: "Biblioteca, Treino, Constância, Estudo e Sonhos",
    what: "Imagens prontas para postar nos Stories do Instagram, com a marca Nexum Lab. Nada é publicado sozinho: você escolhe, vê a prévia e compartilha.",
    steps: [
      "Livro: em Biblioteca, toque em «Story» no livro. Treino: em Treino → «Story de treino», escolha uma sessão (pode ser antiga) ou aceite a sugestão ao finalizar o treino.",
      "Sequência: em Hoje → Constância, «Story da sequência». Semana: em Revisão, «Story da semana». Recorde: ao bater uma carga recorde, «Story do recorde». Estudo: ao concluir uma sessão de 15 minutos ou mais, ou pelo botão ao lado do estudo da semana. Sonho: no detalhe do sonho.",
      "Para pôr uma foto da galeria ou da câmera, use «Escolher da galeria» ou «Tirar foto». A foto só entra na imagem e não é guardada no app.",
      "Escolha a moldura (roxo, verde ou fogo) e toque em «Compartilhar no Story», ou «Salvar imagem». Na tela de compartilhar, escolha Instagram (Stories).",
      "«Copiar legenda» deixa um texto pronto para colar no post.",
    ],
    tip: "Finanças, dados pessoais e o Mentor nunca aparecem nos Stories.",
  },
  {
    id: "admin",
    icon: "🛡️",
    title: "Administração: contas",
    page: "admin",
    where: "Você → Administração",
    what: "Só a administradora vê esta área. Aprova cadastros novos e cuida das contas que ficaram sem uso.",
    steps: [
      "Cadastros novos: cada conta criada espera sua decisão. Toque em «Aprovar» ou «Recusar»; um aviso aparece na tela Hoje quando houver pedidos.",
      "Contas e inatividade: a lista mostra o último acesso de cada conta, as mais paradas primeiro. Com 10 dias ou mais sem uso você recebe um push e um aviso na tela Hoje.",
      "«Manter» recomeça a contagem. «Avisar» envia a sua mensagem (push e banner) com 3 dias de prazo: se a pessoa tocar em «Continuar usando», o aviso some; se não, a conta é bloqueada automaticamente.",
      "«Bloquear» tira o acesso na hora, e «Reativar» devolve. Bloquear não apaga nada. Excluir uma conta de vez é só pelo painel de contas, com confirmação dupla.",
    ],
    tip: "Sua conta de administradora não entra nessas regras, e o Mentor continua exclusivo dela.",
  },
  {
    id: "config",
    icon: "⚙️",
    title: "Configurações e dados",
    page: "settings",
    where: "Você → Configurações",
    what: "Lembretes, avisos do dia, cores do app e backup dos seus dados.",
    steps: [
      "Lembretes: toque em «Permitir notificações» e depois em «Ativar lembretes push» (uma vez em cada aparelho). No iPhone, as notificações só funcionam com o app instalado na Tela de Início (iOS 16.4 ou mais novo). No Android funcionam também no Chrome, mas instalar o app é mais confiável.",
      "Avisos do dia: escolha quais mensagens quer receber e em que horário (horário de Brasília).",
      "Hora de dormir: informe em «Avisos do dia». O resumo do dia chega 30 minutos antes de dormir e o «Feche o dia», 1 hora antes (quem trabalha à noite pode usar um horário de manhã). Sem horário, o resumo sai às 23:30.",
      "Meu perfil: escolha seu @, nome, bio e foto (ou um avatar). Em perfis novos, o que os amigos aceitos veem começa ligado (você desliga em cada módulo, ou em «Parar de compartilhar tudo»), e finanças, sonhos, anotações, cargas, peso, humor e Mentor nunca são compartilhados.",
      "«Refazer a configuração inicial» abre de novo as boas-vindas.",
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
        (!["mentor", "admin"].includes(s.id) || (typeof adminAuthorized !== "undefined" && adminAuthorized)) &&
        (!s.page || typeof moPageOn !== "function" || moPageOn(s.page)) &&
        helpMatches(s, helpQuery),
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
