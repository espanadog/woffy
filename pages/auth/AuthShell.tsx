import { Eye, EyeOff } from 'lucide-react';
import { useState, type ComponentProps, type ReactNode } from 'react';
import photo from '@/assets/photos/collie-cama.webp';
import { TextField } from '@/components/ui/Field';
import { useI18n } from '@/contexts/I18nContext';

export function AuthShell({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  const { t } = useI18n();
  return (
    <div className="grid lg:min-h-[calc(100dvh-72px)] lg:grid-cols-2">
      <div className="flex items-center justify-center px-5 py-10 lg:py-16">
        <div className="w-full max-w-[420px]">
          <h1 className="text-[34px] tracking-[-0.04em]">{title}</h1>
          <p className="mt-2 text-soft">{text}</p>
          {children}
        </div>
      </div>
      <img src={photo} alt={t.auth.photoAlt} className="sticky top-[72px] hidden h-[calc(100dvh-72px)] w-full object-cover lg:block" />
    </div>
  );
}

export function PasswordField(props: Omit<ComponentProps<typeof TextField>, 'label' | 'type' | 'trailing'>) {
  const { t } = useI18n();
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  return (
    <TextField
      {...props}
      label={t.auth.password}
      type={visible ? 'text' : 'password'}
      trailing={
        <button
          type="button"
          aria-label={visible ? t.auth.hidePassword : t.auth.showPassword}
          onClick={() => setVisible((v) => !v)}
          className="grid size-11 place-items-center rounded-control text-soft hover:text-ink"
        >
          <Icon className="size-5" />
        </button>
      }
    />
  );
}

export const authLink = 'inline-flex min-h-11 items-center font-bold text-forest underline underline-offset-4';

export function useAuthError() {
  const { t } = useI18n();
  return (key: string | undefined) =>
    key && key in t.auth.errors ? t.auth.errors[key as keyof typeof t.auth.errors] : undefined;
}
