import { CalendarDays, ChevronRight, CircleCheck, Circle, Clock, ExternalLink, Scissors } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { DateTile } from '@/components/booking/BookingRow';
import { BookingDetails, isPast, needsClosing } from '@/components/professional/BookingDetails';
import { ManualBookingButton } from '@/components/professional/ManualBookingDialog';
import { useSetupSteps } from '@/components/professional/WithBusiness';
import { ButtonLink } from '@/components/ui/Button';
import { ErrorState, Notice, Skeleton } from '@/components/ui/Feedback';
import { Seo } from '@/components/ui/Seo';
import { useAuth } from '@/contexts/AuthContext';
import { useI18n } from '@/contexts/I18nContext';
import { useBusiness, useBusinessBookings, useMyBusiness } from '@/hooks/queries';
import { cn } from '@/lib/utils/cn';
import { formatDay, formatPrice, zonedNow, shiftDay } from '@/lib/utils/time';
import type { MyBusiness } from '@/types/domain';

function Setup({ business }: { business: MyBusiness | null }) {
  const { t } = useI18n();
  const steps = useSetupSteps(business);
  const next = steps.find((s) => !s.done);
  return (
    <section className="mt-7 rounded-card bg-cream p-5 lg:p-7">
      <h2 className="text-2xl">{t.app.pro.setupTitle}</h2>
      <p className="mt-1">{t.app.pro.setupText}</p>
      <ol className="mt-4 grid gap-1">
        {steps.map((s) => (
          <li key={s.key} className="flex min-h-11 items-center gap-3">
            {s.done ? (
              <CircleCheck className="size-6 shrink-0 text-forest" aria-label={t.app.pro.done} />
            ) : (
              <Circle className="size-6 shrink-0 text-[#a08b66]" aria-hidden />
            )}
            <span className={s.done ? 'text-soft' : 'font-semibold'}>{t.app.pro.steps[s.key]}</span>
          </li>
        ))}
      </ol>
      {next && (
        <ButtonLink to={next.to} size="lg" className="mt-4">
          {t.app.pro.steps[next.key]}
        </ButtonLink>
      )}
    </section>
  );
}

