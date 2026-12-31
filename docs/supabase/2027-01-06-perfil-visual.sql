-- Perfil do amigo com destaque + troféus compartilháveis.
-- Nova chave em caverna_profiles.share: trophies (ligada por padrão só em perfis NOVOS; perfis antigos não mudam).
-- Só o servidor grava, pela função caverna_trophies_put (valida tudo e apaga se o dono não liberou ou está invisível).
-- Vai só nível, totais, resumo da Steam e as platinas/100% (título e %). Nunca o código NPSSO nem a lista completa de jogos.
create table if not exists public.caverna_trophies (
  user_id uuid primary key references auth.users(id) on delete cascade,
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object'),
  updated_at timestamptz not null default now()
);
alter table public.caverna_trophies enable row level security;

create or replace function public.caverna_clampint(v text, mx int) returns int
language sql immutable as $$
  select case when v ~ '^[0-9]{1,6}$' then least(v::int, mx) else 0 end
$$;

-- payload = { psn: {level, progress, tier, earned:{b,s,g,p}}, steam: {games, ach, complete}, plats: [{t, p:'psn'|'steam', c, d}] }
create or replace function public.caverna_trophies_put(payload jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
declare sh jsonb; vis boolean; ps jsonb; sm jsonb; e jsonb; b jsonb; pl jsonb := '[]'::jsonb; n int := 0; res jsonb := '{}'::jsonb; d date; pp text;
begin
  if auth.uid() is null or not public.caverna_is_approved() then return false; end if;
  select share, visible into sh, vis from public.caverna_profiles where user_id = auth.uid();
  if not found then return false; end if;
  sh := coalesce(sh, '{}'::jsonb);
  if not vis or coalesce(sh->>'trophies', '') <> 'true' or payload is null or jsonb_typeof(payload) <> 'object' then
    delete from public.caverna_trophies where user_id = auth.uid();
    return true;
  end if;
  ps := payload->'psn';
  if jsonb_typeof(ps) = 'object' then
    e := case when jsonb_typeof(ps->'earned') = 'object' then ps->'earned' else '{}'::jsonb end;
    res := res || jsonb_build_object('psn', jsonb_build_object(
      'level', public.caverna_clampint(ps->>'level', 999), 'progress', public.caverna_clampint(ps->>'progress', 100),
      'tier', public.caverna_clampint(ps->>'tier', 20),
      'earned', jsonb_build_object('b', public.caverna_clampint(e->>'b', 99999), 's', public.caverna_clampint(e->>'s', 99999),
                                   'g', public.caverna_clampint(e->>'g', 99999), 'p', public.caverna_clampint(e->>'p', 99999))));
  end if;
  sm := payload->'steam';
  if jsonb_typeof(sm) = 'object' then
    res := res || jsonb_build_object('steam', jsonb_build_object('games', public.caverna_clampint(sm->>'games', 99999),
      'ach', public.caverna_clampint(sm->>'ach', 999999), 'complete', public.caverna_clampint(sm->>'complete', 99999)));
  end if;
  if jsonb_typeof(payload->'plats') = 'array' then
    for b in select * from jsonb_array_elements(payload->'plats') loop
      exit when n >= 12;
      if jsonb_typeof(b) <> 'object' or length(trim(coalesce(b->>'t', ''))) = 0 then continue; end if;
      pp := case when b->>'p' = 'steam' then 'steam' else 'psn' end;
      begin d := (b->>'d')::date; exception when others then d := null; end;
      pl := pl || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
        't', left(regexp_replace(trim(b->>'t'), '[[:cntrl:]]', ' ', 'g'), 120), 'p', pp,
        'c', public.caverna_clampint(b->>'c', 100), 'd', d)));
      n := n + 1;
    end loop;
  end if;
  res := res || jsonb_build_object('plats', pl);
  insert into public.caverna_trophies as t (user_id, payload, updated_at) values (auth.uid(), res, now())
  on conflict (user_id) do update set payload = excluded.payload, updated_at = now();
  return true;
end $$;
revoke all on function public.caverna_trophies_put(jsonb) from public, anon;
grant execute on function public.caverna_trophies_put(jsonb) to authenticated;

-- Perfil do amigo: agora também devolve os troféus (trophies) quando liberados.
create or replace function public.caverna_friend_profile(target uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p public.caverna_profiles%rowtype; me boolean; wk date := date_trunc('week', current_date)::date; st public.caverna_weekly_stats%rowtype;
        res jsonb; acts jsonb; week jsonb := null; shelf jsonb := '[]'::jsonb; scr jsonb := '[]'::jsonb; gms jsonb := '[]'::jsonb; lst jsonb := '{}'::jsonb;
        trg jsonb := null;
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
  if p.share->>'trophies' = 'true' then
    select x.payload into trg from public.caverna_trophies x where x.user_id = target;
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
    'week', week, 'shelf', shelf, 'screens', scr, 'games', gms, 'trophies', trg, 'lists', lst, 'activities', acts);
  return res;
end $$;
revoke all on function public.caverna_friend_profile(uuid) from public, anon;
grant execute on function public.caverna_friend_profile(uuid) to authenticated;
