-- Assistente: avisos dos blocos do dia (as_<id>_s na hora, as_<id>_l com 15 min de atraso).
-- A tabela caverna_push_nudge_log só aceitava plan/idle/close; relaxa o CHECK para incluir os tipos do assistente.
-- Rode no projeto do Nexum Lab ANTES de publicar a nova versão da Edge Function caverna-push-reminders.
alter table public.caverna_push_nudge_log drop constraint if exists caverna_push_nudge_log_kind_check;
alter table public.caverna_push_nudge_log
  add constraint caverna_push_nudge_log_kind_check
  check (kind in ('plan', 'idle', 'close') or kind ~ '^as_[A-Za-z0-9_-]{1,40}_[sl]$');

-- Reverter (apaga antes os registros do assistente):
-- delete from public.caverna_push_nudge_log where kind like 'as\_%';
-- alter table public.caverna_push_nudge_log drop constraint caverna_push_nudge_log_kind_check;
-- alter table public.caverna_push_nudge_log add constraint caverna_push_nudge_log_kind_check check (kind in ('plan','idle','close'));
