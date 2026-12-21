-- Aprovação de cadastros: toda conta nova nasce "pending" e só usa o app depois que o administrador aprova.
-- As contas que já existem são aprovadas automaticamente. O bloqueio vale no servidor (RLS restritiva), não só na tela.
create table if not exists public.caverna_access (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  requested_at timestamptz not null default now(),
  decided_at timestamptz
);
alter table public.caverna_access enable row level security;

-- Contas existentes entram aprovadas.
insert into public.caverna_access (user_id, email, status, decided_at)
select id, email, 'approved', now() from auth.users
on conflict (user_id) do nothing;

-- Conta nova: registro pendente criado pelo próprio banco.
create or replace function public.caverna_access_on_signup() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.caverna_access (user_id, email, status) values (new.id, new.email, 'pending')
  on conflict (user_id) do nothing;
  return new;
end $$;
drop trigger if exists caverna_access_on_signup on auth.users;
create trigger caverna_access_on_signup after insert on auth.users
  for each row execute function public.caverna_access_on_signup();

-- Aprovada = status approved ou administradora.
create or replace function public.caverna_is_approved() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.caverna_access where user_id = auth.uid() and status = 'approved')
      or exists (select 1 from public.caverna_admins where user_id = auth.uid())
$$;
revoke all on function public.caverna_is_approved() from public, anon;
grant execute on function public.caverna_is_approved() to authenticated;

-- Cada pessoa lê só o próprio status; a administradora lê todos. Ninguém grava direto: só pela função abaixo.
drop policy if exists "caverna_access_select_own" on public.caverna_access;
drop policy if exists "caverna_access_select_admin" on public.caverna_access;
create policy "caverna_access_select_own" on public.caverna_access for select to authenticated using (user_id = auth.uid());
create policy "caverna_access_select_admin" on public.caverna_access for select to authenticated
  using (exists (select 1 from public.caverna_admins a where a.user_id = auth.uid()));

create or replace function public.caverna_decide_access(target uuid, decision text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.caverna_admins where user_id = auth.uid()) then
    raise exception 'Somente a administradora pode decidir cadastros.' using errcode = '42501';
  end if;
  if decision not in ('approved', 'rejected') then
    raise exception 'Decisão inválida.' using errcode = '22023';
  end if;
  if exists (select 1 from public.caverna_admins where user_id = target) then
    raise exception 'Contas administradoras não podem ser alteradas aqui.' using errcode = '42501';
  end if;
  update public.caverna_access set status = decision, decided_at = now() where user_id = target;
end $$;
revoke all on function public.caverna_decide_access(uuid, text) from public, anon;
grant execute on function public.caverna_decide_access(uuid, text) to authenticated;

-- Políticas RESTRITIVAS: somam-se às existentes (que seguem valendo) e exigem conta aprovada.
drop policy if exists "caverna_require_approved" on public.caverna_data;
create policy "caverna_require_approved" on public.caverna_data as restrictive for all to authenticated
  using (public.caverna_is_approved()) with check (public.caverna_is_approved());
drop policy if exists "caverna_require_approved" on public.caverna_push_subscriptions;
create policy "caverna_require_approved" on public.caverna_push_subscriptions as restrictive for all to authenticated
  using (public.caverna_is_approved()) with check (public.caverna_is_approved());
drop policy if exists "caverna_require_approved" on public.caverna_profiles;
create policy "caverna_require_approved" on public.caverna_profiles as restrictive for all to authenticated
  using (public.caverna_is_approved()) with check (public.caverna_is_approved());
drop policy if exists "caverna_require_approved_storage" on storage.objects;
create policy "caverna_require_approved_storage" on storage.objects as restrictive for all to authenticated
  using (bucket_id not in ('caverna-mapas', 'caverna-avatars') or public.caverna_is_approved())
  with check (bucket_id not in ('caverna-mapas', 'caverna-avatars') or public.caverna_is_approved());
