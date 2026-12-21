-- Listas compartilhadas de filmes/séries e jogos (Fase 4 da rede).
-- Aplicar DEPOIS de jogos. Cada lista tem o próprio interruptor «Mostrar para amigos» (desligado por padrão, no app).
-- Só vão título, ano, capa e nota; resenha, fila, pausados e abandonados NUNCA saem do aparelho.
-- Só o servidor grava, pela função caverna_lists_put (valida tudo e apaga se o perfil está invisível).
create table if not exists public.caverna_lists (
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('screens', 'games')),
  lists jsonb not null default '[]'::jsonb check (jsonb_typeof(lists) = 'array' and jsonb_array_length(lists) <= 10),
  updated_at timestamptz not null default now(),
  primary key (user_id, kind)
);
alter table public.caverna_lists enable row level security;

-- lists = [{n nome, i: [{t título, y ano, r nota 1..10, c capa, k 'm'|'s' (filmes) ou l plataforma (jogos)}]}]
create or replace function public.caverna_lists_put(kind text, lists jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
declare vis boolean; l jsonb; b jsonb; its jsonb; out jsonb := '[]'::jsonb; nl int := 0; ni int; nm text; cv text; r int; y int; k text; pl text; o jsonb;
begin
  if auth.uid() is null or not public.caverna_is_approved() then return false; end if;
  if kind is null or kind not in ('screens', 'games') then return false; end if;
  select visible into vis from public.caverna_profiles where user_id = auth.uid();
  if not found then return false; end if;
  if not vis or lists is null or jsonb_typeof(lists) <> 'array' then
    delete from public.caverna_lists x where x.user_id = auth.uid() and x.kind = caverna_lists_put.kind;
    return true;
  end if;
  for l in select * from jsonb_array_elements(lists) loop
    exit when nl >= 10;
    if jsonb_typeof(l) <> 'object' or jsonb_typeof(l->'i') <> 'array' then continue; end if;
    nm := left(regexp_replace(trim(coalesce(l->>'n', '')), '[[:cntrl:]]', ' ', 'g'), 40);
    if length(nm) = 0 then continue; end if;
    its := '[]'::jsonb; ni := 0;
    for b in select * from jsonb_array_elements(l->'i') loop
      exit when ni >= 40;
      if jsonb_typeof(b) <> 'object' or length(trim(coalesce(b->>'t', ''))) = 0 then continue; end if;
      r := case when (b->>'r') ~ '^[0-9]{1,2}$' and (b->>'r')::int between 1 and 10 then (b->>'r')::int end;
      y := case when (b->>'y') ~ '^[0-9]{4}$' and (b->>'y')::int between 1880 and 2100 then (b->>'y')::int end;
      cv := b->>'c'; k := null; pl := null;
      if kind = 'screens' then
        if cv is null or cv !~ '^https://image\.tmdb\.org/t/p/(w[0-9]{2,3}|original)/[A-Za-z0-9_.-]+\.(jpg|png)$' or length(cv) > 200 then cv := null; end if;
        k := case when b->>'k' in ('m', 's') then b->>'k' else 'm' end;
      else
        if cv is null or cv !~ '^https://media\.rawg\.io/media/(crop/[0-9]+/[0-9]+/)?games/[A-Za-z0-9_/.-]+\.(jpg|jpeg|png|webp)$' or length(cv) > 240 then cv := null; end if;
        pl := nullif(left(regexp_replace(trim(coalesce(b->>'l', '')), '[[:cntrl:]]', ' ', 'g'), 30), '');
      end if;
      o := jsonb_strip_nulls(jsonb_build_object('t', left(trim(b->>'t'), 120), 'y', y, 'r', r, 'c', cv, 'k', k, 'l', pl));
      its := its || jsonb_build_array(o);
      ni := ni + 1;
    end loop;
    if ni = 0 then continue; end if;
    out := out || jsonb_build_array(jsonb_build_object('n', nm, 'i', its));
    nl := nl + 1;
  end loop;
  if nl = 0 then
    delete from public.caverna_lists x where x.user_id = auth.uid() and x.kind = caverna_lists_put.kind;
    return true;
  end if;
  insert into public.caverna_lists as t (user_id, kind, lists, updated_at) values (auth.uid(), kind, out, now())
  on conflict (user_id, kind) do update set lists = excluded.lists, updated_at = now();
  return true;
end $$;
revoke all on function public.caverna_lists_put(text, jsonb) from public, anon;
grant execute on function public.caverna_lists_put(text, jsonb) to authenticated;

create or replace function public.caverna_lists_clear(kind text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return false; end if;
  delete from public.caverna_lists x where x.user_id = auth.uid() and (caverna_lists_clear.kind is null or x.kind = caverna_lists_clear.kind);
  return true;
end $$;
revoke all on function public.caverna_lists_clear(text) from public, anon;
grant execute on function public.caverna_lists_clear(text) to authenticated;

-- Perfil do amigo: agora também devolve as listas compartilhadas (lists = {screens: [...], games: [...]}).
create or replace function public.caverna_friend_profile(target uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p public.caverna_profiles%rowtype; me boolean; wk date := date_trunc('week', current_date)::date; st public.caverna_weekly_stats%rowtype;
        res jsonb; acts jsonb; week jsonb := null; shelf jsonb := '[]'::jsonb; scr jsonb := '[]'::jsonb; gms jsonb := '[]'::jsonb; lst jsonb := '{}'::jsonb;
begin
  if auth.uid() is null or not public.caverna_is_approved() then return null; end if;
  me := (target = auth.uid());
  if not me and not public.caverna_is_friend(target) then return null; end if;
  select * into p from public.caverna_profiles where user_id = target and (visible or me);
  if not found then return null; end if;
  if not me and not exists (select 1 from public.caverna_access a where a.user_id = target and a.status = 'approved') then return null; end if;
  select * into st from public.caverna_weekly_stats where user_id = target and week_start = wk;
  if found then
    week := jsonb_strip_nulls(jsonb_build_object(
      'streak', case when p.share->>'streak' = 'true' then st.streak end,
      'workouts', case when p.share->>'workouts' = 'true' then st.workouts end,
      'study_min', case when p.share->>'study' = 'true' then st.study_min end,
      'habit_pct', case when p.share->>'habits' = 'true' then st.habit_pct end,
      'train_streak', case when p.share->>'trainstreak' = 'true' then st.train_streak end));
  end if;
  if p.share->>'books' = 'true' then
    select coalesce(jsonb_agg(case when p.share->>'bookpct' = 'true' then e else e - 'p' end), '[]'::jsonb) into shelf
      from public.caverna_shelf s, jsonb_array_elements(s.books) e
     where s.user_id = target and (e->>'s' = 'r' or (e->>'s' = 'f' and p.share->>'booksdone' = 'true'));
  end if;
  if p.share->>'screens' = 'true' then
    select coalesce(jsonb_agg(case when p.share->>'screenreviews' = 'true' then e else e - 'v' end), '[]'::jsonb) into scr
      from public.caverna_screens x, jsonb_array_elements(x.items) e where x.user_id = target;
  end if;
  if p.share->>'games' = 'true' then
    select coalesce(jsonb_agg(case when p.share->>'gamereviews' = 'true' then e else e - 'v' end), '[]'::jsonb) into gms
      from public.caverna_games x, jsonb_array_elements(x.items) e where x.user_id = target;
  end if;
  select coalesce(jsonb_object_agg(l.kind, l.lists), '{}'::jsonb) into lst from public.caverna_lists l where l.user_id = target;
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'day', a.day,
      'counts', (select coalesce(jsonb_object_agg(r.emoji, r.n), '{}'::jsonb) from (select emoji, count(*) n from public.caverna_reactions where activity_id = a.id group by emoji) r),
      'mine', (select emoji from public.caverna_reactions where activity_id = a.id and user_id = auth.uid())) order by a.day desc, a.created_at desc), '[]'::jsonb)
    into acts
    from (select * from public.caverna_activity x where x.user_id = target and x.day >= current_date - 14
            and coalesce(p.share->>public.caverna_activity_flag(x.kind), '') = 'true'
          order by x.day desc, x.created_at desc limit 10) a;
  res := jsonb_build_object('user_id', target, 'me', me, 'username', p.username, 'display_name', p.display_name, 'bio', p.bio,
    'avatar_path', case when me or public.caverna_is_friend(target) then p.avatar_path end,
    'avatar_emoji', p.avatar_emoji, 'avatar_color', p.avatar_color, 'wall_off', p.wall_off,
    'week', week, 'shelf', shelf, 'screens', scr, 'games', gms, 'lists', lst, 'activities', acts);
  return res;
end $$;
revoke all on function public.caverna_friend_profile(uuid) from public, anon;
grant execute on function public.caverna_friend_profile(uuid) to authenticated;
