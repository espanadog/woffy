import { zodResolver } from '@hookform/resolvers/zod';
import { LogOut } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { LanguageToggle } from '@/components/layout/LanguageToggle';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { useAuth } from '@/contexts/AuthContext';
import { useI18n } from '@/contexts/I18nContext';
import { useSave } from '@/hooks/queries';
import { useFormError } from '@/hooks/useFormError';
import { profileSchema, type ProfileValues } from '@/lib/validation/forms';
import { requestPasswordReset, updateProfile } from '@/services/auth';
import type { Profile } from '@/types/domain';

/** Datos de cuenta. Lo comparten el cliente y el profesional. */
export function AccountSettings({ profile }: { profile: Profile }) {
  const { t } = useI18n();
  const { reloadProfile, signOut } = useAuth();
  const errorText = useFormError();
  const save = useSave((v: ProfileValues) => updateProfile(profile.id, { fullName: v.fullName, phone: v.phone || null }), {
    success: t.app.form.saved,
    onSuccess: () => void reloadProfile(),
  });
  const reset = useSave(() => requestPasswordReset(profile.email), { success: t.app.profile.passwordSent });
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ProfileValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: { fullName: profile.fullName, phone: profile.phone ?? '' },
  });
  const card = 'rounded-card bg-white p-5 shadow-card sm:p-6';

  return (
    <div className="grid gap-5">
      <form noValidate className={`${card} grid gap-5`} onSubmit={handleSubmit((v) => save.mutate(v))}>
        <TextField label={t.auth.name} autoComplete="name" error={errorText(errors.fullName)} {...register('fullName')} />
        <TextField
          label={`${t.account.phone} (${t.app.form.optional})`}
          type="tel"
          autoComplete="tel"
          hint={profile.role === 'customer' ? t.app.profile.phoneHint : undefined}
          error={errorText(errors.phone)}
          {...register('phone')}
        />
        <div>
          <p className="text-sm font-semibold">{t.account.email}</p>
          <p className="mt-1 [overflow-wrap:anywhere]">{profile.email}</p>
          <p className="text-sm text-soft">{t.app.profile.emailHint}</p>
        </div>
        <Button type="submit" size="lg" disabled={save.isPending} className="justify-self-start">
          {t.app.form.save}
        </Button>
      </form>

      <section className={`${card} divide-y divide-line`}>
        <h2 className="pb-3 text-lg">{t.app.profile.account}</h2>
        <div className="flex flex-wrap items-center justify-between gap-2 py-3">
          <p className="font-semibold">{t.common.language}</p>
          <LanguageToggle long />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 py-4">
          <div>
            <p className="font-semibold">{t.auth.password}</p>
            <p className="text-sm text-soft">{t.app.profile.passwordText}</p>
          </div>
          <Button variant="outline" disabled={reset.isPending} onClick={() => reset.mutate(undefined)}>
            {t.app.profile.password}
          </Button>
        </div>
        <div className="pt-4">
          <Button
            variant="ghost"
            className="-ml-4"
            onClick={() => {
              void signOut();
            }}
          >
            <LogOut className="size-4" aria-hidden />
            {t.app.auth.logout}
          </Button>
        </div>
      </section>
    </div>
  );
}
