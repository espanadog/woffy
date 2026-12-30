import { addMonths, endOfMonth, startOfMonth } from 'date-fns';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { useI18n } from '@/contexts/I18nContext';
import { useAvailableDays } from '@/hooks/queries';
import type { Tariff } from '@/types/domain';
import { cn } from '@/lib/utils/cn';
import { BOOKING_HORIZON_DAYS, formatDay, zonedNow, parseDay, shiftDay, toDay, weekdayOf } from '@/lib/utils/time';

interface Props {
  serviceId: string;
  size: Tariff | null;
  value: string | null;
  onChange: (date: string) => void;
}

// 2024-01-01 fue lunes: sirve para obtener las iniciales de los días.
const WEEK = Array.from({ length: 7 }, (_, i) => shiftDay('2024-01-01', i));

export function MonthCalendar({ serviceId, size, value, onChange }: Props) {
  const { t, lang } = useI18n();
  const today = zonedNow().date;
  const limit = shiftDay(today, BOOKING_HORIZON_DAYS);
  const [month, setMonth] = useState(() => toDay(startOfMonth(parseDay(value ?? today))));
  const last = toDay(endOfMonth(parseDay(month)));

  const { data: available, isPending } = useAvailableDays(
    serviceId,
    size,
    month < today ? today : month,
    last > limit ? limit : last,
  );

  const move = (n: number) => setMonth(toDay(addMonths(parseDay(month), n)));
  const days: string[] = [];
  for (let d = month; d <= last; d = shiftDay(d, 1)) days.push(d);
  const arrow = 'grid size-11 place-items-center rounded-full hover:bg-sage disabled:opacity-30';

  return (
    <div>
      <div className="flex items-center justify-between">
        <button type="button" aria-label={t.booking.prevMonth} disabled={month <= today} onClick={() => move(-1)} className={arrow}>
          <ChevronLeft className="size-5" />
        </button>
        <p aria-live="polite" className="font-bold first-letter:uppercase">
          {formatDay(month, lang, { month: 'long', year: 'numeric' })}
        </p>
        <button type="button" aria-label={t.booking.nextMonth} disabled={last >= limit} onClick={() => move(1)} className={arrow}>
          <ChevronRight className="size-5" />
        </button>
      </div>
      <div className="mt-2 grid grid-cols-7 text-center text-[13px] font-semibold text-soft" aria-hidden>
        {WEEK.map((d) => (
          <span key={d} className="py-1.5">
            {formatDay(d, lang, { weekday: 'short' }).replace('.', '')}
          </span>
        ))}
      </div>
      <div className={cn('grid grid-cols-7 gap-y-1 transition-opacity', isPending && 'opacity-50')}>
        {days.map((d, i) => {
          const enabled = available?.includes(d) ?? false;
          const selected = d === value;
          return (
            <button
              key={d}
              type="button"
              disabled={!enabled}
              aria-pressed={selected}
              aria-current={d === today ? 'date' : undefined}
              aria-label={formatDay(d, lang)}
              onClick={() => onChange(d)}
              style={i === 0 ? { gridColumnStart: weekdayOf(d) } : undefined}
              className={cn(
                'mx-auto grid size-11 place-items-center rounded-full text-[15px] font-semibold tabular-nums transition-colors',
                enabled ? 'bg-sage/70 text-forest-deep hover:bg-sage' : 'font-normal text-muted/60 line-through decoration-1',
                d === today && !selected && 'ring-1 ring-forest/40 ring-inset',
                selected && 'bg-forest text-white hover:bg-forest',
              )}
            >
              {Number(d.slice(8))}
            </button>
          );
        })}
      </div>
    </div>
  );
}
