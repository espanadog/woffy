export type Lang = 'es' | 'ca';
export type Role = 'customer' | 'professional' | 'admin';

export type TimeZone = 'Europe/Madrid' | 'Atlantic/Canary';

/** Animales que admite WOFFY. */
export type PetSpecies = 'dog' | 'cat';

export interface Place {
  name: string;
  province: string;
  lat: number;
  lng: number;
  /** Otro nombre por el que se busca, por ejemplo Ibiza. */
  alias?: string;
}

/** Categorías con reserva, las de siempre. */
export type BookableSlug = 'peluqueria' | 'veterinario' | 'adiestramiento';
/** El directorio admite otras: se añaden en la tabla `categories`, sin tocar el código. */
export type CategorySlug = BookableSlug | 'tienda' | (string & {});

export interface Category {
  id: string;
  slug: CategorySlug;
  name: Record<Lang, string>;
  description: Record<Lang, string>;
  /** Las que no admiten reserva solo aparecen en el mapa. */
  bookable: boolean;
  /** Animales permitidos: el adiestramiento es solo para perros. */
  species: PetSpecies[];
  /** Color e icono de sus marcadores. */
  color: string;
  icon: string;
}

export type BusinessSource = 'owner' | 'team' | 'community' | 'openstreetmap' | 'open_data';
/** Sin propietario, creado por su propietario, o reclamado y comprobado por WOFFY. */
export type ClaimStatus = 'unclaimed' | 'registered' | 'claimed';

export interface Point {
  lat: number;
  lng: number;
}

/** Negocio tal como aparece en el mapa y en su lista. */
export interface MapItem extends Point {
  id: string;
  slug: string;
  name: string;
  categorySlug: CategorySlug;
  address: string;
  neighborhood: string;
  city: string;
  postalCode: string | null;
  /** Falso: el punto es el centro del código postal o del municipio. */
  exact: boolean;
  phone: string | null;
  website: string | null;
  photoUrl: string | null;
  claimStatus: ClaimStatus;
  verified: boolean;
  canBook: boolean;
}

export interface MapGroup extends Point {
  count: number;
}

export interface MapResult {
  total: number;
  items: MapItem[];
  /** Solo cuando hay demasiados negocios para enviarlos uno a uno. */
  groups: MapGroup[];
}

export interface Profile {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  role: Role;
  lang: Lang;
}

/** Un precio por tamaño de perro, y uno para gatos. */
export type Tariff = DogSize | 'cat';

export interface SizeTerms {
  size: Tariff;
  priceCents: number;
  durationMinutes: number;
}

export interface Service {
  id: string;
  name: string;
  description: string;
  durationMinutes: number;
  /** Con precios por tamaño, son los valores mínimos. */
  priceCents: number;
  isActive: boolean;
  /** Animales que admite. Lo decide el negocio. */
  species: PetSpecies[];
  /** Vacío: mismo precio y duración para todos los que admite. */
  sizes: SizeTerms[];
}

/** Varias filas en el mismo día permiten representar la pausa del mediodía. */
export interface OpeningInterval {
  /** 1 = lunes, 7 = domingo. */
  weekday: number;
  opensAt: string;
  closesAt: string;
}

export interface Review {
  id: string;
  author: string;
  rating: number;
  comment: string;
  createdAt: string;
}

/** Fecha local del negocio (`yyyy-MM-dd`) y hora (`HH:mm`). */
export interface SlotRef {
  date: string;
  time: string;
}

export interface Slot {
  time: string;
  /** Instante exacto que se envía al reservar. */
  startsAt: string;
  status: 'free' | 'busy';
}

export type BusinessStatus = 'draft' | 'published';

export interface BusinessSummary {
  id: string;
  slug: string;
  categorySlug: CategorySlug;
  name: string;
  tagline: string;
  description: string;
  address: string;
  neighborhood: string;
  city: string;
  province: string;
  timeZone: TimeZone;
  /** Solo si el negocio ha marcado su punto exacto. */
  latitude: number | null;
  longitude: number | null;
  exactLocation: boolean;
  /** Distancia al punto buscado. */
  distanceKm?: number | null;
  postalCode: string | null;
  phone: string | null;
  email: string | null;
  logoUrl: string | null;
  coverUrl: string | null;
  cancellationHours: number;
  status: BusinessStatus;
  priceFromCents: number | null;
  rating: number | null;
  reviewCount: number;
  website: string | null;
  source: BusinessSource;
  sourceUrl: string | null;
  lastCheckedAt: string | null;
  claimStatus: ClaimStatus;
  verified: boolean;
  /** Animales que admite alguno de sus servicios. */
  species: PetSpecies[];
  nextSlot: SlotRef | null;
}

