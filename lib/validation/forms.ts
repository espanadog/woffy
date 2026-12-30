import { z } from 'zod';
import type { Dictionary } from '@/lib/i18n';

/** Los mensajes son claves de `t.app.form`, para poder traducirlos. */
type Message = keyof Dictionary['app']['form'];
const m = (key: Message) => key;

const text = (max: number) => z.string().trim().max(max, m('tooLong'));
const required = (max: number) => text(max).min(1, m('required'));
const phone = z.string().trim().refine((v) => v === '' || /^\+?[0-9 ]{9,20}$/.test(v), m('phone'));
const optionalEmail = z.string().trim().refine((v) => v === '' || z.email().safeParse(v).success, m('email'));

/** Admite "www.ejemplo.es" y devuelve la dirección completa. Vacío si no es una web válida. */
export function parseWebsite(value: string): string {
  const text = value.trim();
  if (!text || text.length > 280 || /\s/.test(text)) return '';
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
    return /^https?:$/.test(url.protocol) && /^[^.]+(\.[^.]+)+$/.test(url.hostname) && !url.username ? url.href.replace(/\/$/, '') : '';
  } catch {
    return '';
  }
}
const website = z.string().trim().refine((v) => v === '' || parseWebsite(v) !== '', m('website'));
const postalCode = z.string().trim().refine((v) => v === '' || /^\d{5}$/.test(v), m('postalCode'));

/** Admite coma o punto. Devuelve kilos o null. */
export function parseWeight(value: string): number | null {
  if (!/^\d{1,3}([.,]\d)?$/.test(value.trim())) return null;
  const kg = Number(value.trim().replace(',', '.'));
  return kg >= 0.3 && kg <= 120 ? kg : null;
}

export const dogSchema = z.object({
  name: required(60),
  breed: text(80),
  species: z.enum(['dog', 'cat']),
  size: z.enum(['', 'small', 'medium', 'large']),
  birthDate: z.string().refine((v) => v === '' || (v > '1990-01-01' && Date.parse(v) <= Date.now()), m('date')),
  weight: z.string().refine((v) => v.trim() === '' || parseWeight(v) !== null, m('weight')),
  sex: z.enum(['', 'male', 'female']),
  neutered: z.enum(['', 'yes', 'no']),
  coat: z.enum(['', 'short', 'medium', 'long', 'curly', 'wire']),
  withDogs: z.enum(['', 'yes', 'sometimes', 'no']),
  withPeople: z.enum(['', 'yes', 'sometimes', 'no']),
  notes: text(500),
}).refine((v) => v.species === 'cat' || v.size !== '', { path: ['size'], message: m('required') });
export type DogValues = z.infer<typeof dogSchema>;

export const profileSchema = z.object({ fullName: required(120).min(2, m('required')), phone });
export type ProfileValues = z.infer<typeof profileSchema>;

export const businessSchema = z.object({
  name: required(80).min(2, m('required')),
  categoryId: z.string().min(1, m('required')),
  tagline: text(140),
  description: text(1500),
  address: text(160),
  neighborhood: text(80),
  city: z.string().min(1, m('required')),
  postalCode,
  phone,
  email: optionalEmail,
  website,
  cancellationHours: z.string(),
});
export type BusinessValues = z.infer<typeof businessSchema>;

/** Ficha del directorio: la usan la propuesta pública y la administración. */
export const directorySchema = z.object({
  name: required(80).min(2, m('required')),
  categoryId: z.string().min(1, m('required')),
  address: required(160).min(3, m('required')),
  city: z.string().min(1, m('required')),
  postalCode,
  neighborhood: text(80),
  phone,
  website,
  description: text(1500),
  sourceUrl: website,
  info: text(500),
});
export type DirectoryValues = z.infer<typeof directorySchema>;

export const claimSchema = z.object({
  position: required(80).min(2, m('required')),
  phone: z.string().trim().min(1, m('required')).refine((v) => /^\+?[0-9 ]{9,20}$/.test(v), m('phone')),
  evidence: text(800).min(10, m('evidence')),
});
export type ClaimValues = z.infer<typeof claimSchema>;

/** Admite "25", "25,50" y "25.50". Devuelve céntimos o null. */
export function parsePrice(value: string): number | null {
  if (!/^\d{1,5}([.,]\d{1,2})?$/.test(value.trim())) return null;
  const cents = Math.round(Number(value.trim().replace(',', '.')) * 100);
  return cents <= 1_000_000 ? cents : null;
}

export const manualBookingSchema = z.object({
  customerName: required(120),
  customerPhone: phone,
  serviceId: z.string().min(1, m('required')),
  dogName: text(60),
  species: z.enum(['dog', 'cat']),
  dogSize: z.string(),
  date: z.string().min(1, m('required')),
  time: z.string().min(1, m('required')),
  price: z.string().refine((v) => parsePrice(v) !== null, m('price')),
  duration: z.string(),
  notes: text(500),
});
export type ManualBookingValues = z.infer<typeof manualBookingSchema>;

export const serviceSchema = z.object({
  name: required(80).min(2, m('required')),
  description: text(500),
  price: z.string().refine((v) => parsePrice(v) !== null, m('price')),
  duration: z.string(),
});
export type ServiceValues = z.infer<typeof serviceSchema>;
