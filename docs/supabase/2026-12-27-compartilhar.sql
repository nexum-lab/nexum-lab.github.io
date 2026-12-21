-- Compartilhar por módulo (etapa 5): sequência de dias treinados no placar e «livros já lidos» como item separado.
-- Aplicar DEPOIS do placar e das estantes. Chaves novas dentro de caverna_profiles.share (jsonb): trainstreak, booksdone.
-- Padrão para PERFIS NOVOS (definido no app): livros lendo, % de hábitos e dias treinados ligados; o resto desligado.
-- Perfis que já existem não mudam, exceto: quem já tinha «livros» ligado mantém os lidos visíveis (booksdone = true).

alter table public.caverna_weekly_stats add column if not exists train_streak int check (train_streak between 0 and 100000);

drop function if exists public.caverna_stats_put(date, int, int, int, int);
create or replace function public.caverna_stats_put(week date, streak int, workouts int, study_min int, habit_pct int, train_streak int default null) returns boolean
language plpgsql security definer set search_path = public as $$
declare sh jsonb; vis boolean; s int; w int; m int; h int; t int;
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
  t := case when vis and sh->>'trainstreak' = 'true' then least(greatest(train_streak, 0), 100000) end;
  if s is null and w is null and m is null and h is null and t is null then
    delete from public.caverna_weekly_stats where user_id = auth.uid();
    return true;
  end if;
  insert into public.caverna_weekly_stats as x (user_id, week_start, streak, workouts, study_min, habit_pct, train_streak, updated_at)
  values (auth.uid(), week, s, w, m, h, t, now())
  on conflict (user_id, week_start) do update
    set streak = excluded.streak, workouts = excluded.workouts, study_min = excluded.study_min,
        habit_pct = excluded.habit_pct, train_streak = excluded.train_streak, updated_at = now();
  return true;
end $$;
revoke all on function public.caverna_stats_put(date, int, int, int, int, int) from public, anon;
grant execute on function public.caverna_stats_put(date, int, int, int, int, int) to authenticated;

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
      'habit_pct', case when p.share->>'habits' = 'true' then t.habit_pct end,
      'train_streak', case when p.share->>'trainstreak' = 'true' then t.train_streak end)), '[]'::jsonb)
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

-- Quem já mostrava livros continua mostrando os lidos (comportamento atual preservado).
update public.caverna_profiles set share = share || '{"booksdone": true}'::jsonb
 where share->>'books' = 'true' and not (share ? 'booksdone');

-- Estante: livros lidos ('f') só entram/aparecem se o dono liberou booksdone.
create or replace function public.caverna_shelf_put(books jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
declare sh jsonb; vis boolean; b jsonb; out jsonb := '[]'::jsonb; nr int := 0; nf int := 0; st text; cv text; pc int;
begin
  if auth.uid() is null or not public.caverna_is_approved() then return false; end if;
  select share, visible into sh, vis from public.caverna_profiles where user_id = auth.uid();
  if not found then return false; end if;
  sh := coalesce(sh, '{}'::jsonb);
  if not vis or coalesce(sh->>'books', '') <> 'true' or books is null or jsonb_typeof(books) <> 'array' then
    delete from public.caverna_shelf where user_id = auth.uid();
    return true;
  end if;
  for b in select * from jsonb_array_elements(books) loop
    exit when nr + nf >= 40;
    if jsonb_typeof(b) <> 'object' or length(trim(coalesce(b->>'t', ''))) = 0 then continue; end if;
    st := case when b->>'s' = 'r' then 'r' when b->>'s' = 'f' and sh->>'booksdone' = 'true' then 'f' else null end;
    if st is null then continue; end if;
    if st = 'r' then if nr >= 10 then continue; end if; nr := nr + 1;
    else if nf >= 30 then continue; end if; nf := nf + 1; end if;
    cv := b->>'c';
    if cv is null or cv !~ '^https://(covers\.openlibrary\.org/b/(id/[0-9]+|isbn/[0-9X]+)-[SML]\.jpg(\?default=false)?|books\.google\.com/books/(content|publisher/content)\?[A-Za-z0-9_=&%.-]+)$' or length(cv) > 300
      then cv := null; end if;
    pc := case when st = 'r' and sh->>'bookpct' = 'true' and (b->>'p') ~ '^[0-9]{1,3}$' then least((b->>'p')::int, 100) end;
    out := out || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
      't', left(trim(b->>'t'), 120), 'a', left(trim(coalesce(b->>'a', '')), 80), 'c', cv, 's', st, 'p', pc)));
  end loop;
  insert into public.caverna_shelf as t (user_id, books, updated_at) values (auth.uid(), out, now())
  on conflict (user_id) do update set books = excluded.books, updated_at = now();
  return true;
end $$;
revoke all on function public.caverna_shelf_put(jsonb) from public, anon;
grant execute on function public.caverna_shelf_put(jsonb) to authenticated;

create or replace function public.caverna_shelves() returns jsonb
language plpgsql security definer set search_path = public as $$
declare res jsonb;
begin
  if auth.uid() is null or not public.caverna_is_approved() then return null; end if;
  select coalesce(jsonb_agg(jsonb_build_object('user_id', s.user_id, 'books',
      (select coalesce(jsonb_agg(case when p.share->>'bookpct' = 'true' then e else e - 'p' end), '[]'::jsonb)
         from jsonb_array_elements(s.books) e
        where e->>'s' = 'r' or (e->>'s' = 'f' and p.share->>'booksdone' = 'true')))), '[]'::jsonb)
    into res
  from public.caverna_shelf s
  join public.caverna_profiles p on p.user_id = s.user_id and p.visible and p.share->>'books' = 'true'
  where (s.user_id = auth.uid() or public.caverna_is_friend(s.user_id))
    and exists (select 1 from public.caverna_access a where a.user_id = s.user_id and a.status = 'approved');
  return res;
end $$;
revoke all on function public.caverna_shelves() from public, anon;
grant execute on function public.caverna_shelves() to authenticated;
