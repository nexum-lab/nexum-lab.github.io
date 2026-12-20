# Avisos push do assistente (20/12/2026)

A Edge Function `caverna-push-reminders` agora também avisa dos **blocos do assistente** (`payload.assistant`):

| Aviso | Quando | Não sai se |
|---|---|---|
| `as_<id>_s` — "<bloco> agora" | No horário do bloco (vale 45 min) | o bloco já foi iniciado/concluído hoje, não é dia dele, está inativo ou `assistant.push === false` |
| `as_<id>_l` — "<bloco> atrasado" | 15 min depois do horário (vale 45 min) | idem |

Blocos da Aura Parfum citam a próxima tarefa pendente ("Alvo: ..."). Ligar/desligar: Configurações → Assistente →
"Avisar por push". Os blocos só chegam ao servidor depois de **Salvar assistente** (ou de qualquer salvamento do app).
Mesmo Cron de 1 minuto, mesmo registro anti-repetição (`caverna_push_nudge_log`).

## Publicar (nesta ordem)
1. Rodar `docs/supabase/2026-12-20-nudge-log-assistente.sql` no projeto do Nexum Lab (relaxa o CHECK da coluna `kind`).
2. Publicar a função: `supabase functions deploy caverna-push-reminders --project-ref vxqufrxtkeszqvhggbgh`
   (arquivos em `supabase/functions/caverna-push-reminders/`: `index.ts` e `nudges.ts`).

Sem o passo 1, os avisos do assistente falham ao gravar no registro e não saem (os outros avisos continuam normais).

## Reverter
Republicar a versão anterior da função e, se quiser, desfazer o CHECK (comandos comentados no fim do .sql).

## Briefing da manhã e fechamento da noite (21/12/2026)
- O aviso **Plano do dia** (08:00 por padrão) ganha no fim: "Hoje: Estudo 09:00 · Aura Parfum 14:00. Alvo da Aura: ...".
- O aviso **Feche o dia** (21:00) ganha: "Blocos de hoje: 2 de 3. Amanhã começa com Estudo às 09:00."
- Na tela Hoje, o card "Agenda de hoje" lista os blocos com a situação de cada um; depois das 20h (ou com tudo feito) mostra a prévia de amanhã.
- Mesma função `caverna-push-reminders` (arquivo `nudges.ts`): precisa ser republicada para valer no push.

## Mentor com ações (21/12/2026)
- A função `caverna-mentor` recebe o resumo do assistente (`assistant.ts`): blocos de hoje com situação, Aura parada há N dias, tarefas pendentes.
- O Mentor pode terminar a resposta com `[[acao:tipo:id]]`; o app transforma em botão (iniciar/concluir bloco, abrir treinos, marcar hábito). Só aparecem botões para ids que existem nos seus dados.
- Chip novo no Mentor: "O que eu faço agora?". Precisa republicar `caverna-mentor` (arquivos `index.ts`, `finance.ts`, `assistant.ts`).
