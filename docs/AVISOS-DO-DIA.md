# Avisos do dia no celular (02/12/2026)

Três avisos push, enviados pela Edge Function `caverna-push-reminders` (mesmo Cron de 1 minuto, mesmas
chaves VAPID) — **só saem se houver algo pendente**:

| Aviso | Padrão | Sai quando |
|---|---|---|
| Plano da manhã | 08:00 | Ainda não há prioridades definidas hoje. Cita o hábito que falhou ontem, se houver. |
| Dia parado | 14:00 | Há hábitos hoje e nenhum foi marcado. Sugere a versão mínima do primeiro hábito. |
| Fechamento da noite | 21:00 | O dia ainda não foi fechado. |

- Horário de Brasília. Cada aviso vale por até 45 min depois do horário (tolera um minuto perdido do Cron).
- Ligar/desligar e mudar o horário: **Configurações → Avisos do dia** (gravado em `payload.nudgePrefs`).
  Sem configuração, os três ficam ligados nos horários padrão.
- Exige "Ativar lembretes push" no aparelho. O aviso das 23h30 e os lembretes de hábitos continuam iguais.
- Não repete: a tabela `caverna_push_nudge_log` (user_id, data, tipo) é gravada antes do envio.

## Arquivos
- `supabase/functions/caverna-push-reminders/index.ts` — a função inteira (antes não estava no repositório; o primeiro
  commit é a versão 8 sem alterações, o seguinte mostra só o que mudou).
- `supabase/functions/caverna-push-reminders/nudges.ts` — regras puras, testadas em `tests/nudges.test.mjs`.
- `docs/supabase/2026-12-02-nudge-log.sql` — tabela de registro (já aplicada em produção).

## Reverter
- Só desligar: Configurações → Avisos do dia (por pessoa), ou republicar a função sem o bloco "Avisos do dia"
  (o commit "Registra no repositório a Edge Function…" é a versão 8 completa).
- A tabela `caverna_push_nudge_log` pode ficar; é inofensiva. Para remover: `drop table public.caverna_push_nudge_log;`.

## Conferir
```sql
select nudge_date, kind, sent_at from public.caverna_push_nudge_log order by nudge_date desc, kind limit 20;
select status_code, content, created from net._http_response order by created desc limit 5;
```