function Agenda({ business }: { business: MyBusiness }) {
  const { t, lang } = useI18n();
  const { data: bookings, isError, refetch } = useBusinessBookings();
  const { data: profile } = useBusiness(business.slug);
  const [selected, setSelected] = useState<string | null>(null);
  if (isError) return <ErrorState onRetry={() => void refetch()} />;
  if (!bookings) return <Skeleton className="mt-7 h-96" />;

  const today = zonedNow(new Date(), business.timeZone).date;
  const valid = bookings.filter((b) => b.status !== 'cancelled');
  const upcoming = valid.filter((b) => b.status === 'confirmed' && !isPast(b));
  const todays = valid.filter((b) => b.date === today);
  const later = upcoming.filter((b) => b.date > today).slice(0, 5);
  const closing = bookings.filter(needsClosing).length;

  // Todas las cifras salen de las reservas y servicios guardados.
  const stats = [
    { label: t.pro.upcoming, value: upcoming.filter((b) => b.date <= shiftDay(today, 7)).length, hint: t.pro.upcomingHint },
    { label: t.app.pro.total, value: valid.length, hint: t.app.pro.totalHint },
    { label: t.app.pro.servicesStat, value: business.services.filter((s) => s.isActive).length, hint: '' },
    {
      label: t.pro.rating,
      value: profile?.rating?.toLocaleString(lang) ?? '–',
      hint: profile?.reviewCount ? t.business.reviews(profile.reviewCount) : t.business.noReviews,
    },
  ];
  const quick = [
    { to: '/pro/servicios', label: t.pro.quickServices, icon: Scissors },
    { to: '/pro/horarios', label: t.app.pro.hoursNav, icon: Clock },
    { to: `/negocio/${business.slug}`, label: t.pro.quickPreview, icon: ExternalLink },
  ];

  return (
    <>
      <dl className="mt-7 grid grid-cols-2 gap-px overflow-hidden rounded-card bg-line shadow-card lg:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="flex flex-col bg-white p-5">
            <dt className="text-[15px] font-semibold">{s.label}</dt>
            <dd className="mt-auto pt-3 text-4xl font-bold tracking-tight">{s.value}</dd>
            <dd className="mt-1 min-h-5 text-sm text-soft">{s.hint}</dd>
          </div>
        ))}
      </dl>
      {closing > 0 && (
        <Notice tone="warn" className="mt-5" title={`${t.app.pro.toClose}: ${closing}`}>
          <p>{t.app.pro.toCloseText}</p>
          <Link to="/pro/reservas" className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">
            {t.pro.nav.bookings}
          </Link>
        </Notice>
      )}

      <div className="mt-8 grid gap-8 lg:grid-cols-[1.25fr_1fr]">
        <section className="rounded-card bg-white p-5 shadow-card lg:p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-xl">{t.pro.today}</h2>
            <Link to="/pro/calendario" className="inline-flex min-h-11 items-center font-semibold text-forest underline underline-offset-4">
              {t.pro.seeCalendar}
            </Link>
          </div>
          {todays.length === 0 ? (
            <p className="mt-3 flex items-center gap-3 rounded-control bg-paper p-4 text-soft">
              <CalendarDays className="size-5 text-forest" aria-hidden />
              {t.pro.todayEmpty}
            </p>
          ) : (
            <ol className="mt-3 grid gap-2">
              {todays.map((b) => (
                <li key={b.id}>
                  <button
                    type="button"
                    onClick={() => setSelected(b.id)}
                    className={cn('flex w-full gap-4 rounded-control p-4 text-left', isPast(b) ? 'bg-paper text-soft' : 'bg-sage hover:bg-[#cddfd2]')}
                  >
                    <span className="w-12 shrink-0 font-bold tabular-nums">{b.startsAt}</span>
                    <span className="min-w-0">
                      <span className="block font-bold">
                        {b.dogName ?? b.customerName}, {b.serviceName.toLowerCase()}
                      </span>
                      <span className="text-[15px]">
                        {b.customerName ?? t.app.pro.unknownClient}
                        {b.status === 'completed' && ` (${t.status.completed.toLowerCase()})`}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          )}
          <h2 className="mt-8 text-lg">{t.pro.quick}</h2>
          <ul className="mt-1 divide-y divide-line">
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

        <section>
          <h2 className="text-xl">{t.pro.latest}</h2>
          {later.length === 0 && <p className="mt-3 text-soft">{t.app.pro.noBookings}</p>}
          <ul className="mt-2 divide-y divide-line">
            {later.map((b) => (
              <li key={b.id}>
                <button type="button" onClick={() => setSelected(b.id)} className="flex w-full items-center gap-4 py-3.5 text-left hover:bg-ink/3">
                  <DateTile date={b.date} className="bg-white" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold">
                      {b.startsAt}, {b.customerName ?? t.app.pro.unknownClient}
                    </span>
                    <span className="text-[15px] text-soft">
                      {b.serviceName} {b.dogName && t.account.with(b.dogName, t.app.dogs.species[b.dogSpecies])}
                    </span>
                  </span>
                  <span className="font-semibold tabular-nums">{formatPrice(b.priceCents, lang)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <BookingDetails booking={bookings.find((b) => b.id === selected) ?? null} onClose={() => setSelected(null)} />
    </>
  );
}

export default function DashboardPage() {
  const { t, lang } = useI18n();
  const { profile } = useAuth();
  const { data: business, isPending, isError, refetch } = useMyBusiness();
  const now = zonedNow(new Date(), business?.timeZone);
  return (
    <>
      <Seo title={t.pro.panel} />
      <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
      <h1 className="text-3xl tracking-[-0.035em] lg:text-4xl">
        {t.pro.greeting(Number(now.time.slice(0, 2)), profile?.fullName.split(' ')[0] ?? '')}
      </h1>
      <p className="mt-1.5 text-soft first-letter:uppercase">{formatDay(now.date, lang)}</p>
      </div>
      {business && <ManualBookingButton business={business} />}
      </div>
      {isError && <ErrorState onRetry={() => void refetch()} />}
      {isPending && <Skeleton className="mt-7 h-96" />}
      {business !== undefined && business?.status !== 'published' && <Setup business={business} />}
      {business && <Agenda business={business} />}
    </>
  );
}
