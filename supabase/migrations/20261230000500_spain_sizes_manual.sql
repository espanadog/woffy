-- WOFFY 5. Negocios de toda España, precios por tamaño y citas añadidas por el negocio.

-- ============================================================== Ubicación
alter table public.businesses alter column city set default '';
alter table public.businesses
  add column province text not null default '' check (char_length(province) <= 60),
  add column latitude numeric(8, 5),
  add column longitude numeric(8, 5),
  -- true: el negocio marcó su punto exacto. false: es el centro de su municipio.
  add column exact_location boolean not null default false,
  add column time_zone text not null default 'Europe/Madrid' check (time_zone in ('Europe/Madrid', 'Atlantic/Canary')),
  add constraint businesses_city_length check (char_length(city) <= 80),
  add constraint businesses_in_spain check (
    (latitude is null and longitude is null)
    or (latitude between 27 and 44.5 and longitude between -18.5 and 4.6)
  );

-- Hasta ahora todos los negocios eran de Barcelona.
update public.businesses set province = 'Barcelona', latitude = 41.38879, longitude = 2.15899 where city = 'Barcelona';

create index businesses_city_idx on public.businesses (province, city) where status = 'published';

grant insert (city, province, latitude, longitude, exact_location) on public.businesses to authenticated;
grant update (city, province, latitude, longitude, exact_location) on public.businesses to authenticated;

-- La zona horaria depende de la provincia: en Canarias es una hora menos.
create function private.set_time_zone() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.time_zone := case when new.province in ('Las Palmas', 'Santa Cruz de Tenerife')
                        then 'Atlantic/Canary' else 'Europe/Madrid' end;
  return new;
end $$;
create trigger businesses_time_zone before insert or update of province on public.businesses
  for each row execute function private.set_time_zone();

-- Para publicar hace falta ciudad. El barrio pasa a ser opcional.
create or replace function private.check_publishable() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'published' and old.status <> 'published' and (
    new.address = '' or new.city = '' or new.province = '' or new.latitude is null or new.description = ''
    or not exists (select 1 from public.services s where s.business_id = new.id and s.is_active)
    or not exists (select 1 from public.business_hours h where h.business_id = new.id)
  ) then
    raise exception 'business_incomplete';
  end if;
  return new;
end $$;

create function private.distance_km(lat1 numeric, lng1 numeric, lat2 numeric, lng2 numeric) returns numeric
language sql immutable set search_path = '' as $$
  select round((12742 * asin(sqrt(least(1,
           power(sin(radians((lat2 - lat1)::float8) / 2), 2)
           + cos(radians(lat1::float8)) * cos(radians(lat2::float8)) * power(sin(radians((lng2 - lng1)::float8) / 2), 2)
         ))))::numeric, 1)
$$;

-- ====================================================== Precios por tamaño
alter table public.services add column varies_by_size boolean not null default false;
grant insert (varies_by_size) on public.services to authenticated;
grant update (varies_by_size) on public.services to authenticated;

-- Un tamaño sin fila no se ofrece. En services quedan el precio y la duración mínimos.
create table public.service_sizes (
  service_id uuid not null references public.services (id) on delete cascade,
  size text not null check (size in ('small', 'medium', 'large')),
  price_cents integer not null check (price_cents between 0 and 1000000),
  duration_minutes integer not null check (duration_minutes between 10 and 480 and duration_minutes % 5 = 0),
  primary key (service_id, size)
);
alter table public.service_sizes enable row level security;
revoke all on public.service_sizes from anon, authenticated;

create function private.owns_service(p_service uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.services s join public.businesses b on b.id = s.business_id
                  where s.id = p_service and b.owner_id = (select auth.uid()))
$$;
create function private.service_is_public(p_service uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.services s join public.businesses b on b.id = s.business_id
                  where s.id = p_service and s.is_active and b.status = 'published')
$$;

