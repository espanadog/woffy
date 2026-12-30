/**
 * DEMOSTRACIÓN. PostgreSQL dentro del navegador, con las migraciones reales y datos ficticios.
 * Todo vive en memoria y se pierde al recargar. No se incluye en la versión de producción.
 */
import { PGlite } from '@electric-sql/pglite';
import { zonedToIso, zonedNow, shiftDay, toMinutes, toTime, weekdayOf } from '@/lib/utils/time';
import bootstrap from '../../../tests/local/bootstrap.sql?raw';
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from './accounts';
import { demoBusinesses, demoClients, demoDogs, demoListings, type DemoPet } from './data';
import { createMiniSupabase, type Database, type Query } from './miniSupabase';

const migrations = import.meta.glob<string>('../../../supabase/migrations/*.sql', {
  query: '?raw',
  import: 'default',
  eager: true,
});

/**
 * La demostración no carga la extensión btree_gist, así que omite las dos restricciones que la usan.
 * create_booking sigue comprobando y guardando en una transacción. En Supabase y en las pruebas están las dos.
 */
function withoutGist(sql: string): string {
  return sql
    .replace(/create extension if not exists btree_gist[^;]*;/, '')
    .replace(/,\s*constraint business_hours_no_overlap exclude using gist \([\s\S]*?with &&\s*\)\s*\);/, ');')
    .replace(/,\s*(?:--[^\n]*\n\s*)*constraint bookings_no_overlap exclude using gist \([\s\S]*?'cancelled'\)\s*\);/, ');');
}

/** Donde no se puede servir el binario de PGlite, se lee la misma información como texto base64. */
async function fileSystem(): Promise<Blob | undefined> {
  const url = import.meta.env.VITE_DEMO_FS;
  if (!url) return undefined;
  const text = atob((await (await fetch(url)).text()).trim());
  return new Blob([Uint8Array.from(text, (c) => c.charCodeAt(0))]);
}

