-- WOFFY 7. Mapa y directorio: negocios sin propietario, tiendas, propuestas, reclamaciones e importaciones.
-- Amplía la tabla businesses. No crea otra: reservas, servicios y perfiles siguen igual.

-- ================================================================ Categorías
-- Para añadir una categoría al mapa basta con insertar una fila aquí.
alter table public.categories
  add column bookable boolean not null default true,
  add column color text not null default '#315b4b' check (color ~ '^#[0-9a-f]{6}$'),
  add column icon text not null default 'paw';
update public.categories set color = '#315b4b', icon = 'scissors' where slug = 'peluqueria';
update public.categories set color = '#2f6690', icon = 'stethoscope' where slug = 'veterinario';
update public.categories set color = '#9a5b13', icon = 'graduation' where slug = 'adiestramiento';
insert into public.categories (slug, name_es, name_ca, description_es, description_ca, position, bookable, color, icon) values
  ('tienda', 'Tienda de animales', 'Botiga d’animals',
   'Alimentación, accesorios y productos para tu perro.', 'Alimentació, accessoris i productes per al teu gos.', 4, false, '#8a3f5c', 'store');

-- ================================================================== Negocios
create function private.plain(p_text text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select btrim(regexp_replace(
    translate(lower(coalesce(p_text, '')), 'áàäâéèëêíìïîóòöôúùüûñç·''’', 'aaaaeeeeiiiioooouuuunc'),
    '[^a-z0-9]+', ' ', 'g'))
$$;

alter table public.businesses
  alter column owner_id drop not null,
  add column website text check (website ~ '^https?://[^\s]+$' and char_length(website) <= 300),
  -- De dónde sale la ficha.
  add column source text not null default 'owner' check (source in ('owner', 'team', 'community', 'openstreetmap', 'open_data')),
  add column source_url text check (source_url ~ '^https?://[^\s]+$' and char_length(source_url) <= 500),
  add column external_id text check (char_length(external_id) <= 120),
  add column imported_at timestamptz,
  add column last_checked_at timestamptz,
  -- registered: la creó un profesional al registrarse. claimed: WOFFY comprobó quién la gestiona.
  add column claim_status text not null default 'registered' check (claim_status in ('unclaimed', 'registered', 'claimed')),
  add column verification_status text not null default 'unverified' check (verification_status in ('unverified', 'verified')),
  -- Textos sin tildes ni mayúsculas, para buscar y detectar duplicados con índice.
  add column name_key text generated always as (private.plain(name)) stored,
  add column area_key text generated always as (private.plain(neighborhood)) stored,
  add column city_key text generated always as (private.plain(city)) stored,
  add constraint businesses_ownership check ((owner_id is null) = (claim_status = 'unclaimed'));

grant insert (website), update (website) on public.businesses to authenticated;

-- El mismo registro externo no puede entrar dos veces.
create unique index businesses_external_idx on public.businesses (source, external_id) where external_id is not null;
create index businesses_name_key_idx on public.businesses (name_key text_pattern_ops);
create index businesses_city_key_idx on public.businesses (city_key text_pattern_ops);
create index businesses_postal_idx on public.businesses (postal_code) where status = 'published';
-- Índice espacial con los tipos propios de PostgreSQL. Con millones de filas convendría PostGIS.
create index businesses_location_idx on public.businesses
  using gist (point(longitude::float8, latitude::float8)) where status = 'published';

-- Para publicar: los negocios sin propietario y las categorías sin reservas no necesitan servicios ni horario.
create or replace function private.check_publishable() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  bookable boolean;
begin
  if new.status <> 'published' or old.status = 'published' then return new; end if;
  if new.address = '' or new.city = '' or new.province = '' or new.latitude is null then
    raise exception 'business_incomplete';
  end if;
  if new.owner_id is null then return new; end if;
  select c.bookable into bookable from public.categories c where c.id = new.category_id;
  if new.description = '' or (bookable and (
       not exists (select 1 from public.services s where s.business_id = new.id and s.is_active)
       or not exists (select 1 from public.business_hours h where h.business_id = new.id))) then
    raise exception 'business_incomplete';
  end if;
  return new;
end $$;

/* Si el propietario cambia los datos comprobados, el distintivo de verificado se retira hasta revisarlos. */
create function private.reset_verification() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.verification_status = 'verified' and old.verification_status = 'verified' and not private.has_role('admin')
     and (new.name, new.address, new.city, new.province, new.category_id)
         is distinct from (old.name, old.address, old.city, old.province, old.category_id) then
    new.verification_status := 'unverified';
  end if;
  return new;
end $$;
create trigger businesses_reset_verification before update on public.businesses
  for each row execute function private.reset_verification();

-- Una cuenta con negocio no se borra sin decidir antes qué pasa con él; por eso owner_id sigue con "restrict".

-- ================================================================ Duplicados
create function private.find_duplicate(
  p_name text, p_city text, p_lat numeric, p_lng numeric, p_phone text default null, p_website text default null, p_except uuid default null
) returns uuid
language sql stable security definer set search_path = '' as $$
  with wanted as (
    select private.plain(p_name) as name, private.plain(p_city) as city,
           nullif(right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 9), '') as phone,
           nullif(regexp_replace(lower(coalesce(p_website, '')), '^https?://(www\.)?|/+$', '', 'g'), '') as website
  )
  select b.id from public.businesses b, wanted w
   where b.id is distinct from p_except
     and (
       (b.city_key = w.city and (
          b.name_key = w.name
          or right(regexp_replace(coalesce(b.contact_phone, ''), '\D', '', 'g'), 9) = w.phone
          or regexp_replace(lower(coalesce(b.website, '')), '^https?://(www\.)?|/+$', '', 'g') = w.website))
       -- Mismo nombre a menos de 300 m, aunque la ciudad esté escrita de otra forma.
       or (b.name_key = w.name and p_lat is not null and private.distance_km(p_lat, p_lng, b.latitude, b.longitude) <= 0.3)
     )
   order by (b.name_key = w.name) desc limit 1