grant select on public.service_sizes to anon, authenticated;
grant insert (service_id, size, price_cents, duration_minutes), delete on public.service_sizes to authenticated;
create policy "ver precios públicos o los míos" on public.service_sizes for select to anon, authenticated
  using (private.service_is_public(service_id) or private.owns_service(service_id));
create policy "añadir precios a mis servicios" on public.service_sizes for insert to authenticated
  with check (private.owns_service(service_id));
create policy "borrar precios de mis servicios" on public.service_sizes for delete to authenticated
  using (private.owns_service(service_id));

/* Guarda un servicio y sus precios por tamaño de una vez. Corre con los permisos de quien llama (RLS). */
create function public.save_service(
  p_business_id uuid, p_service_id uuid, p_name text, p_description text,
  p_price_cents integer, p_duration_minutes integer, p_sizes jsonb default '[]'
) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  by_size boolean := jsonb_array_length(coalesce(p_sizes, '[]'::jsonb)) > 0;
  price integer := p_price_cents;
  duration integer := p_duration_minutes;
  saved uuid;
begin
  if by_size then
    select min((z ->> 'priceCents')::integer), min((z ->> 'durationMinutes')::integer) into price, duration
      from jsonb_array_elements(p_sizes) z;
  end if;
  if p_service_id is null then
    insert into public.services (business_id, name, description, price_cents, duration_minutes, varies_by_size)
    values (p_business_id, p_name, p_description, price, duration, by_size) returning id into saved;
  else
    update public.services
       set name = p_name, description = p_description, price_cents = price, duration_minutes = duration, varies_by_size = by_size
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

/* Precio y duración de un servicio para un tamaño. Sin filas si ese tamaño no se ofrece. */
create function private.service_terms(p_service uuid, p_size text)
returns table (price_cents integer, duration_minutes integer)
language sql stable security definer set search_path = '' as $$
  select case when s.varies_by_size then z.price_cents else s.price_cents end,
         case when s.varies_by_size then z.duration_minutes else s.duration_minutes end
    from public.services s
    left join public.service_sizes z on z.service_id = s.id and z.size = p_size
   where s.id = p_service and (not s.varies_by_size or z.service_id is not null)
$$;

create function private.sizes_json(p_service uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('size', z.size, 'priceCents', z.price_cents, 'durationMinutes', z.duration_minutes)
           order by array_position(array['small', 'medium', 'large'], z.size)), '[]'::jsonb)
    from public.service_sizes z where z.service_id = p_service
$$;

-- ======================================================== Citas a mano
alter table public.bookings
  add column source text not null default 'online' check (source in ('online', 'manual')),
  add column customer_name text check (char_length(btrim(customer_name)) between 1 and 120),
  add column customer_phone text check (customer_phone ~ '^\+?[0-9 ]{9,20}$'),
  add column dog_size text check (dog_size in ('small', 'medium', 'large')),
  alter column dog_name drop not null,
  add constraint bookings_manual_customer check (
    source = 'online' or (customer_name is not null and customer_id is null)
  );

-- =================================== Disponibilidad con zona horaria local
create function private.tz(p_business uuid) returns text
language sql stable security definer set search_path = '' as $$
  select time_zone from public.businesses where id = p_business
$$;
create function private.today(p_tz text) returns date
language sql stable set search_path = '' as $$
  select (now() at time zone p_tz)::date
$$;
create function private.day_range(p_day date, p_tz text) returns tstzrange
language sql stable set search_path = '' as $$
  select tstzrange(p_day::timestamp at time zone p_tz, (p_day + 1)::timestamp at time zone p_tz)
$$;

