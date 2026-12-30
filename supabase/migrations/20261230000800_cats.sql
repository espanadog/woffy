-- WOFFY 8. Gatos en «Mis mascotas» y animales admitidos por servicio.
-- No borra ni cambia registros: todas las mascotas, servicios y citas que ya existen quedan como de perro.
-- La tabla sigue llamándose `dogs` para no tocar relaciones, permisos ni reservas: guarda perros y gatos.

-- ================================================================== Mascotas
alter table public.dogs
  add column species text not null default 'dog' check (species in ('dog', 'cat')),
  -- El tamaño fija el precio de los perros. En los gatos no se usa.
  alter column size drop not null,
  add constraint dogs_size_by_species check ((species = 'dog') = (size is not null));
grant insert (species), update (species) on public.dogs to authenticated;

/* Con una cita pendiente no se puede cambiar de animal: podría ser un servicio que no lo admite. */
create function private.protect_pet_species() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.species <> old.species and exists (
    select 1 from public.bookings where dog_id = old.id and status = 'confirmed' and ends_at > now()) then
    raise exception 'pet_species_locked';
  end if;
  return new;
end $$;
create trigger dogs_protect_species before update of species on public.dogs
  for each row execute function private.protect_pet_species();

-- ==================================================== Animales por categoría
alter table public.categories
  add column species text[] not null default '{dog,cat}'
    check (cardinality(species) > 0 and species <@ array['dog', 'cat']);
-- El adiestramiento es exclusivamente para perros.
update public.categories set species = '{dog}' where slug = 'adiestramiento';

-- ===================================================== Animales por servicio
-- Los servicios actuales siguen siendo solo para perros. Admitir gatos lo decide cada negocio.
alter table public.services
  add column species text[] not null default '{dog}'
    check (cardinality(species) > 0 and species <@ array['dog', 'cat']);
grant insert (species), update (species) on public.services to authenticated;

-- Con precio según la mascota, los gatos tienen su propia tarifa.
alter table public.service_sizes drop constraint service_sizes_size_check;
alter table public.service_sizes add constraint service_sizes_size_check check (size in ('small', 'medium', 'large', 'cat'));

/* Ningún servicio puede admitir un animal que su categoría no permite. */
create function private.check_service_species() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not (new.species <@ (select c.species from public.businesses b join public.categories c on c.id = b.category_id
                           where b.id = new.business_id)) then
    raise exception 'species_not_allowed';
  end if;
  return new;
end $$;
create trigger services_species before insert or update of species, business_id on public.services
  for each row execute function private.check_service_species();

/* Tampoco al cambiar el negocio de categoría. */
create function private.check_category_species() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.category_id <> old.category_id and exists (
    select 1 from public.services s
     where s.business_id = new.id
       and not (s.species <@ (select c.species from public.categories c where c.id = new.category_id))) then
    raise exception 'category_species_conflict';
  end if;
  return new;
end $$;
create trigger businesses_category_species before update of category_id on public.businesses
  for each row execute function private.check_category_species();

create function private.tariff(p_species text, p_size text) returns text
language sql immutable set search_path = '' as $$
  select case when p_species = 'cat' then 'cat' else p_size end
$$;

drop function public.save_service(uuid, uuid, text, text, integer, integer, jsonb);
/* Guarda un servicio, sus tarifas y los animales que admite. Corre con los permisos de quien llama (RLS). */
create function public.save_service(
  p_business_id uuid, p_service_id uuid, p_name text, p_description text,
  p_price_cents integer, p_duration_minutes integer, p_sizes jsonb default '[]', p_species jsonb default null
) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  by_size boolean := jsonb_array_length(coalesce(p_sizes, '[]'::jsonb)) > 0;
  price integer := p_price_cents;
  duration integer := p_duration_minutes;
  saved uuid;
  admitted text[];
