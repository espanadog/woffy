import { Unplug } from 'lucide-react';
import { EmptyState } from '@/components/ui/Feedback';
import { useI18n } from '@/contexts/I18nContext';

/** Sin credenciales no se muestran datos inventados: se explica qué falta. */
export function ConfigMissing() {
  const { t } = useI18n();
  return (
    <main className="wrap grid min-h-dvh place-content-center">
      <EmptyState icon={Unplug} title={t.app.config.title} text={t.app.config.text} />
    </main>
  );
}
