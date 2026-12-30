import type { Place } from '@/types/domain';

interface Dataset {
  provinces: [name: string, code: string][];
  places: [name: string, province: number, lat: number, lng: number, alias?: string][];
}

export interface IndexedPlace extends Place {
  /** Dos primeras cifras de sus códigos postales. */
  code: string;
  keys: string[];
}

export const plain = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

let loading: Promise<IndexedPlace[]> | null = null;

/** Los 8.132 municipios de España. Se descargan solo cuando hacen falta. */
export function loadPlaces(): Promise<IndexedPlace[]> {
  loading ??= import('@/assets/places.json')
    .then((module) => {
      const { provinces, places } = module.default as unknown as Dataset;
      return places.map(([name, p, lat, lng, alias]) => {
        const [province = '', code = ''] = provinces[p] ?? [];
        const names = [...name.split('/'), ...(alias?.split('|') ?? [])].map(plain);
        return { name, province, code, lat, lng, alias: alias?.replaceAll('|', ', '), keys: names };
      });
    })
    .catch((e: unknown) => {
      // Si falla la descarga, el próximo intento vuelve a probar.
      loading = null;
      throw e;
    });
  return loading;
}

/** Los que empiezan por el texto van antes. A igualdad, primero los más poblados. */
export async function searchPlaces(query: string, limit = 7): Promise<IndexedPlace[]> {
  const q = plain(query);
  const all = await loadPlaces();
  if (!q) return all.slice(0, limit);
  const rank = (p: IndexedPlace) =>
    p.keys.some((k) => k === q) ? 0 : p.keys.some((k) => k.startsWith(q)) ? 1 : p.keys.some((k) => k.includes(` ${q}`)) ? 2 : 3;
  return all
    .map((p) => ({ p, r: rank(p) }))
    .filter((x) => x.r < 3)
    .sort((a, b) => a.r - b.r)
    .slice(0, limit)
    .map((x) => x.p);
}

export async function findPlace(name: string, province: string): Promise<IndexedPlace | null> {
  return (await loadPlaces()).find((p) => p.name === name && p.province === province) ?? null;
}
