import { supabase } from '@/lib/supabase/client';
import { zonedNow } from '@/lib/utils/time';
import type { Business, BusinessSummary, Category, SearchParams, Slot, Tariff } from '@/types/domain';
import { unwrap } from './errors';
import { publicUrl } from './media';

type RawSummary = Omit<BusinessSummary, 'nextSlot' | 'logoUrl' | 'coverUrl'> & {
  nextSlot: string | null;
  logoPath: string | null;
  coverPath: string | null;
};
type RawBusiness = RawSummary &
  Pick<Business, 'services' | 'hours' | 'reviews' | 'opening'> & { photos: { id: string; path: string }[] };

const toSummary = ({ nextSlot, logoPath, coverPath, ...rest }: RawSummary): BusinessSummary => ({
  ...rest,
  logoUrl: publicUrl(logoPath),
  coverUrl: publicUrl(coverPath),
  nextSlot: nextSlot ? zonedNow(new Date(nextSlot), rest.timeZone) : null,
});

export async function listCategories(): Promise<Category[]> {
  const rows = unwrap(await supabase.from('categories').select('*').order('position'));
  return rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    name: { es: r.name_es, ca: r.name_ca },
    description: { es: r.description_es, ca: r.description_ca },
    bookable: r.bookable,
    species: r.species,
    color: r.color,
    icon: r.icon,
  }));
}

export const listNeighborhoods = async (city: string, province: string): Promise<string[]> =>
  unwrap(await supabase.rpc('list_neighborhoods', { p_city: city, p_province: province }));

export async function searchBusinesses(p: SearchParams): Promise<BusinessSummary[]> {
  const rows: RawSummary[] = unwrap(
    await supabase.rpc('search_businesses', {
      p_category: p.category ?? null,
      p_city: p.city ?? null,
      p_province: p.province ?? null,
      p_lat: p.near?.lat ?? null,
      p_lng: p.near?.lng ?? null,
      p_radius_km: p.radiusKm ?? null,
      p_neighborhood: p.neighborhood ?? null,
      p_min_price: p.minPriceCents ?? null,
      p_max_price: p.maxPriceCents ?? null,
      p_min_rating: p.minRating ?? null,
      p_from: p.from ?? null,
      p_to: p.to ?? null,
      p_sort: p.sort,
      p_species: p.species ?? null,
    }),
  );
  return rows.map(toSummary);
}

export async function getBusiness(slug: string): Promise<Business | null> {
  const row = unwrap(await supabase.rpc('get_business', { p_slug: slug })) as RawBusiness | null;
  if (!row) return null;
  const { photos, services, hours, reviews, opening, ...summary } = row;
  const base = toSummary(summary);
  const gallery = [base.coverUrl, ...photos.map((f) => publicUrl(f.path))].filter((u): u is string => u !== null);
  return { ...base, services, hours, reviews, opening, gallery };
}

/** Fechas con al menos una hora libre. */
export const getAvailableDays = async (serviceId: string, size: Tariff | null, from: string, to: string): Promise<string[]> =>
  unwrap(await supabase.rpc('get_available_days', { p_service_id: serviceId, p_from: from, p_to: to, p_size: size }));

export const getSlots = async (serviceId: string, size: Tariff | null, date: string): Promise<Slot[]> =>
  unwrap(await supabase.rpc('get_slots', { p_service_id: serviceId, p_date: date, p_size: size }));