create or replace function private.slots(p_business uuid, p_duration integer, p_day date)
returns table (starts_at timestamptz, is_free boolean)
language sql stable security definer set search_path = '' as $$
  with local as (
    select private.tz(p_business) as tz
  ), day as (
    select tz, private.day_range(p_day, tz) as range from local
  ), open as (
    select coalesce(range_agg(r), '{}'::tstzmultirange) as ranges from (
      select tstzrange((p_day + h.opens_at) at time zone day.tz, (p_day + h.closes_at) at time zone day.tz) as r
        from public.business_hours h, day
       where h.business_id = p_business and h.weekday = extract(isodow from p_day)
      union all
      select tstzrange(e.starts_at, e.ends_at) * day.range
        from public.availability_exceptions e, day
       where e.business_id = p_business and e.is_available and tstzrange(e.starts_at, e.ends_at) && day.range
    ) o
  ), blocked as (
    select coalesce(range_agg(tstzrange(e.starts_at, e.ends_at)), '{}'::tstzmultirange) as ranges
      from public.availability_exceptions e, day
     where e.business_id = p_business and not e.is_available and tstzrange(e.starts_at, e.ends_at) && day.range
  ), busy as (
    select coalesce(range_agg(tstzrange(b.starts_at, b.ends_at)), '{}'::tstzmultirange) as ranges
      from public.bookings b, day
     where b.business_id = p_business and b.status <> 'cancelled' and tstzrange(b.starts_at, b.ends_at) && day.range
  )
  select s.t, not (busy.ranges && tstzrange(s.t, s.t + make_interval(mins => p_duration)))
    from day, open, blocked, busy,
         unnest(open.ranges) as r,
         generate_series(lower(r), upper(r) - make_interval(mins => p_duration), interval '30 minutes') as s (t)
   where s.t > now()
     and p_day between private.today(day.tz) and private.today(day.tz) + 60
     and not (blocked.ranges && tstzrange(s.t, s.t + make_interval(mins => p_duration)))
   order by s.t
$$;

drop function private.first_free(uuid, date, date);
create function private.first_free(p_business uuid, p_from date default null, p_to date default null) returns timestamptz
language plpgsql stable security definer set search_path = '' as $$
declare
  today date := private.today(private.tz(p_business));
  duration integer;
  found_at timestamptz;
  day date := greatest(coalesce(p_from, today), today);
begin
  select min(s.duration_minutes) into duration from public.services s where s.business_id = p_business and s.is_active;
  if duration is null then return null; end if;
  while day <= least(coalesce(p_to, today + 60), today + 60) loop
    select s.starts_at into found_at from private.slots(p_business, duration, day) s where s.is_free limit 1;
    if found_at is not null then return found_at; end if;
    day := day + 1;
  end loop;
  return null;
end $$;

drop function public.get_slots(uuid, date);
create function public.get_slots(p_service_id uuid, p_date date, p_size text default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'time', to_char(x.starts_at at time zone private.tz(s.business_id), 'HH24:MI'),
           'startsAt', x.starts_at,
           'status', case when x.is_free then 'free' else 'busy' end) order by x.starts_at), '[]'::jsonb)
    from private.visible_service(p_service_id) s,
         private.service_terms(s.id, p_size) terms,
         private.slots(s.business_id, terms.duration_minutes, p_date) x
$$;

drop function public.get_available_days(uuid, date, date);
create function public.get_available_days(p_service_id uuid, p_from date, p_to date, p_size text default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(d.day::date order by d.day), '[]'::jsonb)
    from private.visible_service(p_service_id) s,
         private.service_terms(s.id, p_size) terms,
         generate_series(greatest(p_from, current_date - 1), least(p_to, current_date + 61), interval '1 day') as d (day)
   where exists (select 1 from private.slots(s.business_id, terms.duration_minutes, d.day::date) x where x.is_free)
$$;

drop function private.today();
drop function private.day_range(date);

-- =============================================================== Búsqueda
create or replace function private.business_json(b public.businesses) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', b.id, 'slug', b.slug, 'name', b.name, 'description', b.description,
    'categorySlug', (select c.slug from public.categories c where c.id = b.category_id),
    'address', b.address, 'neighborhood', b.neighborhood, 'city', b.city, 'province', b.province,
    'postalCode', b.postal_code, 'timeZone', b.time_zone,
    -- El punto solo es público cuando el negocio ha marcado su ubicación exacta.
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

