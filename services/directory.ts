/** Mapa y directorio: búsqueda por zona, propuestas, reclamaciones y administración. */
import { supabase } from '@/lib/supabase/client';
import type { BusinessSource, BusinessStatus, ClaimStatus, MapItem, MapResult } from '@/types/domain';
import type { Bounds } from '@/lib/map/geo';
import { unwrap } from './errors';
import { publicUrl } from './media';

type RawItem = Omit<MapItem, 'photoUrl'> & { coverPath: string | null };
const toItem = ({ coverPath, ...item }: RawItem): MapItem => ({ ...item, lat: Number(item.lat), lng: Number(item.lng), photoUrl: publicUrl(coverPath) });

/** Solo los negocios de la zona pedida. Si son demasiados, la base de datos los devuelve agrupados. */
export async function mapBusinesses({ west, south, east, north }: Bounds, categories: string[]): Promise<MapResult> {
  const result = unwrap(
    await supabase.rpc('map_businesses', {
      p_west: west,
      p_south: south,
      p_east: east,
      p_north: north,
      p_categories: categories.length ? categories : null,
    }),
  ) as Omit<MapResult, 'items'> & { items: RawItem[] };
  return { ...result, items: result.items.map(toItem) };
}

export const findBusinesses = async (text: string): Promise<MapItem[]> =>
  (unwrap(await supabase.rpc('find_businesses', { p_text: text })) as RawItem[]).map(toItem);

/** Datos comunes de una ficha del directorio. */
export interface DirectoryInput {
  name: string;
  categoryId: string;
  address: string;
  neighborhood: string;
  city: string;
  province: string;
  postalCode: string;
  lat: number;
  lng: number;
  exact: boolean;
  phone: string;
  website: string;
  description: string;
  sourceUrl: string;
  info: string;
}

const run = async (query: PromiseLike<{ error: unknown }>) => {
  const { error } = await query;
  if (error) unwrap({ data: null, error });
};

// ---------------------------------------------------------- Proponer y reclamar
export type SuggestResult = { status: 'created' | 'already_suggested' } | { status: 'exists'; slug: string; name: string };

export const suggestBusiness = async (v: DirectoryInput): Promise<SuggestResult> =>
  unwrap(
    await supabase.rpc('suggest_business', {
      p_name: v.name,
      p_category_id: v.categoryId,
      p_address: v.address,
      p_city: v.city,
      p_province: v.province,
      p_postal_code: v.postalCode || null,
      p_lat: v.lat,
      p_lng: v.lng,
      p_exact: v.exact,
      p_website: v.website || null,
      p_info: v.info || null,
    }),
  );

export interface SimilarBusiness {
  slug: string;
  name: string;
  address: string;
}

export const similarBusiness = async (v: { name: string; city: string; lat: number; lng: number; website: string | null }): Promise<SimilarBusiness | null> =>
  unwrap(await supabase.rpc('similar_business', { p_name: v.name, p_city: v.city, p_lat: v.lat, p_lng: v.lng, p_website: v.website }));

export const claimBusiness = (v: { businessId: string; position: string; phone: string; evidence: string }) =>
  run(supabase.rpc('claim_business', { p_business_id: v.businessId, p_position: v.position, p_phone: v.phone, p_evidence: v.evidence }));

/** ¿Tengo ya una solicitud en revisión para este negocio? El RLS solo devuelve las propias. */
export const hasPendingClaim = async (businessId: string): Promise<boolean> =>
  unwrap(await supabase.from('business_claims').select('id').eq('business_id', businessId).eq('status', 'pending')).length > 0;

// -------------------------------------------------------------- Administración
export interface Suggestion {
  id: string;
  name: string;
  categoryId: string;
  address: string;
  city: string;
  province: string;
  postalCode: string | null;
  lat: number | null;
  lng: number | null;
  exact: boolean;
  website: string | null;
  info: string | null;
  createdAt: string;
  author: string | null;
  duplicate: { slug: string; name: string } | null;
}

export interface Claim {
  id: string;
  businessName: string;
  businessSlug: string;
  businessPhone: string | null;
  businessWebsite: string | null;
  name: string;
  email: string;
  position: string;
  phone: string;
  evidence: string;
  createdAt: string;
}

export interface DirectoryEntry {
  id: string;
  slug: string;
  name: string;
  categoryId: string;
  description: string;
  address: string;
  neighborhood: string;
  city: string;
  province: string;
  postalCode: string | null;
  lat: number | null;
  lng: number | null;
  exact: boolean;
  phone: string | null;
  website: string | null;
  source: BusinessSource;
  sourceUrl: string | null;
  lastCheckedAt: string | null;
  claimStatus: ClaimStatus;
  verified: boolean;
  status: BusinessStatus;
}

export const adminOverview = async (): Promise<{ suggestions: Suggestion[]; claims: Claim[] }> =>
  unwrap(await supabase.rpc('admin_overview'));

export const adminListBusinesses = async (text: string, page: number): Promise<{ total: number; items: DirectoryEntry[] }> =>
  unwrap(await supabase.rpc('admin_list_businesses', { p_text: text, p_page: page }));

export const adminSaveBusiness = async (v: DirectoryInput, target: { id?: string; suggestionId?: string }): Promise<string> =>
  unwrap(
    await supabase.rpc('admin_save_business', {
      p_id: target.id ?? null,
      p_name: v.name,
      p_category_id: v.categoryId,
      p_address: v.address,
      p_city: v.city,
      p_province: v.province,
      p_lat: v.lat,
      p_lng: v.lng,
      p_exact: v.exact,
      p_postal_code: v.postalCode || null,
      p_neighborhood: v.neighborhood,
      p_phone: v.phone || null,
      p_website: v.website || null,
      p_description: v.description,
      p_source_url: v.sourceUrl || null,
      p_suggestion_id: target.suggestionId ?? null,
    }),
  );

export const adminSetState = ({ id, published, verified }: { id: string; published?: boolean; verified?: boolean }) =>
  run(supabase.rpc('admin_set_business_state', { p_id: id, p_published: published ?? null, p_verified: verified ?? null }));

export const adminRejectSuggestion = (id: string) => run(supabase.rpc('admin_reject_suggestion', { p_id: id }));

export const adminReviewClaim = ({ id, approve }: { id: string; approve: boolean }) =>
  run(supabase.rpc('admin_review_claim', { p_id: id, p_approve: approve }));
