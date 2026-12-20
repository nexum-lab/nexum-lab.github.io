-- Bucket privado para os mapas mentais da aba Estudo. Cada usuário só acessa a própria pasta (<user_id>/...).
insert into storage.buckets (id, name, public, file_size_limit)
values ('caverna-mapas', 'caverna-mapas', false, 10485760)
on conflict (id) do nothing;

drop policy if exists "caverna_mapas_select" on storage.objects;
drop policy if exists "caverna_mapas_insert" on storage.objects;
drop policy if exists "caverna_mapas_update" on storage.objects;
drop policy if exists "caverna_mapas_delete" on storage.objects;

create policy "caverna_mapas_select" on storage.objects for select to authenticated
  using (bucket_id = 'caverna-mapas' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "caverna_mapas_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'caverna-mapas' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "caverna_mapas_update" on storage.objects for update to authenticated
  using (bucket_id = 'caverna-mapas' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "caverna_mapas_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'caverna-mapas' and (storage.foldername(name))[1] = auth.uid()::text);
