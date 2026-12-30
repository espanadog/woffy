-- WOFFY 2/4. Permisos y Row Level Security.
-- Se parte de cero: ningún permiso heredado, y después solo lo imprescindible.

alter table public.profiles enable row level security;
alter table public.dogs enable row level security;
alter table public.categories enable row level security;
alter table public.businesses enable row level security;
alter table public.business_photos enable row level security;
alter table public.services enable row level security;
alter table public.business_hours enable row level security;
alter table public.availability_exceptions enable row level security;
alter table public.bookings enable row level security;
alter table public.reviews enable row level security;

revoke all on
  public.profiles, public.dogs, public.categories, public.businesses, public.business_photos,
  public.services, public.business_hours, public.availability_exceptions, public.bookings, public.reviews
from anon, authenticated;

create function private.has_role(p_role text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and role = p_role)
$$;

create function private.owns_business(p_business uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.businesses where id = p_business and owner_id = (select auth.uid()))
$$;

create function private.is_published(p_business uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.businesses where id = p_business and status = 'published')
$$;

grant usage on schema private to anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.has_role(text), private.owns_business(uuid), private.is_published(uuid)
  to anon, authenticated;

-- Perfiles. `role` y `email` no están en la lista: nadie puede cambiarse el rol.
grant select on public.profiles to authenticated;
grant update (full_name, phone, preferred_language) on public.profiles to authenticated;
create policy "leer mi perfil" on public.profiles for select to authenticated
  using (id = (select auth.uid()));
create policy "editar mi perfil" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Perros: solo su propietario.
grant select, delete on public.dogs to authenticated;
grant insert (name, breed, size, birth_date, photo_path, notes) on public.dogs to authenticated;
grant update (name, breed, size, birth_date, photo_path, notes) on public.dogs to authenticated;
create policy "ver mis perros" on public.dogs for select to authenticated
  using (owner_id = (select auth.uid()));
create policy "añadir mis perros" on public.dogs for insert to authenticated
  with check (owner_id = (select auth.uid()) and private.has_role('customer'));
create policy "editar mis perros" on public.dogs for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "borrar mis perros" on public.dogs for delete to authenticated
  using (owner_id = (select auth.uid()));

-- Categorías: lectura pública.
grant select on public.categories to anon, authenticated;
create policy "ver categorías activas" on public.categories for select to anon, authenticated
  using (is_active);

-- Negocios. No se puede escribir owner_id ni slug.
grant select on public.businesses to anon, authenticated;
grant insert (category_id, name, description, address, neighborhood, postal_code, contact_phone,
  contact_email, logo_path, cover_path, cancellation_hours) on public.businesses to authenticated;
grant update (category_id, name, description, address, neighborhood, postal_code, contact_phone,
  contact_email, logo_path, cover_path, cancellation_hours, status) on public.businesses to authenticated;
create policy "ver negocios publicados o el mío" on public.businesses for select to anon, authenticated
  using (status = 'published' or owner_id = (select auth.uid()));
create policy "crear mi negocio" on public.businesses for insert to authenticated
  with check (owner_id = (select auth.uid()) and private.has_role('professional'));
create policy "editar mi negocio" on public.businesses for update to authenticated
  using (owner_id = (select auth.uid()) and private.has_role('professional'))
  with check (owner_id = (select auth.uid()));

-- Fotografías.
grant select on public.business_photos to anon, authenticated;
grant insert (business_id, path), delete on public.business_photos to authenticated;
create policy "ver fotos públicas" on public.business_photos for select to anon, authenticated
  using (private.is_published(business_id) or private.owns_business(business_id));
create policy "añadir fotos a mi negocio" on public.business_photos for insert to authenticated
  with check (private.owns_business(business_id));
create policy "borrar fotos de mi negocio" on public.business_photos for delete to authenticated
  using (private.owns_business(business_id));

-- Servicios. Borrar uno con reservas falla por la clave foránea: hay que desactivarlo.
grant select on public.services to anon, authenticated;
grant insert (business_id, name, description, price_cents, duration_minutes, is_active) on public.services to authenticated;
grant update (name, description, price_cents, duration_minutes, is_active) on public.services to authenticated;
grant delete on public.services to authenticated;
create policy "ver servicios activos o los míos" on public.services for select to anon, authenticated
  using ((is_active and private.is_published(business_id)) or private.owns_business(business_id));
create policy "crear servicios en mi negocio" on public.services for insert to authenticated
  with check (private.owns_business(business_id));
create policy "editar servicios de mi negocio" on public.services for update to authenticated
  using (private.owns_business(business_id)) with check (private.owns_business(business_id));
create policy "borrar servicios de mi negocio" on public.services for delete to authenticated
  using (private.owns_business(business_id));

-- Horario habitual: lectura pública.
grant select on public.business_hours to anon, authenticated;
grant insert (business_id, weekday, opens_at, closes_at), delete on public.business_hours to authenticated;
create policy "ver horarios públicos" on public.business_hours for select to anon, authenticated
  using (private.is_published(business_id) or private.owns_business(business_id));
create policy "añadir horario a mi negocio" on public.business_hours for insert to authenticated
  with check (private.owns_business(business_id));
create policy "borrar horario de mi negocio" on public.business_hours for delete to authenticated
  using (private.owns_business(business_id));

-- Excepciones: el motivo es privado, por eso solo las ve el negocio.
grant select, delete on public.availability_exceptions to authenticated;
grant insert (business_id, starts_at, ends_at, is_available, reason) on public.availability_exceptions to authenticated;
create policy "ver mis excepciones" on public.availability_exceptions for select to authenticated
  using (private.owns_business(business_id));
create policy "añadir mis excepciones" on public.availability_exceptions for insert to authenticated
  with check (private.owns_business(business_id));
create policy "borrar mis excepciones" on public.availability_exceptions for delete to authenticated
  using (private.owns_business(business_id));

-- Reservas y reseñas: lectura limitada a los implicados y ninguna escritura directa.
-- Solo se crean o cambian con las funciones de la migración 3.
grant select on public.bookings to authenticated;
create policy "ver reservas propias o de mi negocio" on public.bookings for select to authenticated
  using (customer_id = (select auth.uid()) or private.owns_business(business_id));

grant select on public.reviews to authenticated;
create policy "ver reseñas propias o de mi negocio" on public.reviews for select to authenticated
  using (customer_id = (select auth.uid()) or private.owns_business(business_id));
