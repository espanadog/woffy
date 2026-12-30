import type { Lang } from '@/types/domain';
import { ca } from './ca';
import { es } from './es';

export type Dictionary = typeof es;

export const dictionaries: Record<Lang, Dictionary> = { es, ca };

const STORAGE_KEY = 'woffy.lang';

export function readStoredLang(): Lang {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === 'es' || stored === 'ca') return stored;
  } catch {
    // Almacenamiento bloqueado: se usa el idioma del navegador.
  }
  return navigator.language.toLowerCase().startsWith('ca') ? 'ca' : 'es';
}

export function storeLang(lang: Lang) {
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    // Sin almacenamiento, la preferencia dura hasta cerrar la página.
  }
}
