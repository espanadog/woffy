import { supabase } from '@/lib/supabase/client';
import type { BusinessBooking, BusinessStatus, DogSize, MyBusiness, OpeningInterval, PetSpecies, SizeTerms, Tariff } from '@/types/domain';
import { AppError, unwrap } from './errors';
import { publicUrl, removeImage, uploadImage } from './media';

const SIZES: Tariff[] = ['small', 'medium', 'large', 'cat'];

const run = async (query: PromiseLike<{ error: unknown }>) => {
  const { error } = await query;
  if (error) unwrap({ data: null, error });
};

/** Exige que la operación afecte a una fila. Con RLS, una fila ajena no da error: simplemente no se toca. */
const mustChange = async (query: PromiseLike<{ data: unknown[] | null; error: unknown }>) => {
  if (unwrap(await query).length === 0) throw new AppError('permission');
};

export async function getMyBusiness(userId: string): Promise<MyBusiness | null> {
  const [b] = unwrap(await supabase.from('businesses').select('*').eq('owner_id', userId));
  if (!b) return null;
  const [photos, services, hours, exceptions] = await Promise.all([
    supabase.from('business_photos').select('*').eq('business_id', b.id).order('created_at'),
    supabase.from('services').select('*, service_sizes(*)').eq('business_id', b.id).order('created_at'),
    supabase.from('business_hours').select('*').eq('business_id', b.id).order('weekday,opens_at'),
    supabase.from('availability_exceptions').select('*').eq('business_id', b.id).order('starts_at'),
  ]);
  return {
    id: b.id,
    slug: b.slug,
    categoryId: b.category_id,
    name: b.name,
    tagline: b.tagline,
    description: b.description,
    address: b.address,
    neighborhood: b.neighborhood,
    city: b.city,
    province: b.province,
    latitude: b.latitude === null ? null : Number(b.latitude),
    longitude: b.longitude === null ? null : Number(b.longitude),
    exactLocation: b.exact_location,
    timeZone: b.time_zone,
    postalCode: b.postal_code,
    phone: b.contact_phone,
    email: b.contact_email,
    website: b.website,
    logoPath: b.logo_path,
    coverPath: b.cover_path,
    logoUrl: publicUrl(b.logo_path),
    coverUrl: publicUrl(b.cover_path),
    cancellationHours: b.cancellation_hours,
    status: b.status,
    photos: unwrap(photos).map((p) => ({ id: p.id, path: p.path, url: publicUrl(p.path) ?? '' })),
    services: unwrap(services).map((s) => ({
      id: s.id,
      name: s.name,
      description: s.description,
      durationMinutes: s.duration_minutes,
      priceCents: s.price_cents,
      isActive: s.is_active,
      species: s.species,
      sizes: SIZES.flatMap((size) =>
        ((s.service_sizes ?? []) as { size: string; price_cents: number; duration_minutes: number }[])
          .filter((z) => z.size === size)
          .map((z) => ({ size, priceCents: z.price_cents, durationMinutes: z.duration_minutes })),
      ),
    })),
    hours: unwrap(hours).map((h) => ({ weekday: h.weekday, opensAt: h.opens_at.slice(0, 5), closesAt: h.closes_at.slice(0, 5) })),
    exceptions: unwrap(exceptions).map((e) => ({
      id: e.id,
      startsAt: e.starts_at,
      endsAt: e.ends_at,
      isAvailable: e.is_available,
      reason: e.reason,
    })),
  };
}

export interface BusinessInput {
  name: string;
  tagline: string;
  categoryId: string;
  description: string;
  address: string;
  neighborhood: string;
  city: string;
  province: string;
  latitude: number;
  longitude: number;
  exactLocation: boolean;
  postalCode: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  cancellationHours: number;
}

export async function saveBusiness(input: BusinessInput, id?: string) {
  const row = {
    name: input.name,
    tagline: input.tagline,
    category_id: input.categoryId,
    description: input.description,
    address: input.address,
    neighborhood: input.neighborhood,
    city: input.city,
    province: input.province,
    latitude: input.latitude,
    longitude: input.longitude,
    exact_location: input.exactLocation,
    postal_code: input.postalCode,
    contact_phone: input.phone,
    contact_email: input.email,
    website: input.website,
    cancellation_hours: input.cancellationHours,
  };
  await mustChange(
    id
      ? supabase.from('businesses').update(row).eq('id', id).select('id')
      : supabase.from('businesses').insert(row).select('id'),
  );
}