$$;

-- ================================================== Propuestas y reclamaciones
create table public.business_suggestions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete set null,
  name text not null check (char_length(btrim(name)) between 2 and 80),
  category_id uuid not null references public.categories (id),
  address text not null check (char_length(btrim(address)) between 3 and 160),
  city text not null check (char_length(city) between 1 and 80),
  province text not null check (char_length(province) between 1 and 60),
  postal_code text check (postal_code ~ '^[0-9]{5}$'),
  latitude numeric(8, 5) check (latitude between 35 and 44.5),
  longitude numeric(8, 5) check (longitude between -9.6 and 4.6),
  exact_location boolean not null default false,
  website text check (website ~ '^https?://[^\s]+$' and char_length(website) <= 300),
  info text check (char_length(info) <= 500),
  name_key text generated always as (private.plain(name)) stored,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  business_id uuid references public.businesses (id) on delete set null,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles (id) on delete set null
);
create index business_suggestions_status_idx on public.business_suggestions (status, created_at);
create index business_suggestions_user_idx on public.business_suggestions (user_id, created_at);
-- La misma propuesta no se acumula mientras espera revisión.
create unique index business_suggestions_once on public.business_suggestions (name_key, city, province) where status = 'pending';

create table public.business_claims (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  position text not null check (char_length(btrim(position)) between 2 and 80),
  contact_phone text not null check (contact_phone ~ '^\+?[0-9 ]{9,20}$'),
  evidence text not null check (char_length(btrim(evidence)) between 10 and 800),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles (id) on delete set null
);
create unique index business_claims_once on public.business_claims (business_id, user_id) where status = 'pending';
create index business_claims_status_idx on public.business_claims (status, created_at);
create index business_claims_user_idx on public.business_claims (user_id);