const bundledMedia = new Map<string, string>();
const hash = (text: string) => [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

async function seed(db: Database, signUp: (email: string, name: string, role: string) => Promise<string>) {
  const { date: today, time: now } = zonedNow();
  const media = (owner: string, url: string) => {
    const path = `${owner}/demo-${hash(url)}.webp`;
    bundledMedia.set(path, url);
    return path;
  };

  const customer = await signUp(DEMO_ACCOUNTS.customer, 'Laia Pons', 'customer');
  const clients: { id: string; dog: string }[] = [];
  const addDog = async (q: Query, owner: string, d: DemoPet) => {
    const path = d.photo ? media(owner, d.photo) : null;
    // Las fotos de perros son privadas: sin su registro en Storage no se puede firmar el enlace.
    if (path) await q(`insert into storage.objects (bucket_id, name) values ('dog-photos', $1)`, [path]);
    const [row] = await q(
      `insert into public.dogs (owner_id, name, breed, size, photo_path, notes, weight_kg, sex, neutered, coat, with_dogs, with_people, species)
       values ($1, $2, $3, $4, $5, $6, $7::numeric, $8, $9::boolean, $10, $11, $12, $13) returning id`,
      [owner, d.name, d.breed, d.size ?? null, path, d.notes ?? null, d.weight ?? null, d.sex ?? null, d.neutered ?? null, d.coat ?? null, d.withDogs ?? null, d.withPeople ?? null, d.species ?? 'dog'],
    );
    return String(row!.id);
  };

  for (const [i, [name, dog, breed, weight, coat, notes]] of demoClients.entries()) {
    const id = await signUp(`muestra-${i}@example.com`, name, 'customer');
    clients.push({ id, dog: await db.transaction((q) => addDog(q, id, { name: dog, breed, size: weight < 10 ? 'small' : weight < 25 ? 'medium' : 'large', weight, coat, notes })) });
  }

  for (const [i, b] of demoBusinesses.entries()) {
    const owner = await signUp(i === 0 ? DEMO_ACCOUNTS.professional : `negocio-${i}@example.com`, 'Marta Roig', 'professional');
    await db.transaction(async (q) => {
      const [row] = await q(
        `insert into public.businesses (owner_id, category_id, name, description, address, neighborhood, postal_code, contact_email, cover_path, city, province, latitude, longitude, tagline)
         select $1, id, $2, $3, 'Dirección de muestra', $4, $5, $6, $7, $9, $10, $11::numeric, $12::numeric, $13 from public.categories where slug = $8 returning id, time_zone`,
        [owner, b.name, b.description, b.area.neighborhood, b.area.postalCode, `${b.slug}@example.com`, b.photos[0] ? media(owner, b.photos[0]) : null, b.category, b.area.city, b.area.province, b.area.lat, b.area.lng, b.tagline ?? ''],
      );
      const id = String(row!.id);
      const tz = String(row!.time_zone);
      for (const photo of b.photos.slice(1))
        await q('insert into public.business_photos (business_id, path) values ($1, $2)', [id, media(owner, photo)]);

      const services: { id: string; name: string; minutes: number; cents: number; dogs: boolean }[] = [];
      for (const [name, description, minutes, euros, sizes, species = ['dog']] of b.services) {
        const [s] = await q(
          `insert into public.services (business_id, name, description, price_cents, duration_minutes, created_at, varies_by_size, species)
           values ($1, $2, $3, $4, $5, now() + $6 * interval '1 second', $7, $8::text[]) returning id`,
          [id, name, description, euros * 100, minutes, services.length, Boolean(sizes), `{${species.join()}}`],
        );
        for (const [k, size] of (['small', 'medium', 'large', 'cat'] as const).entries()) {
          const terms = sizes?.[k];
          if (terms)
            await q('insert into public.service_sizes (service_id, size, price_cents, duration_minutes) values ($1, $2, $3, $4)', [s!.id, size, terms[1] * 100, terms[0]]);
        }
        services.push({ id: String(s!.id), name, minutes, cents: euros * 100, dogs: species.includes('dog') });
      }
      for (const h of b.hours)
        await q('insert into public.business_hours (business_id, weekday, opens_at, closes_at) values ($1, $2, $3, $4)', [
          id,
          h.weekday,
          h.opensAt,
          h.closesAt,
        ]);
      await q(`update public.businesses set status = 'published' where id = $1`, [id]);

      const insert = (who: { id: string; dog: string; dogName: string }, s: (typeof services)[number], date: string, start: number, status: string) =>
        q(
          `insert into public.bookings (customer_id, business_id, service_id, dog_id, starts_at, ends_at, service_name, dog_name, price_cents, status, cancel_until)
           values ($1, $2, $3, $4, $5::timestamptz, $6::timestamptz, $7, $8, $9, $10, $5::timestamptz - interval '24 hours')`,
          [who.id, id, s.id, who.dog, zonedToIso(date, toTime(start), tz), zonedToIso(date, toTime(start + s.minutes), tz), s.name, who.dogName, s.cents, status],
        );

      // Agenda ficticia, estable para cada negocio y día.
      for (let offset = -10; offset <= 21; offset += 1) {
        const date = shiftDay(today, offset);
        for (const h of b.hours.filter((x) => x.weekday === weekdayOf(date))) {
          let cursor = toMinutes(h.opensAt);
          while (cursor < toMinutes(h.closesAt)) {
            const n = hash(`${b.slug}/${date}/${cursor}`);
            // Los clientes de muestra tienen perro.
            const suitable = services.filter((x) => x.dogs);
            const s = suitable[n % suitable.length]!;
            const c = (n >>> 4) % clients.length;
            if (n % 100 >= 40 || cursor + s.minutes > toMinutes(h.closesAt)) {
              cursor += 60;
              continue;
            }
            const past = offset < 0 || (offset === 0 && toTime(cursor + s.minutes) <= now);
            await insert({ ...clients[c]!, dogName: demoClients[c]![1] }, s, date, cursor, past && offset < 0 ? 'completed' : 'confirmed');
            cursor += s.minutes;
          }
        }
      }

      // Una cita pasada de la clienta de muestra, para poder probar las reseñas.
      if (i === 1) {
        const dog = await addDog(q, customer, demoDogs[0]!);
        for (const pet of demoDogs.slice(1)) await addDog(q, customer, pet);
        const s = services[0]!;
        await insert({ id: customer, dog, dogName: demoDogs[0]!.name }, s, shiftDay(today, -30), toMinutes('10:00'), 'completed');
      }
    });
  }
}

/** Fichas del mapa sin propietario, y algo que revisar en el panel de administración. */
async function seedDirectory(db: Database, signUp: (email: string, name: string, role: string) => Promise<string>) {
  const admin = await signUp(DEMO_ACCOUNTS.admin, 'Equipo WOFFY', 'customer');
  const claimant = await signUp('negocio-nuevo@example.com', 'Nora Gil', 'professional');
  await db.transaction(async (q) => {
    await q(`update public.profiles set role = 'admin' where id = $1`, [admin]);
    let first = '';
    for (const b of demoListings) {
      const [row] = await q(
        `insert into public.businesses (owner_id, claim_status, source, last_checked_at, category_id, name, description, address, neighborhood, postal_code, city, province, latitude, longitude, exact_location, verification_status)
         select null, 'unclaimed', 'team', now(), id, $1, $2, 'Dirección de muestra', $3, $4, $5, $6, $7::numeric, $8::numeric, $9::boolean, $10 from public.categories where slug = $11 returning id`,
        [b.name, b.description ?? '', b.neighborhood, b.postalCode, b.city, b.province, b.lat, b.lng, b.exact ?? false, b.verified ? 'verified' : 'unverified', b.category],
      );
      first ||= String(row!.id);
      await q(`update public.businesses set status = 'published' where id = $1`, [String(row!.id)]);
    }
    await q(
      `insert into public.business_suggestions (user_id, name, category_id, address, city, province, postal_code, latitude, longitude, info)
       select $1, 'Rincón de Kira', id, 'Dirección de muestra', 'Bilbao', 'Bizkaia', '48001', 43.262, -2.925, 'Propuesta ficticia, para probar la revisión.' from public.categories where slug = 'tienda'`,
      [claimant],
    );
    await q(
      `insert into public.business_claims (business_id, user_id, position, contact_phone, evidence)
       values ($1, $2, 'Propietaria', '600 000 000', 'Solicitud ficticia, para probar la revisión.')`,
      [first, claimant],
    );
  });
}

async function start() {
  const pg = await PGlite.create({ fsBundle: await fileSystem() });
  await pg.exec(bootstrap);
  for (const key of Object.keys(migrations).sort()) await pg.exec(withoutGist(migrations[key]!));

  const db: Database = {
    transaction: (run) =>
      pg.transaction((tx) => run(async (sql, params) => (await tx.query<Record<string, unknown>>(sql, params)).rows)),
  };
  const api = createMiniSupabase(db);
  const signUp = async (email: string, name: string, role: string) => {
    const response = await api.handle(
      new Request('https://demo.invalid/auth/v1/signup', {
        method: 'POST',
        body: JSON.stringify({ email, password: DEMO_PASSWORD, data: { full_name: name, role } }),
      }),
    );
    return ((await response.json()) as { user: { id: string } }).user.id;
  };
  await seed(db, signUp);
  await seedDirectory(db, signUp);

  const uploaded = new Map<string, string>();
  window.woffyDemoMedia = (bucket, path) => {
    const bundled = bundledMedia.get(path);
    if (bundled) return bundled;
    const key = `${bucket}/${path}`;
    const file = api.file(bucket, path);
    if (file && !uploaded.has(key)) uploaded.set(key, URL.createObjectURL(file));
    return uploaded.get(key) ?? null;
  };
  return api;
}

let ready: ReturnType<typeof start> | null = null;

export async function demoFetch(request: Request): Promise<Response> {
  ready ??= start();
  return (await ready).handle(request);
}
