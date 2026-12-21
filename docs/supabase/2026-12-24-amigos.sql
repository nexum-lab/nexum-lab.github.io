-- Amigos (etapa 2 da rede): pedidos por @ exato, aceite, remover e bloquear.
-- Aplicar DEPOIS de perfil, aprovação de cadastros e inatividade. Nada aqui apaga dados existentes.
-- Ninguém grava direto na tabela: só pelas funções abaixo (security definer). O Mentor, finanças, sonhos,
-- anotações, cargas, peso e humor NÃO fazem parte disto: amigos só enxergam o perfil (foto, nome, @, bio).
create table if not exists public.caverna_friendships (
  id uuid primary key default gen_random_uuid(),
  user_a uuid not null references auth.users(id) on delete cascade, -- quem pediu
  user_b uuid not null references auth.users(id) on delete cascade, -- quem recebeu
  status text not null default 'pending' check (status in ('pending', 'accepted', 'blocked')),
  blocked_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  constraint caverna_friendships_not_self check (user_a <> user_b)
);
create unique index if not exists caverna_friendships_pair on public.caverna_friendships (least(user_a, user_b), greatest(user_a, user_b));
create index if not exists caverna_friendships_b on public.caverna_friendships (user_b);
alter table public.caverna_friendships enable row level security;

-- Cada pessoa lê só as próprias linhas; quem foi bloqueado não vê a linha de bloqueio.
drop policy if exists "caverna_friendships_select" on public.caverna_friendships;
create policy "caverna_friendships_select" on public.caverna_friendships for select to authenticated
  using ((user_a = auth.uid() or user_b = auth.uid()) and (status <> 'blocked' or blocked_by = auth.uid()));
drop policy if exists "caverna_require_approved" on public.caverna_friendships;
create policy "caverna_require_approved" on public.caverna_friendships as restrictive for all to authenticated
  using (public.caverna_is_approved()) with check (public.caverna_is_approved());

create or replace function public.caverna_is_friend(other uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.caverna_friendships f
    where f.status = 'accepted'
      and ((f.user_a = auth.uid() and f.user_b = other) or (f.user_b = auth.uid() and f.user_a = other))
  )
$$;
revoke all on function public.caverna_is_friend(uuid) from public, anon;
grant execute on function public.caverna_is_friend(uuid) to authenticated;

-- Amigos aceitos baixam a foto de perfil uns dos outros (a pasta é o user_id do dono).
drop policy if exists "caverna_avatars_select_friends" on storage.objects;
create policy "caverna_avatars_select_friends" on storage.objects for select to authenticated
  using (bucket_id = 'caverna-avatars'
         and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
         and public.caverna_is_friend(((storage.foldername(name))[1])::uuid));

-- Busca por @ EXATO (sem lista nem busca parcial). Só perfis visíveis de contas aprovadas, sem bloqueio entre os dois.
create or replace function public.caverna_find_profile(handle text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p public.caverna_profiles%rowtype; f public.caverna_friendships%rowtype; rel text := 'none';
begin
  if not public.caverna_is_approved() then return null; end if;
  select * into p from public.caverna_profiles
   where lower(username) = lower(regexp_replace(coalesce(handle, ''), '^@+', '')) and visible and user_id <> auth.uid();
  if not found then return null; end if;
  if not exists (select 1 from public.caverna_access where user_id = p.user_id and status = 'approved') then return null; end if;
  select * into f from public.caverna_friendships
   where least(user_a, user_b) = least(auth.uid(), p.user_id) and greatest(user_a, user_b) = greatest(auth.uid(), p.user_id);
  if found then
    if f.status = 'blocked' then return null; end if;
    rel := case when f.status = 'accepted' then 'friend' when f.user_a = auth.uid() then 'pending_out' else 'pending_in' end;
  end if;
  return jsonb_build_object('user_id', p.user_id, 'username', p.username, 'display_name', p.display_name,
    'avatar_emoji', p.avatar_emoji, 'avatar_color', p.avatar_color, 'relation', rel);
end $$;
revoke all on function public.caverna_find_profile(text) from public, anon;
grant execute on function public.caverna_find_profile(text) to authenticated;

-- Pedido de amizade. Se a outra pessoa já tinha pedido para você, vira amizade na hora.
create or replace function public.caverna_friend_request(target uuid) returns text
language plpgsql security definer set search_path = public as $$
declare f public.caverna_friendships%rowtype; n_out int; n_me int; n_them int;
begin
  if not public.caverna_is_approved() then raise exception 'Conta não aprovada.' using errcode = '42501'; end if;
  if target = auth.uid() then raise exception 'Você não pode adicionar a si mesmo.' using errcode = '22023'; end if;
  if not exists (select 1 from public.caverna_profiles where user_id = auth.uid()) then
    raise exception 'Crie seu perfil (com @) antes de adicionar amigos.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.caverna_profiles p join public.caverna_access a on a.user_id = p.user_id
                  where p.user_id = target and p.visible and a.status = 'approved') then
    raise exception 'Perfil não encontrado.' using errcode = '22023';
  end if;
  select * into f from public.caverna_friendships
   where least(user_a, user_b) = least(auth.uid(), target) and greatest(user_a, user_b) = greatest(auth.uid(), target);
  if found then
    if f.status = 'blocked' then raise exception 'Perfil não encontrado.' using errcode = '22023'; end if;
    if f.status = 'accepted' then return 'friend'; end if;
    if f.user_b = auth.uid() then
      update public.caverna_friendships set status = 'accepted', responded_at = now() where id = f.id;
      return 'friend';
    end if;
    return 'pending_out';
  end if;
  select count(*) into n_out from public.caverna_friendships where user_a = auth.uid() and status = 'pending';
  if n_out >= 20 then raise exception 'Você já tem 20 pedidos pendentes. Espere responderem ou cancele algum.' using errcode = '22023'; end if;
  select count(*) into n_me from public.caverna_friendships where status = 'accepted' and (user_a = auth.uid() or user_b = auth.uid());
  select count(*) into n_them from public.caverna_friendships where status = 'accepted' and (user_a = target or user_b = target);
  if n_me >= 50 or n_them >= 50 then raise exception 'Limite de 50 amigos atingido.' using errcode = '22023'; end if;
  insert into public.caverna_friendships (user_a, user_b) values (auth.uid(), target);
  return 'pending_out';
