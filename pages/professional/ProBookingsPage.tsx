import { CalendarX2, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { DateTile, StatusBadge } from '@/components/booking/BookingRow';
import { BookingDetails, isPast, needsClosing } from '@/components/professional/BookingDetails';
import { ManualBookingButton } from '@/components/professional/ManualBookingDialog';
import { EmptyState, ErrorState, Notice, Skeleton } from '@/components/ui/Feedback';
import { Seo } from '@/components/ui/Seo';
import { Segmented } from '@/components/ui/Tabs';
import { useI18n } from '@/contexts/I18nContext';
import { useBusinessBookings, useMyBusiness } from '@/hooks/queries';
import { formatPrice } from '@/lib/utils/time';
import type { BusinessBooking } from '@/types/domain';

type Tab = 'upcoming' | 'closing' | 'completed' | 'cancelled';

const filters: Record<Tab, (b: BusinessBooking) => boolean> = {
  upcoming: (b) => b.status === 'confirmed' && !isPast(b),
  closing: needsClosing,
  completed: (b) => b.status === 'completed',
  cancelled: (b) => b.status === 'cancelled',
};

export default function ProBookingsPage() {
  const { t, lang } = useI18n();
  const [tab, setTab] = useState<Tab>('upcoming');
  const [selected, setSelected] = useState<string | null>(null);
  const { data, isError, refetch } = useBusinessBookings();
  const { data: business } = useMyBusiness();
  const matching = data?.filter(filters[tab]);
  const items = tab === 'upcoming' ? matching : matching && [...matching].reverse();
  const closing = data?.filter(needsClosing).length ?? 0;

  return (
    <>
      <Seo title={t.pro.nav.bookings} />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-3xl tracking-[-0.035em] lg:text-4xl">{t.pro.nav.bookings}</h1>
        {business && <ManualBookingButton business={business} />}
      </div>
      <div className="mt-6 mb-5">
        <Segmented
          label={t.pro.nav.bookings}
          value={tab}
          onChange={setTab}
          options={[
            { value: 'upcoming', label: t.account.upcoming },
            { value: 'closing', label: closing ? `${t.app.pro.toClose} (${closing})` : t.app.pro.toClose },
            { value: 'completed', label: t.account.completed },
            { value: 'cancelled', label: t.account.cancelled },
          ]}
        />
      </div>
      {tab === 'closing' && <Notice className="mb-5">{t.app.pro.toCloseText}</Notice>}
      {isError && <ErrorState onRetry={() => void refetch()} />}
      {!items && !isError && <Skeleton className="h-80" />}
      {items?.length === 0 && <EmptyState icon={CalendarX2} title={t.app.pro.noBookings} />}
      {items && items.length > 0 && (
        <ul className="divide-y divide-line overflow-hidden rounded-card bg-white shadow-card">
          {items.map((b) => (
            <li key={b.id}>
              <button
                type="button"
                onClick={() => setSelected(b.id)}
                className="flex w-full items-center gap-4 px-4 py-4 text-left transition-colors hover:bg-sage/40 lg:px-6"
              >
                <DateTile date={b.date} />
                <span className="grid min-w-0 flex-1 gap-x-6 sm:grid-cols-2">
                  <span className="font-bold">
                    {b.startsAt}, {b.customerName ?? t.app.pro.unknownClient}
                  </span>
                  <span className="text-[15px] text-soft">
                    {b.serviceName} {b.dogName && t.account.with(b.dogName, t.app.dogs.species[b.dogSpecies])}
                  </span>
                </span>
                <span className="hidden sm:block">
                  <StatusBadge status={b.status} />
                </span>
                <span className="shrink-0 text-right font-bold tabular-nums">{formatPrice(b.priceCents, lang)}</span>
                <ChevronRight className="hidden size-5 text-muted sm:block" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <BookingDetails booking={data?.find((b) => b.id === selected) ?? null} onClose={() => setSelected(null)} />
    </>
  );
}