begin
  if by_size then
    select min((z ->> 'priceCents')::integer), min((z ->> 'durationMinutes')::integer) into price, duration
      from jsonb_array_elements(p_sizes) z;
    -- Con tarifas, los animales admitidos son los que tienen precio.
    select array_agg(distinct case when z ->> 'size' = 'cat' then 'cat' else 'dog' end) into admitted
      from jsonb_array_elements(p_sizes) z;
  elsif p_species is not null then
    select array_agg(distinct x) into admitted from jsonb_array_elements_text(p_species) x;
    if admitted is null then raise exception 'species_required'; end if;
  end if;
  if p_service_id is null then
    insert into public.services (business_id, name, description, price_cents, duration_minutes, varies_by_size, species)
    values (p_business_id, p_name, p_description, price, duration, by_size, coalesce(admitted, '{dog}')) returning id into saved;
  else
    update public.services
       set name = p_name, description = p_description, price_cents = price, duration_minutes = duration, varies_by_size = by_size,
           species = coalesce(admitted, species)
     where id = p_service_id and business_id = p_business_id returning id into saved;
    if saved is null then raise exception 'service_not_found'; end if;
    delete from public.service_sizes where service_id = saved;
  end if;
  if by_size then
    insert into public.service_sizes (service_id, size, price_cents, duration_minutes)
    select saved, z ->> 'size', (z ->> 'priceCents')::integer, (z ->> 'durationMinutes')::integer
      from jsonb_array_elements(p_sizes) z;
  end if;
  return saved;
end $$;

create or replace function private.sizes_json(p_service uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('size', z.size, 'priceCents', z.price_cents, 'durationMinutes', z.duration_minutes)
           order by array_position(array['small', 'medium', 'large', 'cat'], z.size)), '[]'::jsonb)
    from public.service_sizes z where z.service_id = p_service
$$;

-- ================================================================== Reservas
-- Copia del tipo de animal, igual que su nombre: el historial no cambia si se edita o se borra la ficha.
alter table public.bookings add column dog_species text not null default 'dog' check (dog_species in ('dog', 'cat'));

/* Última barrera: vale para la web, para las citas a mano y para cualquier otra vía. */
create function private.check_booking_species() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.service_id is not null and not exists (
    select 1 from public.services s
      join public.businesses b on b.id = s.business_id
      join public.categories c on c.id = b.category_id
     where s.id = new.service_id and new.dog_species = any (s.species) and new.dog_species = any (c.species)) then
    raise exception 'species_not_offered';
  end if;
  return new;
end $$;
create trigger bookings_species before insert on public.bookings
  for each row execute function private.check_booking_species();

