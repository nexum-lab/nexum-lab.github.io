-- Achar pessoas pelo e-mail EXATO na aba Amigos. Regras de privacidade:
--  * só e-mail completo e idêntico (sem busca parcial, sem lista), e o e-mail nunca é devolvido;
--  * a pessoa pode desligar («Permitir que me encontrem pelo e-mail»); ligado por padrão;
--  * resposta igual (nada encontrado) para e-mail inexistente, conta desligada, invisível ou bloqueada;
--  * limite de 20 buscas por e-mail por hora por pessoa.
alter table public.caverna_profiles add column if not exists email_find boolean not null default true;

create table if not exists public.caverna_email_lookups (
  user_id uuid not null references auth.users(id) on delete cascade,
  at timestamptz not null default now()
);
create index if not exists caverna_email_lookups_user on public.caverna_email_lookups (user_id, at desc);
alter table public.caverna_email_lookups enable row level security;

create or replace function public.caverna_find_profile(handle text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p public.caverna_profiles%rowtype; f public.caverna_friendships%rowtype; rel text := 'none';
        h text := trim(coalesce(handle, '')); uid uuid;
begin
  if not public.caverna_is_approved() then return null; end if;
  if h ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' and length(h) <= 254 then
    delete from public.caverna_email_lookups where at < now() - interval '1 day';
    if (select count(*) from public.caverna_email_lookups where user_id = auth.uid() and at > now() - interval '1 hour') >= 20 then
      return null;
    end if;
    insert into public.caverna_email_lookups (user_id) values (auth.uid());
    select id into uid from auth.users where lower(email) = lower(h) limit 1;
    if uid is null then return null; end if;
    select * into p from public.caverna_profiles where user_id = uid and visible and email_find and user_id <> auth.uid();
  else
    select * into p from public.caverna_profiles
     where lower(username) = lower(regexp_replace(h, '^@+', '')) and visible and user_id <> auth.uid();
  end if;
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

create or replace function public.caverna_email_find_setting(on_ boolean) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return false; end if;
  update public.caverna_profiles set email_find = coalesce(on_, true) where user_id = auth.uid();
  return found;
end $$;
revoke all on function public.caverna_email_find_setting(boolean) from public, anon;
grant execute on function public.caverna_email_find_setting(boolean) to authenticated;

create or replace function public.caverna_email_find_get() returns boolean
language plpgsql security definer set search_path = public as $$
declare v boolean;
begin
  if auth.uid() is null then return null; end if;
  select email_find into v from public.caverna_profiles where user_id = auth.uid();
  return v;
end $$;
revoke all on function public.caverna_email_find_get() from public, anon;
grant execute on function public.caverna_email_find_get() to authenticated;
