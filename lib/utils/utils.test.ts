import { expect, it } from 'vitest';
import { internalPath } from './navigation';
import { findPlace, searchPlaces } from '../places';
import { zonedToIso, zonedNow } from './time';

it('zonedNow usa la hora local del negocio', () => {
  expect(zonedNow(new Date('2026-12-31T23:30:00Z'))).toEqual({ date: '2027-01-01', time: '00:30' });
  expect(zonedNow(new Date('2026-07-01T10:00:00Z')).time).toBe('12:00');
  expect(zonedNow(new Date('2026-07-01T10:00:00Z'), 'Atlantic/Canary').time).toBe('11:00');
});

it('zonedToIso respeta el cambio de hora', () => {
  expect(zonedToIso('2027-01-15', '10:00')).toBe('2027-01-15T09:00:00.000Z');
  expect(zonedToIso('2027-07-15', '10:00')).toBe('2027-07-15T08:00:00.000Z');
  expect(zonedToIso('2027-03-28', '12:00')).toBe('2027-03-28T10:00:00.000Z');
  expect(zonedToIso('2027-01-15', '10:00', 'Atlantic/Canary')).toBe('2027-01-15T10:00:00.000Z');
});

it('internalPath solo acepta rutas propias', () => {
  expect(internalPath('/negocio/x?hora=10:00')).toBe('/negocio/x?hora=10:00');
  for (const bad of ['https://malo.com', '//malo.com', '/\\malo.com', 'javascript:alert(1)', null]) expect(internalPath(bad)).toBeNull();
});

it('searchPlaces encuentra municipios sin acentos, por provincia y por su otro nombre', async () => {
  const names = async (q: string) => (await searchPlaces(q)).map((p) => p.name);
  expect((await names('malaga'))[0]).toBe('Málaga');
  expect((await names('san sebastian'))[0]).toBe('Donostia/San Sebastián');
  expect((await names('ibiza'))[0]).toBe('Eivissa');
  expect((await names('la coruña'))[0]).toBe('A Coruña');
  expect((await names('alicante'))[0]).toBe('Alicante/Alacant');
  expect(await names('zzz')).toEqual([]);
  // Nombres repetidos: la provincia los distingue.
  expect((await findPlace('Sada', 'Navarra'))?.lat).toBeCloseTo(42.6, 0);
  expect(await findPlace('Madrid', 'Barcelona')).toBeNull();
});