-- ========================================================= Importaciones futuras
create table public.import_runs (
  id uuid primary key default gen_random_uuid(),
  source text not null check (source in ('openstreetmap', 'open_data', 'team')),
  source_name text not null check (char_length(source_name) between 2 and 120),
  license text not null check (char_length(license) between 2 and 120),
  created integer not null default 0,
  updated integer not null default 0,
  skipped integer not null default 0,
  failed integer not null default 0,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create table public.import_events (
  id bigint generated always as identity primary key,
  run_id uuid not null references public.import_runs (id) on delete cascade,
  external_id text,
  business_id uuid references public.businesses (id) on delete set null,
  action text not null check (action in ('created', 'updated', 'unchanged', 'duplicate', 'claimed', 'error')),
  detail text,
  created_at timestamptz not null default now()
);
create index import_events_run_idx on public.import_events (run_id);
create index import_events_business_idx on public.import_events (business_id);

alter table public.business_suggestions enable row level security;
alter table public.business_claims enable row level security;
alter table public.import_runs enable row level security;
alter table public.import_events enable row level security;
revoke all on public.business_suggestions, public.business_claims, public.import_runs, public.import_events from anon, authenticated;

-- Cada persona ve lo que envió. El equipo lo revisa con las funciones admin_*.
grant select on public.business_suggestions, public.business_claims to authenticated;
create policy "ver mis propuestas" on public.business_suggestions for select to authenticated
  using (user_id = (select auth.uid()));
create policy "ver mis reclamaciones" on public.business_claims for select to authenticated
  using (user_id = (select auth.uid()));
grant select on public.import_runs, public.import_events to authenticated;
create policy "importaciones: solo administración" on public.import_runs for select to authenticated
  using (private.has_role('admin'));
create policy "incidencias: solo administración" on public.import_events for select to authenticated
  using (private.has_role('admin'));

-- ====================================================================== Mapa
create function private.map_item(b public.businesses) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', b.id, 'slug', b.slug, 'name', b.name,
    'categorySlug', (select c.slug from public.categories c where c.id = b.category_id),
    'address', b.address, 'neighborhood', b.neighborhood, 'city', b.city, 'postalCode', b.postal_code,
    'lat', b.latitude, 'lng', b.longitude, 'exact', b.exact_location,
    'phone', b.contact_phone, 'website', b.website,
    'coverPath', coalesce(b.cover_path, b.logo_path),
    'claimStatus', b.claim_status, 'verified', b.verification_status = 'verified',
    'canBook', exists (select 1 from public.services s where s.business_id = b.id and s.is_active))
$$;

/* Negocios de la zona visible. Si no caben, el servidor devuelve grupos con su recuento:
   la respuesta tiene un tamaño máximo haya 10 negocios o 100.000. */
create function public.map_businesses(
  p_west numeric, p_south numeric, p_east numeric, p_north numeric, p_categories jsonb default null, p_limit integer default 300
) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  area box := box(point(p_west::float8, p_south::float8), point(p_east::float8, p_north::float8));
  cap integer := least(greatest(coalesce(p_limit, 300), 1), 500);
  cell float8 := greatest((p_east - p_west)::float8 / 8, 0.0001);
  total integer;
  result jsonb;
begin
  select count(*) into total from public.businesses b join public.categories c on c.id = b.category_id
   where b.status = 'published' and b.latitude is not null
     and point(b.longitude::float8, b.latitude::float8) <@ area
     and (p_categories is null or p_categories ? c.slug);

  if total <= cap then
    select coalesce(jsonb_agg(private.map_item(b) order by b.exact_location desc, b.name), '[]'::jsonb) into result
      from public.businesses b join public.categories c on c.id = b.category_id
     where b.status = 'published' and b.latitude is not null
       and point(b.longitude::float8, b.latitude::float8) <@ area
       and (p_categories is null or p_categories ? c.slug);
    return jsonb_build_object('total', total, 'items', result, 'groups', '[]'::jsonb);
  end if;

  select jsonb_agg(jsonb_build_object('lat', g.lat, 'lng', g.lng, 'count', g.n)) into result from (
    select round(avg(b.latitude), 5) as lat, round(avg(b.longitude), 5) as lng, count(*) as n
      from public.businesses b join public.categories c on c.id = b.category_id
     where b.status = 'published' and b.latitude is not null
       and point(b.longitude::float8, b.latitude::float8) <@ area
       and (p_categories is null or p_categories ? c.slug)
     group by floor(b.longitude::float8 / cell), floor(b.latitude::float8 / cell)) g;
  return jsonb_build_object('total', total, 'items', '[]'::jsonb, 'groups', result);
end $$;

/* Buscador del mapa: por nombre, barrio o código postal. */
create function public.find_businesses(p_text text) returns jsonb
language sql stable security definer set search_path = '' as $$
  with q as materialized (select private.plain(p_text) as t)
  select coalesce(jsonb_agg(private.map_item(b) order by found.starts desc, b.name), '[]'::jsonb)
    from (
      select x.id, (x.name_key like q.t || '%') as starts from public.businesses x, q
       where char_length(q.t) >= 2 and x.status = 'published' and x.latitude is not null
         and (x.name_key like '%' || q.t || '%' or ' ' || x.area_key like '% ' || q.t || '%' or x.postal_code = q.t)
       order by starts desc, x.name limit 6
    ) found join public.businesses b on b.id = found.id
