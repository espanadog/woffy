import { useI18n } from '@/contexts/I18nContext';
import { cn } from '@/lib/utils/cn';
import { formatDay } from '@/lib/utils/time';
import type { BookingStatus } from '@/types/domain';

const statusStyles: Record<BookingStatus, string> = {
  pending: 'bg-warn-bg text-warn',
  confirmed: 'bg-sage text-forest-deep',
  completed: 'bg-ink/7 text-ink',
  cancelled: 'bg-danger-bg text-danger',
};

export function StatusBadge({ status }: { status: BookingStatus }) {
  const { t } = useI18n();
  return (
    <span className={cn('inline-block rounded-full px-3 py-1 text-[13px] font-bold', statusStyles[status])}>
      {t.status[status]}
    </span>
  );
}

/** Bloque de fecha compacto para listas de citas. */
export function DateTile({ date, className }: { date: string; className?: string }) {
  const { lang } = useI18n();
  return (
    <div className={cn('grid w-14 shrink-0 place-content-center rounded-control bg-paper py-2 text-center leading-tight', className)}>
      <span className="text-xl font-bold tabular-nums">{Number(date.slice(8))}</span>
      <span className="text-[13px]">{formatDay(date, lang, { month: 'short' }).replace('.', '')}</span>
    </div>
  );
}