export interface Business extends BusinessSummary {
  /** `closesAt` solo si está abierto ahora. Es informativo: no afecta a las reservas. */
  opening: { closesAt: string | null; opensAt: string | null };
  /** Portada y galería, en orden. */
  gallery: string[];
  services: Service[];
  hours: OpeningInterval[];
  reviews: Review[];
}

export type SortKey = 'cercania' | 'recomendados' | 'valoracion' | 'precio-asc' | 'precio-desc';

export interface SearchParams {
  species?: PetSpecies;
  category?: CategorySlug;
  city?: string;
  province?: string;
  /** Centro de la búsqueda por cercanía. */
  near?: { lat: number; lng: number };
  radiusKm?: number;
  neighborhood?: string;
  minPriceCents?: number;
  maxPriceCents?: number;
  minRating?: number;
  /** Primer y último día con hueco, ambos incluidos. */
  from?: string;
  to?: string;
  sort: SortKey;
}

export type BookingStatus = 'pending' | 'confirmed' | 'cancelled' | 'completed';

interface BookingBase {
  id: string;
  dogSpecies: PetSpecies;
  serviceName: string;
  priceCents: number;
  status: BookingStatus;
  notes: string | null;
  cancelUntil: string;
  cancelledBy: 'customer' | 'business' | null;
  timeZone: TimeZone;
  startsAtIso: string;
  endsAtIso: string;
  date: string;
  startsAt: string;
  endsAt: string;
}

export interface CustomerBooking extends BookingBase {
  dogName: string;
  businessName: string;
  businessSlug: string;
  businessPublished: boolean;
  businessAddress: string;
  businessPhone: string | null;
  reviewed: boolean;
}

export interface BusinessBooking extends BookingBase {
  /** `manual`: la apuntó el propio negocio. */
  source: 'online' | 'manual';
  dogName: string | null;
  customerId: string | null;
  customerName: string | null;
  customerPhone: string | null;
  customerEmail: string | null;
  dogSize: DogSize | null;
  /** Vacía en citas canceladas o apuntadas a mano. */
  dog: DogFile | null;
}

export type DogSize = 'small' | 'medium' | 'large';
export type DogSex = 'male' | 'female';
export type DogCoat = 'short' | 'medium' | 'long' | 'curly' | 'wire';
export type DogSocial = 'yes' | 'sometimes' | 'no';

/**
 * Ficha de la mascota, sea perro o gato. La ven los negocios donde tiene cita.
 * Los tipos y la tabla conservan el nombre `Dog` para no tocar lo que ya funcionaba.
 */
export interface DogFile {
  species: PetSpecies;
  breed: string | null;
  /** Solo en perros. */
  size: DogSize | null;
  birthDate: string | null;
  weightKg: number | null;
  sex: DogSex | null;
  neutered: boolean | null;
  coat: DogCoat | null;
  withDogs: DogSocial | null;
  withPeople: DogSocial | null;
  notes: string | null;
  photoPath: string | null;
}

export interface Dog extends DogFile {
  id: string;
  name: string;
  photoUrl: string | null;
}

export interface AvailabilityException {
  id: string;
  startsAt: string;
  endsAt: string;
  isAvailable: boolean;
  reason: string | null;
}

export interface MyBusiness {
  id: string;
  slug: string;
  categoryId: string;
  name: string;
  tagline: string;
  description: string;
  address: string;
  neighborhood: string;
  city: string;
  province: string;
  latitude: number | null;
  longitude: number | null;
  exactLocation: boolean;
  timeZone: TimeZone;
  postalCode: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  logoPath: string | null;
  coverPath: string | null;
  logoUrl: string | null;
  coverUrl: string | null;
  cancellationHours: number;
  status: BusinessStatus;
  photos: { id: string; path: string; url: string }[];
  services: Service[];
  hours: OpeningInterval[];
  exceptions: AvailabilityException[];
}
