/**
 * Geocodificación con datos abiertos incluidos en WOFFY: municipios, barrios y códigos postales.
 * No llama a ningún servicio externo, no tiene coste y no envía a nadie lo que se busca.
 */
import { loadPlaces, plain, searchPlaces, type IndexedPlace } from '@/lib/places';
import type { Point } from '@/types/domain';
import { distanceKm } from './geo';

export interface PlaceResult extends Point {
  kind: 'place' | 'area' | 'postal';
  id: string;
  name: string;
  detail: string;
  zoom: number;
}

type Area = [name: string, city: string, province: string, lat: number, lng: number];

/** Si una descarga falla, el siguiente intento vuelve a probar. */
function once<T>(load: () => Promise<T>) {
  let pending: Promise<T> | null = null;
  return () =>
    (pending ??= load().catch((e: unknown) => {
      pending = null;
      throw e;
    }));
}
const loadPostal = once(async () => (await import('@/assets/postal.json')).default as unknown as Record<string, [number, number] | undefined>);
export const loadAreas = once(async () =>
  ((await import('@/assets/areas.json')).default as unknown as Area[]).map(([name, city, province, lat, lng]) => ({ name, city, province, lat, lng, key: plain(name) })),
);

/** Punto aproximado de un código postal, o null si no existe. */
export async function postalPoint(code: string): Promise<Point | null> {
  const found = (await loadPostal())[code];
  return found ? { lat: found[0], lng: found[1] } : null;
}

/** Municipio más cercano a un punto, entre los de una provincia (dos primeras cifras del código postal). */
const nearestPlace = async (point: Point, code: string) =>
  (await loadPlaces()).filter((p) => p.code === code).reduce<IndexedPlace | null>((best, p) => (!best || distanceKm(p, point) < distanceKm(best, point) ? p : best), null);

/**
 * Sin punto exacto, el código postal sitúa mejor que el centro del municipio.
 * Si parece de otro municipio, se ignora: puede ser una errata.
 */
export async function approximatePoint(place: Point & { name: string }, postalCode: string): Promise<Point> {
  const center = { lat: place.lat, lng: place.lng };
  try {
    const point = postalCode ? await postalPoint(postalCode) : null;
    if (!point) return center;
    return distanceKm(point, place) < 6 || (await nearestPlace(point, postalCode.slice(0, 2)))?.name === place.name ? point : center;
  } catch {
    return center;
  }
}

const placeZoom = (index: number) => (index < 12 ? 11.5 : 12.5);

export async function searchMapPlaces(query: string): Promise<PlaceResult[]> {
  const text = query.trim();
  if (/^\d{5}$/.test(text)) {
    const point = await postalPoint(text);
    if (!point) return [];
    const near = await nearestPlace(point, text.slice(0, 2));
    return [{ kind: 'postal', id: text, name: text, detail: near ? (near.name === near.province ? near.name : `${near.name}, ${near.province}`) : '', zoom: 14, ...point }];
  }
  const q = plain(text);
  if (q.length < 2 || /^\d/.test(q)) return [];
  const [places, areas, all] = await Promise.all([searchPlaces(text, 5), loadAreas(), loadPlaces()]);
  const results: (PlaceResult & { exact: boolean })[] = places.map((p) => ({
    kind: 'place',
    id: `${p.name}|${p.province}`,
    name: p.name,
    detail: p.province,
    zoom: placeZoom(all.indexOf(p)),
    lat: p.lat,
    lng: p.lng,
    exact: p.keys.includes(q),
  }));
  const areaResults = areas
    // "Gràcia Barcelona" también encuentra el barrio.
    .map((a) => ({ a, full: `${a.key} ${plain(a.city)}` }))
    .filter(({ a, full }) => a.key.startsWith(q) || a.key.includes(` ${q}`) || (q.includes(' ') && full.startsWith(q)))
    .sort((x, y) => Number(y.a.key === q) - Number(x.a.key === q) || Number(y.a.key.startsWith(q)) - Number(x.a.key.startsWith(q)) || x.a.key.length - y.a.key.length)
    .slice(0, 4)
    .map(({ a }) => ({ kind: 'area' as const, id: `${a.name}|${a.city}`, name: a.name, detail: a.city, zoom: 14, lat: a.lat, lng: a.lng, exact: a.key === q }));
  // Primero las coincidencias exactas; a igualdad, municipios antes que barrios.
  return [...results, ...areaResults].sort((x, y) => Number(y.exact) - Number(x.exact)).map(({ exact: _exact, ...r }) => r);
}