export const setBusinessStatus = (id: string, status: BusinessStatus) =>
  mustChange(supabase.from('businesses').update({ status }).eq('id', id).select('id'));

export async function setBusinessImage(userId: string, business: MyBusiness, kind: 'logo' | 'cover', file: File) {
  const path = await uploadImage('business-media', userId, file);
  try {
    await mustChange(supabase.from('businesses').update({ [`${kind}_path`]: path }).eq('id', business.id).select('id'));
  } catch (e) {
    await removeImage('business-media', path);
    throw e;
  }
  await removeImage('business-media', kind === 'logo' ? business.logoPath : business.coverPath);
}

export async function addPhoto(userId: string, businessId: string, file: File) {
  const path = await uploadImage('business-media', userId, file);
  try {
    await run(supabase.from('business_photos').insert({ business_id: businessId, path }));
  } catch (e) {
    await removeImage('business-media', path);
    throw e;
  }
}

export async function deletePhoto(photo: { id: string; path: string }) {
  await mustChange(supabase.from('business_photos').delete().eq('id', photo.id).select('id'));
  await removeImage('business-media', photo.path);
}

export interface ServiceInput {
  name: string;
  description: string;
  priceCents: number;
  durationMinutes: number;
  sizes: SizeTerms[];
  species: PetSpecies[];
}

/** El servicio y sus precios por tamaño se guardan en una sola transacción. */
export const saveService = (businessId: string, input: ServiceInput, id?: string) =>
  run(
    supabase.rpc('save_service', {
      p_business_id: businessId,
      p_service_id: id ?? null,
      p_name: input.name,
      p_description: input.description,
      p_price_cents: input.priceCents,
      p_duration_minutes: input.durationMinutes,
      p_sizes: input.sizes,
      p_species: input.species,
    }),
  );

export const setServiceActive = (id: string, isActive: boolean) =>
  mustChange(supabase.from('services').update({ is_active: isActive }).eq('id', id).select('id'));

export const deleteService = (id: string) => mustChange(supabase.from('services').delete().eq('id', id).select('id'));

export const saveHours = (businessId: string, hours: OpeningInterval[]) =>
  run(supabase.rpc('set_business_hours', { p_business_id: businessId, p_hours: hours }));

export const addException = (
  businessId: string,
  e: { startsAt: string; endsAt: string; isAvailable: boolean; reason: string | null },
) =>
  run(
    supabase.from('availability_exceptions').insert({
      business_id: businessId,
      starts_at: e.startsAt,
      ends_at: e.endsAt,
      is_available: e.isAvailable,
      reason: e.reason,
    }),
  );

export const deleteException = (id: string) =>
  mustChange(supabase.from('availability_exceptions').delete().eq('id', id).select('id'));

export const listBusinessBookings = async (): Promise<BusinessBooking[]> =>
  unwrap(await supabase.rpc('list_business_bookings'));

export const completeBooking = (id: string) => run(supabase.rpc('complete_booking', { p_booking_id: id }));

export interface ManualBookingInput {
  serviceId: string;
  startsAt: string;
  customerName: string;
  customerPhone: string | null;
  dogName: string | null;
  dogSize: DogSize | null;
  dogSpecies: PetSpecies;
  priceCents: number;
  durationMinutes: number;
  notes: string | null;
}

/** Cita que llega por teléfono, WhatsApp o en persona. */
export const createManualBooking = (b: ManualBookingInput) =>
  run(
    supabase.rpc('create_manual_booking', {
      p_service_id: b.serviceId,
      p_starts_at: b.startsAt,
      p_customer_name: b.customerName,
      p_customer_phone: b.customerPhone,
      p_dog_name: b.dogName,
      p_dog_size: b.dogSize,
      p_dog_species: b.dogSpecies,
      p_price_cents: b.priceCents,
      p_duration_minutes: b.durationMinutes,
      p_notes: b.notes,
    }),
  );
