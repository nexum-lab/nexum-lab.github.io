-- Avisos do dia (plano da manhã, dia parado, fechamento) — registro de envio para não repetir.
-- Segue o mesmo padrão das outras tabelas caverna_push_*: somente a Edge Function (service_role) usa;
-- RLS ligado sem políticas de propósito e nenhum privilégio para anon/authenticated.
create table if not exists public.caverna_push_nudge_log (
  user_id uuid not null references auth.users(id) on delete cascade,
  nudge_date date not null,
  kind text not null check (kind in ('plan', 'idle', 'close')),
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (user_id, nudge_date, kind)
);
comment on table public.caverna_push_nudge_log is
  'Somente service_role (Edge Function caverna-push-reminders). RLS ligado sem políticas de propósito.';
alter table public.caverna_push_nudge_log enable row level security;
revoke all on public.caverna_push_nudge_log from anon, authenticated;
