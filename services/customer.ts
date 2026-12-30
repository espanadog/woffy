import { supabase } from '@/lib/supabase/client';
import type { CustomerBooking, Dog, DogFile } from '@/types/domain';
import { AppError, unwrap } from './errors';
import { removeImage, signedUrls, uploadImage } from './media';

export async function listDogs(): Promise<Dog[]> {
  const rows = unwrap(await supabase.from('dogs').select('*').order('created_at'));
  const urls = await signedUrls(rows.flatMap((r) => (r.photo_path ? [r.photo_path as string] : [])));
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    species: r.species,
    breed: r.breed,
    size: r.size,
    birthDate: r.birth_date,
    weightKg: r.weight_kg === null ? null : Number(r.weight_kg),
    sex: r.sex,
    neutered: r.neutered,
    coat: r.coat,
    withDogs: r.with_dogs,
    withPeople: r.with_people,
    photoPath: r.photo_path,
    photoUrl: r.photo_path ? (urls.get(r.photo_path) ?? null) : null,
    notes: r.notes,
  }));
}

export interface DogInput extends Omit<DogFile, 'photoPath'> {
  name: string;
  /** Foto nueva. Si no se indica, se conserva la actual. */
  photo?: File;
}

/** Crea o actualiza una mascota. Devuelve su identificador. */
export async function saveDog(userId: string, input: DogInput, current?: Dog): Promise<string> {
  const photoPath = input.photo ? await uploadImage('dog-photos', userId, input.photo) : (current?.photoPath ?? null);
  const row = {
    name: input.name,
    species: input.species,
    breed: input.breed,
    size: input.size,
    birth_date: input.birthDate,
    weight_kg: input.weightKg,
    sex: input.sex,
    neutered: input.neutered,
    coat: input.coat,
    with_dogs: input.withDogs,
    with_people: input.withPeople,
    notes: input.notes,
    photo_path: photoPath,
  };
  try {
    const query = current ? supabase.from('dogs').update(row).eq('id', current.id) : supabase.from('dogs').insert(row);
    const rows = unwrap(await query.select('id'));
    if (!rows[0]) throw new AppError('permission');
    if (input.photo) await removeImage('dog-photos', current?.photoPath ?? null);
    return rows[0].id;
  } catch (e) {
    if (input.photo) await removeImage('dog-photos', photoPath);
    throw e;
  }
}

export async function deleteDog(dog: Dog) {
  const rows = unwrap(await supabase.from('dogs').delete().eq('id', dog.id).select('id'));
  if (rows.length === 0) throw new AppError('permission');
  await removeImage('dog-photos', dog.photoPath);
}

export const listMyBookings = async (): Promise<CustomerBooking[]> => unwrap(await supabase.rpc('list_my_bookings'));

export interface BookingInput {
  serviceId: string;
  dogId: string;
  startsAt: string;
  notes: string;
  /** Precio que ha visto el cliente. Si el negocio lo cambió, la reserva no se confirma. */
  priceCents: number;
}

/** El servidor vuelve a comprobar la hora y la guarda en una sola transacción. */
export const createBooking = async (b: BookingInput): Promise<string> =>
  unwrap(
    await supabase.rpc('create_booking', {
      p_service_id: b.serviceId,
      p_dog_id: b.dogId,
      p_starts_at: b.startsAt,
      p_notes: b.notes || null,
      p_expected_price_cents: b.priceCents,
    }),
  );

export async function cancelBooking(id: string) {
  const { error } = await supabase.rpc('cancel_booking', { p_booking_id: id });
  if (error) unwrap({ data: null, error });
}

export async function createReview(bookingId: string, rating: number, comment: string) {
  const { error } = await supabase.rpc('create_review', { p_booking_id: bookingId, p_rating: rating, p_comment: comment });
  if (error) unwrap({ data: null, error });
}
