import { useI18n } from '@/contexts/I18nContext';
import { cn } from '@/lib/utils/cn';
import { formatDay, shiftDay, zonedNow } from '@/lib/utils/time';
import type { Business } from '@/types/domain';

const DAY = 24 * 60 * 60 * 1000;

/** Informa de si el negocio está abierto ahora. No condiciona las reservas. */
export function OpenStatus({ business }: { business: Business }) {
  const { t, lang } = useI18n();
  const b = t.business;
  const { closesAt, opensAt } = business.opening;
  // Sin horario ni aperturas previstas no hay nada fiable que decir.
  if (!closesAt && !opensAt) return null;

  const local = (iso?: string | null) => zonedNow(iso ? new Date(iso) : new Date(), business.timeZone);
  const today = local().date;
  let detail = '';
  if (closesAt) {
    // Un negocio abierto día y noche no tiene hora de cierre que mostrar.
    if (Date.parse(closesAt) - Date.now() < DAY) detail = b.closesAt(local(closesAt).time);
  } else if (opensAt) {
    const { date, time } = local(opensAt);
    detail =
      date === today
        ? b.opensToday(time)
        : date === shiftDay(today, 1)
          ? b.opensTomorrow(time)
          : b.opensOn(formatDay(date, lang, { weekday: 'long', day: 'numeric', month: 'long' }), time);
  }

  return (
    <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
      <span
        className={cn(
          'inline-flex items-center gap-2 rounded-full px-3 py-1 text-[15px] font-bold',
          closesAt ? 'bg-sage text-forest-deep' : 'bg-ink/7 text-ink',
        )}
      >
        <span aria-hidden className={cn('size-2 rounded-full', closesAt ? 'bg-forest' : 'bg-muted')} />
        {closesAt ? b.openNow : b.closedNow}
      </span>
      <span className="text-soft">
        {detail && `${detail}. `}
        {!closesAt && business.status === 'published' && b.bookAnyway}
      </span>
    </p>
  );
}