$$;

-- ============================================================= Ficha y búsqueda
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
    'claimStatus', b.claim_status, 'verified', b.verification_status = 'verified',
    'priceFromCents', (select min(s.price_cents) from public.services s where s.business_id = b.id and s.is_active),
    'rating', (select round(avg(r.rating), 1) from public.reviews r where r.business_id = b.id),
    'reviewCount', (select count(*) from public.reviews r where r.business_id = b.id)
  )
$$;

-- "Explorar" sigue siendo para reservar: las fichas del directorio sin servicios solo salen en el mapa.
create or replace function public.search_businesses(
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
       and exists (select 1 from public.services a where a.business_id = b.id and a.is_active)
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

create or replace function public.list_neighborhoods(p_city text, p_province text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(distinct b.neighborhood), '[]'::jsonb) from public.businesses b
   where b.status = 'published' and b.city = p_city and b.province = p_province and b.neighborhood <> ''
     and exists (select 1 from public.services s where s.business_id = b.id and s.is_active)
$$;

-- ====================================================== Proponer y reclamar
/* Devuelve {status: created | exists | already_suggested, slug, name}. */
create function public.suggest_business(
  p_name text, p_category_id uuid, p_address text, p_city text, p_province text, p_postal_code text default null,
  p_lat numeric default null, p_lng numeric default null, p_exact boolean default false,
  p_website text default null, p_info text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  existing public.businesses;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  if (select count(*) from public.business_suggestions where user_id = me and created_at > now() - interval '1 day') >= 10
     or (select count(*) from public.business_suggestions where user_id = me and status = 'pending') >= 20 then
    raise exception 'too_many_suggestions';
  end if;
  select b.* into existing from public.businesses b
   where b.id = private.find_duplicate(p_name, p_city, p_lat, p_lng, null, p_website) and b.status = 'published';
  if found then
    return jsonb_build_object('status', 'exists', 'slug', existing.slug, 'name', existing.name);
  end if;
  insert into public.business_suggestions (user_id, name, category_id, address, city, province, postal_code, latitude, longitude, exact_location, website, info)
  values (me, btrim(p_name), p_category_id, btrim(p_address), p_city, p_province, nullif(p_postal_code, ''), p_lat, p_lng,
          coalesce(p_exact, false), nullif(btrim(p_website), ''), nullif(btrim(p_info), ''));
  return jsonb_build_object('status', 'created');
exception
  when unique_violation then return jsonb_build_object('status', 'already_suggested');
end $$;

/* Antes de crear un perfil: ¿ya hay una ficha pública parecida que se pueda reclamar? */
create function public.similar_business(p_name text, p_city text, p_lat numeric default null, p_lng numeric default null, p_website text default null)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('slug', b.slug, 'name', b.name, 'address', b.address) from public.businesses b
   where b.id = private.find_duplicate(p_name, p_city, p_lat, p_lng, null, p_website)
     and b.status = 'published' and b.claim_status = 'unclaimed'
$$;

create function public.claim_business(p_business_id uuid, p_position text, p_phone text, p_evidence text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'not_authenticated'; end if;
  if not private.has_role('professional') then raise exception 'only_professionals'; end if;
  if not exists (select 1 from public.businesses where id = p_business_id and status = 'published' and claim_status = 'unclaimed') then
    raise exception 'claim_unavailable';
  end if;
  if exists (select 1 from public.businesses where owner_id = me) then raise exception 'already_has_business'; end if;
  if (select count(*) from public.business_claims where user_id = me and status = 'pending') >= 3 then
    raise exception 'too_many_claims';
  end if;
  insert into public.business_claims (business_id, user_id, position, contact_phone, evidence)
  values (p_business_id, me, btrim(p_position), p_phone, btrim(p_evidence));
exception
  when unique_violation then raise exception 'already_claimed_by_you';
end $$;

-- ============================================================ Administración
create function private.require_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if not private.has_role('admin') then raise exception 'only_admin'; end if;
end $$;

create function public.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return jsonb_build_object(
    'suggestions', coalesce((select jsonb_agg(jsonb_build_object(
        'id', s.id, 'name', s.name, 'categoryId', s.category_id, 'address', s.address, 'city', s.city, 'province', s.province,
        'postalCode', s.postal_code, 'lat', s.latitude, 'lng', s.longitude, 'exact', s.exact_location,
        'website', s.website, 'info', s.info, 'createdAt', s.created_at, 'author', p.email,
        'duplicate', (select jsonb_build_object('slug', b.slug, 'name', b.name) from public.businesses b
                       where b.id = private.find_duplicate(s.name, s.city, s.latitude, s.longitude, null, s.website))) order by s.created_at)
      from public.business_suggestions s left join public.profiles p on p.id = s.user_id where s.status = 'pending'), '[]'::jsonb),
    'claims', coalesce((select jsonb_agg(jsonb_build_object(
        'id', c.id, 'businessName', b.name, 'businessSlug', b.slug, 'businessPhone', b.contact_phone, 'businessWebsite', b.website,
        'name', p.full_name, 'email', p.email, 'position', c.position, 'phone', c.contact_phone, 'evidence', c.evidence,
        'createdAt', c.created_at) order by c.created_at)
      from public.business_claims c join public.businesses b on b.id = c.business_id join public.profiles p on p.id = c.user_id
     where c.status = 'pending'), '[]'::jsonb));
end $$;

/* Listado paginado y con búsqueda, pensado para un directorio grande. */
create function public.admin_list_businesses(p_text text default '', p_page integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  q text := private.plain(p_text);
begin
  perform private.require_admin();
  return (
    with found as (
      select b.* from public.businesses b
       where q = '' or b.name_key like '%' || q || '%' or b.city_key like q || '%'
    ), page as (
      select * from found order by created_at desc, id limit 25 offset greatest(p_page, 0) * 25
    )
    select jsonb_build_object('total', (select count(*) from found), 'items', coalesce(jsonb_agg(jsonb_build_object(
      'id', b.id, 'slug', b.slug, 'name', b.name, 'categoryId', b.category_id, 'description', b.description,
      'address', b.address, 'neighborhood', b.neighborhood, 'city', b.city, 'province', b.province, 'postalCode', b.postal_code,
      'lat', b.latitude, 'lng', b.longitude, 'exact', b.exact_location, 'phone', b.contact_phone, 'website', b.website,
      'source', b.source, 'sourceUrl', b.source_url, 'lastCheckedAt', b.last_checked_at,
      'claimStatus', b.claim_status, 'verified', b.verification_status = 'verified', 'status', b.status) order by b.created_at desc, b.id), '[]'::jsonb))
      from page b);
end $$;

/* Crea o corrige una ficha del directorio. Con p_suggestion_id, además aprueba esa propuesta.
   Las fichas con propietario no se editan desde aquí: las gestiona él. */
create function public.admin_save_business(
  p_id uuid, p_name text, p_category_id uuid, p_address text, p_city text, p_province text, p_lat numeric, p_lng numeric,
  p_exact boolean, p_postal_code text default null, p_neighborhood text default '', p_phone text default null,
  p_website text default null, p_description text default '', p_source_url text default null, p_suggestion_id uuid default null
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  duplicate uuid;
  saved public.businesses;
begin
  perform private.require_admin();
  duplicate := private.find_duplicate(p_name, p_city, p_lat, p_lng, p_phone, p_website, p_id);
  if duplicate is not null then raise exception 'business_duplicate'; end if;
  if p_id is null then
    insert into public.businesses (owner_id, claim_status, source, name, category_id, address, neighborhood, city, province, postal_code,
                                   latitude, longitude, exact_location, contact_phone, website, description, source_url, last_checked_at)
    values (null, 'unclaimed', case when p_suggestion_id is null then 'team' else 'community' end, btrim(p_name), p_category_id,
            btrim(p_address), btrim(p_neighborhood), p_city, p_province, nullif(p_postal_code, ''), p_lat, p_lng, p_exact,
            nullif(p_phone, ''), nullif(btrim(p_website), ''), btrim(p_description), nullif(btrim(p_source_url), ''), now())
    returning * into saved;
    update public.businesses set status = 'published' where id = saved.id;
  else
    update public.businesses
       set name = btrim(p_name), category_id = p_category_id, address = btrim(p_address), neighborhood = btrim(p_neighborhood),
           city = p_city, province = p_province, postal_code = nullif(p_postal_code, ''), latitude = p_lat, longitude = p_lng,
           exact_location = p_exact, contact_phone = nullif(p_phone, ''), website = nullif(btrim(p_website), ''),
           description = btrim(p_description), source_url = nullif(btrim(p_source_url), ''), last_checked_at = now()
     where id = p_id and owner_id is null returning * into saved;
    if not found then raise exception 'business_has_owner'; end if;
  end if;
  if p_suggestion_id is not null then
    update public.business_suggestions set status = 'approved', business_id = saved.id, reviewed_at = now(), reviewed_by = auth.uid()
     where id = p_suggestion_id and status = 'pending';
    if not found then raise exception 'already_reviewed_item'; end if;
  end if;
  return saved.slug;
end $$;

create function public.admin_set_business_state(p_id uuid, p_published boolean default null, p_verified boolean default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  update public.businesses
     set status = case when p_published is null then status when p_published then 'published' else 'draft' end,
         verification_status = case when p_verified is null then verification_status when p_verified then 'verified' else 'unverified' end,
         last_checked_at = case when p_verified then now() else last_checked_at end
   where id = p_id;
  if not found then raise exception 'business_not_found'; end if;
end $$;

create function public.admin_reject_suggestion(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  update public.business_suggestions set status = 'rejected', reviewed_at = now(), reviewed_by = auth.uid()
   where id = p_id and status = 'pending';
  if not found then raise exception 'already_reviewed_item'; end if;
end $$;

/* Aprobar entrega la gestión de la ficha. Debe hacerse solo tras comprobar la relación con el negocio. */
create function public.admin_review_claim(p_id uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  claim public.business_claims;
begin
  perform private.require_admin();
  select * into claim from public.business_claims where id = p_id and status = 'pending' for update;
  if not found then raise exception 'already_reviewed_item'; end if;
  if p_approve then
    if exists (select 1 from public.businesses where owner_id = claim.user_id) then raise exception 'already_has_business'; end if;
    update public.businesses set owner_id = claim.user_id, claim_status = 'claimed'
     where id = claim.business_id and claim_status = 'unclaimed';
    if not found then raise exception 'claim_unavailable'; end if;
    -- Las demás solicitudes sobre esa ficha dejan de tener sentido.
    update public.business_claims set status = 'rejected', reviewed_at = now(), reviewed_by = auth.uid()
     where business_id = claim.business_id and status = 'pending' and id <> claim.id;
  end if;
  update public.business_claims set status = case when p_approve then 'approved' else 'rejected' end,
         reviewed_at = now(), reviewed_by = auth.uid() where id = claim.id;
end $$;

/* Preparada para la futura importación. Procesa lotes pequeños de una fuente con licencia conocida.
   - Mismo external_id: actualiza la ficha, sin duplicarla.
   - Parecido a otra ficha: no la crea y anota "duplicate" para revisarla.
   - Ficha con propietario: nunca la pisa.
   Cada fila lleva: externalId, name, category, address, city, province, lat, lng y, si existen, postalCode, phone, website, sourceUrl. */
create function public.import_businesses(p_source text, p_source_name text, p_license text, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  run public.import_runs;
  r jsonb;
  current public.businesses;
  target uuid;
  category uuid;
  act text;
  note text;
begin
  perform private.require_admin();
  if jsonb_array_length(p_rows) > 500 then raise exception 'import_too_large'; end if;
  insert into public.import_runs (source, source_name, license, created_by) values (p_source, p_source_name, p_license, auth.uid()) returning * into run;

  for r in select * from jsonb_array_elements(p_rows) loop
    act := null; note := null; target := null;
    begin
      if coalesce(r ->> 'externalId', '') = '' then raise exception 'falta externalId'; end if;
      select id into category from public.categories where slug = r ->> 'category';
      if category is null then raise exception 'categoría desconocida: %', r ->> 'category'; end if;

      select * into current from public.businesses where source = p_source and external_id = r ->> 'externalId';
      if found then
        target := current.id;
        if current.owner_id is not null then
          act := 'claimed';
        elsif (current.name, current.category_id, current.address, current.city, current.province, current.postal_code, current.contact_phone, current.website, current.latitude, current.longitude)
              is not distinct from (r ->> 'name', category, coalesce(r ->> 'address', ''), r ->> 'city', r ->> 'province', r ->> 'postalCode', r ->> 'phone', r ->> 'website',
                                    round((r ->> 'lat')::numeric, 5), round((r ->> 'lng')::numeric, 5)) then
          act := 'unchanged';
          update public.businesses set last_checked_at = now() where id = current.id;
        else
          act := 'updated';
          update public.businesses
             set name = r ->> 'name', category_id = category, address = coalesce(r ->> 'address', ''), city = r ->> 'city', province = r ->> 'province',
                 postal_code = r ->> 'postalCode', contact_phone = r ->> 'phone', website = r ->> 'website',
                 latitude = (r ->> 'lat')::numeric, longitude = (r ->> 'lng')::numeric,
                 source_url = r ->> 'sourceUrl', last_checked_at = now()
           where id = current.id;
        end if;
      else
        target := private.find_duplicate(r ->> 'name', r ->> 'city', (r ->> 'lat')::numeric, (r ->> 'lng')::numeric, r ->> 'phone', r ->> 'website');
        if target is not null then
          act := 'duplicate';
        else
          insert into public.businesses (owner_id, claim_status, source, external_id, source_url, imported_at, last_checked_at, name, category_id,
                                         address, city, province, postal_code, contact_phone, website, latitude, longitude, exact_location)
          values (null, 'unclaimed', p_source, r ->> 'externalId', r ->> 'sourceUrl', now(), now(), r ->> 'name', category,
                  coalesce(r ->> 'address', ''), r ->> 'city', r ->> 'province', r ->> 'postalCode', r ->> 'phone', r ->> 'website',
                  (r ->> 'lat')::numeric, (r ->> 'lng')::numeric, true)
          returning id into target;
          update public.businesses set status = 'published' where id = target;
          act := 'created';
        end if;
      end if;
    exception when others then
      -- Una fila con problemas no detiene el lote: queda anotada.
      act := 'error'; note := left(sqlerrm, 300); target := null;
    end;
    insert into public.import_events (run_id, external_id, business_id, action, detail) values (run.id, r ->> 'externalId', target, act, note);
  end loop;

  update public.import_runs i set
    created = (select count(*) from public.import_events e where e.run_id = i.id and e.action = 'created'),
    updated = (select count(*) from public.import_events e where e.run_id = i.id and e.action = 'updated'),
    skipped = (select count(*) from public.import_events e where e.run_id = i.id and e.action in ('unchanged', 'duplicate', 'claimed')),
    failed = (select count(*) from public.import_events e where e.run_id = i.id and e.action = 'error')
   where i.id = run.id returning * into run;
  return jsonb_build_object('runId', run.id, 'created', run.created, 'updated', run.updated, 'skipped', run.skipped, 'failed', run.failed);
end $$;

-- ================================================================== Permisos
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.has_role(text), private.owns_business(uuid), private.is_published(uuid),
  private.owns_service(uuid), private.service_is_public(uuid) to anon, authenticated;
grant execute on function private.can_view_dog_photo(text) to authenticated;
-- La usan las columnas generadas al escribir en businesses.
grant execute on function private.plain(text) to anon, authenticated;

revoke execute on function
  public.map_businesses(numeric, numeric, numeric, numeric, jsonb, integer), public.find_businesses(text),
  public.suggest_business(text, uuid, text, text, text, text, numeric, numeric, boolean, text, text),
  public.similar_business(text, text, numeric, numeric, text),
  public.claim_business(uuid, text, text, text), public.admin_overview(), public.admin_list_businesses(text, integer),
  public.admin_save_business(uuid, text, uuid, text, text, text, numeric, numeric, boolean, text, text, text, text, text, text, uuid),
  public.admin_set_business_state(uuid, boolean, boolean), public.admin_reject_suggestion(uuid),
  public.admin_review_claim(uuid, boolean), public.import_businesses(text, text, text, jsonb)
from public, anon, authenticated;
grant execute on function
  public.map_businesses(numeric, numeric, numeric, numeric, jsonb, integer), public.find_businesses(text)
to anon, authenticated;
grant execute on function
  public.suggest_business(text, uuid, text, text, text, text, numeric, numeric, boolean, text, text),
  public.similar_business(text, text, numeric, numeric, text),
  public.claim_business(uuid, text, text, text), public.admin_overview(), public.admin_list_businesses(text, integer),
  public.admin_save_business(uuid, text, uuid, text, text, text, numeric, numeric, boolean, text, text, text, text, text, text, uuid),
  public.admin_set_business_state(uuid, boolean, boolean), public.admin_reject_suggestion(uuid),
  public.admin_review_claim(uuid, boolean), public.import_businesses(text, text, text, jsonb)
to authenticated;
