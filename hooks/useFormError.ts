import { useI18n } from '@/contexts/I18nContext';

/** Traduce el mensaje de validación de un formulario. */
export function useFormError() {
  const { t } = useI18n();
  return (error: { message?: string } | undefined): string | undefined => {
    const value = error?.message && (t.app.form as Record<string, unknown>)[error.message];
    return typeof value === 'string' ? value : undefined;
  };
}
