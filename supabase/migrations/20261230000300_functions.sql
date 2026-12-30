-- WOFFY 3/4. Disponibilidad, búsqueda, reservas y reseñas.
-- Los errores usan códigos cortos (slot_taken, cancel_too_late...) que la app traduce.

-- ----------------------------------------------------------- Disponibilidad
create function private.today() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone 'Europe/Madrid')::date
$$;

create function private.day_range(p_day date) returns tstzrange
language sql stable set search_path = '' as $$
  select tstzrange(p_day::timestamp at time zone 'Europe/Madrid', (p_day + 1)::timestamp at time zone 'Europe/Madrid')
$$;

/* Horas de inicio de un servicio en un día. Respeta horario, pausas, aperturas
   extraordinarias, bloqueos y duración. is_free indica si ya hay otra reserva. */
create function private.slots(p_business uuid, p_duration integer, p_day date)
returns table (starts_at timestamptz, is_free boolean)
language sql stable security definer set search_path = '' as $$
  with open as (
    select coalesce(range_agg(r), '{}'::tstzmultirange) as ranges from (
      select tstzrange((p_day + h.opens_at) at time zone 'Europe/Madrid', (p_day + h.closes_at) at time zone 'Europe/Madrid') as r
        from public.business_hours h
       where h.business_id = p_business and h.weekday = extract(isodow from p_day)
      union all
      select tstzrange(e.starts_at, e.ends_at) * private.day_range(p_day)
        from public.availability_exceptions e
       where e.business_id = p_business and e.is_available
         and tstzrange(e.starts_at, e.ends_at) && private.day_range(p_day)
    ) o
  ), blocked as (
    select coalesce(range_agg(tstzrange(e.starts_at, e.ends_at)), '{}'::tstzmultirange) as ranges
      from public.availability_exceptions e
     where e.business_id = p_business and not e.is_available
       and tstzrange(e.starts_at, e.ends_at) && private.day_range(p_day)
  ), busy as (
    select coalesce(range_agg(tstzrange(b.starts_at, b.ends_at)), '{}'::tstzmultirange) as ranges
      from public.bookings b
     where b.business_id = p_business and b.status <> 'cancelled'
       and tstzrange(b.starts_at, b.ends_at) && private.day_range(p_day)
  )
  select s.t, not (busy.ranges && tstzrange(s.t, s.t + make_interval(mins => p_duration)))
    from open, blocked, busy,
         unnest(open.ranges) as r,
         generate_series(lower(r), upper(r) - make_interval(mins => p_duration), interval '30 minutes') as s (t)
   where s.t > now()
     and p_day between private.today() and private.today() + 60
     and not (blocked.ranges && tstzrange(s.t, s.t + make_interval(mins => p_duration)))
   order by s.t
$$;

create function private.first_free(p_business uuid, p_from date, p_to date) returns timestamptz
language plpgsql stable security definer set search_path = '' as $$
declare
  duration integer;
  found_at timestamptz;
  day date := greatest(p_from, private.today());
begin
  select min(s.duration_minutes) into duration from public.services s where s.business_id = p_business and s.is_active;
  if duration is null then return null; end if;
  while day <= least(p_to, private.today() + 60) loop
    select s.starts_at into found_at from private.slots(p_business, duration, day) s where s.is_free limit 1;
    if found_at is not null then return found_at; end if;
    day := day + 1;
  end loop;
  return null;
end $$;

/* Servicio que se puede consultar: activo y publicado, o del propio negocio. */
create function private.visible_service(p_service uuid) returns public.services
language sql stable security definer set search_path = '' as $$
  select s.* from public.services s join public.businesses b on b.id = s.business_id
   where s.id = p_service and s.is_active
     and (b.status = 'published' or b.owner_id = (select auth.uid()))
$$;

