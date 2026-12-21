-- Placar semanal dos amigos (etapa 3 da rede). Aplicar DEPOIS de perfil, aprovação e amigos.
-- Só números da semana saem do aparelho: sequência (dias), treinos (qtde), estudo (minutos) e % de hábitos.
-- Cargas, exercícios, peso, humor, finanças, sonhos, anotações e Mentor NUNCA entram aqui.
-- Ninguém grava direto: só pela função caverna_stats_put, que ZERA no servidor o que o dono não liberou em
-- caverna_profiles.share. A leitura (caverna_board) devolve só você + amigos aceitos e só o que cada um liberou.
create table if not exists public.caverna_weekly_stats (
  user_id uuid not null references auth.users(id) on delete cascade,
  week_start date not null,
  streak int check (streak between 0 and 100000),
  workouts int check (workouts between 0 and 100),
  study_min int check (study_min between 0 and 100000),
  habit_pct int check (habit_pct between 0 and 100),
  updated_at timestamptz not null default now(),
  primary key (user_id, week_start)
);
alter table public.caverna_weekly_stats enable row level security;
-- Cada um enxerga só a própria linha (amigos leem pela função). Sem policy de escrita: só a função grava.
drop policy if exists "caverna_weekly_stats_select" on public.caverna_weekly_stats;
create policy "caverna_weekly_stats_select" on public.caverna_weekly_stats for select to authenticated
  using (user_id = auth.uid());
drop policy if exists "caverna_require_approved" on public.caverna_weekly_stats;
create policy "caverna_require_approved" on public.caverna_weekly_stats as restrictive for all to authenticated
  using (public.caverna_is_approved()) with check (public.caverna_is_approved());

-- Grava a própria linha da semana. O que não estiver liberado no perfil vira nulo (mesmo que o app envie).
create or replace function public.caverna_stats_put(week date, streak int, workouts int, study_min int, habit_pct int) returns boolean
language plpgsql security definer set search_path = public as $$
declare sh jsonb; vis boolean; s int; w int; m int; h int;
begin
  if auth.uid() is null or not public.caverna_is_approved() then return false; end if;
  select share, visible into sh, vis from public.caverna_profiles where user_id = auth.uid();
  if not found then return false; end if;
  if week is null or week > current_date + 1 or week < current_date - 14 or extract(isodow from week) <> 1 then return false; end if;
  sh := coalesce(sh, '{}'::jsonb);
  s := case when vis and sh->>'streak' = 'true' then least(greatest(streak, 0), 100000) end;
  w := case when vis and sh->>'workouts' = 'true' then least(greatest(workouts, 0), 100) end;
  m := case when vis and sh->>'study' = 'true' then least(greatest(study_min, 0), 100000) end;
  h := case when vis and sh->>'habits' = 'true' then least(greatest(habit_pct, 0), 100) end;
  if s is null and w is null and m is null and h is null then
    delete from public.caverna_weekly_stats where user_id = auth.uid();
    return true;
  end if;
  insert into public.caverna_weekly_stats as t (user_id, week_start, streak, workouts, study_min, habit_pct, updated_at)
  values (auth.uid(), week, s, w, m, h, now())
  on conflict (user_id, week_start) do update
    set streak = excluded.streak, workouts = excluded.workouts, study_min = excluded.study_min,
        habit_pct = excluded.habit_pct, updated_at = now();
  return true;
end $$;
revoke all on function public.caverna_stats_put(date, int, int, int, int) from public, anon;
grant execute on function public.caverna_stats_put(date, int, int, int, int) to authenticated;

-- Remove tudo o que eu já enviei (usado ao desligar o último item ou excluir o perfil).
create or replace function public.caverna_stats_clear() returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return false; end if;
  delete from public.caverna_weekly_stats where user_id = auth.uid();
  return true;
end $$;
revoke all on function public.caverna_stats_clear() from public, anon;
grant execute on function public.caverna_stats_clear() to authenticated;

-- Placar: eu + amigos aceitos. Confere no momento da leitura o que cada um libera e se o perfil está visível.
create or replace function public.caverna_board(week date) returns jsonb
language plpgsql security definer set search_path = public as $$
declare res jsonb;
begin
  if auth.uid() is null or not public.caverna_is_approved() then return null; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'user_id', t.user_id,
      'streak', case when p.share->>'streak' = 'true' then t.streak end,
      'workouts', case when p.share->>'workouts' = 'true' then t.workouts end,
      'study_min', case when p.share->>'study' = 'true' then t.study_min end,
      'habit_pct', case when p.share->>'habits' = 'true' then t.habit_pct end)), '[]'::jsonb)
    into res
  from public.caverna_weekly_stats t
  join public.caverna_profiles p on p.user_id = t.user_id and p.visible
  where t.week_start = week
    and (t.user_id = auth.uid() or public.caverna_is_friend(t.user_id))
    and exists (select 1 from public.caverna_access a where a.user_id = t.user_id and a.status = 'approved');
  return res;
end $$;
revoke all on function public.caverna_board(date) from public, anon;
grant execute on function public.caverna_board(date) to authenticated;
