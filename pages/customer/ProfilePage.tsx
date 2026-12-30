import { AccountSettings } from '@/components/forms/AccountSettings';
import { Seo } from '@/components/ui/Seo';
import { useAuth } from '@/contexts/AuthContext';
import { useI18n } from '@/contexts/I18nContext';

export default function ProfilePage() {
  const { t } = useI18n();
  const { profile } = useAuth();
  return (
    <div className="mx-auto max-w-[640px]">
      <Seo title={t.nav.profile} />
      <h1 className="section-title mb-7">{t.nav.profile}</h1>
      {profile && <AccountSettings profile={profile} />}
    </div>
  );
}