create function public.get_slots(p_service_id uuid, p_date date) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'time', to_char(x.starts_at at time zone 'Europe/Madrid', 'HH24:MI'),
           'startsAt', x.starts_at,
           'status', case when x.is_free then 'free' else 'busy' end) order by x.starts_at), '[]'::jsonb)
    from private.visible_service(p_service_id) s,
         private.slots(s.business_id, s.duration_minutes, p_date) x
$$;

create function public.get_available_days(p_service_id uuid, p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(d.day::date order by d.day), '[]'::jsonb)
    from private.visible_service(p_service_id) s,
         generate_series(greatest(p_from, private.today()), least(p_to, private.today() + 60), interval '1 day') as d (day)
   where s.id is not null
     and exists (select 1 from private.slots(s.business_id, s.duration_minutes, d.day::date) x where x.is_free)
$$;

-- ----------------------------------------------------------------- Búsqueda
create function private.business_json(b public.businesses) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', b.id, 'slug', b.slug, 'name', b.name, 'description', b.description,
    'categorySlug', (select c.slug from public.categories c where c.id = b.category_id),
    'address', b.address, 'neighborhood', b.neighborhood, 'city', b.city, 'postalCode', b.postal_code,
    'phone', b.contact_phone, 'email', b.contact_email,
    'logoPath', b.logo_path, 'coverPath', b.cover_path,
    'cancellationHours', b.cancellation_hours, 'status', b.status,
    'priceFromCents', (select min(s.price_cents) from public.services s where s.business_id = b.id and s.is_active),
    'rating', (select round(avg(r.rating), 1) from public.reviews r where r.business_id = b.id),
    'reviewCount', (select count(*) from public.reviews r where r.business_id = b.id)
  )
$$;

create function public.search_businesses(
  p_category text default null,
  p_neighborhood text default null,
  p_min_price integer default null,
  p_max_price integer default null,
  p_min_rating numeric default null,
  p_from date default null,
  p_to date default null,
  p_sort text default 'recomendados'
) returns jsonb
language sql stable security definer set search_path = '' as $$
  with matches as (
    select private.business_json(b) as j, b.created_at,
           private.first_free(b.id, private.today(), private.today() + 60) as next_slot
      from public.businesses b
      join public.categories c on c.id = b.category_id
     where b.status = 'published'
       and (p_category is null or c.slug = p_category)
       and (p_neighborhood is null or b.neighborhood = p_neighborhood)
       and ((p_min_price is null and p_max_price is null) or exists (
             select 1 from public.services s
              where s.business_id = b.id and s.is_active
                and s.price_cents between coalesce(p_min_price, 0) and coalesce(p_max_price, 2147483647)))
       and (p_min_rating is null or (select avg(r.rating) from public.reviews r where r.business_id = b.id) >= p_min_rating)
       and (p_from is null or private.first_free(b.id, p_from, coalesce(p_to, p_from)) is not null)
     limit 200
  )
  select coalesce(jsonb_agg(j || jsonb_build_object('nextSlot', next_slot) order by
           case when p_sort = 'valoracion' then (j ->> 'rating')::numeric end desc nulls last,
           case when p_sort = 'precio-asc' then (j ->> 'priceFromCents')::integer end asc nulls last,
           case when p_sort = 'precio-desc' then (j ->> 'priceFromCents')::integer end desc nulls last,
           -- Recomendados: antes quien tiene hueco más pronto.
           next_slot asc nulls last, created_at), '[]'::jsonb)
    from matches
$$;

