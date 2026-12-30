import { AccountSettings } from '@/components/forms/AccountSettings';
import { Seo } from '@/components/ui/Seo';
import { useAuth } from '@/contexts/AuthContext';
import { useI18n } from '@/contexts/I18nContext';

export default function SettingsPage() {
  const { t } = useI18n();
  const { profile } = useAuth();
  return (
    <div className="max-w-[680px]">
      <Seo title={t.pro.nav.settings} />
      <h1 className="mb-6 text-3xl tracking-[-0.035em] lg:text-4xl">{t.pro.nav.settings}</h1>
      {profile && <AccountSettings profile={profile} />}
    </div>
  );
}
