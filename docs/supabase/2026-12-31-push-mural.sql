-- Aviso por notificação quando alguém deixa um recado no mural.
-- A notificação mostra só quem escreveu (nunca o texto). Quem recebe pode desligar em «Meu mural».
alter table public.caverna_wall add column if not exists pushed_at timestamptz;
alter table public.caverna_profiles add column if not exists wall_push boolean not null default true;

create or replace function public.caverna_wall_push_setting(on_ boolean) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return false; end if;
  update public.caverna_profiles set wall_push = coalesce(on_, true) where user_id = auth.uid();
  return found;
end $$;
revoke all on function public.caverna_wall_push_setting(boolean) from public, anon;
grant execute on function public.caverna_wall_push_setting(boolean) to authenticated;

create or replace function public.caverna_wall_push_get() returns boolean
language plpgsql security definer set search_path = public as $$
declare v boolean;
begin
  if auth.uid() is null then return null; end if;
  select wall_push into v from public.caverna_profiles where user_id = auth.uid();
  return coalesce(v, true);
end $$;
revoke all on function public.caverna_wall_push_get() from public, anon;
grant execute on function public.caverna_wall_push_get() to authenticated;
