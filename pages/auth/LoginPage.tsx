import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useSearchParams } from 'react-router';
import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Feedback';
import { TextField } from '@/components/ui/Field';
import { Seo } from '@/components/ui/Seo';
import { homeFor, useAuth } from '@/contexts/AuthContext';
import { useI18n } from '@/contexts/I18nContext';
import { isDemo } from '@/lib/supabase/client';
import { internalPath } from '@/lib/utils/navigation';
import { loginSchema, type LoginValues } from '@/lib/validation/auth';
import { signIn } from '@/services/auth';
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from '@/services/demo/accounts';
import { toAppError } from '@/services/errors';
import { AuthShell, authLink, PasswordField, useAuthError } from './AuthShell';

export default function LoginPage() {
  const { t } = useI18n();
  const { profile, status } = useAuth();
  const errorText = useAuthError();
  const [query] = useSearchParams();
  const returnTo = internalPath(query.get('volver'));
  const login = useMutation({ mutationFn: (v: LoginValues) => signIn(v.email, v.password) });
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginValues>({ resolver: zodResolver(loginSchema), defaultValues: { email: '', password: '' } });

  // Al iniciar sesión, el perfil aparece y se continúa donde estaba.
  if (profile) return <Navigate to={returnTo ?? homeFor(profile)} replace />;
  const busy = login.isPending || status === 'loading';

  return (
    <AuthShell title={t.auth.loginTitle} text={returnTo?.startsWith('/negocio/') && !returnTo.includes('reclamar=') ? t.app.auth.toBook : t.auth.loginText}>
      <Seo title={t.auth.loginTitle} />
      {isDemo && (
        <div className="mt-6 rounded-card bg-cream p-4">
          <p className="font-bold">{t.app.demo.title}</p>
          <p className="mt-1 text-[15px]">{t.app.demo.text}</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {(['customer', 'professional', 'admin'] as const).map((role) => (
              <Button key={role} variant="light" disabled={busy} onClick={() => login.mutate({ email: DEMO_ACCOUNTS[role], password: DEMO_PASSWORD })}>
                {t.app.demo[role]}
              </Button>
            ))}
          </div>
        </div>
      )}
      <form noValidate className="mt-8 grid gap-5" onSubmit={handleSubmit((v) => login.mutate(v))}>
        <TextField label={t.auth.email} type="email" autoComplete="email" error={errorText(errors.email?.message)} {...register('email')} />
        <PasswordField autoComplete="current-password" error={errorText(errors.password?.message)} {...register('password')} />
        {login.error && (
          <div role="alert">
            <Notice tone="danger">{t.app.errors[toAppError(login.error).code]}</Notice>
          </div>
        )}
        <Button type="submit" size="lg" disabled={busy}>
          {t.auth.login}
        </Button>
      </form>
      <Link to="/recuperar" className={`mt-3 ${authLink}`}>
        {t.app.auth.forgot}
      </Link>
      <p>
        {t.auth.noAccount}{' '}
        <Link to={`/registro${returnTo ? `?volver=${encodeURIComponent(returnTo)}` : ''}`} className={authLink}>
          {t.auth.register}
        </Link>
      </p>
    </AuthShell>
  );
}