create or replace function public.create_booking(
  p_service_id uuid, p_dog_id uuid, p_starts_at timestamptz, p_notes text default null, p_expected_price_cents integer default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  svc public.services;
  biz public.businesses;
  dog public.dogs;
  price integer;
  duration integer;
  slot_free boolean;
  new_id uuid;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  if not private.has_role('customer') then raise exception 'only_customers'; end if;

  select * into dog from public.dogs where id = p_dog_id and owner_id = me;
  if not found then raise exception 'dog_not_found'; end if;

  select s.* into svc from public.services s where s.id = p_service_id;
  if not found then raise exception 'service_unavailable'; end if;
  perform pg_advisory_xact_lock(hashtextextended(svc.business_id::text, 0));

  -- Se vuelve a leer tras el bloqueo: el precio o el estado pueden haber cambiado.
  select s.* into svc from public.services s where s.id = p_service_id and s.is_active for share;
  if not found then raise exception 'service_unavailable'; end if;
  select b.* into biz from public.businesses b where b.id = svc.business_id and b.status = 'published' for share;
  if not found then raise exception 'service_unavailable'; end if;

  if not (dog.species = any (svc.species)) then raise exception 'species_not_offered'; end if;
  select t.price_cents, t.duration_minutes into price, duration from private.service_terms(svc.id, private.tariff(dog.species, dog.size)) t;
  if not found then raise exception 'size_not_offered'; end if;
  if p_expected_price_cents is not null and p_expected_price_cents <> price then raise exception 'price_changed'; end if;

  if (select count(*) from public.bookings
       where customer_id = me and status = 'confirmed' and starts_at > now()) >= 10 then
    raise exception 'too_many_bookings';
  end if;

  select s.is_free into slot_free
    from private.slots(biz.id, duration, (p_starts_at at time zone biz.time_zone)::date) s
   where s.starts_at = p_starts_at;
  if slot_free is null then raise exception 'slot_unavailable'; end if;
  if not slot_free then raise exception 'slot_taken'; end if;

  insert into public.bookings (customer_id, business_id, service_id, dog_id, starts_at, ends_at,
                               service_name, dog_name, dog_species, dog_size, price_cents, notes, cancel_until)
  values (me, biz.id, svc.id, dog.id, p_starts_at, p_starts_at + make_interval(mins => duration),
          svc.name, dog.name, dog.species, dog.size, price, nullif(btrim(p_notes), ''),
          p_starts_at - make_interval(hours => biz.cancellation_hours))
  returning id into new_id;
  return new_id;
exception
  when exclusion_violation then raise exception 'slot_taken';
end $$;

drop function public.create_manual_booking(uuid, timestamptz, text, integer, integer, text, text, text, text);
create function public.create_manual_booking(
  p_service_id uuid, p_starts_at timestamptz, p_customer_name text, p_price_cents integer, p_duration_minutes integer,
  p_customer_phone text default null, p_dog_name text default null, p_dog_size text default null, p_notes text default null,
  p_dog_species text default 'dog'
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  svc public.services;
  finish timestamptz := p_starts_at + make_interval(mins => p_duration_minutes);
  new_id uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if not private.owns_service(p_service_id) then raise exception 'service_not_found'; end if;
  if p_duration_minutes not between 10 and 480 then raise exception 'duration_invalid'; end if;
  if p_starts_at not between now() - interval '31 days' and now() + interval '366 days' then
    raise exception 'date_invalid';
  end if;
  select * into svc from public.services where id = p_service_id;
  perform pg_advisory_xact_lock(hashtextextended(svc.business_id::text, 0));

  if exists (select 1 from public.bookings b
              where b.business_id = svc.business_id and b.status <> 'cancelled'
                and tstzrange(b.starts_at, b.ends_at) && tstzrange(p_starts_at, finish)) then
    raise exception 'slot_overlaps';
  end if;

  insert into public.bookings (business_id, service_id, starts_at, ends_at, service_name, source, customer_name,
                               customer_phone, dog_name, dog_species, dog_size, price_cents, notes, cancel_until)
  values (svc.business_id, svc.id, p_starts_at, finish, svc.name, 'manual', btrim(p_customer_name),
          nullif(btrim(p_customer_phone), ''), nullif(btrim(p_dog_name), ''), p_dog_species,
          case when p_dog_species = 'dog' then p_dog_size end, p_price_cents,
          nullif(btrim(p_notes), ''), p_starts_at)
  returning id into new_id;
  return new_id;
exception
  when exclusion_violation then raise exception 'slot_overlaps';
end $$;

create or replace function private.booking_json(bk public.bookings) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', bk.id, 'serviceName', bk.service_name, 'dogName', bk.dog_name, 'dogSpecies', bk.dog_species, 'priceCents', bk.price_cents,
    'status', bk.status, 'notes', bk.notes, 'cancelUntil', bk.cancel_until, 'cancelledBy', bk.cancelled_by,
    'startsAtIso', bk.starts_at, 'endsAtIso', bk.ends_at, 'timeZone', b.time_zone,
    'date', to_char(bk.starts_at at time zone b.time_zone, 'YYYY-MM-DD'),
    'startsAt', to_char(bk.starts_at at time zone b.time_zone, 'HH24:MI'),
    'endsAt', to_char(bk.ends_at at time zone b.time_zone, 'HH24:MI'))
    from public.businesses b where b.id = bk.business_id
$$;

create or replace function public.list_business_bookings() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.booking_json(bk) || jsonb_build_object(
           'source', bk.source, 'customerId', bk.customer_id,
           'customerName', coalesce(nullif(p.full_name, ''), bk.customer_name),
           'customerPhone', coalesce(p.phone, bk.customer_phone), 'customerEmail', p.email,
           'dogSize', coalesce(bk.dog_size, d.size),
           'dog', case when d.id is not null and bk.status <> 'cancelled' then jsonb_build_object(
             'species', d.species, 'breed', d.breed, 'size', d.size, 'birthDate', d.birth_date, 'weightKg', d.weight_kg, 'sex', d.sex,
             'neutered', d.neutered, 'coat', d.coat, 'withDogs', d.with_dogs, 'withPeople', d.with_people,
             'notes', d.notes, 'photoPath', d.photo_path) end
         ) order by bk.starts_at), '[]'::jsonb)
    from public.bookings bk
    join public.businesses b on b.id = bk.business_id
    left join public.profiles p on p.id = bk.customer_id
    left join public.dogs d on d.id = bk.dog_id
   where b.owner_id = (select auth.uid()) and bk.starts_at > now() - interval '1 year'