drop function public.search_businesses(text, text, integer, integer, numeric, date, date, text);
/* Con p_lat y p_lng calcula la distancia. Con p_radius_km, además, limita los resultados a ese radio. */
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
  p_sort text default 'recomendados'
) returns jsonb
language sql stable security definer set search_path = '' as $$
  with near as (
    select b.id, b.created_at,
           case when p_lat is not null and p_lng is not null
                then private.distance_km(p_lat, p_lng, b.latitude, b.longitude) end as km
      from public.businesses b
      join public.categories c on c.id = b.category_id
     where b.status = 'published'
       and (p_category is null or c.slug = p_category)
       and (p_city is null or b.city = p_city)
       and (p_province is null or b.province = p_province)
       and (p_neighborhood is null or b.neighborhood = p_neighborhood)
       and ((p_min_price is null and p_max_price is null) or exists (
             select 1 from public.services s
               left join public.service_sizes z on z.service_id = s.id and s.varies_by_size
              where s.business_id = b.id and s.is_active
                and coalesce(z.price_cents, s.price_cents) between coalesce(p_min_price, 0) and coalesce(p_max_price, 2147483647)))
       and (p_min_rating is null or (select avg(r.rating) from public.reviews r where r.business_id = b.id) >= p_min_rating)
  ), candidates as (
    select * from near
     where (p_radius_km is null or km <= p_radius_km)
     order by km nulls last, created_at
     limit 200
  ), matches as (
    select private.business_json(b) as j, n.created_at, n.km, private.first_free(b.id) as next_slot
      from candidates n join public.businesses b on b.id = n.id
     where p_from is null or private.first_free(b.id, p_from, coalesce(p_to, p_from)) is not null
  )
  select coalesce(jsonb_agg(j || jsonb_build_object('nextSlot', next_slot, 'distanceKm', km) order by
           case when p_sort = 'cercania' then km end asc nulls last,
           case when p_sort = 'valoracion' then (j ->> 'rating')::numeric end desc nulls last,
           case when p_sort = 'precio-asc' then (j ->> 'priceFromCents')::integer end asc nulls last,
           case when p_sort = 'precio-desc' then (j ->> 'priceFromCents')::integer end desc nulls last,
           next_slot asc nulls last, created_at), '[]'::jsonb)
    from matches
$$;

