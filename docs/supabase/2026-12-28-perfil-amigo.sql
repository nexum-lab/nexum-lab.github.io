-- Perfil do amigo (etapa 6 da rede): atividades recentes, mural de mensagens motivadoras e reações.
-- Aplicar DEPOIS de perfil, aprovação, amigos, placar, estantes e compartilhar-por-modulo.
-- Ninguém lê nem grava direto nas tabelas (RLS ligado, sem policy): só pelas funções abaixo, que conferem amizade
-- aceita, bloqueio, limites e o que o dono liberou em caverna_profiles.share. Mentor, finanças, sonhos, anotações,
-- cargas, peso e humor não existem aqui. Atividade guarda só o TIPO e o DIA (o texto é montado no app).

alter table public.caverna_profiles add column if not exists wall_off boolean not null default false;

create table if not exists public.caverna_activity (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('workout', 'book', 'study', 'streak7', 'streak14', 'streak30', 'streak60', 'streak100')),
  day date not null,
  created_at timestamptz not null default now(),
  unique (user_id, kind, day)
);
create index if not exists caverna_activity_user_day on public.caverna_activity (user_id, day desc);
alter table public.caverna_activity enable row level security;

create table if not exists public.caverna_wall (
  id uuid primary key default gen_random_uuid(),
  to_user uuid not null references auth.users(id) on delete cascade,
  from_user uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 140),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  constraint caverna_wall_not_self check (to_user <> from_user)
);
create index if not exists caverna_wall_to on public.caverna_wall (to_user, created_at desc);
alter table public.caverna_wall enable row level security;

create table if not exists public.caverna_reactions (
  user_id uuid not null references auth.users(id) on delete cascade,
  activity_id uuid not null references public.caverna_activity(id) on delete cascade,
  emoji text not null check (emoji in ('🔥', '💪', '👏', '❤️')),
  created_at timestamptz not null default now(),
  primary key (user_id, activity_id)
);
alter table public.caverna_reactions enable row level security;

-- Atividade exige o item liberado: treino→trainstreak, livro concluído→booksdone, estudo→study, marcos de sequência→habits.
create or replace function public.caverna_activity_flag(kind text) returns text
language sql immutable as $$
  select case when kind = 'workout' then 'trainstreak' when kind = 'book' then 'booksdone'
              when kind = 'study' then 'study' else 'habits' end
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
    if k is null or k not in ('workout', 'book', 'study', 'streak7', 'streak14', 'streak30', 'streak60', 'streak100') then continue; end if;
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

create or replace function public.caverna_activity_clear() returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return false; end if;
  delete from public.caverna_activity where user_id = auth.uid();
  return true;
end $$;
revoke all on function public.caverna_activity_clear() from public, anon;
grant execute on function public.caverna_activity_clear() to authenticated;

-- Perfil de um amigo aceito (ou o meu): dados básicos + só o que o dono libera + atividades com minhas reações.
create or replace function public.caverna_friend_profile(target uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p public.caverna_profiles%rowtype; me boolean; wk date := date_trunc('week', current_date)::date; st public.caverna_weekly_stats%rowtype;
        res jsonb; acts jsonb; week jsonb := null; shelf jsonb := '[]'::jsonb;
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
    'week', week, 'shelf', shelf, 'activities', acts);
  return res;
end $$;
revoke all on function public.caverna_friend_profile(uuid) from public, anon;
grant execute on function public.caverna_friend_profile(uuid) to authenticated;

-- Reação: um emoji por pessoa por atividade de amigo aceito (vazio remove).
create or replace function public.caverna_react(activity uuid, emoji text) returns boolean
language plpgsql security definer set search_path = public as $$
declare owner uuid;
begin
  if auth.uid() is null or not public.caverna_is_approved() then return false; end if;
  select user_id into owner from public.caverna_activity where id = activity;
  if owner is null or owner = auth.uid() or not public.caverna_is_friend(owner) then return false; end if;
  if emoji is null or emoji = '' then
    delete from public.caverna_reactions where user_id = auth.uid() and activity_id = activity;
    return true;
  end if;
  if emoji not in ('🔥', '💪', '👏', '❤️') then return false; end if;
  insert into public.caverna_reactions (user_id, activity_id, emoji) values (auth.uid(), activity, emoji)
  on conflict (user_id, activity_id) do update set emoji = excluded.emoji, created_at = now();
  return true;
end $$;
revoke all on function public.caverna_react(uuid, text) from public, anon;
grant execute on function public.caverna_react(uuid, text) to authenticated;

