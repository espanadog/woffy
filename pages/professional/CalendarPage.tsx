import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { BookingDetails } from '@/components/professional/BookingDetails';
import { ManualBookingButton } from '@/components/professional/ManualBookingDialog';
import { WithBusiness } from '@/components/professional/WithBusiness';
import { Button, ButtonLink } from '@/components/ui/Button';
import { ErrorState, Skeleton } from '@/components/ui/Feedback';
import { Segmented } from '@/components/ui/Tabs';
import { useI18n } from '@/contexts/I18nContext';
import { useBusinessBookings } from '@/hooks/queries';
import { cn } from '@/lib/utils/cn';
import { formatDay, zonedToIso, zonedNow, shiftDay, toMinutes, toTime, weekdayOf } from '@/lib/utils/time';
import type { AvailabilityException, BusinessBooking as Booking, MyBusiness, OpeningInterval } from '@/types/domain';

type View = 'day' | 'week' | 'list';
const HOUR = 88;

function BookingBlock({ booking, onOpen, style, compact }: { booking: Booking; onOpen: () => void; style?: React.CSSProperties; compact?: boolean }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`${booking.startsAt}, ${booking.dogName ?? booking.customerName ?? ''}, ${booking.serviceName}`}
      style={style}
      className={cn(
        'flex flex-col justify-start overflow-hidden rounded-xl px-2.5 py-2 text-left text-[13px] leading-snug transition-colors',
        booking.status === 'completed' ? 'bg-[#e8eae4] text-soft hover:bg-[#dcdfd8]' : 'bg-forest text-white hover:bg-forest-deep',
        !compact && 'px-3.5 text-[15px]',
      )}
    >
      <span className="block truncate font-bold">
        <span className="tabular-nums">{booking.startsAt}</span> {booking.dogName ?? booking.customerName}
      </span>
      {(!compact || toMinutes(booking.endsAt) - toMinutes(booking.startsAt) > 30) && (
        <span className="block truncate">{booking.serviceName}</span>
      )}
    </button>
  );
}

/** Parte de una excepción que cae en un día, en hora local. */
function clip(e: AvailabilityException, day: string, tz: string) {
  const from = zonedToIso(day, '00:00', tz);
  const to = zonedToIso(shiftDay(day, 1), '00:00', tz);
  if (Date.parse(e.endsAt) <= Date.parse(from) || Date.parse(e.startsAt) >= Date.parse(to)) return null;
  return {
    opensAt: Date.parse(e.startsAt) <= Date.parse(from) ? '00:00' : zonedNow(new Date(e.startsAt), tz).time,
    closesAt: Date.parse(e.endsAt) >= Date.parse(to) ? '24:00' : zonedNow(new Date(e.endsAt), tz).time,
  };
}

interface GridProps {
  days: string[];
  bookings: Booking[];
  hours: OpeningInterval[];
  exceptions: AvailabilityException[];
  tz: string;
  onOpen: (b: Booking) => void;
}

