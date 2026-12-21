-- Reações nos recados do mural: só o dono do mural reage (um emoji por recado); só quem escreveu vê a reação.
-- A reação some junto com o recado (mesma linha). Aplicar DEPOIS de perfil-amigo.
alter table public.caverna_wall add column if not exists reaction text check (reaction in ('🔥', '💪', '👏', '❤️'));

create or replace function public.caverna_wall_react(msg uuid, emoji text) returns boolean
language plpgsql security definer set search_path = public as $$
declare w public.caverna_wall%rowtype;
begin
  if auth.uid() is null or not public.caverna_is_approved() then return false; end if;
  select * into w from public.caverna_wall where id = msg and to_user = auth.uid();
  if not found or not public.caverna_is_friend(w.from_user) then return false; end if;
  if emoji is null or emoji = '' then
    update public.caverna_wall set reaction = null where id = msg;
    return true;
  end if;
  if emoji not in ('🔥', '💪', '👏', '❤️') then return false; end if;
  update public.caverna_wall set reaction = emoji where id = msg;
  return true;
end $$;
revoke all on function public.caverna_wall_react(uuid, text) from public, anon;
grant execute on function public.caverna_wall_react(uuid, text) to authenticated;

-- Meu mural agora devolve também a reação que dei.
create or replace function public.caverna_wall_list() returns jsonb
language plpgsql security definer set search_path = public as $$
declare res jsonb;
begin
  if auth.uid() is null or not public.caverna_is_approved() then return null; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', w.id, 'from_user', w.from_user, 'username', p.username,
      'display_name', p.display_name, 'avatar_emoji', p.avatar_emoji, 'avatar_color', p.avatar_color,
      'avatar_path', p.avatar_path, 'body', w.body, 'created_at', w.created_at, 'read', w.read_at is not null,
      'reaction', w.reaction)
      order by w.created_at desc), '[]'::jsonb) into res
  from (select * from public.caverna_wall where to_user = auth.uid() and public.caverna_is_friend(from_user)
        order by created_at desc limit 50) w
  join public.caverna_profiles p on p.user_id = w.from_user;
  return res;
end $$;
revoke all on function public.caverna_wall_list() from public, anon;
grant execute on function public.caverna_wall_list() to authenticated;

-- Recados que EU enviei a um amigo (últimos 5) e a reação que ele deu.
create or replace function public.caverna_wall_sent(target uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare res jsonb;
begin
  if auth.uid() is null or not public.caverna_is_approved() then return null; end if;
  if target is null or target = auth.uid() or not public.caverna_is_friend(target) then return '[]'::jsonb; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', w.id, 'body', w.body, 'created_at', w.created_at, 'reaction', w.reaction)
      order by w.created_at desc), '[]'::jsonb) into res
  from (select * from public.caverna_wall where from_user = auth.uid() and to_user = target
        order by created_at desc limit 5) w;
  return res;
end $$;
revoke all on function public.caverna_wall_sent(uuid) from public, anon;
grant execute on function public.caverna_wall_sent(uuid) to authenticated;
