-- Contas inativas: último acesso, aviso com prazo (3 dias) e bloqueio reversível.
-- Aplicar DEPOIS da aprovação de cadastros (2026-12-22-aprovacao-cadastros.sql). Nada aqui apaga dados.
alter table public.caverna_access
  add column if not exists last_seen_at timestamptz,
  add column if not exists kept_at timestamptz,
  add column if not exists warned_at timestamptz,
  add column if not exists warn_deadline timestamptz,
  add column if not exists warn_message text,
  add column if not exists warn_pushed_at timestamptz,
  add column if not exists admin_notified_at timestamptz,
  add column if not exists blocked_at timestamptz;

-- Novo status "blocked" (reversível). caverna_is_approved() só aceita "approved", então a RLS restritiva já barra.
alter table public.caverna_access drop constraint if exists caverna_access_status_check;
alter table public.caverna_access add constraint caverna_access_status_check
  check (status in ('pending', 'approved', 'rejected', 'blocked'));

-- Contas que já existem começam "vistas agora", para nenhuma ser marcada como inativa de imediato.
update public.caverna_access set last_seen_at = now() where status = 'approved' and last_seen_at is null;

-- A própria pessoa registra o acesso (no máximo a cada 12 h) e recebe de volta o aviso pendente, se houver.
create or replace function public.caverna_touch() returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.caverna_access%rowtype;
begin
  update public.caverna_access set last_seen_at = now()
   where user_id = auth.uid() and status = 'approved'
     and (last_seen_at is null or last_seen_at < now() - interval '12 hours');
  select * into r from public.caverna_access where user_id = auth.uid() and status = 'approved';
  if not found then return null; end if;
  return jsonb_build_object('warn_deadline', r.warn_deadline, 'warn_message', r.warn_message);
end $$;
revoke all on function public.caverna_touch() from public, anon;
grant execute on function public.caverna_touch() to authenticated;

-- «Continuar usando»: a pessoa confirma que quer a conta e o aviso some.
create or replace function public.caverna_confirm_active() returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.caverna_access
     set last_seen_at = now(), warned_at = null, warn_deadline = null, warn_message = null, warn_pushed_at = null
   where user_id = auth.uid() and status = 'approved';
end $$;
revoke all on function public.caverna_confirm_active() from public, anon;
grant execute on function public.caverna_confirm_active() to authenticated;

-- Administradora: avisa (prazo de 3 dias) ou mantém (zera a contagem).
create or replace function public.caverna_warn_access(target uuid, message text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.caverna_admins where user_id = auth.uid()) then
    raise exception 'Somente a administradora pode avisar contas.' using errcode = '42501';
  end if;
  if exists (select 1 from public.caverna_admins where user_id = target) then
    raise exception 'Contas administradoras não podem ser alteradas aqui.' using errcode = '42501';
  end if;
  update public.caverna_access
     set warned_at = now(), warn_deadline = now() + interval '3 days',
         warn_message = left(coalesce(nullif(trim(message), ''), 'Sua conta está inativa.'), 500), warn_pushed_at = null
   where user_id = target and status = 'approved';
end $$;
revoke all on function public.caverna_warn_access(uuid, text) from public, anon;
grant execute on function public.caverna_warn_access(uuid, text) to authenticated;

create or replace function public.caverna_keep_access(target uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.caverna_admins where user_id = auth.uid()) then
    raise exception 'Somente a administradora pode manter contas.' using errcode = '42501';
  end if;
  update public.caverna_access
     set kept_at = now(), warned_at = null, warn_deadline = null, warn_message = null, warn_pushed_at = null
   where user_id = target and status = 'approved';
end $$;
revoke all on function public.caverna_keep_access(uuid) from public, anon;
grant execute on function public.caverna_keep_access(uuid) to authenticated;

-- Decisão agora também bloqueia (reversível) e reativa.
create or replace function public.caverna_decide_access(target uuid, decision text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.caverna_admins where user_id = auth.uid()) then
    raise exception 'Somente a administradora pode decidir cadastros.' using errcode = '42501';
  end if;
  if decision not in ('approved', 'rejected', 'blocked') then
    raise exception 'Decisão inválida.' using errcode = '22023';
  end if;
  if exists (select 1 from public.caverna_admins where user_id = target) then
    raise exception 'Contas administradoras não podem ser alteradas aqui.' using errcode = '42501';
  end if;
  update public.caverna_access
     set status = decision, decided_at = now(),
         blocked_at = case when decision = 'blocked' then now() else null end,
         last_seen_at = case when decision = 'approved' then now() else last_seen_at end,
         warned_at = null, warn_deadline = null, warn_message = null, warn_pushed_at = null, admin_notified_at = null
   where user_id = target;
end $$;
