import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { MailCheck } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useSearchParams } from 'react-router';
import { Button } from '@/components/ui/Button';
import { EmptyState, Notice } from '@/components/ui/Feedback';
import { TextField } from '@/components/ui/Field';
import { Seo } from '@/components/ui/Seo';
import { homeFor, useAuth } from '@/contexts/AuthContext';
import { useI18n } from '@/contexts/I18nContext';
import { internalPath } from '@/lib/utils/navigation';
import { registerSchema, type RegisterValues } from '@/lib/validation/auth';
import { signUp } from '@/services/auth';
import { toAppError } from '@/services/errors';
import { AuthShell, authLink, PasswordField, useAuthError } from './AuthShell';

export default function RegisterPage() {
  const { t, lang } = useI18n();
  const { profile, status } = useAuth();
  const errorText = useAuthError();
  const [query] = useSearchParams();
  const returnTo = internalPath(query.get('volver'));
  const toBook = Boolean(returnTo?.startsWith('/negocio/') && !returnTo.includes('reclamar='));
  const create = useMutation({
    mutationFn: ({ terms: _terms, ...v }: RegisterValues) => signUp({ ...v, lang, returnTo }),
  });
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      role: query.get('tipo') === 'profesional' ? 'professional' : 'customer',
      fullName: '',
      email: '',
      password: '',
      terms: false,
    },
  });

  // Un profesional no puede terminar una reserva, pero sí reclamar o proponer un negocio.
  if (profile) return <Navigate to={((profile.role === 'customer' || !toBook) && returnTo) || homeFor(profile)} replace />;

  if (create.data === 'confirm')
    return (
      <div className="wrap py-16">
        <Seo title={t.app.auth.confirmTitle} />
        <EmptyState icon={MailCheck} title={t.app.auth.confirmTitle} text={t.app.auth.confirmText(create.variables.email)} />
      </div>
    );

  const roles = [
    { value: 'customer', label: t.auth.customer, text: t.auth.customerText },
    { value: 'professional', label: t.auth.professional, text: t.auth.professionalText },
  ];

  return (
    <AuthShell title={t.auth.registerTitle} text={toBook ? t.app.auth.toBook : t.auth.registerText}>
      <Seo title={t.auth.registerTitle} />
      <form noValidate className="mt-8 grid gap-5" onSubmit={handleSubmit((v) => create.mutate(v))}>
        <fieldset>
          <legend className="mb-1.5 text-sm font-semibold">{t.auth.iAm}</legend>
          <div className="grid grid-cols-2 gap-2">
            {roles.map((r) => (
              <label
                key={r.value}
                className="cursor-pointer rounded-control border border-line bg-white p-3.5 transition-colors hover:border-forest/50 has-checked:border-forest has-checked:bg-sage has-focus-visible:outline-3 has-focus-visible:outline-forest/60"
              >
                <input type="radio" value={r.value} className="sr-only" {...register('role')} />
                <span className="block font-bold">{r.label}</span>
                <span className="mt-0.5 block text-sm leading-snug text-soft">{r.text}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <TextField label={t.auth.name} autoComplete="name" error={errorText(errors.fullName?.message)} {...register('fullName')} />
        <TextField label={t.auth.email} type="email" autoComplete="email" error={errorText(errors.email?.message)} {...register('email')} />
        <PasswordField
          autoComplete="new-password"
          hint={t.auth.passwordHint}
          error={errorText(errors.password?.message)}
          {...register('password')}
        />
        <div>
          <label className="flex min-h-11 cursor-pointer items-start gap-3 py-1.5 text-[15px]">
            <input
              type="checkbox"
              aria-invalid={errors.terms ? true : undefined}
              aria-describedby={errors.terms ? 'terms-error' : undefined}
              className="mt-0.5 size-5 shrink-0 accent-forest"
              {...register('terms')}
            />
            <span>
              {t.auth.acceptBefore}{' '}
              <Link to="/condiciones" className="font-semibold underline underline-offset-4">
                {t.auth.terms}
              </Link>{' '}
              {t.auth.acceptMiddle}{' '}
              <Link to="/privacidad" className="font-semibold underline underline-offset-4">
                {t.auth.privacy}
              </Link>
              .
            </span>
          </label>
          {errors.terms && (
            <p id="terms-error" className="mt-1 text-sm font-medium text-danger">
              {errorText(errors.terms.message)}
            </p>
          )}
        </div>
        {create.error && (
          <div role="alert">
            <Notice tone="danger">{t.app.errors[toAppError(create.error).code]}</Notice>
          </div>
        )}
        <Button type="submit" size="lg" disabled={create.isPending || status === 'loading'}>
          {t.auth.register}
        </Button>
      </form>
      <p className="mt-6">
        {t.auth.hasAccount}{' '}
        <Link to={`/acceder${returnTo ? `?volver=${encodeURIComponent(returnTo)}` : ''}`} className={authLink}>
          {t.auth.login}
        </Link>
      </p>
    </AuthShell>
  );
}