$$;

-- ================================================================== Búsqueda
create function private.business_species(p_business uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(distinct x), '[]'::jsonb)
    from public.services s, unnest(s.species) x where s.business_id = p_business and s.is_active
$$;

/* Precio más bajo para ese animal. */
create function private.price_from(p_business uuid, p_species text) returns integer
language sql stable security definer set search_path = '' as $$
  select min(coalesce(z.price_cents, s.price_cents))
    from public.services s
    left join public.service_sizes z on z.service_id = s.id and s.varies_by_size
   where s.business_id = p_business and s.is_active and p_species = any (s.species)
     and (z.size is null or (z.size = 'cat') = (p_species = 'cat'))
$$;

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
    'phone', b.contact_phone, 'email', b.contact_email, 'website', b.website,
    'logoPath', b.logo_path, 'coverPath', b.cover_path,
    'cancellationHours', b.cancellation_hours, 'status', b.status,
    'source', b.source, 'sourceUrl', b.source_url, 'lastCheckedAt', b.last_checked_at,
    'claimStatus', b.claim_status, 'species', private.business_species(b.id), 'verified', b.verification_status = 'verified',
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
                    'durationMinutes', s.duration_minutes, 'isActive', s.is_active, 'species', s.species, 'sizes', private.sizes_json(s.id))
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

drop function private.first_free(uuid, date, date);
create function private.first_free(p_business uuid, p_from date default null, p_to date default null, p_species text default null) returns timestamptz
language plpgsql stable security definer set search_path = '' as $$
declare
  today date := private.today(private.tz(p_business));
  duration integer;
  found_at timestamptz;
  day date := greatest(coalesce(p_from, today), today);
begin
  select min(coalesce(z.duration_minutes, s.duration_minutes)) into duration
    from public.services s
    left join public.service_sizes z on z.service_id = s.id and s.varies_by_size
   where s.business_id = p_business and s.is_active
     and (p_species is null or p_species = any (s.species) and (z.size is null or (z.size = 'cat') = (p_species = 'cat')));
  if duration is null then return null; end if;
  while day <= least(coalesce(p_to, today + 60), today + 60) loop
    select s.starts_at into found_at from private.slots(p_business, duration, day) s where s.is_free limit 1;
    if found_at is not null then return found_at; end if;
    day := day + 1;
  end loop;
  return null;
end $$;

