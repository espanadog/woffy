/**
 * Pruebas de permisos, reservas y simultaneidad contra PostgreSQL real.
 * Necesitan TEST_DATABASE_URL apuntando a una base de datos recién migrada (ver README).
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect } from './local/server';

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('base de datos', () => {
  const { pool, api } = connect(url ?? '');
  const sql = async (text: string, params?: unknown[]) => (await pool.query(text, params)).rows;
  const newClient = () =>
    createClient('http://localhost', 'anon', {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: (input, init) => api.handle(new Request(input, init)) },
    });

  const run = Math.random().toString(36).slice(2, 8);
  async function signUp(name: string, role: string) {
    const client = newClient();
    const { data, error } = await client.auth.signUp({
      email: `${name}-${run}@example.com`,
      password: 'secreta123',
      options: { data: { full_name: `${name} Apellido`, role } },
    });
    if (error || !data.user) throw error ?? new Error('sin usuario');
    return { client, id: data.user.id };
  }

  async function newBusiness(client: SupabaseClient, name: string, publish = true, extra: object = {}) {
    const { data: category } = await client.from('categories').select('id').eq('slug', 'peluqueria').single();
    const { data: business, error } = await client
      .from('businesses')
      .insert({ category_id: category!.id, name, description: 'Prueba', address: 'Calle 1', neighborhood: 'Sants', city: 'Barcelona', province: 'Barcelona', latitude: 41.38879, longitude: 2.15899, ...extra })
      .select('id,slug,status')
      .single();
    if (error) throw new Error(error.message);
    const { data: service } = await client
      .from('services')
      .insert({ business_id: business.id, name: 'Baño', price_cents: 2500, duration_minutes: 60 })
      .select('id')
      .single();
    await client.rpc('set_business_hours', {
      p_business_id: business.id,
      p_hours: [1, 2, 3, 4, 5, 6, 7].flatMap((weekday) => [
        { weekday, opensAt: '09:00', closesAt: '13:00' },
        { weekday, opensAt: '16:00', closesAt: '19:00' },
      ]),
    });
    if (publish) {
      const { error: e } = await client.from('businesses').update({ status: 'published' }).eq('id', business.id);
      if (e) throw new Error(e.message);
    }
    return { id: business.id as string, slug: business.slug as string, serviceId: service!.id as string };
  }

  const day = async (offset: number) =>
    (await sql(`select ((now() at time zone 'Europe/Madrid')::date + $1::int)::text as d`, [offset]))[0]!.d as string;
  const at = async (offset: number, time: string) =>
    (await sql(`select (($1::date + $2::time) at time zone 'Europe/Madrid')::text as t`, [await day(offset), time]))[0]!.t as string;

  type Person = Awaited<ReturnType<typeof signUp>>;
  type Business = Awaited<ReturnType<typeof newBusiness>>;
  let ana: Person, berta: Person, pro: Person, rival: Person;
  let salon: Business, other: Business;
  let anaDog: string, bertaDog: string;

  const addDog = async (p: Person, name: string) => {
    const { data, error } = await p.client.from('dogs').insert({ name, size: 'small' }).select('id').single();
    if (error) throw new Error(error.message);
    return data.id as string;
  };
  const book = (p: Person, dog: string, starts: string, service = salon.serviceId) =>
    p.client.rpc('create_booking', { p_service_id: service, p_dog_id: dog, p_starts_at: starts });

  beforeAll(async () => {
    [ana, berta, pro, rival] = await Promise.all([
      signUp('ana', 'customer'),
      signUp('berta', 'customer'),
      signUp('pro', 'professional'),
      signUp('rival', 'professional'),
    ]);
    salon = await newBusiness(pro.client, `Salón ${run}`);
    other = await newBusiness(rival.client, `Rival ${run}`, false);
    anaDog = await addDog(ana, 'Nuca');
    bertaDog = await addDog(berta, 'Roc');
  });
  afterAll(() => pool.end());

  describe('roles y perfiles', () => {
    it('nadie puede registrarse como admin ni cambiarse el rol', async () => {
      const mallory = await signUp('mallory', 'admin');
      const { data } = await mallory.client.from('profiles').select('role').single();
      expect(data?.role).toBe('customer');
      const { error } = await mallory.client.from('profiles').update({ role: 'professional' }).eq('id', mallory.id);
      expect(error?.code).toBe('42501');
    });

    it('cada usuario ve solo su perfil, y un visitante ninguno', async () => {
      expect((await ana.client.from('profiles').select('id')).data).toEqual([{ id: ana.id }]);
      expect((await newClient().from('profiles').select('id')).error?.code).toBe('42501');
    });

    it('un cliente no puede crear un negocio ni un profesional registrar perros', async () => {
      await expect(newBusiness(ana.client, 'Falso')).rejects.toThrow(/row-level security/);
      await expect(addDog(pro, 'Falso')).rejects.toThrow(/row-level security/);
    });
  });

  describe('aislamiento entre usuarios', () => {
    it('los perros de otra persona no se ven, editan ni borran', async () => {
      expect((await berta.client.from('dogs').select('id').eq('id', anaDog)).data).toEqual([]);
      await berta.client.from('dogs').update({ name: 'Robado' }).eq('id', anaDog);
      await berta.client.from('dogs').delete().eq('id', anaDog);
      expect((await ana.client.from('dogs').select('name').eq('id', anaDog).single()).data?.name).toBe('Nuca');
    });

    it('un profesional no puede tocar el negocio de otro', async () => {
      const c = rival.client;
      await c.from('businesses').update({ name: 'Hackeado' }).eq('id', salon.id);
      await c.from('services').update({ price_cents: 1 }).eq('id', salon.serviceId);
      await c.from('services').delete().eq('id', salon.serviceId);
      expect((await c.from('services').insert({ business_id: salon.id, name: 'Intruso', price_cents: 1, duration_minutes: 30 })).error?.code).toBe('42501');
      expect((await c.from('availability_exceptions').insert({ business_id: salon.id, starts_at: await at(3, '09:00'), ends_at: await at(3, '10:00') })).error?.code).toBe('42501');
      expect((await c.rpc('set_business_hours', { p_business_id: salon.id, p_hours: [] })).error?.message).toBe('business_not_found');
      const [row] = await sql('select b.name, s.price_cents from businesses b join services s on s.business_id = b.id where b.id = $1', [salon.id]);
      expect(row).toEqual({ name: `Salón ${run}`, price_cents: 2500 });
    });

    it('los borradores no son públicos, tampoco sus servicios ni horarios', async () => {
      const guest = newClient();
      expect((await guest.rpc('get_business', { p_slug: other.slug })).data).toBeNull();
      expect((await guest.from('services').select('id').eq('business_id', other.id)).data).toEqual([]);
      expect((await guest.from('business_hours').select('id').eq('business_id', other.id)).data).toEqual([]);
      expect((await guest.rpc('get_slots', { p_service_id: other.serviceId, p_date: await day(2) })).data).toEqual([]);
      expect((await rival.client.rpc('get_business', { p_slug: other.slug })).data.status).toBe('draft');
    });

    it('las funciones internas no se pueden llamar', async () => {
      const c = await pool.connect();
      try {
        await c.query('begin; set local role authenticated');
        await expect(c.query('select private.slots($1, 30, current_date)', [salon.id])).rejects.toThrow(/permission denied/);
      } finally {
        await c.query('rollback');
        c.release();
      }
    });
  });

  describe('reservas', () => {
    it('no se pueden escribir reservas ni reseñas directamente', async () => {
      const row = {
        customer_id: ana.id, business_id: salon.id, service_id: salon.serviceId, dog_id: anaDog, starts_at: await at(2, '09:00'),
        ends_at: await at(2, '10:00'), service_name: 'x', dog_name: 'x', price_cents: 0, cancel_until: await at(2, '09:00'),
      };
      expect((await ana.client.from('bookings').insert(row)).error?.code).toBe('42501');
      expect((await ana.client.from('bookings').update({ status: 'completed' }).eq('customer_id', ana.id)).error?.code).toBe('42501');
      expect((await ana.client.from('reviews').insert({ rating: 5 })).error?.code).toBe('42501');
    });

    it('un visitante y un profesional no pueden reservar, ni con el perro de otro', async () => {
      const t = await at(2, '09:00');
      expect((await newClient().rpc('create_booking', { p_service_id: salon.serviceId, p_dog_id: anaDog, p_starts_at: t })).error?.code).toBe('42501');
      expect((await book(pro, anaDog, t)).error?.message).toBe('only_customers');
      expect((await book(berta, anaDog, t)).error?.message).toBe('dog_not_found');
    });

    it('rechaza horas fuera de horario, en la pausa, pasadas o demasiado lejanas', async () => {
      for (const [d, time] of [[2, '08:00'], [2, '12:30'], [2, '14:00'], [2, '09:10'], [-1, '09:00'], [61, '09:00']] as const)
        expect((await book(ana, anaDog, await at(d, time))).error?.message, `${d} ${time}`).toBe('slot_unavailable');
    });

    it('guarda la reserva con precio histórico y la hora deja de estar libre', async () => {
      const { data: id, error } = await book(ana, anaDog, await at(2, '10:00'));
      expect(error).toBeNull();
      await pro.client.from('services').update({ price_cents: 9900 }).eq('id', salon.serviceId);
      const { data } = await ana.client.from('bookings').select('price_cents,status').eq('id', id).single();
      expect(data).toEqual({ price_cents: 2500, status: 'confirmed' });
      await pro.client.from('services').update({ price_cents: 2500 }).eq('id', salon.serviceId);

      const slots = (await newClient().rpc('get_slots', { p_service_id: salon.serviceId, p_date: await day(2) })).data as { time: string; status: string }[];
      const status = Object.fromEntries(slots.map((s) => [s.time, s.status]));
      expect(status).toMatchObject({ '09:00': 'free', '09:30': 'busy', '10:00': 'busy', '10:30': 'busy', '11:00': 'free' });
      expect(status['12:30']).toBeUndefined();
      expect((await book(berta, bertaDog, await at(2, '10:30'))).error?.message).toBe('slot_taken');
    });

    it('25 intentos simultáneos sobre la misma hora: solo gana uno', async () => {
      const t = await at(4, '09:00');
      const results = await Promise.all(Array.from({ length: 25 }, (_, i) => (i % 2 ? book(ana, anaDog, t) : book(berta, bertaDog, t))));
      expect(results.filter((r) => !r.error)).toHaveLength(1);
      expect(new Set(results.filter((r) => r.error).map((r) => r.error!.message))).toEqual(new Set(['slot_taken']));
    });

    it('intentos simultáneos sobre horas que se solapan: nunca quedan reservas cruzadas', async () => {
      const times = await Promise.all(['16:00', '16:30', '17:00', '17:30', '18:00'].map((x) => at(4, x)));
      await Promise.all(times.flatMap((t) => [book(ana, anaDog, t), book(berta, bertaDog, t)]));
      const [row] = await sql(
        `select count(*)::int as n from bookings a join bookings b on a.business_id = b.business_id and a.id < b.id
          and tstzrange(a.starts_at, a.ends_at) && tstzrange(b.starts_at, b.ends_at) and a.status <> 'cancelled' and b.status <> 'cancelled'`,
      );
      expect(row!.n).toBe(0);
    });

    it('la restricción de la tabla impide el solape incluso sin pasar por la función', async () => {
      await expect(
        sql(`insert into bookings (customer_id, business_id, service_id, starts_at, ends_at, service_name, dog_name, price_cents, cancel_until)
             select customer_id, business_id, service_id, starts_at + interval '15 min', ends_at, 'x', 'x', 0, now() from bookings where business_id = $1 limit 1`, [salon.id]),
      ).rejects.toMatchObject({ code: '23P01' });
    });

    it('los bloqueos cierran horas y las aperturas extraordinarias las abren', async () => {
      const ex = (starts: string, ends: string, open: boolean) =>
        pro.client.from('availability_exceptions').insert({ business_id: salon.id, starts_at: starts, ends_at: ends, is_available: open, reason: 'Privado' });
      await ex(await at(6, '09:00'), await at(6, '11:00'), false);
      await ex(await at(6, '20:00'), await at(6, '21:00'), true);
      await ex(await at(7, '00:00'), await at(9, '00:00'), false);
      const { data } = await newClient().rpc('get_slots', { p_service_id: salon.serviceId, p_date: await day(6) });
      const times = (data as { time: string }[]).map((s) => s.time);
      expect(times).toEqual(['11:00', '11:30', '12:00', '16:00', '16:30', '17:00', '17:30', '18:00', '20:00']);
      expect((await book(ana, anaDog, await at(6, '09:00'))).error?.message).toBe('slot_unavailable');
      const days = (await newClient().rpc('get_available_days', { p_service_id: salon.serviceId, p_from: await day(5), p_to: await day(10) })).data;
      expect(days).toEqual([await day(5), await day(6), await day(9), await day(10)]);
      expect((await newClient().from('availability_exceptions').select('reason')).error?.code).toBe('42501');
    });

    it('cancelar: plazo para el cliente, permiso del negocio y nadie más; la hora se libera', async () => {
      const t = await at(10, '09:00');
      const { data: id } = await book(ana, anaDog, t);
      expect((await berta.client.rpc('cancel_booking', { p_booking_id: id })).error?.message).toBe('booking_not_found');
      expect((await rival.client.rpc('cancel_booking', { p_booking_id: id })).error?.message).toBe('booking_not_found');
      expect((await ana.client.rpc('cancel_booking', { p_booking_id: id })).error).toBeNull();
      expect((await ana.client.rpc('cancel_booking', { p_booking_id: id })).error?.message).toBe('booking_closed');
      const { data: second, error } = await book(berta, bertaDog, t);
      expect(error).toBeNull();
      await sql(`update bookings set cancel_until = now() - interval '1 minute' where id = $1`, [second]);
      expect((await berta.client.rpc('cancel_booking', { p_booking_id: second })).error?.message).toBe('cancel_too_late');
      expect((await pro.client.rpc('cancel_booking', { p_booking_id: second })).error).toBeNull();
    });

    it('cada negocio ve solo sus reservas y cada cliente solo las suyas', async () => {
      const mine = (await pro.client.rpc('list_business_bookings')).data as { customerName: string }[];
      expect(mine.length).toBeGreaterThan(0);
      expect((await rival.client.rpc('list_business_bookings')).data).toEqual([]);
      expect((await rival.client.from('bookings').select('id')).data).toEqual([]);
      const own = (await ana.client.from('bookings').select('customer_id')).data!;
      expect(own.every((b) => b.customer_id === ana.id)).toBe(true);
      expect((await rival.client.from('dogs').select('id')).data).toEqual([]);
    });

    it('un perro con cita pendiente y un servicio con reservas no se borran', async () => {
      await book(ana, anaDog, await at(12, '09:00'));
      expect((await ana.client.from('dogs').delete().eq('id', anaDog)).error?.message).toBe('dog_has_bookings');
      expect((await pro.client.from('services').delete().eq('id', salon.serviceId)).error?.code).toBe('23503');
    });
  });

  describe('precios por tamaño', () => {
    const save = (p: Person, business: string, sizes: object[], id: string | null = null) =>
      p.client.rpc('save_service', {
        p_business_id: business, p_service_id: id, p_name: 'Corte', p_description: '', p_price_cents: 3000, p_duration_minutes: 60, p_sizes: sizes,
      });
    const small = { size: 'small', priceCents: 2000, durationMinutes: 60 };
    const large = { size: 'large', priceCents: 4500, durationMinutes: 120 };

    it('el precio y la duración dependen del perro, y se rechaza un tamaño no ofrecido o un precio que ha cambiado', async () => {
      const { data: id, error } = await save(pro, salon.id, [small, large]);
      expect(error).toBeNull();
      const times = async (size: string | null) =>
        ((await newClient().rpc('get_slots', { p_service_id: id, p_date: await day(16), p_size: size })).data as { time: string }[]).map((s) => s.time);
      expect((await times('small')).filter((x) => x < '14:00').at(-1)).toBe('12:00');
      expect((await times('large')).filter((x) => x < '14:00').at(-1)).toBe('11:00');
      expect(await times('medium')).toEqual([]);
      expect(await times(null)).toEqual([]);

      const { data: big } = await ana.client.from('dogs').insert({ name: 'Gran', size: 'large' }).select('id').single();
      const { data: mid } = await ana.client.from('dogs').insert({ name: 'Mig', size: 'medium' }).select('id').single();
      const go = async (dog: string, expected?: number) =>
        ana.client.rpc('create_booking', { p_service_id: id, p_dog_id: dog, p_starts_at: await at(16, '09:00'), p_expected_price_cents: expected ?? null });
      expect((await go(mid!.id)).error?.message).toBe('size_not_offered');
      expect((await go(big!.id, 2000)).error?.message).toBe('price_changed');
      const { data: booking } = await go(big!.id, 4500);
      const [row] = await sql(`select price_cents, dog_size, extract(epoch from ends_at - starts_at)::int / 60 as minutes from bookings where id = $1`, [booking]);
      expect(row).toEqual({ price_cents: 4500, dog_size: 'large', minutes: 120 });

      const { data } = await newClient().rpc('get_business', { p_slug: salon.slug });
      expect(data.services.find((s: { id: string }) => s.id === id)).toMatchObject({ priceCents: 2000, sizes: [small, large] });
      expect((await save(pro, salon.id, [], id)).error).toBeNull();
      expect(await sql('select 1 from service_sizes where service_id = $1', [id])).toEqual([]);
      await pro.client.from('services').update({ is_active: false }).eq('id', id);
    });

    it('nadie cambia los precios de otro negocio', async () => {
      expect((await save(rival, salon.id, [small])).error?.code).toBe('42501');
      expect((await save(rival, salon.id, [small], salon.serviceId)).error?.message).toBe('service_not_found');
      expect((await rival.client.from('service_sizes').insert({ service_id: salon.serviceId, size: 'small', price_cents: 1, duration_minutes: 30 })).error?.code).toBe('42501');
      expect((await newClient().from('service_sizes').insert({ service_id: salon.serviceId, size: 'small', price_cents: 1, duration_minutes: 30 })).error?.code).toBe('42501');
    });
  });

  describe('citas añadidas por el negocio', () => {
    const manual = (p: Person, starts: string, extra: object = {}) =>
      p.client.rpc('create_manual_booking', {
        p_service_id: salon.serviceId, p_starts_at: starts, p_customer_name: 'Pepa', p_price_cents: 3000, p_duration_minutes: 45, ...extra,
      });

    it('ocupa la hora en la web, admite horas fuera de horario y nunca se solapa', async () => {
      expect((await manual(pro, await at(18, '10:00'))).error).toBeNull();
      expect((await book(ana, anaDog, await at(18, '10:30'))).error?.message).toBe('slot_taken');
      expect((await manual(pro, await at(18, '10:30'))).error?.message).toBe('slot_overlaps');
      expect((await manual(pro, await at(18, '10:45'))).error).toBeNull();
      expect((await manual(pro, await at(18, '21:00'))).error).toBeNull();
      const list = (await pro.client.rpc('list_business_bookings')).data as { source: string; customerName: string; customerId: string | null }[];
      expect(list.filter((b) => b.source === 'manual')).toHaveLength(3);
      expect(list.find((b) => b.source === 'manual')).toMatchObject({ customerName: 'Pepa', customerId: null, dogName: null });
    });

    it('solo el propio negocio puede añadirlas, con nombre y fecha razonables', async () => {
      const t = await at(19, '10:00');
      expect((await manual(rival, t)).error?.message).toBe('service_not_found');
      expect((await manual(ana, t)).error?.message).toBe('service_not_found');
      expect((await newClient().rpc('create_manual_booking', { p_service_id: salon.serviceId, p_starts_at: t, p_customer_name: 'x', p_price_cents: 1, p_duration_minutes: 30 })).error?.code).toBe('42501');
      expect((await manual(pro, t, { p_customer_name: ' ' })).error?.code).toBe('23514');
      expect((await manual(pro, await at(400, '10:00'))).error?.message).toBe('date_invalid');
      expect((await manual(pro, t, { p_duration_minutes: 0 })).error?.message).toBe('duration_invalid');
    });

    it('cita a mano y reserva web a la vez sobre la misma hora: solo queda una', async () => {
      const t = await at(20, '09:00');
      const results = await Promise.all(Array.from({ length: 12 }, (_, i) => (i % 2 ? manual(pro, t) : book(ana, anaDog, t))));
      expect(results.filter((r) => !r.error)).toHaveLength(1);
    });
  });

  describe('toda España', () => {
    it('busca por ciudad y por cercanía, y ordena por distancia', async () => {
      const place = (city: string, province: string, latitude: number, longitude: number) => ({ city, province, latitude, longitude, neighborhood: '' });
      const [a, b] = await Promise.all([signUp('sabadell', 'professional'), signUp('madrid', 'professional')]);
      const near = await newBusiness(a.client, `Sabadell ${run}`, true, place('Sabadell', 'Barcelona', 41.54329, 2.10942));
      const far = await newBusiness(b.client, `Madrid ${run}`, true, place('Madrid', 'Madrid', 40.4165, -3.70256));
      const find = async (args: object) => {
        const rows = (await newClient().rpc('search_businesses', args)).data as { slug: string; distanceKm: number | null }[];
        return rows.filter((r) => [salon.slug, near.slug, far.slug].includes(r.slug));
      };
      const slugs = async (args: object) => (await find(args)).map((r) => r.slug);
      const barcelona = { p_lat: 41.38879, p_lng: 2.15899 };
      expect(await slugs({ p_city: 'Madrid', p_province: 'Madrid' })).toEqual([far.slug]);
      expect(await slugs({ ...barcelona, p_radius_km: 10 })).toEqual([salon.slug]);
      expect(await slugs({ ...barcelona, p_radius_km: 50, p_sort: 'cercania' })).toEqual([salon.slug, near.slug]);
      const all = await find({ ...barcelona, p_sort: 'cercania' });
      expect(all.map((r) => r.slug)).toEqual([salon.slug, near.slug, far.slug]);
      expect(all[1]!.distanceKm).toBeCloseTo(17.7, 0);
      expect(all[2]!.distanceKm).toBeGreaterThan(495);
      expect(all[2]!.distanceKm).toBeLessThan(515);
      expect((await newClient().rpc('list_neighborhoods', { p_city: 'Barcelona', p_province: 'Barcelona' })).data).toContain('Sants');
      expect((await b.client.from('businesses').update({ latitude: 51.5, longitude: -0.1 }).eq('id', far.id)).error?.code).toBe('23514');
    });

    it('no admite negocios de Canarias', async () => {
      const p = await signUp('canarias', 'professional');
      await expect(
        newBusiness(p.client, `Palmas ${run}`, true, { city: 'Las Palmas de Gran Canaria', province: 'Las Palmas', latitude: 28.1, longitude: -15.413 }),
      ).rejects.toThrow(/businesses_service/);
      await expect(newBusiness(p.client, `Palmas ${run}`, true, { province: 'Las Palmas' })).rejects.toThrow(/businesses_service_provinces/);
    });
  });

  describe('ficha del perro', () => {
    it('todo es opcional y se valida', async () => {
      const full = { weight_kg: 7.5, sex: 'female', neutered: true, coat: 'long', with_dogs: 'yes', with_people: 'sometimes' };
      expect((await ana.client.from('dogs').update(full).eq('id', anaDog)).error).toBeNull();
      expect((await ana.client.from('dogs').update({ weight_kg: 500 }).eq('id', anaDog)).error).not.toBeNull();
      expect((await ana.client.from('dogs').update({ coat: 'azul' }).eq('id', anaDog)).error?.code).toBe('23514');
    });

    it('la ven solo los negocios con una cita, foto incluida, y deja de verse al cancelar', async () => {
      const path = `${ana.id}/ficha.webp`;
      await ana.client.storage.from('dog-photos').upload(path, new Blob(['x'], { type: 'image/webp' }));
      const { data: d } = await ana.client.from('dogs').insert({ name: 'Ficha', size: 'small', weight_kg: 4.2, photo_path: path }).select('id').single();
      const canSee = async (p: Person) => Boolean((await p.client.storage.from('dog-photos').createSignedUrls([path], 60)).data?.[0]?.signedUrl);
      const file = async (p: Person) =>
        ((await p.client.rpc('list_business_bookings')).data as { dogName: string | null; dog: object | null }[]).find((b) => b.dogName === 'Ficha')?.dog;

      expect(await canSee(pro)).toBe(false);
      const { data: id } = await book(ana, d!.id, await at(24, '09:00'));
      expect(await file(pro)).toMatchObject({ weightKg: 4.2, size: 'small', photoPath: path, sex: null });
      expect(await canSee(pro)).toBe(true);
      expect(await canSee(rival)).toBe(false);
      expect(await canSee(berta)).toBe(false);
      expect((await pro.client.from('dogs').select('id')).data).toEqual([]);
      await ana.client.rpc('cancel_booking', { p_booking_id: id });
      expect(await file(pro)).toBeNull();
      expect(await canSee(pro)).toBe(false);
    });
  });

  describe('abierto o cerrado', () => {
    it('sigue el horario, las vacaciones y las aperturas extra, y no impide reservar', async () => {
      const p = await signUp('reloj', 'professional');
      const b = await newBusiness(p.client, `Reloj ${run}`, true, { tagline: 'Aquí tu perro manda' });
      const state = async () => {
        const { data } = await newClient().rpc('get_business', { p_slug: b.slug });
        expect(data.tagline).toBe('Aquí tu perro manda');
        return data.opening as { closesAt: string | null; opensAt: string | null };
      };
      const hours = (list: object[]) => p.client.rpc('set_business_hours', { p_business_id: b.id, p_hours: list });
      const exception = (starts: string, ends: string, open: boolean) =>
        p.client.from('availability_exceptions').insert({ business_id: b.id, starts_at: starts, ends_at: ends, is_available: open });

      await hours([1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, opensAt: '00:00', closesAt: '24:00' })));
      expect((await state()).closesAt).not.toBeNull();

      const later = new Date(Date.now() + 5 * 3_600_000).toISOString();
      await exception(new Date(Date.now() - 3_600_000).toISOString(), later, false);
      const closed = await state();
      expect(closed.closesAt).toBeNull();
      expect(Date.parse(closed.opensAt!)).toBe(Date.parse(later));
      expect((await book(ana, anaDog, await at(26, '09:00'), b.serviceId)).error).toBeNull();

      await sql('delete from availability_exceptions where business_id = $1', [b.id]);
      await hours([]);
      expect(await state()).toEqual({ closesAt: null, opensAt: null });
      const end = new Date(Date.now() + 1_800_000).toISOString();
      await exception(new Date(Date.now() - 60_000).toISOString(), end, true);
      expect(Date.parse((await state()).closesAt!)).toBe(Date.parse(end));
    });
  });

  describe('completar y opinar', () => {
    it('solo opina quien tuvo la cita, cuando se ha completado y una sola vez', async () => {
      const { data: id } = await book(ana, anaDog, await at(13, '09:00'));
      const review = (p: Person, rating = 5) => p.client.rpc('create_review', { p_booking_id: id, p_rating: rating, p_comment: 'Muy bien' });
      expect((await review(ana)).error?.message).toBe('review_not_allowed');
      expect((await pro.client.rpc('complete_booking', { p_booking_id: id })).error?.message).toBe('booking_not_started');
      await sql(`update bookings set starts_at = now() - interval '26 hours', ends_at = now() - interval '25 hours' where id = $1`, [id]);
      expect((await ana.client.rpc('complete_booking', { p_booking_id: id })).error?.message).toBe('booking_not_found');
      expect((await rival.client.rpc('complete_booking', { p_booking_id: id })).error?.message).toBe('booking_not_found');
      expect((await pro.client.rpc('complete_booking', { p_booking_id: id })).error).toBeNull();
      expect((await review(berta)).error?.message).toBe('booking_not_found');
      expect((await review(ana, 6)).error?.code).toBe('23514');
      expect((await review(ana, 4)).error).toBeNull();
      expect((await review(ana)).error?.message).toBe('already_reviewed');
      const { data } = await newClient().rpc('get_business', { p_slug: salon.slug });
      expect(data).toMatchObject({ rating: 4, reviewCount: 1, reviews: [{ author: 'ana', rating: 4, comment: 'Muy bien' }] });
      expect(JSON.stringify(data)).not.toContain(ana.id);
    });
  });

  describe('publicación, búsqueda y archivos', () => {
    it('no se publica un negocio sin servicios u horario', async () => {
      const p = await signUp('nuevo', 'professional');
      const { data: c } = await p.client.from('categories').select('id').eq('slug', 'veterinario').single();
      const { data: b } = await p.client.from('businesses').insert({ category_id: c!.id, name: 'Vacío' }).select('id').single();
      expect((await p.client.from('businesses').update({ status: 'published' }).eq('id', b!.id)).error?.message).toBe('business_incomplete');
    });

    it('la búsqueda aplica filtros reales', async () => {
      const guest = newClient();
      const slugs = async (args: object) => ((await guest.rpc('search_businesses', args)).data as { slug: string }[]).map((b) => b.slug);
      expect(await slugs({})).toContain(salon.slug);
      expect(await slugs({})).not.toContain(other.slug);
      expect(await slugs({ p_category: 'veterinario' })).not.toContain(salon.slug);
      expect(await slugs({ p_neighborhood: 'Sants', p_min_price: 2000, p_max_price: 3000 })).toContain(salon.slug);
      expect(await slugs({ p_max_price: 2000 })).not.toContain(salon.slug);
      expect(await slugs({ p_min_rating: 4 })).toContain(salon.slug);
      expect(await slugs({ p_min_rating: 4.5 })).not.toContain(salon.slug);
      expect(await slugs({ p_from: await day(5) })).toContain(salon.slug);
      expect(await slugs({ p_from: await day(7), p_to: await day(8) })).not.toContain(salon.slug);
    });

    it('cada uno sube archivos solo a su carpeta y según su rol', async () => {
      const image = new Blob(['x'], { type: 'image/webp' });
      const up = (p: Person, bucket: string, path: string, body = image) => p.client.storage.from(bucket).upload(path, body);
      expect((await up(ana, 'dog-photos', `${ana.id}/a.webp`)).error).toBeNull();
      expect((await up(ana, 'dog-photos', `${berta.id}/a.webp`)).error).not.toBeNull();
      expect((await up(ana, 'business-media', `${ana.id}/a.webp`)).error).not.toBeNull();
      expect((await up(pro, 'business-media', `${pro.id}/a.webp`)).error).toBeNull();
      expect((await up(pro, 'business-media', `${pro.id}/a.html`, new Blob(['x'], { type: 'text/html' }))).error).not.toBeNull();
      const signed = await berta.client.storage.from('dog-photos').createSignedUrls([`${ana.id}/a.webp`], 60);
      expect(signed.data?.[0]?.signedUrl).toBeFalsy();
      expect((await ana.client.from('dogs').update({ photo_path: `${berta.id}/a.webp` }).eq('id', anaDog)).error?.code).toBe('23514');
    });

    it('al borrar una cuenta se cancelan sus citas futuras y se conserva el historial', async () => {
      const { data: id } = await book(berta, bertaDog, await at(14, '09:00'));
      await sql('delete from auth.users where id = $1', [berta.id]);
      const [row] = await sql('select customer_id, dog_id, dog_name, status from bookings where id = $1', [id]);
      expect(row).toEqual({ customer_id: null, dog_id: null, dog_name: 'Roc', status: 'cancelled' });
    });
  });

  describe('mapa y directorio', () => {
    let admin: Person;
    let owner: Person;
    const spain = { p_west: -9.6, p_south: 35, p_east: 4.6, p_north: 44.5 };
    const category = async (slug: string) => (await sql('select id from public.categories where slug = $1', [slug]))[0]!.id as string;
    const listing = async (name: string, extra: object = {}) => ({
      p_id: null, p_name: name, p_category_id: await category('tienda'), p_address: 'Calle Mayor 1', p_city: 'Soria', p_province: 'Soria',
      p_lat: 41.7636, p_lng: -2.4649, p_exact: true, ...extra,
    });
    const add = async (name: string, extra: object = {}) => {
      const { data, error } = await admin.client.rpc('admin_save_business', await listing(name, extra));
      if (error) throw new Error(error.message);
      const [row] = await sql('select id from public.businesses where slug = $1', [data]);
      return { id: row!.id as string, slug: data as string };
    };
    const suggestion = async (name: string, extra: object = {}) => ({
      p_name: name, p_category_id: await category('tienda'), p_address: 'Calle Nueva 3', p_city: 'Teruel', p_province: 'Teruel', p_lat: 40.344, p_lng: -1.107, ...extra,
    });

    beforeAll(async () => {
      [admin, owner] = await Promise.all([signUp('equipo', 'customer'), signUp('duena', 'professional')]);
      await sql(`update public.profiles set role = 'admin' where id = $1`, [admin.id]);
    });

    it('devuelve los negocios de la zona con sus coordenadas, y ninguno de fuera ni en borrador', async () => {
      const shop = await add(`Tienda ${run}`);
      const near = { p_west: -2.6, p_south: 41.7, p_east: -2.3, p_north: 41.8 };
      const { data } = await newClient().rpc('map_businesses', near);
      expect(data.items.find((b: { id: string }) => b.id === shop.id)).toMatchObject({ lat: 41.7636, lng: -2.4649, exact: true, categorySlug: 'tienda', canBook: false, verified: false, claimStatus: 'unclaimed', phone: null });
      expect((await newClient().rpc('map_businesses', { ...near, p_west: -2.4 })).data.items.map((b: { id: string }) => b.id)).not.toContain(shop.id);
      const all = (await newClient().rpc('map_businesses', spain)).data.items.map((b: { id: string }) => b.id);
      expect(all).toContain(salon.id);
      expect(all).not.toContain(other.id);
    });

    it('filtra por una o varias categorías', async () => {
      const slugs = async (list: string[]) =>
        new Set((await newClient().rpc('map_businesses', { ...spain, p_categories: list })).data.items.map((b: { categorySlug: string }) => b.categorySlug));
      expect(await slugs(['tienda'])).toEqual(new Set(['tienda']));
      expect(await slugs(['tienda', 'peluqueria'])).toEqual(new Set(['tienda', 'peluqueria']));
      expect(await slugs(['veterinario'])).toEqual(new Set());
    });

    it('con demasiados negocios responde con grupos que suman el total', async () => {
      const { data } = await newClient().rpc('map_businesses', { ...spain, p_limit: 1 });
      expect(data.items).toEqual([]);
      expect(data.total).toBeGreaterThan(1);
      expect(data.groups.reduce((sum: number, g: { count: number }) => sum + g.count, 0)).toBe(data.total);
    });

    it('busca por nombre sin tildes, barrio y código postal', async () => {
      const shop = await add(`Peluquería Ñandú ${run}`, { p_postal_code: '42003', p_neighborhood: 'El Calaverón', p_city: 'Ágreda' });
      const find = async (text: string) => (await newClient().rpc('find_businesses', { p_text: text })).data.map((b: { id: string }) => b.id);
      expect(await find(`peluqueria nandu ${run}`)).toEqual([shop.id]);
      expect(await find('calaveron')).toContain(shop.id);
      expect(await find('42003')).toContain(shop.id);
      expect(await find('x')).toEqual([]);
    });

    it('las fichas sin servicios no aparecen en Explorar', async () => {
      const { data } = await newClient().rpc('search_businesses', { p_city: 'Soria' });
      expect(data).toEqual([]);
    });

    it('nadie puede escribir procedencia, propietario, reclamación ni verificación', async () => {
      const shop = await add(`Intocable ${run}`);
      for (const change of [{ verification_status: 'verified' }, { claim_status: 'claimed' }, { source: 'team' }, { owner_id: rival.id }, { last_checked_at: '2020-01-01' }])
        expect((await pro.client.from('businesses').update(change).eq('id', salon.id)).error?.code).toBe('42501');
      expect((await pro.client.from('businesses').update({ name: 'Mío' }).eq('id', shop.id).select('id')).data).toEqual([]);
      const { error } = await owner.client.from('businesses').insert({ category_id: await category('tienda'), name: 'X', city: 'Soria', province: 'Soria', owner_id: null });
      expect(error?.code).toBe('42501');
    });

    it('las funciones de administración rechazan a cualquiera que no sea del equipo', async () => {
      for (const p of [ana, pro]) {
        expect((await p.client.rpc('admin_overview')).error?.message).toBe('only_admin');
        expect((await p.client.rpc('admin_list_businesses', {})).error?.message).toBe('only_admin');
        expect((await p.client.rpc('admin_save_business', await listing('Colado'))).error?.message).toBe('only_admin');
        expect((await p.client.rpc('admin_set_business_state', { p_id: salon.id, p_verified: true })).error?.message).toBe('only_admin');
        expect((await p.client.rpc('import_businesses', { p_source: 'team', p_source_name: 'x', p_license: 'x', p_rows: [] })).error?.message).toBe('only_admin');
      }
      expect((await newClient().rpc('admin_overview')).error?.code).toBe('42501');
    });

    it('una propuesta queda pendiente, no se publica y no se duplica', async () => {
      const name = `Propuesta ${run}`;
      expect((await newClient().rpc('suggest_business', await suggestion(name))).error?.code).toBe('42501');
      expect((await ana.client.rpc('suggest_business', await suggestion(name, { p_website: 'https://ejemplo.invalid' }))).data).toEqual({ status: 'created' });
      expect((await berta.client.rpc('suggest_business', await suggestion(`  ${name.toUpperCase()} `))).data).toEqual({ status: 'already_suggested' });
      expect((await newClient().rpc('find_businesses', { p_text: name })).data).toEqual([]);
      expect((await ana.client.from('business_suggestions').select('name')).data).toEqual([{ name }]);
      expect((await berta.client.from('business_suggestions').select('name')).data).toEqual([]);
      expect((await ana.client.from('business_suggestions').insert({ name: 'Directa' })).error?.code).toBe('42501');

      const pending = (await admin.client.rpc('admin_overview')).data.suggestions.find((s: { name: string }) => s.name === name);
      const { data: slug, error } = await admin.client.rpc('admin_save_business', await listing(name, { p_city: 'Teruel', p_province: 'Teruel', p_suggestion_id: pending.id }));
      expect(error).toBeNull();
      expect((await newClient().rpc('get_business', { p_slug: slug })).data).toMatchObject({ name, source: 'community', claimStatus: 'unclaimed', services: [] });
      expect((await berta.client.rpc('suggest_business', await suggestion(name))).data).toMatchObject({ status: 'exists', slug });
    });

    it('limita las propuestas por persona', async () => {
      const results = [];
      for (let i = 0; i < 11; i += 1) results.push((await rival.client.rpc('suggest_business', await suggestion(`Masiva ${run} ${i}`))).error?.message);
      expect(results.slice(0, 10)).toEqual(Array(10).fill(undefined));
      expect(results[10]).toBe('too_many_suggestions');
    });

    it('no crea dos fichas del mismo negocio', async () => {
      await add(`Única ${run}`, { p_phone: '911 222 333', p_website: 'https://www.unica.invalid/' });
      const again = async (extra: object) => (await admin.client.rpc('admin_save_business', await listing(`Otra ${run}`, extra))).error?.message;
      expect(await again({ p_name: `unica ${run}` })).toBe('business_duplicate');
      expect(await again({ p_phone: '+34 911222333' })).toBe('business_duplicate');
      expect(await again({ p_website: 'http://unica.invalid' })).toBe('business_duplicate');
      expect(await again({})).toBeUndefined();
    });

    it('reclamar exige revisión: hasta aprobarla no cambia nada, y después solo edita su propietario', async () => {
      const shop = await add(`Reclamable ${run}`);
      const claim = (p: Person) => p.client.rpc('claim_business', { p_business_id: shop.id, p_position: 'Dueña', p_phone: '600 111 222', p_evidence: 'Correo del negocio en su web' });
      expect((await claim(ana)).error?.message).toBe('only_professionals');
      expect((await claim(pro)).error?.message).toBe('already_has_business');
      expect((await claim(owner)).error).toBeNull();
      expect((await claim(owner)).error?.message).toBe('already_claimed_by_you');
      const edit = (p: Person) => p.client.from('businesses').update({ tagline: 'Hola' }).eq('id', shop.id).select('id');
      expect((await edit(owner)).data).toEqual([]);
      expect((await rival.client.from('business_claims').select('id')).data).toEqual([]);

      const pending = (await admin.client.rpc('admin_overview')).data.claims.find((c: { businessSlug: string }) => c.businessSlug === shop.slug);
      expect((await owner.client.rpc('admin_review_claim', { p_id: pending.id, p_approve: true })).error?.message).toBe('only_admin');
      expect((await admin.client.rpc('admin_review_claim', { p_id: pending.id, p_approve: true })).error).toBeNull();
      expect((await edit(owner)).data).toEqual([{ id: shop.id }]);
      expect((await edit(rival)).data).toEqual([]);
      expect((await newClient().rpc('get_business', { p_slug: shop.slug })).data).toMatchObject({ claimStatus: 'claimed', verified: false });
      expect((await admin.client.rpc('admin_save_business', await listing('Cambio', { p_id: shop.id }))).error?.message).toBe('business_has_owner');

      // La verificación la pone el equipo y se pierde si el propietario cambia los datos comprobados.
      await admin.client.rpc('admin_set_business_state', { p_id: shop.id, p_verified: true });
      const verified = async () => (await newClient().rpc('get_business', { p_slug: shop.slug })).data.verified;
      expect(await verified()).toBe(true);
      await edit(owner);
      expect(await verified()).toBe(true);
      await owner.client.from('businesses').update({ address: 'Otra calle 9' }).eq('id', shop.id);
      expect(await verified()).toBe(false);
    });

    it('una tienda se publica sin servicios ni horario, y las demás categorías siguen necesitándolos', async () => {
      const seller = await signUp('tendera', 'professional');
      const create = async (slug: string) =>
        (await seller.client.from('businesses').insert({ category_id: await category(slug), name: `Propia ${run}`, description: 'Hola', address: 'Calle 2', city: 'Lugo', province: 'Lugo', latitude: 43.012, longitude: -7.556 }).select('id').single()).data!.id as string;
      const id = await create('tienda');
      const publish = () => seller.client.from('businesses').update({ status: 'published' }).eq('id', id);
      await seller.client.from('businesses').update({ category_id: await category('peluqueria') }).eq('id', id);
      expect((await publish()).error?.message).toBe('business_incomplete');
      await seller.client.from('businesses').update({ category_id: await category('tienda') }).eq('id', id);
      expect((await publish()).error).toBeNull();
    });

    it('la importación actualiza sin duplicar, respeta las fichas con propietario y registra incidencias', async () => {
      const rows = [
        { externalId: `node/${run}1`, name: `Importada ${run}`, category: 'veterinario', address: 'Plaza 1', city: 'Huesca', province: 'Huesca', lat: 42.1401, lng: -0.4089, sourceUrl: 'https://www.openstreetmap.org/node/1' },
        { externalId: `node/${run}2`, name: `Tienda ${run}`, category: 'tienda', address: 'Calle Mayor 1', city: 'Soria', province: 'Soria', lat: 41.7636, lng: -2.4649 },
        { externalId: `node/${run}3`, name: 'Isla', category: 'tienda', address: 'Calle 1', city: 'Arrecife', province: 'Las Palmas', lat: 28.96, lng: -13.55 },
      ];
      const load = async (list: object[]) => (await admin.client.rpc('import_businesses', { p_source: 'openstreetmap', p_source_name: 'Prueba', p_license: 'ODbL', p_rows: list })).data;
      expect(await load(rows)).toMatchObject({ created: 1, updated: 0, skipped: 1, failed: 1 });
      expect(await load([{ ...rows[0], address: 'Plaza 2' }])).toMatchObject({ created: 0, updated: 1 });
      expect(await load([{ ...rows[0], address: 'Plaza 2' }])).toMatchObject({ created: 0, updated: 0, skipped: 1 });
      const saved = await sql('select id, address, source, imported_at from public.businesses where external_id = $1', [`node/${run}1`]);
      expect(saved).toHaveLength(1);
      expect(saved[0]).toMatchObject({ address: 'Plaza 2', source: 'openstreetmap' });
      const newcomer = await signUp('nueva', 'professional');
      await sql(`update public.businesses set owner_id = $1, claim_status = 'claimed' where id = $2`, [newcomer.id, saved[0]!.id]);
      expect(await load([{ ...rows[0], address: 'Plaza 3' }])).toMatchObject({ updated: 0, skipped: 1 });
      expect((await sql('select address from public.businesses where id = $1', [saved[0]!.id]))[0]!.address).toBe('Plaza 2');
      expect((await admin.client.from('import_events').select('action')).data!.map((e) => e.action)).toEqual(expect.arrayContaining(['created', 'updated', 'unchanged', 'duplicate', 'claimed', 'error']));
      expect((await ana.client.from('import_runs').select('id')).data).toEqual([]);
    });
  });

  describe('perros y gatos', () => {
    let trainer: Person;
    let nora: Person;
    let training: Business;
    let mixa: string;
    let grooming: string;
    const saveService = (p: Person, business: string, extra: object = {}) =>
      p.client.rpc('save_service', { p_business_id: business, p_service_id: null, p_name: 'Baño', p_description: '', p_price_cents: 2000, p_duration_minutes: 30, p_sizes: [], ...extra });
    const reserve = (p: Person, dog: string, service: string, t: string, price: number | null = null) =>
      p.client.rpc('create_booking', { p_service_id: service, p_dog_id: dog, p_starts_at: t, p_expected_price_cents: price });

    beforeAll(async () => {
      trainer = await signUp('educadora', 'professional');
      nora = await signUp('nora', 'customer');
      training = await newBusiness(trainer.client, `Escuela ${run}`);
      await trainer.client.from('businesses').update({ category_id: (await sql(`select id from public.categories where slug = 'adiestramiento'`))[0]!.id }).eq('id', training.id);
      const { data, error } = await nora.client.from('dogs').insert({ name: 'Mixa', species: 'cat' }).select('id').single();
      if (error) throw new Error(error.message);
      mixa = data.id;
      const saved = await saveService(pro, salon.id, { p_name: 'Peluquería para gatos', p_species: ['cat'] });
      if (saved.error) throw new Error(saved.error.message);
      grooming = saved.data;
    });

    it('lo que ya existía sigue siendo de perro', async () => {
      expect((await ana.client.from('dogs').select('species').eq('id', anaDog).single()).data).toEqual({ species: 'dog' });
      expect((await newClient().from('services').select('species').eq('id', salon.serviceId).single()).data).toEqual({ species: ['dog'] });
      expect((await sql(`select distinct dog_species from public.bookings`)).map((r) => r.dog_species)).toEqual(['dog']);
    });

    it('el tamaño es obligatorio en perros y no se guarda en gatos', async () => {
      expect((await nora.client.from('dogs').insert({ name: 'Sin', species: 'dog' })).error?.code).toBe('23514');
      expect((await nora.client.from('dogs').insert({ name: 'Con', species: 'cat', size: 'small' })).error?.code).toBe('23514');
      expect((await nora.client.from('dogs').insert({ name: 'Loro', species: 'bird' })).error?.code).toBe('23514');
    });

    it('un gato reserva peluquería solo donde lo admiten, y la cita guarda qué animal es', async () => {
      expect((await reserve(nora, mixa, salon.serviceId, await at(30, '09:00'))).error?.message).toBe('species_not_offered');
      const { data: id, error } = await reserve(nora, mixa, grooming, await at(30, '09:00'), 2000);
      expect(error).toBeNull();
      expect((await reserve(ana, anaDog, grooming, await at(30, '10:00'))).error?.message).toBe('species_not_offered');
      const mine = (await nora.client.rpc('list_my_bookings')).data.find((b: { id: string }) => b.id === id);
      expect(mine).toMatchObject({ dogName: 'Mixa', dogSpecies: 'cat' });
      const theirs = (await pro.client.rpc('list_business_bookings')).data.find((b: { id: string }) => b.id === id);
      expect(theirs).toMatchObject({ dogSpecies: 'cat', dogSize: null, dog: { species: 'cat', size: null } });
      expect((await nora.client.from('dogs').update({ species: 'dog', size: 'small' }).eq('id', mixa)).error?.message).toBe('pet_species_locked');
      expect((await nora.client.from('dogs').delete().eq('id', mixa)).error?.message).toBe('dog_has_bookings');
    });

    it('el adiestramiento es solo para perros, por cualquier vía', async () => {
      expect((await reserve(ana, anaDog, training.serviceId, await at(30, '11:00'))).error).toBeNull();
      expect((await reserve(nora, mixa, training.serviceId, await at(30, '12:00'))).error?.message).toBe('species_not_offered');
      expect((await saveService(trainer, training.id, { p_species: ['dog', 'cat'] })).error?.message).toBe('species_not_allowed');
      expect((await saveService(trainer, training.id, { p_sizes: [{ size: 'cat', priceCents: 1000, durationMinutes: 30 }] })).error?.message).toBe('species_not_allowed');
      expect((await trainer.client.from('services').update({ species: ['cat'] }).eq('id', training.serviceId)).error?.message).toBe('species_not_allowed');
      const manual = await trainer.client.rpc('create_manual_booking', {
        p_service_id: training.serviceId, p_starts_at: await at(31, '10:00'), p_customer_name: 'Pepa', p_price_cents: 1, p_duration_minutes: 30, p_dog_species: 'cat',
      });
      expect(manual.error?.message).toBe('species_not_offered');
      await expect(
        sql(`insert into public.bookings (business_id, service_id, starts_at, ends_at, service_name, dog_name, dog_species, price_cents, cancel_until)
             values ($1, $2, now() + interval '50 days', now() + interval '50 days 1 hour', 'x', 'x', 'cat', 0, now())`, [training.id, training.serviceId]),
      ).rejects.toThrow('species_not_offered');
      const toTraining = (await sql(`select id from public.categories where slug = 'adiestramiento'`))[0]!.id;
      expect((await pro.client.from('businesses').update({ category_id: toTraining }).eq('id', salon.id)).error?.message).toBe('category_species_conflict');
    });

    it('las tarifas separan gatos y tamaños de perro', async () => {
      const { data: id, error } = await saveService(pro, salon.id, {
        p_name: 'Completo', p_species: ['dog'],
        p_sizes: [{ size: 'small', priceCents: 3000, durationMinutes: 60 }, { size: 'cat', priceCents: 1500, durationMinutes: 90 }],
      });
      expect(error).toBeNull();
      expect((await sql('select species from public.services where id = $1', [id]))[0]!.species.sort()).toEqual(['cat', 'dog']);
      expect((await reserve(nora, mixa, id, await at(32, '09:00'), 3000)).error?.message).toBe('price_changed');
      const { data: booking } = await reserve(nora, mixa, id, await at(32, '09:00'), 1500);
      const [row] = await sql('select price_cents, extract(epoch from ends_at - starts_at)::int / 60 as minutes from public.bookings where id = $1', [booking]);
      expect(row).toEqual({ price_cents: 1500, minutes: 90 });
      const search = async (extra: object) => (await newClient().rpc('search_businesses', extra)).data as { id: string; priceFromCents: number; species: string[] }[];
      const cats = await search({ p_species: 'cat' });
      expect(cats.map((b) => b.id)).toEqual([salon.id]);
      expect(cats[0]).toMatchObject({ priceFromCents: 1500, species: ['cat', 'dog'] });
      expect((await search({ p_species: 'dog' })).map((b) => b.id)).toEqual(expect.arrayContaining([salon.id, training.id]));
      expect(await search({ p_species: 'cat', p_category: 'adiestramiento' })).toEqual([]);
      expect(await search({ p_species: 'cat', p_min_price: 2500 })).toEqual([]);
    });

    it('guardar un servicio sin indicar animales no cambia los que admitía', async () => {
      expect((await saveService(pro, salon.id, { p_service_id: grooming, p_name: 'Gatos' })).error).toBeNull();
      expect((await sql('select species from public.services where id = $1', [grooming]))[0]!.species).toEqual(['cat']);
      expect((await saveService(pro, salon.id, { p_species: [] })).error?.message).toBe('species_required');
    });
  });
});
