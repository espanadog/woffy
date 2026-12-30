-- WOFFY 6. Ficha ampliada del perro, frase de presentación, estado abierto o cerrado, y sin Canarias.

-- ========================================================== Zona de servicio
-- WOFFY no ofrece servicio en Canarias por ahora. Para incluirlas basta con quitar estas dos restricciones:
-- la hora local de cada negocio ya está resuelta en la migración 5.
alter table public.businesses drop constraint businesses_in_spain;
alter table public.businesses
  add constraint businesses_service_area check (
    (latitude is null and longitude is null)
    or (latitude between 35 and 44.5 and longitude between -9.6 and 4.6)
  ),
  add constraint businesses_service_provinces check (province not in ('Las Palmas', 'Santa Cruz de Tenerife'));

-- ===================================================== Frase de presentación
alter table public.businesses add column tagline text not null default '' check (char_length(tagline) <= 140);
grant insert (tagline), update (tagline) on public.businesses to authenticated;

-- ============================================================ Ficha del perro
-- Todo opcional. Sigue sin haber historia clínica: solo lo útil para atenderlo.
alter table public.dogs
  add column weight_kg numeric(4, 1) check (weight_kg between 0.3 and 120),
  add column sex text check (sex in ('male', 'female')),
  add column neutered boolean,
  add column coat text check (coat in ('short', 'medium', 'long', 'curly', 'wire')),
  add column with_dogs text check (with_dogs in ('yes', 'sometimes', 'no')),
  add column with_people text check (with_people in ('yes', 'sometimes', 'no'));
grant insert (weight_kg, sex, neutered, coat, with_dogs, with_people) on public.dogs to authenticated;
grant update (weight_kg, sex, neutered, coat, with_dogs, with_people) on public.dogs to authenticated;

/* El negocio ve la ficha del perro mientras tenga una cita suya que no esté cancelada. */
create or replace function public.list_business_bookings() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.booking_json(bk) || jsonb_build_object(
           'source', bk.source, 'customerId', bk.customer_id,
           'customerName', coalesce(nullif(p.full_name, ''), bk.customer_name),
           'customerPhone', coalesce(p.phone, bk.customer_phone), 'customerEmail', p.email,
           'dogSize', coalesce(bk.dog_size, d.size),
           'dog', case when d.id is not null and bk.status <> 'cancelled' then jsonb_build_object(
             'breed', d.breed, 'size', d.size, 'birthDate', d.birth_date, 'weightKg', d.weight_kg, 'sex', d.sex,
             'neutered', d.neutered, 'coat', d.coat, 'withDogs', d.with_dogs, 'withPeople', d.with_people,
             'notes', d.notes, 'photoPath', d.photo_path) end
         ) order by bk.starts_at), '[]'::jsonb)
    from public.bookings bk
    join public.businesses b on b.id = bk.business_id
    left join public.profiles p on p.id = bk.customer_id
    left join public.dogs d on d.id = bk.dog_id
   where b.owner_id = (select auth.uid()) and bk.starts_at > now() - interval '1 year'
$$;

-- La foto forma parte de la ficha: el mismo criterio para el archivo privado.
create function private.can_view_dog_photo(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.dogs d
      join public.bookings bk on bk.dog_id = d.id and bk.status <> 'cancelled'
      join public.businesses b on b.id = bk.business_id
     where d.photo_path = p_path and b.owner_id = (select auth.uid()))
$$;
revoke execute on function private.can_view_dog_photo(text) from public, anon, authenticated;
grant execute on function private.can_view_dog_photo(text) to authenticated;

create policy "woffy: ver fotos de perros con cita" on storage.objects for select to authenticated
  using (bucket_id = 'dog-photos' and private.can_view_dog_photo(name));

-- ========================================================== Abierto o cerrado
/* Solo informativo: no interviene en las reservas. Tiene en cuenta horario, pausas,
   vacaciones y aperturas extraordinarias, sin revelar el motivo. */
