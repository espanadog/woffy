import { CalendarX2 } from 'lucide-react';
import { useState } from 'react';
import { CustomerBookingCard, isUpcoming } from '@/components/booking/CustomerBookingCard';
import { ButtonLink } from '@/components/ui/Button';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/Feedback';
import { Seo } from '@/components/ui/Seo';
import { Segmented } from '@/components/ui/Tabs';
import { useI18n } from '@/contexts/I18nContext';
import { useMyBookings } from '@/hooks/queries';

type Tab = 'upcoming' | 'completed' | 'cancelled';

export default function CustomerBookingsPage() {
  const { t } = useI18n();
  const [tab, setTab] = useState<Tab>('upcoming');
  const { data, isError, refetch } = useMyBookings();
  const tabOf = (b: NonNullable<typeof data>[number]): Tab =>
    b.status === 'cancelled' ? 'cancelled' : isUpcoming(b) ? 'upcoming' : 'completed';
  const matching = data?.filter((b) => tabOf(b) === tab);
  // Las próximas, de la más cercana a la más lejana; el historial, al revés.
  const items = tab === 'upcoming' ? matching : matching && [...matching].reverse();

  return (
    <div className="mx-auto max-w-[820px]">
      <Seo title={t.nav.bookings} />
      <h1 className="section-title">{t.nav.bookings}</h1>
      <div className="mt-6">
        <Segmented
          label={t.nav.bookings}
          value={tab}
          onChange={setTab}
          options={[
            { value: 'upcoming', label: t.account.upcoming },
            { value: 'completed', label: t.account.completed },
            { value: 'cancelled', label: t.account.cancelled },
          ]}
        />
      </div>
      <div className="mt-6 grid gap-4">
        {isError && <ErrorState onRetry={() => void refetch()} />}
        {!items && !isError && <Skeleton className="h-40" />}
        {items?.length === 0 &&
          (tab === 'upcoming' ? (
            <EmptyState
              icon={CalendarX2}
              title={t.account.noNext}
              text={t.account.noNextText}
              action={<ButtonLink to="/buscar">{t.account.search}</ButtonLink>}
            />
          ) : (
            <EmptyState icon={CalendarX2} title={t.account.emptyTab} />
          ))}
        {items?.map((b) => <CustomerBookingCard key={b.id} booking={b} />)}
      </div>
    </div>
  );
}