/* Ficha completa. El propietario también puede ver su borrador. */
create function public.get_business(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.business_json(b) || jsonb_build_object(
    'nextSlot', private.first_free(b.id, private.today(), private.today() + 60),
    'photos', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'path', p.path) order by p.created_at)
                          from public.business_photos p where p.business_id = b.id), '[]'::jsonb),
    'services', coalesce((select jsonb_agg(jsonb_build_object(
                    'id', s.id, 'name', s.name, 'description', s.description, 'priceCents', s.price_cents,
                    'durationMinutes', s.duration_minutes, 'isActive', s.is_active) order by s.created_at)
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

create function public.list_neighborhoods() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(n order by n), '[]'::jsonb)
    from (select distinct neighborhood as n from public.businesses where status = 'published') x
$$;

-- ----------------------------------------------------------------- Reservas
/* Comprueba y guarda en una sola transacción. Dos protecciones:
   1. Un bloqueo por negocio ordena las peticiones simultáneas.
   2. La restricción bookings_no_overlap impide el solape pase lo que pase. */
create function public.create_booking(p_service_id uuid, p_dog_id uuid, p_starts_at timestamptz, p_notes text default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  svc public.services;
  biz public.businesses;
  dog public.dogs;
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

  if (select count(*) from public.bookings
       where customer_id = me and status = 'confirmed' and starts_at > now()) >= 10 then
    raise exception 'too_many_bookings';
  end if;

  select s.is_free into slot_free
    from private.slots(biz.id, svc.duration_minutes, (p_starts_at at time zone 'Europe/Madrid')::date) s
   where s.starts_at = p_starts_at;
  if slot_free is null then raise exception 'slot_unavailable'; end if;
  if not slot_free then raise exception 'slot_taken'; end if;

  insert into public.bookings (customer_id, business_id, service_id, dog_id, starts_at, ends_at,
                               service_name, dog_name, price_cents, notes, cancel_until)
  values (me, biz.id, svc.id, dog.id, p_starts_at, p_starts_at + make_interval(mins => svc.duration_minutes),
          svc.name, dog.name, svc.price_cents, nullif(btrim(p_notes), ''),
          p_starts_at - make_interval(hours => biz.cancellation_hours))
  returning id into new_id;
  return new_id;
exception
  when exclusion_violation then raise exception 'slot_taken';
end $$;

/* El cliente cancela dentro del plazo guardado en la reserva. El negocio, siempre que siga confirmada. */
create function public.cancel_booking(p_booking_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  bk public.bookings;
  as_business boolean;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  select * into bk from public.bookings where id = p_booking_id for update;
  if not found then raise exception 'booking_not_found'; end if;
  as_business := private.owns_business(bk.business_id);
  if not as_business and bk.customer_id is distinct from me then raise exception 'booking_not_found'; end if;
  if bk.status <> 'confirmed' then raise exception 'booking_closed'; end if;
  if not as_business and now() > bk.cancel_until then raise exception 'cancel_too_late'; end if;
  update public.bookings
     set status = 'cancelled', cancelled_at = now(),
         cancelled_by = case when as_business then 'business' else 'customer' end
   where id = bk.id;
end $$;

create function public.complete_booking(p_booking_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  bk public.bookings;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select * into bk from public.bookings where id = p_booking_id for update;
  if not found or not private.owns_business(bk.business_id) then raise exception 'booking_not_found'; end if;
  if bk.status <> 'confirmed' then raise exception 'booking_closed'; end if;
  if bk.starts_at > now() then raise exception 'booking_not_started'; end if;
  update public.bookings set status = 'completed' where id = bk.id;
end $$;

create function public.create_review(p_booking_id uuid, p_rating integer, p_comment text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  bk public.bookings;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  select * into bk from public.bookings where id = p_booking_id and customer_id = me;
  if not found then raise exception 'booking_not_found'; end if;
  if bk.status <> 'completed' then raise exception 'review_not_allowed'; end if;
  insert into public.reviews (booking_id, customer_id, business_id, author_name, rating, comment)
  -- En público solo aparece el nombre de pila.
  select bk.id, me, bk.business_id, coalesce(nullif(split_part(btrim(p.full_name), ' ', 1), ''), 'Cliente'),
         p_rating, btrim(coalesce(p_comment, ''))
    from public.profiles p where p.id = me;
exception
  when unique_violation then raise exception 'already_reviewed';
end $$;

-- ----------------------------------------------------- Listados de reservas
create function private.booking_json(bk public.bookings) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', bk.id, 'serviceName', bk.service_name, 'dogName', bk.dog_name, 'priceCents', bk.price_cents,
    'status', bk.status, 'notes', bk.notes, 'cancelUntil', bk.cancel_until, 'cancelledBy', bk.cancelled_by,
    'startsAtIso', bk.starts_at, 'endsAtIso', bk.ends_at,
    'date', to_char(bk.starts_at at time zone 'Europe/Madrid', 'YYYY-MM-DD'),
    'startsAt', to_char(bk.starts_at at time zone 'Europe/Madrid', 'HH24:MI'),
    'endsAt', to_char(bk.ends_at at time zone 'Europe/Madrid', 'HH24:MI'))
$$;

create function public.list_my_bookings() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.booking_json(bk) || jsonb_build_object(
           'businessName', b.name, 'businessSlug', b.slug, 'businessPublished', b.status = 'published',
           'businessAddress', b.address || ', ' || b.neighborhood, 'businessPhone', b.contact_phone,
           'reviewed', exists (select 1 from public.reviews r where r.booking_id = bk.id)) order by bk.starts_at), '[]'::jsonb)
    from public.bookings bk join public.businesses b on b.id = bk.business_id
   where bk.customer_id = (select auth.uid())
$$;

/* El negocio ve de cada cliente solo lo necesario para atender la cita. */
create function public.list_business_bookings() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.booking_json(bk) || jsonb_build_object(
           'customerId', bk.customer_id,
           'customerName', nullif(p.full_name, ''), 'customerPhone', p.phone, 'customerEmail', p.email,
           'dogBreed', d.breed, 'dogSize', d.size, 'dogNotes', d.notes) order by bk.starts_at), '[]'::jsonb)
    from public.bookings bk
    join public.businesses b on b.id = bk.business_id
    left join public.profiles p on p.id = bk.customer_id
    left join public.dogs d on d.id = bk.dog_id
   where b.owner_id = (select auth.uid()) and bk.starts_at > now() - interval '1 year'
