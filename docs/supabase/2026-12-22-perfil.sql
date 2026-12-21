-- Perfil público do Nexum Lab (etapa 1 da rede de amigos): @usuário, nome, foto/avatar e o que o usuário aceita compartilhar.
-- Nesta etapa só o dono lê e grava o próprio perfil. A leitura por amigos entra na etapa 2, com a tabela de amizades.
create table if not exists public.caverna_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  username text not null,
  display_name text not null default '',
  bio text not null default '',
  avatar_path text,
  avatar_emoji text,
  avatar_color text,
  share jsonb not null default '{"streak":false,"workouts":false,"study":false,"habits":false}'::jsonb,
  visible boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint caverna_profiles_username_fmt check (username ~ '^[a-z0-9_]{3,20}$'),
  constraint caverna_profiles_name_len check (char_length(display_name) <= 40),
  constraint caverna_profiles_bio_len check (char_length(bio) <= 120)
);
create unique index if not exists caverna_profiles_username_key on public.caverna_profiles (lower(username));

alter table public.caverna_profiles enable row level security;
drop policy if exists "caverna_profiles_select_own" on public.caverna_profiles;
drop policy if exists "caverna_profiles_insert_own" on public.caverna_profiles;
drop policy if exists "caverna_profiles_update_own" on public.caverna_profiles;
drop policy if exists "caverna_profiles_delete_own" on public.caverna_profiles;
create policy "caverna_profiles_select_own" on public.caverna_profiles for select to authenticated using (user_id = auth.uid());
create policy "caverna_profiles_insert_own" on public.caverna_profiles for insert to authenticated with check (user_id = auth.uid());
create policy "caverna_profiles_update_own" on public.caverna_profiles for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "caverna_profiles_delete_own" on public.caverna_profiles for delete to authenticated using (user_id = auth.uid());

-- Bucket privado das fotos de perfil: cada usuário só acessa a própria pasta (<user_id>/...).
insert into storage.buckets (id, name, public, file_size_limit)
values ('caverna-avatars', 'caverna-avatars', false, 2097152)
on conflict (id) do nothing;
drop policy if exists "caverna_avatars_select" on storage.objects;
drop policy if exists "caverna_avatars_insert" on storage.objects;
drop policy if exists "caverna_avatars_update" on storage.objects;
drop policy if exists "caverna_avatars_delete" on storage.objects;
create policy "caverna_avatars_select" on storage.objects for select to authenticated
  using (bucket_id = 'caverna-avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "caverna_avatars_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'caverna-avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "caverna_avatars_update" on storage.objects for update to authenticated
  using (bucket_id = 'caverna-avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "caverna_avatars_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'caverna-avatars' and (storage.foldername(name))[1] = auth.uid()::text);
