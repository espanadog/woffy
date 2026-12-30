import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router';
import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Feedback';
import { TextField } from '@/components/ui/Field';
import { Seo } from '@/components/ui/Seo';
import { useI18n } from '@/contexts/I18nContext';
import { emailSchema } from '@/lib/validation/auth';
import { requestPasswordReset } from '@/services/auth';
import { toAppError } from '@/services/errors';
import { AuthShell, authLink, useAuthError } from './AuthShell';

export default function ForgotPasswordPage() {
  const { t } = useI18n();
  const errorText = useAuthError();
  const send = useMutation({ mutationFn: (v: { email: string }) => requestPasswordReset(v.email) });
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({ resolver: zodResolver(emailSchema), defaultValues: { email: '' } });

  return (
    <AuthShell title={t.app.auth.forgotTitle} text={t.app.auth.forgotText}>
      <Seo title={t.app.auth.forgotTitle} />
      <form noValidate className="mt-8 grid gap-5" onSubmit={handleSubmit((v) => send.mutate(v))}>
        <TextField label={t.auth.email} type="email" autoComplete="email" error={errorText(errors.email?.message)} {...register('email')} />
        <Button type="submit" size="lg" disabled={send.isPending}>
          {t.app.auth.forgotSend}
        </Button>
        <div role="status">
          {/* Mismo mensaje exista o no la cuenta, para no revelar quién está registrado. */}
          {send.isSuccess && <Notice title={t.app.auth.forgotSentTitle}>{t.app.auth.forgotSentText}</Notice>}
          {send.error && <Notice tone="danger">{t.app.errors[toAppError(send.error).code]}</Notice>}
        </div>
      </form>
      <Link to="/acceder" className={authLink}>
        {t.auth.login}
      </Link>
    </AuthShell>
  );
}
