import { ErrorState, Skeleton } from '@/components/ui/Feedback';
import { useI18n } from '@/contexts/I18nContext';
import { useSlots } from '@/hooks/queries';
import type { Tariff } from '@/types/domain';
import { cn } from '@/lib/utils/cn';

interface Props {
  serviceId: string;
  size: Tariff | null;
  date: string | null;
  value: string | null;
  onChange: (time: string) => void;
}

export function SlotPicker({ serviceId, size, date, value, onChange }: Props) {
  const { t } = useI18n();
  const { data: slots, isError, refetch } = useSlots(serviceId, size, date);

  if (!date) return <p className="text-soft">{t.booking.pickDay}</p>;
  if (isError) return <ErrorState onRetry={() => void refetch()} />;
  if (!slots) return <Skeleton className="h-28" />;
  if (!slots.some((s) => s.status === 'free')) return <p className="text-soft">{t.booking.noTimes}</p>;

  const groups = [
    { label: t.booking.morning, items: slots.filter((s) => s.time < '14:00') },
    { label: t.booking.afternoon, items: slots.filter((s) => s.time >= '14:00') },
  ].filter((g) => g.items.length > 0);

  return (
    <div className="grid gap-5">
      {groups.map((g) => (
        <div key={g.label} role="group" aria-label={g.label}>
          <p className="mb-2 text-sm font-semibold text-soft">{g.label}</p>
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
            {g.items.map((s) => {
              const busy = s.status === 'busy';
              return (
                <button
                  key={s.time}
                  type="button"
                  disabled={busy}
                  aria-pressed={value === s.time}
                  aria-label={busy ? `${s.time}, ${t.booking.busy}` : s.time}
                  onClick={() => onChange(s.time)}
                  className={cn(
                    'min-h-12 rounded-control border text-[15px] font-semibold tabular-nums transition-colors',
                    busy
                      ? 'border-transparent bg-ink/4 font-normal text-muted line-through'
                      : 'border-forest/35 bg-white text-forest-deep hover:border-forest hover:bg-sage/50',
                    value === s.time && 'border-forest bg-forest text-white hover:bg-forest',
                  )}
                >
                  {s.time}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
