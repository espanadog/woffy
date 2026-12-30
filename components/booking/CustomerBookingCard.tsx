import { useState } from 'react';
import { Button, ButtonLink } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Dialog } from '@/components/ui/Dialog';
import { useI18n } from '@/contexts/I18nContext';
import { useSave } from '@/hooks/queries';
import { formatDay, formatDuration, formatPrice, zonedNow, toMinutes } from '@/lib/utils/time';
import { cancelBooking } from '@/services/customer';
import type { CustomerBooking } from '@/types/domain';
import { StatusBadge } from './BookingRow';
import { ReviewDialog } from './ReviewDialog';

export const isUpcoming = (b: { status: string; endsAtIso: string }) =>
  b.status === 'confirmed' && Date.parse(b.endsAtIso) > Date.now();

export function CustomerBookingCard({ booking: b }: { booking: CustomerBooking }) {
  const { t, lang } = useI18n();
  const [open, setOpen] = useState<'details' | 'cancel' | 'review' | null>(null);
  const close = () => setOpen(null);
  const cancel = useSave(cancelBooking, { success: t.app.bookings.cancelled, onSuccess: close });

  const upcoming = isUpcoming(b);
  const canCancel = upcoming && Date.parse(b.cancelUntil) > Date.now();
  const limit = zonedNow(new Date(b.cancelUntil), b.timeZone);

  return (
    <article className="rounded-card bg-white p-5 shadow-card sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2 className="text-xl first-letter:uppercase">
          {formatDay(b.date, lang)}, {b.startsAt}
        </h2>
        <StatusBadge status={b.status} />
      </div>
      <p className="mt-3">
        <span className="font-bold">{b.businessName}</span>
        <br />
        {b.serviceName} {t.account.with(b.dogName, t.app.dogs.species[b.dogSpecies])}
      </p>
      {b.status === 'confirmed' && !upcoming && <p className="mt-2 text-[15px] text-soft">{t.app.bookings.awaiting}</p>}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <p className="mr-auto text-lg font-bold tabular-nums">{formatPrice(b.priceCents, lang)}</p>
        <Button variant="soft" onClick={() => setOpen('details')}>
          {t.app.bookings.details}
        </Button>
        {b.status === 'completed' && !b.reviewed && <Button onClick={() => setOpen('review')}>{t.app.bookings.review}</Button>}
      </div>

      <Dialog
        open={open === 'details'}
        onOpenChange={(o) => !o && close()}
        title={t.app.bookings.detailsTitle}
        footer={
          <div className="flex flex-wrap gap-2 *:flex-1">
            {canCancel && (
              <Button size="lg" variant="outline" className="text-danger" onClick={() => setOpen('cancel')}>
                {t.app.bookings.cancel}
              </Button>
            )}
            {b.businessPublished && (
              <ButtonLink size="lg" to={`/negocio/${b.businessSlug}`}>
                {upcoming ? t.account.seeBusiness : t.app.bookings.again}
              </ButtonLink>
            )}
            {!canCancel && !b.businessPublished && (
              <Button size="lg" onClick={close}>
                {t.common.close}
              </Button>
            )}
          </div>
        }
      >
        <StatusBadge status={b.status} />
        <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2.5 *:even:text-right *:even:font-semibold *:odd:text-soft">
          <dt>{t.booking.business}</dt>
          <dd>{b.businessName}</dd>
          <dt>{t.business.location}</dt>
          <dd>{b.businessAddress}</dd>
          {b.businessPhone && (
            <>
              <dt>{t.account.phone}</dt>
              <dd>
                <a href={`tel:${b.businessPhone.replaceAll(' ', '')}`} className="underline underline-offset-4">
                  {b.businessPhone}
                </a>
              </dd>
            </>
          )}
          <dt>{t.booking.service}</dt>
          <dd>{b.serviceName}</dd>
          <dt>{t.app.booking.dog}</dt>
          <dd>
            {b.dogName}, {t.app.dogs.species[b.dogSpecies].toLowerCase()}
          </dd>
          <dt>{t.booking.date}</dt>
          <dd className="first-letter:uppercase">{formatDay(b.date, lang)}</dd>
          <dt>{t.booking.time}</dt>
          <dd className="tabular-nums">
            {b.startsAt} – {b.endsAt}
          </dd>
          <dt>{t.booking.duration}</dt>
          <dd>{formatDuration((toMinutes(b.endsAt) - toMinutes(b.startsAt) + 1440) % 1440)}</dd>
          <dt>{t.booking.price}</dt>
          <dd>{formatPrice(b.priceCents, lang)}</dd>
        </dl>
        {b.notes && <p className="mt-4 rounded-control bg-paper p-4 text-[15px] [overflow-wrap:anywhere]">{b.notes}</p>}
        <p className="mt-4 text-[15px] text-soft">
          {b.status === 'cancelled'
            ? b.cancelledBy === 'business'
              ? t.app.bookings.byBusiness
              : t.app.bookings.byCustomer
            : canCancel
              ? t.app.bookings.cancelUntil(`${formatDay(limit.date, lang, { day: 'numeric', month: 'long' })}, ${limit.time}`)
              : upcoming
                ? t.app.bookings.cancelClosed
                : ''}
        </p>
      </Dialog>

      <ConfirmDialog
        open={open === 'cancel'}
        onClose={close}
        onConfirm={() => cancel.mutate(b.id)}
        busy={cancel.isPending}
        title={t.app.bookings.cancelTitle}
        confirmLabel={t.app.bookings.cancel}
        cancelLabel={t.app.bookings.keep}
      >
        <p className="font-bold first-letter:uppercase">
          {formatDay(b.date, lang)}, {b.startsAt}
        </p>
        <p>
          {b.businessName}, {b.serviceName}
        </p>
        <p className="mt-3 text-soft">{t.app.bookings.cancelText}</p>
      </ConfirmDialog>
      {open === 'review' && <ReviewDialog booking={b} onClose={close} />}
    </article>
  );
}