function TimeGrid({ days, bookings, hours, exceptions, tz, onOpen }: GridProps) {
  const { lang, t } = useI18n();
  const today = zonedNow(new Date(), tz).date;
  const extras = days.flatMap((d) => exceptions.filter((e) => e.isAvailable).flatMap((e) => clip(e, d, tz) ?? []));
  const visible = bookings.filter((b) => days.includes(b.date));
  // La cuadrícula abarca el horario, las horas extra y cualquier cita ya reservada.
  const starts = [...hours, ...extras].map((h) => toMinutes(h.opensAt)).concat(visible.map((b) => toMinutes(b.startsAt)));
  const ends = [...hours, ...extras].map((h) => toMinutes(h.closesAt)).concat(visible.map((b) => toMinutes(b.endsAt)));
  const first = Math.floor(Math.min(...starts, 10 * 60) / 60);
  const last = Math.ceil(Math.max(...ends, 18 * 60) / 60);
  const top = (time: string) => ((toMinutes(time) - first * 60) / 60) * HOUR;
  const columns = { gridTemplateColumns: `48px repeat(${days.length}, minmax(0, 1fr))` };
  const compact = days.length > 1;

  return (
    <div className="overflow-x-auto rounded-card bg-white shadow-card">
      <div className={compact ? 'min-w-[820px]' : ''}>
        <div className="grid border-b border-line" style={columns}>
          <span />
          {days.map((d) => (
            <p key={d} className={cn('py-3 text-center text-[15px] font-semibold', d === today && 'text-forest underline decoration-2 underline-offset-6')}>
              {formatDay(d, lang, compact ? { weekday: 'short', day: 'numeric' } : { weekday: 'long', day: 'numeric' })}
            </p>
          ))}
        </div>
        <div className="grid" style={{ ...columns, height: (last - first) * HOUR }}>
          <div className="relative">
            {Array.from({ length: last - first }, (_, i) => (
              <span key={i} className="absolute right-2 text-[13px] text-soft tabular-nums" style={{ top: i * HOUR + 3 }}>
                {toTime((first + i) * 60)}
              </span>
            ))}
          </div>
          {days.map((d) => (
            <div key={d} className="relative border-l border-line bg-ink/4">
              {[...hours.filter((h) => h.weekday === weekdayOf(d)), ...exceptions.filter((e) => e.isAvailable).flatMap((e) => clip(e, d, tz) ?? [])].map((h) => (
                  <div
                    key={h.opensAt}
                    aria-hidden
                    className="absolute inset-x-0 bg-white"
                    style={{ top: top(h.opensAt), height: top(h.closesAt) - top(h.opensAt) }}
                  />
                ))}
              <div
                aria-hidden
                className="absolute inset-0"
                style={{ backgroundImage: 'linear-gradient(var(--color-line) 1px, transparent 1px)', backgroundSize: `100% ${HOUR}px` }}
              />
              {exceptions
                .filter((e) => !e.isAvailable)
                .map((e) => ({ id: e.id, part: clip(e, d, tz), reason: e.reason }))
                .map(({ id, part, reason }) => {
                  if (!part) return null;
                  const from = Math.max(top(part.opensAt), 0);
                  const height = Math.min(top(part.closesAt), (last - first) * HOUR) - from;
                  if (height <= 0) return null;
                  return (
                    <p
                      key={id}
                      className="absolute inset-x-0 overflow-hidden px-2.5 py-1.5 text-[13px] font-semibold text-soft"
                      style={{
                        top: from,
                        height,
                        background: 'repeating-linear-gradient(135deg, #e3e5dc 0 6px, #f1f2ec 6px 12px)',
                      }}
                    >
                      <span className="rounded bg-white/90 px-1.5 py-0.5">{reason || t.app.pro.blocked}</span>
                    </p>
                  );
                })}
              {bookings
                .filter((b) => b.date === d)
                .map((b) => (
                  <BookingBlock
                    key={b.id}
                    booking={b}
                    compact={compact}
                    onOpen={() => onOpen(b)}
                    style={{ position: 'absolute', left: 4, right: 4, top: top(b.startsAt) + 1, height: top(b.endsAt) - top(b.startsAt) - 2 }}
                  />
                ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Calendar({ business }: { business: MyBusiness }) {
  const { t, lang } = useI18n();
  const tz = business.timeZone;
  const today = zonedNow(new Date(), tz).date;
  const [view, setView] = useState<View>(() => (matchMedia('(min-width: 1024px)').matches ? 'week' : 'day'));
  const [cursor, setCursor] = useState(today);
  const [selected, setSelected] = useState<string | null>(null);
  const { data, isError, refetch } = useBusinessBookings();
  if (isError) return <ErrorState onRetry={() => void refetch()} />;
  if (!data) return <Skeleton className="h-96" />;

  const bookings = data.filter((b) => b.status !== 'cancelled');
  const monday = shiftDay(cursor, 1 - weekdayOf(cursor));
  const days = view === 'day' ? [cursor] : Array.from({ length: 7 }, (_, i) => shiftDay(monday, i));
  const move = (n: number) => setCursor(shiftDay(cursor, n * (view === 'day' ? 1 : 7)));
  const short = { day: 'numeric', month: 'short' } as const;
  const range =
    view === 'day' ? formatDay(cursor, lang) : `${formatDay(monday, lang, short)} – ${formatDay(shiftDay(monday, 6), lang, short)}`;

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Segmented
          label={t.pro.nav.calendar}
          value={view}
          onChange={setView}
          options={[
            { value: 'day', label: t.pro.day },
            { value: 'week', label: t.pro.week },
            { value: 'list', label: t.pro.list },
          ]}
        />
        <div className="flex items-center gap-1 lg:ml-auto">
          <Button variant="ghost" className="px-3" aria-label={t.pro.previous} onClick={() => move(-1)}>
            <ChevronLeft className="size-5" />
          </Button>
          <p aria-live="polite" className="min-w-36 text-center font-bold first-letter:uppercase">
            {range}
          </p>
          <Button variant="ghost" className="px-3" aria-label={t.pro.next} onClick={() => move(1)}>
            <ChevronRight className="size-5" />
          </Button>
          <Button variant="outline" disabled={cursor === today} onClick={() => setCursor(today)}>
            {t.pro.goToday}
          </Button>
        </div>
        <ManualBookingButton business={business} date={cursor < today ? today : cursor} className="w-full sm:w-auto" />
      </div>

      {view === 'list' ? (
        <div className="grid gap-6">
          {days.map((d) => {
            const items = bookings.filter((b) => b.date === d);
            return (
              <section key={d}>
                <h2 className={cn('text-lg first-letter:uppercase', d === today && 'text-forest')}>{formatDay(d, lang)}</h2>
                {items.length === 0 ? (
                  <p className="mt-1 text-soft">{t.pro.noBookings}</p>
                ) : (
                  <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {items.map((b) => (
                      <BookingBlock key={b.id} booking={b} onOpen={() => setSelected(b.id)} style={{ minHeight: 60 }} />
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      ) : (
        <TimeGrid
          days={days}
          bookings={bookings}
          hours={business.hours}
          exceptions={business.exceptions}
          tz={business.timeZone}
          onOpen={(b) => setSelected(b.id)}
        />
      )}

      <BookingDetails booking={data.find((b) => b.id === selected) ?? null} onClose={() => setSelected(null)} />
    </>
  );
}

export default function CalendarPage() {
  const { t } = useI18n();
  return (
    <WithBusiness
      title={t.pro.nav.calendar}
      action={() => (
        <ButtonLink to="/pro/horarios" variant="outline">
          {t.app.pro.hoursNav}
        </ButtonLink>
      )}
    >
      {(business) => <Calendar business={business} />}
    </WithBusiness>
  );
}
