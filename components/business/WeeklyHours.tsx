import { useI18n } from '@/contexts/I18nContext';
import { cn } from '@/lib/utils/cn';
import { formatDay, zonedNow, shiftDay, weekdayOf } from '@/lib/utils/time';
import type { OpeningInterval } from '@/types/domain';

export function WeeklyHours({ hours, timeZone }: { hours: OpeningInterval[]; timeZone?: string }) {
  const { t, lang } = useI18n();
  const today = weekdayOf(zonedNow(new Date(), timeZone).date);
  return (
    <dl className="grid gap-2">
      {Array.from({ length: 7 }, (_, i) => i + 1).map((day) => {
        const open = hours.filter((h) => h.weekday === day);
        return (
          <div key={day} className={cn('flex justify-between gap-4', day === today && 'font-bold')}>
            <dt className="first-letter:uppercase">{formatDay(shiftDay('2024-01-01', day - 1), lang, { weekday: 'long' })}</dt>
            <dd className={cn('text-right tabular-nums', !open.length && 'text-soft')}>
              {open.length ? open.map((h) => `${h.opensAt} – ${h.closesAt}`).join(', ') : t.business.closed}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
