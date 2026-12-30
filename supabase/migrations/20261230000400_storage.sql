-- WOFFY 4/4. Almacenamiento de fotografías.
-- Cada usuario escribe solo en su carpeta: <id de usuario>/<archivo>.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('business-media', 'business-media', true, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  -- Privado: las fotos de los perros se sirven con enlaces temporales.
  ('dog-photos', 'dog-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "woffy: ver mis archivos" on storage.objects for select to authenticated
  using (bucket_id in ('business-media', 'dog-photos') and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "woffy: subir a mi carpeta" on storage.objects for insert to authenticated
  with check (
    (storage.foldername(name))[1] = (select auth.uid())::text
    and ((bucket_id = 'business-media' and private.has_role('professional'))
      or (bucket_id = 'dog-photos' and private.has_role('customer')))
  );

create policy "woffy: borrar mis archivos" on storage.objects for delete to authenticated
  using (bucket_id in ('business-media', 'dog-photos') and (storage.foldername(name))[1] = (select auth.uid())::text);
