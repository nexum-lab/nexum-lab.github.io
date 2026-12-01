-- Aplicada em produção em 2026-12-01 (migração "harden_privileges_and_policies").
-- Este arquivo é só registro: NÃO rode de novo sem conferir o estado atual do banco.

-- 1) Privilégios mínimos (RLS continua ligado)
revoke all on all tables in schema public from anon;
revoke truncate, references, trigger on all tables in schema public from authenticated;
revoke insert, update, delete on public.caverna_admins from authenticated;
revoke all on public.caverna_push_completion_log, public.caverna_push_daily_log,
  public.caverna_push_reminder_log, public.caverna_push_reminder_steps from authenticated;
revoke insert, update, delete on public.mentor_messages, public.mentor_memory, public.mentor_tasks from authenticated;
revoke delete on public.mentor_preferences from authenticated;
alter default privileges in schema public revoke all on tables from anon;

-- 2) Políticas duplicadas removidas
drop policy if exists "Users can read own CAVERNA data" on public.caverna_data;
drop policy if exists "Users can insert own CAVERNA data" on public.caverna_data;
drop policy if exists "Users can update own CAVERNA data" on public.caverna_data;
drop policy if exists "Usuário gerencia suas inscrições push" on public.caverna_push_subscriptions;

-- 3) auth.uid() avaliado uma vez por consulta
alter policy "Admin pode consultar seu próprio registro" on public.caverna_admins using (user_id = (select auth.uid()));
alter policy "Users can read own mentor messages" on public.mentor_messages using ((select auth.uid()) = user_id);
alter policy "Users can read own mentor memory" on public.mentor_memory using ((select auth.uid()) = user_id);
alter policy "Users can read own mentor tasks" on public.mentor_tasks using ((select auth.uid()) = user_id);
alter policy "Users can read own mentor preferences" on public.mentor_preferences using ((select auth.uid()) = user_id);
alter policy "Users can insert own mentor preferences" on public.mentor_preferences with check ((select auth.uid()) = user_id);
alter policy "Users can update own mentor preferences" on public.mentor_preferences
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- 4) Índice da FK
create index if not exists caverna_push_subscriptions_user_id_idx on public.caverna_push_subscriptions (user_id);

-- ---------------------------------------------------------------------------
-- DESFAZER (só se algo do app quebrar; reabre privilégios — prefira corrigir a causa):
--   grant select, insert, update, delete on public.caverna_data, public.caverna_push_subscriptions to authenticated;
--   grant select on public.caverna_admins, public.mentor_messages, public.mentor_memory, public.mentor_tasks to authenticated;
--   grant select, insert, update on public.mentor_preferences to authenticated;
-- As políticas removidas eram duplicatas das que permanecem (caverna_data_*_own e push_*_own).
