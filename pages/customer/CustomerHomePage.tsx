import { CalendarPlus, ChevronRight, PawPrint, Search, UserRound } from 'lucide-react';
import { Link } from 'react-router';
import photo from '@/assets/photos/correr-mar.webp';
import { DateTile, StatusBadge } from '@/components/booking/BookingRow';
import { isUpcoming } from '@/components/booking/CustomerBookingCard';
import { speciesIcon } from '@/components/dogs/species';
import { ButtonLink } from '@/components/ui/Button';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/Feedback';
import { Seo } from '@/components/ui/Seo';
import { useAuth } from '@/contexts/AuthContext';
import { useI18n } from '@/contexts/I18nContext';
import { useDogs, useMyBookings } from '@/hooks/queries';
import { formatDay, formatPrice } from '@/lib/utils/time';

export default function CustomerHomePage() {
  const { t, lang } = useI18n();
  const { profile } = useAuth();
  const { data: bookings, isError, refetch } = useMyBookings();
  const { data: dogs } = useDogs();
  if (isError) return <ErrorState onRetry={() => void refetch()} />;
  if (!bookings) return <Skeleton className="h-96" />;

  const [next, ...later] = bookings.filter(isUpcoming);
  const history = bookings.filter((b) => !isUpcoming(b)).reverse();
  const rows = [
    { title: t.account.upcoming, items: later.slice(0, 3) },
    { title: t.account.history, items: history.slice(0, 3) },
  ].filter((r) => r.items.length > 0);
  const quick = [
    { to: '/buscar', label: t.account.search, icon: Search },
    { to: '/cuenta/perros', label: t.nav.dogs, icon: PawPrint },
    { to: '/cuenta/perfil', label: t.nav.profile, icon: UserRound },
  ];

  return (
    <>
      <Seo title={t.app.auth.myArea} />
      <h1 className="section-title">{t.account.hello(profile?.fullName.split(' ')[0] ?? '')}</h1>

      {next ? (
        <section className="mt-6 grid overflow-hidden rounded-card bg-forest text-white md:grid-cols-[1fr_38%] lg:mt-8">
          <div className="p-6 lg:p-9">
            <h2 className="text-base font-semibold tracking-normal text-white/85">{t.account.next}</h2>
            <p className="mt-2 text-3xl font-bold tracking-tight first-letter:uppercase lg:text-4xl">{formatDay(next.date, lang)}</p>
            <p className="mt-1 text-xl tabular-nums">
              {next.startsAt} – {next.endsAt}
            </p>
            <p className="mt-6 text-lg">
              <span className="font-bold">{next.businessName}</span>
              <br />
              {next.serviceName} {t.account.with(next.dogName, t.app.dogs.species[next.dogSpecies])}
            </p>
            <ButtonLink to="/cuenta/reservas" variant="light" className="mt-6">
              {t.app.bookings.details}
            </ButtonLink>
          </div>
          <img src={photo} alt="" className="hidden h-full object-cover md:block" />
        </section>
      ) : (
        <div className="mt-6">
          <EmptyState
            icon={CalendarPlus}
            title={t.account.noNext}
            text={t.account.noNextText}
            action={<ButtonLink to="/buscar">{t.account.search}</ButtonLink>}
          />
        </div>
      )}

      <div className="mt-10 grid gap-10 lg:grid-cols-[1.5fr_1fr] lg:gap-16">
        <div className="grid content-start gap-10">
          {rows.map((group) => (
            <section key={group.title}>
              <h2 className="text-2xl">{group.title}</h2>
              <ul className="mt-3 divide-y divide-line">
                {group.items.map((b) => (
                  <li key={b.id} className="flex items-center gap-4 py-4">
                    <DateTile date={b.date} className="bg-white" />
                    <div className="min-w-0 flex-1">
                      <p className="font-bold">{b.businessName}</p>
                      <p className="text-[15px] text-soft">
                        {b.serviceName} {t.account.with(b.dogName, t.app.dogs.species[b.dogSpecies])}
                      </p>
                    </div>
                    <div className="text-right">
                      <StatusBadge status={b.status} />
                      <p className="mt-1 text-[15px] tabular-nums">{formatPrice(b.priceCents, lang)}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {rows.length > 0 && (
            <ButtonLink to="/cuenta/reservas" variant="outline" className="justify-self-start">
              {t.app.booking.seeBookings}
            </ButtonLink>
          )}
        </div>
        <div className="grid content-start gap-10">
          <section>
            <h2 className="text-2xl">{t.nav.dogs}</h2>
            {dogs?.length === 0 && (
              <>
                <p className="mt-2 text-soft">{t.app.dogs.emptyText}</p>
                <ButtonLink to="/cuenta/perros" variant="soft" className="mt-3">
                  {t.app.dogs.add}
                </ButtonLink>
              </>
            )}
            <ul className="mt-4 grid gap-4">
              {dogs?.map((d) => {
                const Icon = speciesIcon[d.species];
                return (
                <li key={d.id}>
                  <Link to="/cuenta/perros" className="flex items-center gap-4 rounded-card hover:bg-ink/4">
                    {d.photoUrl ? (
                      <img src={d.photoUrl} alt="" className="size-18 rounded-card object-cover" />
                    ) : (
                      <span className="grid size-18 place-items-center rounded-card bg-sage text-forest">
                        <Icon className="size-7" aria-hidden />
                      </span>
                    )}
                    <span>
                      <span className="block text-lg font-bold">{d.name}</span>
                      <span className="text-[15px] text-soft">{[t.app.dogs.species[d.species], d.breed].filter(Boolean).join(', ')}</span>
                    </span>
                  </Link>
                </li>
                );
              })}
            </ul>
          </section>
          <section>
            <h2 className="text-2xl">{t.account.quick}</h2>
            <ul className="mt-2">
              {quick.map(({ to, label, icon: Icon }) => (
                <li key={to}>
                  <Link to={to} className="flex min-h-13 items-center gap-3 font-semibold hover:text-forest">
                    <Icon className="size-5 text-forest" aria-hidden />
                    {label}
                    <ChevronRight className="ml-auto size-5 text-muted" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </>
  );
}
