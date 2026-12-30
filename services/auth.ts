import { supabase } from '@/lib/supabase/client';
import type { Lang, Profile, Role } from '@/types/domain';
import { AppError, toAppError, unwrap } from './errors';

const pageUrl = (path: string) => `${window.location.origin}${path}`;

export async function signIn(email: string, password: string) {
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw toAppError(error);
}

export interface SignUpInput {
  email: string;
  password: string;
  fullName: string;
  role: Exclude<Role, 'admin'>;
  lang: Lang;
  /** Ruta a la que volver después de confirmar el correo. */
  returnTo: string | null;
}

/** Devuelve `confirm` si Supabase pide confirmar el correo antes de entrar. */
export async function signUp({ email, password, fullName, role, lang, returnTo }: SignUpInput): Promise<'session' | 'confirm'> {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { full_name: fullName, role, preferred_language: lang },
      emailRedirectTo: pageUrl(`/acceder${returnTo ? `?volver=${encodeURIComponent(returnTo)}` : ''}`),
    },
  });
  if (error) throw toAppError(error);
  return data.session ? 'session' : 'confirm';
}

export async function signOut() {
  await supabase.auth.signOut({ scope: 'local' });
}

export async function requestPasswordReset(email: string) {
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: pageUrl('/nueva-contrasena') });
  if (error) throw toAppError(error);
}

export async function updatePassword(password: string) {
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw toAppError(error);
}

export async function fetchProfile(userId: string): Promise<Profile> {
  const row = unwrap(await supabase.from('profiles').select('*').eq('id', userId).single());
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email ?? '',
    phone: row.phone,
    role: row.role,
    lang: row.preferred_language,
  };
}

export async function updateProfile(userId: string, changes: { fullName?: string; phone?: string | null; lang?: Lang }) {
  const row: Record<string, unknown> = {};
  if (changes.fullName !== undefined) row.full_name = changes.fullName;
  if (changes.phone !== undefined) row.phone = changes.phone;
  if (changes.lang !== undefined) row.preferred_language = changes.lang;
  const rows = unwrap(await supabase.from('profiles').update(row).eq('id', userId).select('id'));
  if (rows.length === 0) throw new AppError('permission');
}
