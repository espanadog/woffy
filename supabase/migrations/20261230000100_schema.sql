-- WOFFY 1/4. Tablas, restricciones, índices y triggers.
-- No borra nada: si alguna tabla ya existe, la migración se detiene sin tocarla.

create extension if not exists btree_gist with schema extensions;

-- Funciones internas. Este esquema no se expone en la API de Supabase.
create schema if not exists private;

-- ---------------------------------------------------------------- Perfiles
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '' check (char_length(full_name) <= 120),
  email text,
  phone text check (phone is null or phone ~ '^\+?[0-9 ]{9,20}$'),
  role text not null default 'customer' check (role in ('customer', 'professional', 'admin')),
  preferred_language text not null default 'es' check (preferred_language in ('es', 'ca')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ------------------------------------------------------------------ Perros
create table public.dogs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  breed text check (char_length(breed) <= 80),
  size text not null check (size in ('small', 'medium', 'large')),
  birth_date date check (birth_date > '1990-01-01'),
  photo_path text,
  notes text check (char_length(notes) <= 500),
  created_at timestamptz not null default now(),
  constraint dogs_photo_in_own_folder check (photo_path is null or photo_path like owner_id::text || '/%')
);
create index dogs_owner_idx on public.dogs (owner_id);

-- -------------------------------------------------------------- Categorías
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name_es text not null,
  name_ca text not null,
  description_es text not null default '',
  description_ca text not null default '',
  position integer not null default 0,
  is_active boolean not null default true
);

insert into public.categories (slug, name_es, name_ca, description_es, description_ca, position) values
  ('peluqueria', 'Peluquería canina', 'Perruqueria canina',
   'Baño, corte y cuidado del pelo según su raza.', 'Bany, tall i cura del pèl segons la raça.', 1),
  ('veterinario', 'Veterinario', 'Veterinari',
   'Revisiones, vacunas y consultas con cita previa.', 'Revisions, vacunes i consultes amb cita prèvia.', 2),
  ('adiestramiento', 'Adiestramiento', 'Ensinistrament',
   'Educación para cachorros y perros adultos.', 'Educació per a cadells i gossos adults.', 3);

-- ---------------------------------------------------------------- Negocios
create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles (id) on delete restrict,
  category_id uuid not null references public.categories (id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 2 and 80),
  slug text not null unique,
  description text not null default '' check (char_length(description) <= 1500),
  address text not null default '' check (char_length(address) <= 160),
  neighborhood text not null default '' check (char_length(neighborhood) <= 80),
  city text not null default 'Barcelona',
  postal_code text check (postal_code ~ '^[0-9]{5}$'),
  contact_phone text check (contact_phone ~ '^\+?[0-9 ]{9,20}$'),
  contact_email text check (contact_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  logo_path text,
  cover_path text,
  cancellation_hours integer not null default 24 check (cancellation_hours in (0, 2, 12, 24, 48)),
  status text not null default 'draft' check (status in ('draft', 'published')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint businesses_media_in_own_folder check (
    (logo_path is null or logo_path like owner_id::text || '/%')
    and (cover_path is null or cover_path like owner_id::text || '/%')
  )
);
-- El MVP trabaja con un negocio por profesional. Basta con quitar este índice para ampliarlo.
create unique index businesses_one_per_owner on public.businesses (owner_id);
create index businesses_public_idx on public.businesses (category_id, neighborhood) where status = 'published';

create table public.business_photos (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  path text not null,
  created_at timestamptz not null default now()
);
create index business_photos_business_idx on public.business_photos (business_id, created_at);

-- --------------------------------------------------------------- Servicios
create table public.services (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 80),
  description text not null default '' check (char_length(description) <= 500),
  price_cents integer not null check (price_cents between 0 and 1000000),
  duration_minutes integer not null check (duration_minutes between 10 and 480 and duration_minutes % 5 = 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create index services_business_idx on public.services (business_id);

-- ---------------------------------------------------------------- Horarios
-- Varias filas en un día representan las pausas. Un día sin filas está cerrado.
create table public.business_hours (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  weekday integer not null check (weekday between 1 and 7), -- 1 = lunes
  opens_at time not null,
  closes_at time not null,
  check (opens_at < closes_at),
  constraint business_hours_no_overlap exclude using gist (
    business_id with =,
    weekday with =,
    int4range((extract(epoch from opens_at) / 60)::integer, (extract(epoch from closes_at) / 60)::integer) with &&
  )
);

-- is_available = false bloquea un tramo. true abre un tramo fuera del horario habitual.
create table public.availability_exceptions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  is_available boolean not null default false,
  reason text check (char_length(reason) <= 120),
  created_at timestamptz not null default now(),
  check (starts_at < ends_at and ends_at - starts_at <= interval '366 days')
);
create index availability_exceptions_idx on public.availability_exceptions (business_id, starts_at);

-- ---------------------------------------------------------------- Reservas
create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  -- Las referencias a cliente y perro se vacían si se borran; la reserva se conserva.
  customer_id uuid references public.profiles (id) on delete set null,
  business_id uuid not null references public.businesses (id) on delete restrict,
  service_id uuid not null references public.services (id) on delete restrict,
  dog_id uuid references public.dogs (id) on delete set null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  -- Copias históricas: no cambian aunque se edite el servicio o el perro.
  service_name text not null,
  dog_name text not null,
  price_cents integer not null check (price_cents >= 0),
  -- 'pending' queda reservado para un futuro paso de revisión. Hoy ningún flujo lo usa.
  status text not null default 'confirmed' check (status in ('pending', 'confirmed', 'cancelled', 'completed')),
  notes text check (char_length(notes) <= 500),
  cancel_until timestamptz not null,
  cancelled_by text check (cancelled_by in ('customer', 'business')),
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  check (starts_at < ends_at),
  -- Garantía final: PostgreSQL rechaza dos reservas solapadas en el mismo negocio.
  constraint bookings_no_overlap exclude using gist (
    business_id with =,
    tstzrange(starts_at, ends_at, '[)') with &&
  ) where (status <> 'cancelled')
);
create index bookings_customer_idx on public.bookings (customer_id, starts_at);
create index bookings_business_idx on public.bookings (business_id, starts_at);
create index bookings_service_idx on public.bookings (service_id);
create index bookings_dog_idx on public.bookings (dog_id);