$$;

/* Sustituye el horario semanal completo. Corre con los permisos de quien llama, así que aplica RLS. */
create function public.set_business_hours(p_business_id uuid, p_hours jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if not private.owns_business(p_business_id) then raise exception 'business_not_found'; end if;
  delete from public.business_hours where business_id = p_business_id;
  insert into public.business_hours (business_id, weekday, opens_at, closes_at)
  select p_business_id, (h ->> 'weekday')::integer, (h ->> 'opensAt')::time, (h ->> 'closesAt')::time
    from jsonb_array_elements(p_hours) h;
exception
  when exclusion_violation then raise exception 'hours_overlap';
  when check_violation then raise exception 'hours_invalid';
end $$;

-- ----------------------------------------------------------------- Permisos
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.has_role(text), private.owns_business(uuid), private.is_published(uuid)
  to anon, authenticated;

revoke execute on function
  public.get_slots(uuid, date), public.get_available_days(uuid, date, date), public.get_business(text),
  public.search_businesses(text, text, integer, integer, numeric, date, date, text), public.list_neighborhoods(),
  public.create_booking(uuid, uuid, timestamptz, text), public.cancel_booking(uuid), public.complete_booking(uuid),
  public.create_review(uuid, integer, text), public.list_my_bookings(), public.list_business_bookings(),
  public.set_business_hours(uuid, jsonb)
from public, anon, authenticated;

grant execute on function
  public.get_slots(uuid, date), public.get_available_days(uuid, date, date), public.get_business(text),
  public.search_businesses(text, text, integer, integer, numeric, date, date, text), public.list_neighborhoods()
to anon, authenticated;

grant execute on function
  public.create_booking(uuid, uuid, timestamptz, text), public.cancel_booking(uuid), public.complete_booking(uuid),
  public.create_review(uuid, integer, text), public.list_my_bookings(), public.list_business_bookings(),
  public.set_business_hours(uuid, jsonb)
to authenticated;