end $$;
revoke all on function public.caverna_friend_request(uuid) from public, anon;
grant execute on function public.caverna_friend_request(uuid) to authenticated;

create or replace function public.caverna_friend_respond(fid uuid, accept boolean) returns void
language plpgsql security definer set search_path = public as $$
declare n_me int;
begin
  if not public.caverna_is_approved() then raise exception 'Conta não aprovada.' using errcode = '42501'; end if;
  if accept then
    select count(*) into n_me from public.caverna_friendships where status = 'accepted' and (user_a = auth.uid() or user_b = auth.uid());
    if n_me >= 50 then raise exception 'Limite de 50 amigos atingido.' using errcode = '22023'; end if;
    update public.caverna_friendships set status = 'accepted', responded_at = now()
     where id = fid and user_b = auth.uid() and status = 'pending';
  else
    delete from public.caverna_friendships where id = fid and user_b = auth.uid() and status = 'pending';
  end if;
end $$;
revoke all on function public.caverna_friend_respond(uuid, boolean) from public, anon;
grant execute on function public.caverna_friend_respond(uuid, boolean) to authenticated;

-- Remove amigo ou cancela pedido (não mexe em bloqueios).
create or replace function public.caverna_friend_remove(target uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.caverna_is_approved() then raise exception 'Conta não aprovada.' using errcode = '42501'; end if;
  delete from public.caverna_friendships
   where status in ('pending', 'accepted')
     and ((user_a = auth.uid() and user_b = target) or (user_b = auth.uid() and user_a = target));
end $$;
revoke all on function public.caverna_friend_remove(uuid) from public, anon;
grant execute on function public.caverna_friend_remove(uuid) to authenticated;

create or replace function public.caverna_friend_block(target uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.caverna_is_approved() then raise exception 'Conta não aprovada.' using errcode = '42501'; end if;
  if target = auth.uid() then raise exception 'Operação inválida.' using errcode = '22023'; end if;
  delete from public.caverna_friendships
   where (user_a = auth.uid() and user_b = target) or (user_b = auth.uid() and user_a = target);
  insert into public.caverna_friendships (user_a, user_b, status, blocked_by, responded_at)
  values (auth.uid(), target, 'blocked', auth.uid(), now());
end $$;
revoke all on function public.caverna_friend_block(uuid) from public, anon;
grant execute on function public.caverna_friend_block(uuid) to authenticated;

create or replace function public.caverna_friend_unblock(target uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.caverna_friendships where status = 'blocked' and blocked_by = auth.uid()
     and ((user_a = auth.uid() and user_b = target) or (user_b = auth.uid() and user_a = target));
end $$;
revoke all on function public.caverna_friend_unblock(uuid) from public, anon;
grant execute on function public.caverna_friend_unblock(uuid) to authenticated;

-- Tudo da aba Amigos numa chamada: amigos (com foto), pedidos recebidos/enviados e bloqueados por mim.
-- Foto só dos amigos aceitos; quem ainda não é amigo aparece só com avatar/emoji.
create or replace function public.caverna_friends_list() returns jsonb
language plpgsql security definer set search_path = public as $$
declare res jsonb;
begin
  if not public.caverna_is_approved() then return null; end if;
  with rel as (
    select f.id, f.status, f.blocked_by,
           case when f.user_a = auth.uid() then f.user_b else f.user_a end as other,
           (f.user_a = auth.uid()) as mine
    from public.caverna_friendships f
    where (f.user_a = auth.uid() or f.user_b = auth.uid()) and (f.status <> 'blocked' or f.blocked_by = auth.uid())
  ), prof as (
    select r.*, p.username, p.display_name, p.bio, p.avatar_emoji, p.avatar_color,
           case when r.status = 'accepted' then p.avatar_path else null end as avatar_path
    from rel r join public.caverna_profiles p on p.user_id = r.other
  )
  select jsonb_build_object(
    'friends', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'user_id', other, 'username', username, 'display_name', display_name, 'bio', bio, 'avatar_path', avatar_path, 'avatar_emoji', avatar_emoji, 'avatar_color', avatar_color) order by lower(username)) from prof where status = 'accepted'), '[]'::jsonb),
    'incoming', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'user_id', other, 'username', username, 'display_name', display_name, 'avatar_emoji', avatar_emoji, 'avatar_color', avatar_color)) from prof where status = 'pending' and not mine), '[]'::jsonb),
    'outgoing', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'user_id', other, 'username', username, 'display_name', display_name, 'avatar_emoji', avatar_emoji, 'avatar_color', avatar_color)) from prof where status = 'pending' and mine), '[]'::jsonb),
    'blocked', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'user_id', other, 'username', username, 'display_name', display_name, 'avatar_emoji', avatar_emoji, 'avatar_color', avatar_color)) from prof where status = 'blocked'), '[]'::jsonb)
  ) into res;
  return res;
end $$;
revoke all on function public.caverna_friends_list() from public, anon;
grant execute on function public.caverna_friends_list() to authenticated;
