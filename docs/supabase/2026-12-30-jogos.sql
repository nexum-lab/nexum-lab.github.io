-- Stash de jogos (Fase 3 da rede): estante que amigos podem ver (título, ano, plataforma, nota, horas, capa; resenha só se liberada).
-- Aplicar DEPOIS de filmes e séries. Chaves novas em caverna_profiles.share: games, gamereviews (ambas desligadas por padrão).
-- Só o servidor grava, pela função caverna_games_put (valida tudo e zera se o dono não liberou).
-- Fila, pausados e abandonados NUNCA saem do aparelho. Capa só de media.rawg.io.
create table if not exists public.caverna_games (
  user_id uuid primary key references auth.users(id) on delete cascade,
  items jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) <= 60),
  updated_at timestamptz not null default now()
);
alter table public.caverna_games enable row level security;

-- items = [{t título, y ano, l plataforma, r nota 1..10, c capa, s 'g' jogando | 'd' zerado | 'p' 100%, h horas, d data, v resenha}]
create or replace function public.caverna_games_put(items jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
declare sh jsonb; vis boolean; b jsonb; out jsonb := '[]'::jsonb; n int := 0; s text; cv text; r int; y int; h int; d date; v text; pl text; o jsonb;
begin
  if auth.uid() is null or not public.caverna_is_approved() then return false; end if;
  select share, visible into sh, vis from public.caverna_profiles where user_id = auth.uid();
  if not found then return false; end if;
  sh := coalesce(sh, '{}'::jsonb);
  if not vis or coalesce(sh->>'games', '') <> 'true' or items is null or jsonb_typeof(items) <> 'array' then
    delete from public.caverna_games where user_id = auth.uid();
    return true;
  end if;
  for b in select * from jsonb_array_elements(items) loop
    exit when n >= 60;
    if jsonb_typeof(b) <> 'object' or length(trim(coalesce(b->>'t', ''))) = 0 then continue; end if;
    s := case when b->>'s' in ('g', 'd', 'p') then b->>'s' else null end;
    if s is null then continue; end if;
    r := case when (b->>'r') ~ '^[0-9]{1,2}$' and (b->>'r')::int between 1 and 10 then (b->>'r')::int end;
    y := case when (b->>'y') ~ '^[0-9]{4}$' and (b->>'y')::int between 1950 and 2100 then (b->>'y')::int end;
    h := case when (b->>'h') ~ '^[0-9]{1,5}$' then least((b->>'h')::int, 99999) end;
    cv := b->>'c';
    if cv is null or cv !~ '^https://media\.rawg\.io/media/(crop/[0-9]+/[0-9]+/)?games/[A-Za-z0-9_/.-]+\.(jpg|jpeg|png|webp)$' or length(cv) > 240 then cv := null; end if;
    pl := nullif(left(regexp_replace(trim(coalesce(b->>'l', '')), '[[:cntrl:]]', ' ', 'g'), 30), '');
    begin d := (b->>'d')::date; exception when others then d := null; end;
    v := case when sh->>'gamereviews' = 'true' and length(trim(coalesce(b->>'v', ''))) > 0
              then left(regexp_replace(trim(b->>'v'), '[[:cntrl:]]', ' ', 'g'), 280) end;
    o := jsonb_strip_nulls(jsonb_build_object('t', left(trim(b->>'t'), 120), 'y', y, 'l', pl, 'r', r, 'c', cv, 's', s, 'h', h, 'd', d, 'v', v));
    out := out || jsonb_build_array(o);
    n := n + 1;
  end loop;
  insert into public.caverna_games as t (user_id, items, updated_at) values (auth.uid(), out, now())
  on conflict (user_id) do update set items = excluded.items, updated_at = now();
  return true;
end $$;
revoke all on function public.caverna_games_put(jsonb) from public, anon;
grant execute on function public.caverna_games_put(jsonb) to authenticated;

create or replace function public.caverna_games_clear() returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return false; end if;
  delete from public.caverna_games where user_id = auth.uid();
  return true;
end $$;
revoke all on function public.caverna_games_clear() from public, anon;
grant execute on function public.caverna_games_clear() to authenticated;

-- Novo tipo de atividade: «zerou um jogo» (só tipo e dia; depende de games).
alter table public.caverna_activity drop constraint if exists caverna_activity_kind_check;
alter table public.caverna_activity add constraint caverna_activity_kind_check
  check (kind in ('workout', 'book', 'study', 'watch', 'play', 'streak7', 'streak14', 'streak30', 'streak60', 'streak100'));
create or replace function public.caverna_activity_flag(kind text) returns text
language sql immutable as $$
  select case when kind = 'workout' then 'trainstreak' when kind = 'book' then 'booksdone'
              when kind = 'study' then 'study' when kind = 'watch' then 'screens' when kind = 'play' then 'games' else 'habits' end
$$;

create or replace function public.caverna_activity_put(items jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
declare sh jsonb; vis boolean; it jsonb; k text; d date; n int := 0;
begin
  if auth.uid() is null or not public.caverna_is_approved() then return false; end if;
  select share, visible into sh, vis from public.caverna_profiles where user_id = auth.uid();
  if not found then return false; end if;
  sh := coalesce(sh, '{}'::jsonb);
  -- apaga o que já não está liberado ou ficou velho (mais de 14 dias)
  delete from public.caverna_activity a where a.user_id = auth.uid()
    and (not vis or a.day < current_date - 14 or coalesce(sh->>public.caverna_activity_flag(a.kind), '') <> 'true');
  if not vis or items is null or jsonb_typeof(items) <> 'array' then return true; end if;
  for it in select * from jsonb_array_elements(items) loop
    exit when n >= 40;
    if jsonb_typeof(it) <> 'object' then continue; end if;
    k := it->>'kind';
    if k is null or k not in ('workout', 'book', 'study', 'watch', 'play', 'streak7', 'streak14', 'streak30', 'streak60', 'streak100') then continue; end if;
    if coalesce(sh->>public.caverna_activity_flag(k), '') <> 'true' then continue; end if;
    begin d := (it->>'day')::date; exception when others then continue; end;
    if d is null or d > current_date + 1 or d < current_date - 14 then continue; end if;
    insert into public.caverna_activity (user_id, kind, day) values (auth.uid(), k, d) on conflict do nothing;
    n := n + 1;
  end loop;
  -- mantém só as 20 mais recentes
  delete from public.caverna_activity where id in (
    select id from public.caverna_activity where user_id = auth.uid() order by day desc, created_at desc offset 20);
  return true;
end $$;
revoke all on function public.caverna_activity_put(jsonb) from public, anon;
grant execute on function public.caverna_activity_put(jsonb) to authenticated;

create or replace function public.caverna_friend_profile(target uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p public.caverna_profiles%rowtype; me boolean; wk date := date_trunc('week', current_date)::date; st public.caverna_weekly_stats%rowtype;
        res jsonb; acts jsonb; week jsonb := null; shelf jsonb := '[]'::jsonb; scr jsonb := '[]'::jsonb; gms jsonb := '[]'::jsonb;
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
    'week', week, 'shelf', shelf, 'screens', scr, 'games', gms, 'activities', acts);
  return res;
end $$;
revoke all on function public.caverna_friend_profile(uuid) from public, anon;
grant execute on function public.caverna_friend_profile(uuid) to authenticated;