-- ----------------------------------------------------------------- Reseñas
create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null unique references public.bookings (id) on delete cascade,
  customer_id uuid references public.profiles (id) on delete set null,
  business_id uuid not null references public.businesses (id) on delete cascade,
  author_name text not null,
  rating integer not null check (rating between 1 and 5),
  comment text not null default '' check (char_length(comment) <= 1000),
  created_at timestamptz not null default now()
);
create index reviews_business_idx on public.reviews (business_id, created_at desc);
create index reviews_customer_idx on public.reviews (customer_id);

-- ---------------------------------------------------------------- Triggers
create function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger profiles_touch before update on public.profiles
  for each row execute function private.touch_updated_at();
create trigger businesses_touch before update on public.businesses
  for each row execute function private.touch_updated_at();

-- Crea el perfil al registrarse. El rol solo puede ser cliente o profesional:
-- nadie puede pedir 'admin' desde el formulario.
create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  insert into public.profiles (id, email, full_name, role, preferred_language)
  values (
    new.id,
    new.email,
    left(coalesce(meta ->> 'full_name', ''), 120),
    case when meta ->> 'role' = 'professional' then 'professional' else 'customer' end,
    case when meta ->> 'preferred_language' = 'ca' then 'ca' else 'es' end
  );
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

create function private.sync_user_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set email = new.email where id = new.id;
  return new;
end $$;

create trigger on_auth_user_email_changed after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function private.sync_user_email();

-- Dirección legible y única, estable aunque después cambie el nombre.
create function private.set_business_slug() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  base text;
  candidate text;
  n integer := 1;
begin
  base := btrim(regexp_replace(
    translate(lower(new.name), 'áàäâéèëêíìïîóòöôúùüûñç·''’', 'aaaaeeeeiiiioooouuuunc'),
    '[^a-z0-9]+', '-', 'g'), '-');
  if base = '' then base := 'negocio'; end if;
  candidate := base;
  while exists (select 1 from public.businesses where slug = candidate) loop
    n := n + 1;
    candidate := base || '-' || n;
  end loop;
  new.slug := candidate;
  return new;
end $$;

create trigger businesses_slug before insert on public.businesses
  for each row execute function private.set_business_slug();

-- Un negocio solo se publica cuando un cliente ya puede reservar en él.
create function private.check_publishable() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'published' and old.status <> 'published' and (
    new.address = '' or new.neighborhood = '' or new.description = ''
    or not exists (select 1 from public.services s where s.business_id = new.id and s.is_active)
    or not exists (select 1 from public.business_hours h where h.business_id = new.id)
  ) then
    raise exception 'business_incomplete';
  end if;
  return new;
end $$;

create trigger businesses_publishable before update of status on public.businesses
  for each row execute function private.check_publishable();

create function private.check_photo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.businesses b
    where b.id = new.business_id and new.path like b.owner_id::text || '/%'
  ) then
    raise exception 'invalid_photo_path';
  end if;
  perform 1 from public.businesses where id = new.business_id for update;
  if (select count(*) from public.business_photos where business_id = new.business_id) >= 8 then
    raise exception 'too_many_photos';
  end if;
  return new;
end $$;

create trigger business_photos_check before insert on public.business_photos
  for each row execute function private.check_photo();

-- No se puede borrar un perro con una cita pendiente.
create function private.protect_dog() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select 1 from public.bookings
    where dog_id = old.id and status = 'confirmed' and ends_at > now()
  ) and exists (select 1 from public.profiles where id = old.owner_id) then
    raise exception 'dog_has_bookings';
  end if;
  return old;
end $$;

create trigger dogs_protect before delete on public.dogs
  for each row execute function private.protect_dog();

-- Si alguien elimina su cuenta, sus citas futuras se cancelan y liberan la hora.
create function private.release_customer_bookings() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.bookings
     set status = 'cancelled', cancelled_by = 'customer', cancelled_at = now()
   where customer_id = old.id and status = 'confirmed' and starts_at > now();
  return old;
end $$;

create trigger profiles_release_bookings before delete on public.profiles
  for each row execute function private.release_customer_bookings();
