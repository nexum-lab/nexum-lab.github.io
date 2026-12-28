-- Medicação — registro de avisos enviados (para não repetir nem perder nenhum), uma linha por dose e etapa.
-- Segue o mesmo padrão das outras tabelas caverna_push_*: somente a Edge Function (service_role) usa;
-- RLS ligado sem políticas de propósito e nenhum privilégio para anon/authenticated.
create table if not exists public.caverna_push_med_log (
  user_id uuid not null references auth.users(id) on delete cascade,
  dose_date date not null,
  dose_key text not null check (char_length(dose_key) <= 90),
  stage int not null check (stage between 0 and 200),
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (user_id, dose_date, dose_key, stage)
);
comment on table public.caverna_push_med_log is
  'Somente service_role (Edge Function caverna-push-reminders). RLS ligado sem políticas de propósito.';
alter table public.caverna_push_med_log enable row level security;
revoke all on public.caverna_push_med_log from anon, authenticated;