create or replace function public.get_business(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.business_json(b) || jsonb_build_object(
    'nextSlot', private.first_free(b.id),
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

drop function public.list_neighborhoods();
create function public.list_neighborhoods(p_city text, p_province text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(n order by n), '[]'::jsonb)
    from (select distinct neighborhood as n from public.businesses
           where status = 'published' and neighborhood <> '' and city = p_city and province = p_province) x
$$;

-- =============================================================== Reservas
drop function public.create_booking(uuid, uuid, timestamptz, text);
/* Igual que antes, con dos cambios: precio y duración según el tamaño del perro, y
   p_expected_price_cents, que evita confirmar un precio distinto del que se mostró. */
create function public.create_booking(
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

  select t.price_cents, t.duration_minutes into price, duration from private.service_terms(svc.id, dog.size) t;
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
                               service_name, dog_name, dog_size, price_cents, notes, cancel_until)
  values (me, biz.id, svc.id, dog.id, p_starts_at, p_starts_at + make_interval(mins => duration),
          svc.name, dog.name, dog.size, price, nullif(btrim(p_notes), ''),
          p_starts_at - make_interval(hours => biz.cancellation_hours))
  returning id into new_id;
  return new_id;
exception
  when exclusion_violation then raise exception 'slot_taken';
end $$;

/* Cita que apunta el propio negocio (teléfono, WhatsApp, mostrador).
   El negocio decide hora, precio y duración, también fuera de su horario. Lo único que no puede es solaparse. */
create function public.create_manual_booking(
  p_service_id uuid, p_starts_at timestamptz, p_customer_name text, p_price_cents integer, p_duration_minutes integer,
  p_customer_phone text default null, p_dog_name text default null, p_dog_size text default null, p_notes text default null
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
                               customer_phone, dog_name, dog_size, price_cents, notes, cancel_until)
  values (svc.business_id, svc.id, p_starts_at, finish, svc.name, 'manual', btrim(p_customer_name),
          nullif(btrim(p_customer_phone), ''), nullif(btrim(p_dog_name), ''), p_dog_size, p_price_cents,
          nullif(btrim(p_notes), ''), p_starts_at)
  returning id into new_id;
  return new_id;
exception
  when exclusion_violation then raise exception 'slot_overlaps';
end $$;

create or replace function private.booking_json(bk public.bookings) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', bk.id, 'serviceName', bk.service_name, 'dogName', bk.dog_name, 'priceCents', bk.price_cents,
    'status', bk.status, 'notes', bk.notes, 'cancelUntil', bk.cancel_until, 'cancelledBy', bk.cancelled_by,
    'startsAtIso', bk.starts_at, 'endsAtIso', bk.ends_at, 'timeZone', b.time_zone,
    'date', to_char(bk.starts_at at time zone b.time_zone, 'YYYY-MM-DD'),
    'startsAt', to_char(bk.starts_at at time zone b.time_zone, 'HH24:MI'),
    'endsAt', to_char(bk.ends_at at time zone b.time_zone, 'HH24:MI'))
    from public.businesses b where b.id = bk.business_id
$$;

create or replace function public.list_my_bookings() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.booking_json(bk) || jsonb_build_object(
           'businessName', b.name, 'businessSlug', b.slug, 'businessPublished', b.status = 'published',
           'businessAddress', concat_ws(', ', b.address, nullif(b.neighborhood, ''), b.city), 'businessPhone', b.contact_phone,
           'reviewed', exists (select 1 from public.reviews r where r.booking_id = bk.id)) order by bk.starts_at), '[]'::jsonb)
    from public.bookings bk join public.businesses b on b.id = bk.business_id
   where bk.customer_id = (select auth.uid())
$$;

create or replace function public.list_business_bookings() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.booking_json(bk) || jsonb_build_object(
           'source', bk.source, 'customerId', bk.customer_id,
           'customerName', coalesce(nullif(p.full_name, ''), bk.customer_name),
           'customerPhone', coalesce(p.phone, bk.customer_phone), 'customerEmail', p.email,
           'dogBreed', d.breed, 'dogSize', coalesce(bk.dog_size, d.size), 'dogNotes', d.notes) order by bk.starts_at), '[]'::jsonb)
    from public.bookings bk
    join public.businesses b on b.id = bk.business_id
    left join public.profiles p on p.id = bk.customer_id
    left join public.dogs d on d.id = bk.dog_id
   where b.owner_id = (select auth.uid()) and bk.starts_at > now() - interval '1 year'
$$;

-- =============================================================== Permisos
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.has_role(text), private.owns_business(uuid), private.is_published(uuid),
  private.owns_service(uuid), private.service_is_public(uuid)
to anon, authenticated;

revoke execute on function
  public.get_slots(uuid, date, text), public.get_available_days(uuid, date, date, text),
  public.search_businesses(text, text, text, text, numeric, numeric, numeric, integer, integer, numeric, date, date, text),
  public.list_neighborhoods(text, text), public.create_booking(uuid, uuid, timestamptz, text, integer),
  public.create_manual_booking(uuid, timestamptz, text, integer, integer, text, text, text, text),
  public.save_service(uuid, uuid, text, text, integer, integer, jsonb)
from public, anon, authenticated;

grant execute on function
  public.get_slots(uuid, date, text), public.get_available_days(uuid, date, date, text),
  public.search_businesses(text, text, text, text, numeric, numeric, numeric, integer, integer, numeric, date, date, text),
  public.list_neighborhoods(text, text)
to anon, authenticated;

grant execute on function
  public.create_booking(uuid, uuid, timestamptz, text, integer),
  public.create_manual_booking(uuid, timestamptz, text, integer, integer, text, text, text, text),
  public.save_service(uuid, uuid, text, text, integer, integer, jsonb)
to authenticated;
