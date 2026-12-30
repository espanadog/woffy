import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { isConfigured, isDemo, supabase } from '@/lib/supabase/client';
import { fetchProfile, signOut as endSession, updateProfile } from '@/services/auth';
import type { Lang, Profile } from '@/types/domain';
import { useI18n } from './I18nContext';
import { useToast } from './ToastContext';

interface AuthValue {
  /** `loading` mientras se recupera la sesión; `error` si no se pudo leer el perfil. */
  status: 'loading' | 'guest' | 'user' | 'error';
  profile: Profile | null;
  reloadProfile: () => Promise<void>;
  signOut: () => Promise<void>;
  /** Verdadero justo después de cerrar sesión a propósito: entonces se va al inicio, no a "Acceder". */
  justSignedOut: () => boolean;
  /** Cambia el idioma y, con sesión iniciada, lo guarda en el perfil. */
  changeLanguage: (lang: Lang) => void;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const toast = useToast();
  const { t, lang, setLang } = useI18n();
  // Idioma elegido a mano antes de acceder: tiene prioridad sobre el guardado en el perfil.
  const picked = useRef<Lang | null>(null);
  if (isDemo) picked.current = lang;
  // undefined: aún no se sabe si hay sesión.
  const [userId, setUserId] = useState<string | null | undefined>(isConfigured ? undefined : null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [failed, setFailed] = useState(false);
  const leaving = useRef(false);
  const leftAt = useRef(0);
  const previous = useRef<string | null>(null);
  const expiredText = useRef('');
  expiredText.current = t.app.errors.session;

  useEffect(() => {
    if (!isConfigured) return;
    // La primera notificación trae la sesión guardada, si la hay.
    const { data } = supabase.auth.onAuthStateChange((_event, session) => setUserId(session?.user.id ?? null));
    return () => data.subscription.unsubscribe();
  }, []);

  const load = useCallback(
    async (id: string) => {
      setFailed(false);
      try {
        const next = await fetchProfile(id);
        if (picked.current && picked.current !== next.lang) {
          next.lang = picked.current;
          updateProfile(id, { lang: next.lang }).catch(() => undefined);
        }
        picked.current = null;
        setProfile(next);
        setLang(next.lang);
      } catch {
        setFailed(true);
      }
    },
    [setLang],
  );

  useEffect(() => {
    if (userId === undefined) return;
    if (previous.current && previous.current !== userId) {
      // Los datos de una cuenta nunca pasan a la siguiente.
      client.clear();
      if (!userId && !leaving.current) toast(expiredText.current, 'error');
    }
    previous.current = userId;
    leaving.current = false;
    setProfile(null);
    if (userId) void load(userId);
  }, [userId, client, load, toast]);

  const value = useMemo<AuthValue>(
    () => ({
      status: userId === undefined ? 'loading' : userId === null ? 'guest' : profile ? 'user' : failed ? 'error' : 'loading',
      profile,
      reloadProfile: async () => {
        if (userId) await load(userId);
      },
      signOut: async () => {
        leaving.current = true;
        leftAt.current = Date.now();
        await endSession();
      },
      justSignedOut: () => Date.now() - leftAt.current < 5000,
      changeLanguage: (lang) => {
        setLang(lang);
        if (!profile) {
          picked.current = lang;
          return;
        }
        setProfile({ ...profile, lang });
        updateProfile(profile.id, { lang }).catch(() => undefined);
      },
    }),
    [userId, profile, failed, load, setLang],
  );

  return <AuthContext value={value}>{children}</AuthContext>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return value;
}

/** Inicio del área privada según el rol. */
export const homeFor = (profile: Profile) => (profile.role === 'admin' ? '/admin' : profile.role === 'professional' ? '/pro' : '/cuenta');
