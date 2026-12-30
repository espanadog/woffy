import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { findPlace } from '@/lib/places';
import { shiftDay, zonedNow } from '@/lib/utils/time';
import { currentPosition } from '@/services/location';
import type { CategorySlug, Place, SearchParams, SortKey } from '@/types/domain';

const CATEGORIES: readonly string[] = ['peluqueria', 'veterinario', 'adiestramiento'];
const SORTS: readonly string[] = ['cercania', 'recomendados', 'valoracion', 'precio-asc', 'precio-desc'];
export const RADII = [5, 10, 25, 50, 100];
const DEFAULT_NEAR_ME_RADIUS = 25;

/** `cuando` admite hoy, manana, semana o una fecha concreta (yyyy-MM-dd). */
function dateRange(value: string | null): Pick<SearchParams, 'from' | 'to'> {
  const today = zonedNow().date;
  if (value === 'hoy') return { from: today, to: today };
  if (value === 'manana') return { from: today, to: shiftDay(today, 1) };
  if (value === 'semana') return { from: today, to: shiftDay(today, 6) };
  if (value && /^\d{4}-\d{2}-\d{2}$/.test(value) && value >= today) return { from: value, to: value };
  return {};
}

export type FilterKey = 'mascota' | 'categoria' | 'barrio' | 'radio' | 'min' | 'max' | 'valoracion' | 'cuando' | 'orden';
const PLACE_KEYS = ['ciudad', 'provincia', 'cerca', 'radio', 'barrio'];
const FILTER_KEYS = ['mascota', 'categoria', 'barrio', 'min', 'max', 'valoracion', 'cuando'];

const pick = <T extends string>(value: string | null, allowed: readonly string[]) =>
  value && allowed.includes(value) ? (value as T) : undefined;

const positive = (value: string | null) => {
  const n = value ? Number(value) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : undefined;
};

/** Los filtros viven en la URL: se pueden compartir y el botón Atrás funciona. */
export function useSearchFilters() {
  const [raw, setRaw] = useSearchParams();
  const city = raw.get('ciudad') ?? '';
  const province = raw.get('provincia') ?? '';
  // La URL solo dice "cerca de mí". Las coordenadas nunca se escriben en ella.
  const nearMe = raw.get('cerca') === '1' && !city;
  const position = nearMe ? currentPosition() : null;

  const [resolved, setResolved] = useState<{ key: string; place: Place | null } | null>(null);
  const key = `${city}|${province}`;
  useEffect(() => {
    if (!city) return;
    let current = true;
    findPlace(city, province).then(
      (place) => current && setResolved({ key: `${city}|${province}`, place }),
      () => current && setResolved({ key: `${city}|${province}`, place: null }),
    );
    return () => {
      current = false;
    };
  }, [city, province]);
  const place = city && resolved?.key === key ? resolved.place : null;

  const radio = raw.get('radio');
  const radius = nearMe ? (positive(radio) ?? DEFAULT_NEAR_ME_RADIUS) : place ? positive(radio) : undefined;

  const params = useMemo<SearchParams>(() => {
    const min = positive(raw.get('min'));
    const max = positive(raw.get('max'));
    const near = position ?? (place && radius !== undefined ? { lat: place.lat, lng: place.lng } : undefined);
    return {
      species: raw.get('mascota') === 'gato' ? 'cat' : raw.get('mascota') === 'perro' ? 'dog' : undefined,
      category: pick<CategorySlug>(raw.get('categoria'), CATEGORIES),
      city: city && radius === undefined ? city : undefined,
      province: city && radius === undefined ? province : undefined,
      near,
      radiusKm: near ? radius : undefined,
      neighborhood: (city && radius === undefined && raw.get('barrio')) || undefined,
      minPriceCents: min === undefined ? undefined : min * 100,
      maxPriceCents: max === undefined ? undefined : max * 100,
      minRating: positive(raw.get('valoracion')),
      ...dateRange(raw.get('cuando')),
      sort: pick<SortKey>(raw.get('orden'), SORTS) ?? (near ? 'cercania' : 'recomendados'),
    };
  }, [raw, city, province, place, position, radius]);

  const update = (change: (next: URLSearchParams) => void) =>
    setRaw(
      (prev) => {
        const next = new URLSearchParams(prev);
        change(next);
        return next;
      },
      { replace: true, preventScrollReset: true },
    );

  return {
    params,
    city,
    province,
    nearMe,
    /** "Cerca de mí" sin ubicación todavía, por ejemplo al recargar la página. */
    needsLocation: nearMe && !position,
    /** Con distancia a una ciudad hay que esperar a sus coordenadas. */
    ready: !(nearMe && !position) && !(city && radio && resolved?.key !== key),
    radius,
    get: (k: FilterKey) => raw.get(k) ?? '',
    set: (k: FilterKey, value: string) => update((n) => (value ? n.set(k, value) : n.delete(k))),
    setPet: (value: string, clearCategory: boolean) =>
      update((n) => {
        if (value) n.set('mascota', value);
        else n.delete('mascota');
        if (clearCategory) n.delete('categoria');
      }),
    setPlace: (p: Place) =>
      update((n) => {
        PLACE_KEYS.forEach((k) => k !== 'radio' && n.delete(k));
        n.set('ciudad', p.name);
        n.set('provincia', p.province);
      }),
    setNearMe: () =>
      update((n) => {
        PLACE_KEYS.forEach((k) => n.delete(k));
        n.set('cerca', '1');
      }),
    clearPlace: () =>
      update((n) => {
        PLACE_KEYS.forEach((k) => n.delete(k));
        if (n.get('orden') === 'cercania') n.delete('orden');
      }),
    clear: () => update((n) => [...FILTER_KEYS, ...PLACE_KEYS].forEach((k) => n.delete(k))),
    activeCount: FILTER_KEYS.filter((k) => raw.get(k)).length + (city || nearMe ? 1 : 0),
  };
}
