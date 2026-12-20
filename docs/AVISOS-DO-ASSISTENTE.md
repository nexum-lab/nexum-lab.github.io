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