-- Mensagem no mural de um amigo: 1 a 140 caracteres, sem links, 3 por dia por amigo, 50 no mural.
create or replace function public.caverna_wall_send(target uuid, body text) returns text
language plpgsql security definer set search_path = public as $$
declare b text := regexp_replace(trim(coalesce(body, '')), '[[:cntrl:]]', ' ', 'g'); off boolean;
begin
  if auth.uid() is null or not public.caverna_is_approved() then return 'Sua conta ainda não foi aprovada.'; end if;
  if target is null or target = auth.uid() or not public.caverna_is_friend(target) then return 'Só amigos aceitos recebem mensagens.'; end if;
  select wall_off into off from public.caverna_profiles where user_id = target;
  if coalesce(off, true) then return 'Essa pessoa não está recebendo mensagens agora.'; end if;
  if char_length(b) < 1 or char_length(b) > 140 then return 'A mensagem precisa ter de 1 a 140 caracteres.'; end if;
  if b ~* '(https?://|www\.|\.com\b|\.br\b)' then return 'Links não são permitidos nas mensagens.'; end if;
  if (select count(*) from public.caverna_wall where from_user = auth.uid() and to_user = target and created_at > now() - interval '1 day') >= 3
    then return 'Limite de 3 mensagens por dia para essa pessoa.'; end if;
  insert into public.caverna_wall (to_user, from_user, body) values (target, auth.uid(), b);
  delete from public.caverna_wall where id in (
    select id from public.caverna_wall where to_user = target order by created_at desc offset 50);
  return 'ok';
end $$;
revoke all on function public.caverna_wall_send(uuid, text) from public, anon;
grant execute on function public.caverna_wall_send(uuid, text) to authenticated;

-- Meu mural (só eu leio): mensagens de amigos aceitos, mais novas primeiro.
create or replace function public.caverna_wall_list() returns jsonb
language plpgsql security definer set search_path = public as $$
declare res jsonb;
begin
  if auth.uid() is null or not public.caverna_is_approved() then return null; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', w.id, 'from_user', w.from_user, 'username', p.username,
      'display_name', p.display_name, 'avatar_emoji', p.avatar_emoji, 'avatar_color', p.avatar_color,
      'avatar_path', p.avatar_path, 'body', w.body, 'created_at', w.created_at, 'read', w.read_at is not null)
      order by w.created_at desc), '[]'::jsonb) into res
  from (select * from public.caverna_wall where to_user = auth.uid() and public.caverna_is_friend(from_user)
        order by created_at desc limit 50) w
  join public.caverna_profiles p on p.user_id = w.from_user;
  return res;
end $$;
revoke all on function public.caverna_wall_list() from public, anon;
grant execute on function public.caverna_wall_list() to authenticated;

create or replace function public.caverna_wall_read() returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return false; end if;
  update public.caverna_wall set read_at = now() where to_user = auth.uid() and read_at is null;
  return true;
end $$;
revoke all on function public.caverna_wall_read() from public, anon;
grant execute on function public.caverna_wall_read() to authenticated;

-- Apagar: o dono do mural apaga qualquer mensagem; quem escreveu apaga a sua.
create or replace function public.caverna_wall_delete(msg uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return false; end if;
  delete from public.caverna_wall where id = msg and (to_user = auth.uid() or from_user = auth.uid());
  return found;
end $$;
revoke all on function public.caverna_wall_delete(uuid) from public, anon;
grant execute on function public.caverna_wall_delete(uuid) to authenticated;

create or replace function public.caverna_wall_setting(off boolean) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return false; end if;
  update public.caverna_profiles set wall_off = coalesce(off, false) where user_id = auth.uid();
  return found;
end $$;
revoke all on function public.caverna_wall_setting(boolean) from public, anon;
grant execute on function public.caverna_wall_setting(boolean) to authenticated;

-- Remover ou bloquear um amigo apaga as mensagens entre os dois e as reações dele nas atividades do outro.
create or replace function public.caverna_friendship_cleanup() returns trigger
language plpgsql security definer set search_path = public as $$
declare a uuid; b uuid; gone boolean;
begin
  if tg_op = 'DELETE' then a := old.user_a; b := old.user_b; gone := true;
  else a := new.user_a; b := new.user_b; gone := (new.status <> 'accepted'); end if;
  if gone then
    delete from public.caverna_wall where (to_user = a and from_user = b) or (to_user = b and from_user = a);
    delete from public.caverna_reactions r using public.caverna_activity x
      where r.activity_id = x.id and ((r.user_id = a and x.user_id = b) or (r.user_id = b and x.user_id = a));
  end if;
  return null;
end $$;
drop trigger if exists caverna_friendship_cleanup on public.caverna_friendships;
create trigger caverna_friendship_cleanup after update or delete on public.caverna_friendships
  for each row execute function public.caverna_friendship_cleanup();
