import type { Dictionary } from '@/lib/i18n';

export type ErrorCode = keyof Dictionary['app']['errors'];

/** Error con un código que la interfaz sabe traducir. */
export class AppError extends Error {
  constructor(readonly code: ErrorCode) {
    super(code);
  }
}

/** Códigos que lanzan las funciones SQL, Supabase Auth o PostgreSQL. */
const known: Record<string, ErrorCode> = {
  slot_taken: 'slotTaken',
  slot_unavailable: 'slotUnavailable',
  service_unavailable: 'serviceUnavailable',
  too_many_bookings: 'tooManyBookings',
  only_customers: 'onlyCustomers',
  cancel_too_late: 'cancelTooLate',
  booking_closed: 'bookingClosed',
  booking_not_started: 'notStarted',
  dog_has_bookings: 'dogHasBookings',
  business_incomplete: 'businessIncomplete',
  slot_overlaps: 'slotOverlaps',
  date_invalid: 'dateInvalid',
  species_not_offered: 'speciesNotOffered',
  species_not_allowed: 'speciesNotAllowed',
  species_required: 'speciesRequired',
  pet_species_locked: 'petSpeciesLocked',
  category_species_conflict: 'categorySpeciesConflict',
  size_not_offered: 'sizeNotOffered',
  price_changed: 'priceChanged',
  hours_overlap: 'hoursOverlap',
  hours_invalid: 'hoursInvalid',
  too_many_photos: 'tooManyPhotos',
  already_reviewed: 'alreadyReviewed',
  too_many_suggestions: 'tooManySuggestions',
  only_professionals: 'onlyProfessionals',
  claim_unavailable: 'claimUnavailable',
  already_has_business: 'alreadyHasBusiness',
  too_many_claims: 'tooManyClaims',
  already_claimed_by_you: 'alreadyClaimedByYou',
  only_admin: 'onlyAdmin',
  business_duplicate: 'businessDuplicate',
  business_has_owner: 'businessHasOwner',
  already_reviewed_item: 'alreadyReviewedItem',
  invalid_credentials: 'credentials',
  email_not_confirmed: 'emailNotConfirmed',
  user_already_exists: 'emailTaken',
  email_exists: 'emailTaken',
  weak_password: 'weakPassword',
  same_password: 'samePassword',
  over_email_send_rate_limit: 'rateLimit',
  over_request_rate_limit: 'rateLimit',
  not_authenticated: 'session',
  PGRST301: 'session',
  PGRST303: 'session',
  '42501': 'permission',
  '23503': 'inUse',
};

export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  const { code, message = '', status } = (error ?? {}) as { code?: string; message?: string; status?: number };
  const match = known[message] ?? (code ? known[code] : undefined);
  if (match) return new AppError(match);
  if (/fetch|network|load failed/i.test(message) || status === 0) return new AppError('network');
  return new AppError('unknown');
}

/** Devuelve los datos de una respuesta de Supabase o lanza un error traducible. */
export function unwrap<T>({ data, error }: { data: T; error: unknown }): NonNullable<T> {
  if (error) throw toAppError(error);
  return data as NonNullable<T>;
}
