import { describe, expect, it } from 'vitest';
import { clusterItems } from './cluster';
import { boundsAround, contains, snapBounds, SPAIN } from './geo';
import { approximatePoint, searchMapPlaces } from './search';
import { parseWebsite } from '@/lib/validation/forms';

const top = async (q: string) => (await searchMapPlaces(q))[0];

describe('buscador del mapa', () => {
  it('encuentra ciudades, barrios y códigos postales con su punto', async () => {
    expect(await top('malaga')).toMatchObject({ kind: 'place', name: 'Málaga' });
    expect(await top('San Sebastián')).toMatchObject({ kind: 'place', detail: 'Gipuzkoa' });
    expect(await top('lavapies')).toMatchObject({ kind: 'area', name: 'Lavapiés', detail: 'Madrid' });
    const gracia = await searchMapPlaces('Gràcia');
    expect(gracia.some((r) => r.kind === 'area' && r.detail === 'Barcelona')).toBe(true);
    const postal = await top('08012');
    expect(postal).toMatchObject({ kind: 'postal', detail: 'Barcelona' });
    expect(postal!.lat).toBeCloseTo(41.4, 1);
    expect(postal!.lng).toBeCloseTo(2.16, 1);
  });

  it('no inventa resultados: código inexistente, texto sin sentido y Canarias', async () => {
    for (const q of ['99999', '35001', '38001', 'zzzzqq', '1', '280', '']) expect(await searchMapPlaces(q)).toEqual([]);
  });

  it('sitúa por código postal, salvo que contradiga a la ciudad', async () => {
    const center = { lat: 40.416, lng: -3.703 };
    const madrid = { name: 'Madrid', ...center };
    expect((await approximatePoint(madrid, '28025')).lat).toBeLessThan(40.4);
    expect(await approximatePoint(madrid, '08012')).toEqual(center);
    expect(await approximatePoint(madrid, '')).toEqual(center);
  });
});

describe('mapa', () => {
  const at = (id: string, lat: number, lng: number) => ({ id, lat, lng });
  it('agrupa lo que se taparía, lo separa al acercar y nunca esconde el seleccionado', () => {
    const items = [at('a', 40.4168, -3.7038), at('b', 40.4178, -3.7028), at('c', 41.38, 2.17)];
    expect(clusterItems(items, 6).map((c) => c.items.length).sort()).toEqual([1, 2]);
    expect(clusterItems(items, 17)).toHaveLength(3);
    expect(clusterItems(items, 6, 'b').map((c) => c.items.length)).toEqual([1, 1, 1]);
    expect(clusterItems([at('a', 40, 0), at('b', 40, 0)], 18)).toHaveLength(1);
  });

  it('la zona pedida incluye la visible y no cambia con un desplazamiento corto', () => {
    const view = boundsAround({ lat: 40.41, lng: -3.7 }, 13);
    const area = snapBounds(view);
    expect(contains(area, { lat: view.south, lng: view.west }) && contains(area, { lat: view.north, lng: view.east })).toBe(true);
    const moved = { ...view, west: view.west + 0.0004, east: view.east + 0.0004 };
    expect(snapBounds(moved)).toEqual(area);
    expect(contains(snapBounds(SPAIN), { lat: 36, lng: -5.3 })).toBe(true);
  });

  it('acepta webs normales y rechaza el resto', () => {
    expect(parseWebsite('www.ejemplo.es')).toBe('https://www.ejemplo.es');
    expect(parseWebsite('http://ejemplo.es/tienda/')).toBe('http://ejemplo.es/tienda');
    for (const bad of ['javascript:alert(1)', 'hola', 'ftp://x.es', 'a b.es', 'https://user:pw@x.es']) expect(parseWebsite(bad)).toBe('');
  });
});
