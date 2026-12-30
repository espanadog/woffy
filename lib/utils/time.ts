import { addDays, format } from 'date-fns';
import type { Lang } from '@/types/domain';

/** Zona de la península. Los negocios de Canarias usan 'Atlantic/Canary', que llega con cada negocio. */
export const TIME_ZONE = 'Europe/Madrid';
/** Debe coincidir con el límite de private.slots en la base de datos. */
export const BOOKING_HORIZON_DAYS = 60;

/** Fecha y hora de un instante en una zona, aunque el dispositivo esté en otra. */
export function zonedNow(now = new Date(), timeZone = TIME_ZONE): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    time: `${get('hour')}:${get('minute')}`,
  };
}

/** Convierte una fecha y hora locales en un instante exacto. */
export function zonedToIso(date: string, time: string, timeZone = TIME_ZONE): string {
  const guess = Date.parse(`${date}T${time}:00Z`);
  const shown = zonedNow(new Date(guess), timeZone);
  const offset = Date.parse(`${shown.date}T${shown.time}:00Z`) - guess;
  // Segunda pasada: la diferencia puede cambiar justo en el cambio de hora.
  const second = zonedNow(new Date(guess - offset), timeZone);
  const drift = Date.parse(`${second.date}T${second.time}:00Z`) - guess;
  return new Date(guess - offset - drift).toISOString();
}

/** Fecha de calendario sin hora. Se fija a mediodía para evitar saltos por cambio de hora. */
export function parseDay(date: string): Date {
  const [y = 1970, m = 1, d = 1] = date.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}

export const toDay = (date: Date) => format(date, 'yyyy-MM-dd');
export const shiftDay = (date: string, days: number) => toDay(addDays(parseDay(date), days));
export const weekdayOf = (date: string) => parseDay(date).getDay() || 7;

export function toMinutes(time: string): number {
  const [h = 0, m = 0] = time.split(':').map(Number);
  return h * 60 + m;
}

export function toTime(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

const locale = (lang: Lang) => (lang === 'ca' ? 'ca-ES' : 'es-ES');

export function formatDay(date: string, lang: Lang, options?: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(
    locale(lang),
    options ?? { weekday: 'long', day: 'numeric', month: 'long' },
  ).format(parseDay(date));
}

export function formatPrice(cents: number, lang: Lang): string {
  return new Intl.NumberFormat(locale(lang), {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100);
}

export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}
