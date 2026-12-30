import { ExceptionsEditor } from '@/components/professional/ExceptionsEditor';
import { HoursEditor } from '@/components/professional/HoursEditor';
import { WithBusiness } from '@/components/professional/WithBusiness';
import { useI18n } from '@/contexts/I18nContext';

export default function HoursPage() {
  const { t } = useI18n();
  return (
    <WithBusiness title={t.app.pro.hoursNav} text={t.app.pro.hoursText}>
      {(business) => (
        <div className="grid items-start gap-5 xl:grid-cols-[1.35fr_1fr]">
          {/* Al guardar, la clave cambia y el editor parte del horario ya guardado. */}
          <HoursEditor key={JSON.stringify(business.hours)} business={business} />
          <ExceptionsEditor business={business} />
        </div>
      )}
    </WithBusiness>
  );
}
