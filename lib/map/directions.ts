import { isDemo } from '@/lib/supabase/client';

interface Target {
  address: string;
  city: string;
  postalCode: string | null;
  lat: number;
  lng: number;
  exact: boolean;
}

/**
 * Abre la ruta en Google Maps, sin clave ni coste: es un enlace normal.
 * Con ubicación aproximada se usa la dirección escrita, que lleva más cerca que el punto.
 */
export function directionsUrl({ address, city, postalCode, lat, lng, exact }: Target): string {
  // Las direcciones de la demostración no existen.
  const target = exact || isDemo || !address ? `${lat},${lng}` : `${address}, ${[postalCode, city].filter(Boolean).join(' ')}`;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(target)}`;
}
