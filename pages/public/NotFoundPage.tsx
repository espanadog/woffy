import { SearchX } from 'lucide-react';
import { ButtonLink } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/Feedback';
import { Seo } from '@/components/ui/Seo';
import { useI18n } from '@/contexts/I18nContext';

export default function NotFoundPage() {
  const { t } = useI18n();
  return (
    <div className="wrap py-16">
      <Seo title={t.notFound.title} />
      <EmptyState
        icon={SearchX}
        title={t.notFound.title}
        text={t.notFound.text}
        action={<ButtonLink to="/">{t.notFound.cta}</ButtonLink>}
      />
    </div>
  );
}