create function private.open_state(p_business uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with days as (
    select (private.today(tz) + n) as day, tz from (select private.tz(p_business) as tz) z, generate_series(-1, 14) as n
  ), opening as (
    select range_agg(r) as ranges from (
      select tstzrange((d.day + h.opens_at) at time zone d.tz, (d.day + h.closes_at) at time zone d.tz) as r
        from days d join public.business_hours h on h.weekday = extract(isodow from d.day)
       where h.business_id = p_business
      union all
      select tstzrange(e.starts_at, e.ends_at) from public.availability_exceptions e
       where e.business_id = p_business and e.is_available and e.ends_at > now() and e.starts_at < now() + interval '15 days'
    ) o
  ), closing as (
    select coalesce(range_agg(tstzrange(e.starts_at, e.ends_at)), '{}'::tstzmultirange) as ranges
      from public.availability_exceptions e
     where e.business_id = p_business and not e.is_available and e.ends_at > now()
  ), open as (
    select unnest(opening.ranges - closing.ranges) as r from opening, closing
  )
  select jsonb_build_object(
    'closesAt', (select upper(r) from open where r @> now()),
    'opensAt', (select min(lower(r)) from open where lower(r) > now()))
$$;
revoke execute on function private.open_state(uuid) from public, anon, authenticated;

create or replace function private.business_json(b public.businesses) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', b.id, 'slug', b.slug, 'name', b.name, 'tagline', b.tagline, 'description', b.description,
    'categorySlug', (select c.slug from public.categories c where c.id = b.category_id),
    'address', b.address, 'neighborhood', b.neighborhood, 'city', b.city, 'province', b.province,
    'postalCode', b.postal_code, 'timeZone', b.time_zone,
    'latitude', case when b.exact_location then b.latitude end,
    'longitude', case when b.exact_location then b.longitude end,
    'exactLocation', b.exact_location,
    'phone', b.contact_phone, 'email', b.contact_email,
    'logoPath', b.logo_path, 'coverPath', b.cover_path,
    'cancellationHours', b.cancellation_hours, 'status', b.status,
    'priceFromCents', (select min(s.price_cents) from public.services s where s.business_id = b.id and s.is_active),
    'rating', (select round(avg(r.rating), 1) from public.reviews r where r.business_id = b.id),
    'reviewCount', (select count(*) from public.reviews r where r.business_id = b.id)
  )
$$;

create or replace function public.get_business(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.business_json(b) || jsonb_build_object(
    'nextSlot', private.first_free(b.id),
    'opening', private.open_state(b.id),
    'photos', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'path', p.path) order by p.created_at)
                          from public.business_photos p where p.business_id = b.id), '[]'::jsonb),
    'services', coalesce((select jsonb_agg(jsonb_build_object(
                    'id', s.id, 'name', s.name, 'description', s.description, 'priceCents', s.price_cents,
                    'durationMinutes', s.duration_minutes, 'isActive', s.is_active, 'sizes', private.sizes_json(s.id))
                    order by s.created_at)
                  from public.services s where s.business_id = b.id and s.is_active), '[]'::jsonb),
    'hours', coalesce((select jsonb_agg(jsonb_build_object(
                    'weekday', h.weekday, 'opensAt', to_char(h.opens_at, 'HH24:MI'), 'closesAt', to_char(h.closes_at, 'HH24:MI'))
                    order by h.weekday, h.opens_at)
                  from public.business_hours h where h.business_id = b.id), '[]'::jsonb),
    'reviews', coalesce((select jsonb_agg(to_jsonb(r) order by r."createdAt" desc) from (
                    select v.id, v.author_name as "author", v.rating, v.comment, v.created_at as "createdAt"
                      from public.reviews v where v.business_id = b.id order by v.created_at desc limit 50) r), '[]'::jsonb))
    from public.businesses b
   where b.slug = p_slug and (b.status = 'published' or b.owner_id = (select auth.uid()))
$$;