drop function public.search_businesses(text, text, text, text, numeric, numeric, numeric, integer, integer, numeric, date, date, text);
create function public.search_businesses(
  p_category text default null,
  p_city text default null,
  p_province text default null,
  p_neighborhood text default null,
  p_lat numeric default null,
  p_lng numeric default null,
  p_radius_km numeric default null,
  p_min_price integer default null,
  p_max_price integer default null,
  p_min_rating numeric default null,
  p_from date default null,
  p_to date default null,
  p_sort text default 'recomendados',
  p_species text default null
) returns jsonb
language sql stable security definer set search_path = '' as $$
  with near as (
    select b.id, b.created_at,
           case when p_lat is not null and p_lng is not null
                then private.distance_km(p_lat, p_lng, b.latitude, b.longitude) end as km
      from public.businesses b
      join public.categories c on c.id = b.category_id
     where b.status = 'published'
       and exists (select 1 from public.services a where a.business_id = b.id and a.is_active
                      and (p_species is null or p_species = any (a.species)))
       and (p_category is null or c.slug = p_category)
       and (p_city is null or b.city = p_city)
       and (p_province is null or b.province = p_province)
       and (p_neighborhood is null or b.neighborhood = p_neighborhood)
       and ((p_min_price is null and p_max_price is null) or exists (
             select 1 from public.services s
               left join public.service_sizes z on z.service_id = s.id and s.varies_by_size
              where s.business_id = b.id and s.is_active
                and (p_species is null or p_species = any (s.species) and (z.size is null or (z.size = 'cat') = (p_species = 'cat')))
                and coalesce(z.price_cents, s.price_cents) between coalesce(p_min_price, 0) and coalesce(p_max_price, 2147483647)))
       and (p_min_rating is null or (select avg(r.rating) from public.reviews r where r.business_id = b.id) >= p_min_rating)
  ), candidates as (
    select * from near
     where (p_radius_km is null or km <= p_radius_km)
     order by km nulls last, created_at
     limit 200
  ), matches as (
    select private.business_json(b) || case when p_species is null then '{}'::jsonb
             else jsonb_build_object('priceFromCents', private.price_from(b.id, p_species)) end as j, n.created_at, n.km, private.first_free(b.id, null, null, p_species) as next_slot
      from candidates n join public.businesses b on b.id = n.id
     where p_from is null or private.first_free(b.id, p_from, coalesce(p_to, p_from), p_species) is not null
  )
  select coalesce(jsonb_agg(j || jsonb_build_object('nextSlot', next_slot, 'distanceKm', km) order by
           case when p_sort = 'cercania' then km end asc nulls last,
           case when p_sort = 'valoracion' then (j ->> 'rating')::numeric end desc nulls last,
           case when p_sort = 'precio-asc' then (j ->> 'priceFromCents')::integer end asc nulls last,
           case when p_sort = 'precio-desc' then (j ->> 'priceFromCents')::integer end desc nulls last,
           next_slot asc nulls last, created_at), '[]'::jsonb)
    from matches
$$;

-- ================================================================== Permisos
revoke execute on function
  private.protect_pet_species(), private.check_service_species(), private.check_category_species(), private.check_booking_species(),
  private.tariff(text, text), private.business_species(uuid), private.price_from(uuid, text), private.first_free(uuid, date, date, text)
from public, anon, authenticated;
revoke execute on function
  public.save_service(uuid, uuid, text, text, integer, integer, jsonb, jsonb),
  public.create_manual_booking(uuid, timestamptz, text, integer, integer, text, text, text, text, text),
  public.search_businesses(text, text, text, text, numeric, numeric, numeric, integer, integer, numeric, date, date, text, text)
from public, anon, authenticated;
grant execute on function
  public.save_service(uuid, uuid, text, text, integer, integer, jsonb, jsonb),
  public.create_manual_booking(uuid, timestamptz, text, integer, integer, text, text, text, text, text)
to authenticated;
grant execute on function
  public.search_businesses(text, text, text, text, numeric, numeric, numeric, integer, integer, numeric, date, date, text, text)
to anon, authenticated;
