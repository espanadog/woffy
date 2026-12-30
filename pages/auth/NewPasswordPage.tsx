import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { LinkIcon } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router';
import { Button, ButtonLink } from '@/components/ui/Button';
import { EmptyState, Notice, Skeleton } from '@/components/ui/Feedback';
import { Seo } from '@/components/ui/Seo';
import { homeFor, useAuth } from '@/contexts/AuthContext';
import { useI18n } from '@/contexts/I18nContext';
import { useToast } from '@/contexts/ToastContext';
import { newPasswordSchema } from '@/lib/validation/auth';
import { updatePassword } from '@/services/auth';
import { toAppError } from '@/services/errors';
import { AuthShell, PasswordField, useAuthError } from './AuthShell';

/** El enlace del correo inicia una sesión temporal: con ella se cambia la contraseña. */
export default function NewPasswordPage() {
  const { t } = useI18n();
  const { status, profile } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const errorText = useAuthError();
  const save = useMutation({
    mutationFn: (v: { password: string }) => updatePassword(v.password),
    onSuccess: () => {
      toast(t.app.auth.newSaved);
      void navigate(profile ? homeFor(profile) : '/');
    },
  });
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({ resolver: zodResolver(newPasswordSchema), defaultValues: { password: '' } });

  if (status === 'loading')
    return (
      <div className="wrap py-16">
        <Skeleton className="h-72" />
      </div>
    );
  if (status === 'guest')
    return (
      <div className="wrap py-16">
        <Seo title={t.app.auth.newInvalidTitle} />
        <EmptyState
          icon={LinkIcon}
          title={t.app.auth.newInvalidTitle}
          text={t.app.auth.newInvalidText}
          action={<ButtonLink to="/recuperar">{t.app.auth.forgotSend}</ButtonLink>}
        />
      </div>
    );

  return (
    <AuthShell title={t.app.auth.newTitle} text={t.app.auth.newText}>
      <Seo title={t.app.auth.newTitle} />
      <form noValidate className="mt-8 grid gap-5" onSubmit={handleSubmit((v) => save.mutate(v))}>
        <PasswordField autoComplete="new-password" hint={t.auth.passwordHint} error={errorText(errors.password?.message)} {...register('password')} />
        {save.error && <Notice tone="danger">{t.app.errors[toAppError(save.error).code]}</Notice>}
        <Button type="submit" size="lg" disabled={save.isPending}>
          {t.app.auth.newSave}
        </Button>
      </form>
    </AuthShell>
  );
}
