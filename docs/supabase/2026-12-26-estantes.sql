-- Estante de livros para amigos (etapa 4 da rede). Aplicar DEPOIS de perfil, aprovação, amigos e placar.
-- Amigos veem só título, autor, capa e (se o dono liberar) a % lida: «lendo agora» e «concluídos».
-- Insights, notas e sessões de leitura, páginas por dia, datas e a fila NUNCA saem do aparelho.
-- Só a função caverna_shelf_put grava; ela valida tudo e zera se o dono não liberou em caverna_profiles.share
-- (chaves books e bookpct). A leitura (caverna_shelves) devolve só você + amigos aceitos e só o que cada um liberou.
create table if not exists public.caverna_shelf (
  user_id uuid primary key references auth.users(id) on delete cascade,
  books jsonb not null default '[]'::jsonb check (jsonb_typeof(books) = 'array' and jsonb_array_length(books) <= 40),
  updated_at timestamptz not null default now()
);
alter table public.caverna_shelf enable row level security;
drop policy if exists "caverna_shelf_select" on public.caverna_shelf;
create policy "caverna_shelf_select" on public.caverna_shelf for select to authenticated using (user_id = auth.uid());
drop policy if exists "caverna_require_approved" on public.caverna_shelf;
create policy "caverna_require_approved" on public.caverna_shelf as restrictive for all to authenticated
  using (public.caverna_is_approved()) with check (public.caverna_is_approved());

-- books = [{t: título, a: autor, c: capa (https), s: 'r' lendo | 'f' concluído, p: % lida (só lendo)}]
create or replace function public.caverna_shelf_put(books jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
declare sh jsonb; vis boolean; b jsonb; out jsonb := '[]'::jsonb; nr int := 0; nf int := 0; st text; cv text; pc int;
begin
  if auth.uid() is null or not public.caverna_is_approved() then return false; end if;
  select share, visible into sh, vis from public.caverna_profiles where user_id = auth.uid();
  if not found then return false; end if;
  sh := coalesce(sh, '{}'::jsonb);
  if not vis or coalesce(sh->>'books', '') <> 'true' or books is null or jsonb_typeof(books) <> 'array' then
    delete from public.caverna_shelf where user_id = auth.uid();
    return true;
  end if;
  for b in select * from jsonb_array_elements(books) loop
    exit when nr + nf >= 40;
    if jsonb_typeof(b) <> 'object' or length(trim(coalesce(b->>'t', ''))) = 0 then continue; end if;
    st := case when b->>'s' = 'r' then 'r' when b->>'s' = 'f' then 'f' else null end;
    if st is null then continue; end if;
    if st = 'r' then if nr >= 10 then continue; end if; nr := nr + 1;
    else if nf >= 30 then continue; end if; nf := nf + 1; end if;
    cv := b->>'c';
    if cv is null or cv !~ '^https://(covers\.openlibrary\.org/b/(id/[0-9]+|isbn/[0-9X]+)-[SML]\.jpg(\?default=false)?|books\.google\.com/books/(content|publisher/content)\?[A-Za-z0-9_=&%.-]+)$' or length(cv) > 300
      then cv := null; end if;
    pc := case when st = 'r' and sh->>'bookpct' = 'true' and (b->>'p') ~ '^[0-9]{1,3}$' then least((b->>'p')::int, 100) end;
    out := out || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
      't', left(trim(b->>'t'), 120), 'a', left(trim(coalesce(b->>'a', '')), 80), 'c', cv, 's', st, 'p', pc)));
  end loop;
  insert into public.caverna_shelf as t (user_id, books, updated_at) values (auth.uid(), out, now())
  on conflict (user_id) do update set books = excluded.books, updated_at = now();
  return true;
end $$;
revoke all on function public.caverna_shelf_put(jsonb) from public, anon;
grant execute on function public.caverna_shelf_put(jsonb) to authenticated;

create or replace function public.caverna_shelf_clear() returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return false; end if;
  delete from public.caverna_shelf where user_id = auth.uid();
  return true;
end $$;
revoke all on function public.caverna_shelf_clear() from public, anon;
grant execute on function public.caverna_shelf_clear() to authenticated;

-- Estantes: eu + amigos aceitos; confere na leitura se o dono ainda libera (books / bookpct) e se está visível.
create or replace function public.caverna_shelves() returns jsonb
language plpgsql security definer set search_path = public as $$
declare res jsonb;
begin
  if auth.uid() is null or not public.caverna_is_approved() then return null; end if;
  select coalesce(jsonb_agg(jsonb_build_object('user_id', s.user_id, 'books',
      case when p.share->>'bookpct' = 'true' then s.books
           else (select coalesce(jsonb_agg(e - 'p'), '[]'::jsonb) from jsonb_array_elements(s.books) e) end)), '[]'::jsonb)
    into res
  from public.caverna_shelf s
  join public.caverna_profiles p on p.user_id = s.user_id and p.visible and p.share->>'books' = 'true'
  where (s.user_id = auth.uid() or public.caverna_is_friend(s.user_id))
    and exists (select 1 from public.caverna_access a where a.user_id = s.user_id and a.status = 'approved');
  return res;
end $$;
revoke all on function public.caverna_shelves() from public, anon;
grant execute on function public.caverna_shelves() to authenticated;
