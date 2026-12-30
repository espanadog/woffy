import { ExternalLink, Globe, Mail, MapPin, MessageSquareText, Phone, SearchX, Star } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { BookingDialog, type BookingRequest } from '@/components/booking/BookingDialog';
import { PhotoPlaceholder, Rating, useCategoryName } from '@/components/business/BusinessCard';
import { OpenStatus } from '@/components/business/OpenStatus';
import { WeeklyHours } from '@/components/business/WeeklyHours';
import { AdmittedPets } from '@/components/dogs/species';
import { CategoryTile } from '@/components/map/category';
import { ClaimSection } from '@/components/map/ClaimSection';
import { VerifiedBadge } from '@/components/map/MapCard';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { EmptyState, ErrorState, Notice, Skeleton } from '@/components/ui/Feedback';
import { Seo } from '@/components/ui/Seo';
import { useI18n } from '@/contexts/I18nContext';
import { useBusiness } from '@/hooks/queries';
import { isDemo } from '@/lib/supabase/client';
import { cn } from '@/lib/utils/cn';
import { formatDay, formatDuration, formatPrice } from '@/lib/utils/time';
import type { Business, Service, Tariff } from '@/types/domain';

function Gallery({ business }: { business: Business }) {
  const { t } = useI18n();
  const [active, setActive] = useState<number | null>(null);
  const photos = business.gallery;
  if (!photos.length) return business.claimStatus === 'unclaimed' ? <CategoryTile slug={business.categorySlug} className="h-44 rounded-card lg:h-56 [&>svg]:size-16" /> : <PhotoPlaceholder className="h-56 rounded-card lg:h-72" />;

  return (
    <>
      <div
        className={cn(
          'no-bar -mx-5 flex snap-x snap-mandatory overflow-x-auto sm:mx-0 sm:grid sm:h-[380px] sm:gap-2 sm:overflow-hidden sm:rounded-card lg:h-[460px]',
          photos.length === 2 && 'sm:grid-cols-[1.4fr_1fr]',
          photos.length >= 3 && 'sm:grid-cols-[1.7fr_1fr] sm:grid-rows-2',
        )}
      >
        {photos.map((src, i) => (
          <button
            key={src}
            type="button"
            aria-label={t.business.openPhoto(i + 1)}
            onClick={() => setActive(i)}
            className={cn(
              'group h-[300px] w-full shrink-0 snap-center overflow-hidden sm:h-auto sm:min-h-0',
              i === 0 && photos.length >= 3 && 'sm:row-span-2',
            )}
          >
            <img
              src={src}
              alt={t.business.photoAlt(business.name, i + 1)}
              className="size-full object-cover transition-opacity group-hover:opacity-90"
            />
          </button>
        ))}
      </div>
      <Dialog
        open={active !== null}
        onOpenChange={(o) => !o && setActive(null)}
        title={active === null ? '' : t.business.photoAlt(business.name, active + 1)}
        variant="photo"
      >
        {active !== null && (
          <img src={photos[active]} alt="" className="mx-auto max-h-[76dvh] rounded-control object-contain" />
        )}
      </Dialog>
    </>
  );
}

function Services({ business, onBook }: { business: Business; onBook: (s: Service) => void }) {
  const { t, lang } = useI18n();
  const active = business.services;
  return (
    <section>
      <h2 className="text-2xl">{t.business.services}</h2>
      {active.length === 0 && <p className="mt-3 text-soft">{t.business.noServices}</p>}
      <ul className="mt-3 divide-y divide-line">
        {active.map((s) => (
          <li key={s.id} className="flex items-center justify-between gap-4 py-5">
            <div className="min-w-0">
              <h3 className="text-lg tracking-tight">{s.name}</h3>
              <p className="mt-1 text-[15px] text-soft">{s.description}</p>
              <AdmittedPets species={s.species} className="mt-1.5 text-[15px]" />
              <p className="mt-2 text-[15px] tabular-nums">
                <span className="font-bold">
                  {s.sizes.length ? t.app.booking.fromPrice(formatPrice(s.priceCents, lang)) : formatPrice(s.priceCents, lang)}
                </span>
                {!s.sizes.length && <span className="ml-3 text-soft">{formatDuration(s.durationMinutes)}</span>}
              </p>
              {s.sizes.length > 0 && (
                <ul className="mt-1.5 grid max-w-sm gap-1 text-[15px]">
                  {s.sizes.map((z) => (
                    <li key={z.size} className="grid grid-cols-[84px_64px_1fr] tabular-nums">
                      <span>{t.account.sizes[z.size]}</span>
                      <span className="font-semibold">{formatPrice(z.priceCents, lang)}</span>
                      <span className="text-soft">{formatDuration(z.durationMinutes)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <Button variant="soft" aria-label={`${t.business.bookService}: ${s.name}`} onClick={() => onBook(s)}>
              {t.business.bookService}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

const pickSize = (value: string | null): Tariff | undefined =>
  value === 'small' || value === 'medium' || value === 'large' || value === 'cat' ? value : undefined;

function Loading() {
  return (
    <div className="wrap grid gap-6 py-8">
      <Skeleton className="h-72 rounded-card lg:h-[460px]" />
      <Skeleton className="h-10 w-2/3 max-w-md" />
      <Skeleton className="h-40" />
    </div>
  );
}

export default function BusinessPage() {
  const { t, lang } = useI18n();
  const { slug = '' } = useParams();
  const [query, setQuery] = useSearchParams();
  const categoryName = useCategoryName();
  const { data: business, isPending, isError, refetch } = useBusiness(slug);
  const [request, setRequest] = useState<BookingRequest | null>(null);

  // Al volver de iniciar sesión, la reserva continúa con la hora ya elegida.
  const resumed = business?.services.find((s) => s.id === query.get('servicio'));
  const date = query.get('fecha');
  const size = pickSize(query.get('tamano'));
  const time = query.get('hora');
  useEffect(() => {
    if (!resumed || !date || !time) return;
    setRequest({ service: resumed, date, time, size });
    setQuery({}, { replace: true, preventScrollReset: true });
  }, [resumed, date, time, size, setQuery]);

  if (isPending) return <Loading />;
  if (isError) {
    return (
      <div className="wrap py-16">
        <ErrorState onRetry={() => void refetch()} />
      </div>
    );
  }
  if (!business) {
    return (
      <div className="wrap py-16">
        <Seo title={t.business.notFoundTitle} />
        <EmptyState
          icon={SearchX}
          title={t.business.notFoundTitle}
          text={t.business.notFoundText}
          action={<ButtonLink to="/buscar">{t.business.seeOthers}</ButtonLink>}
        />
      </div>
    );
  }

  const area = `${[business.postalCode, business.city].filter(Boolean).join(' ')}${business.province && business.province !== business.city ? ` (${business.province})` : ''}`;
  const mapUrl =
    business.latitude !== null && business.longitude !== null
      ? `https://www.openstreetmap.org/?mlat=${business.latitude}&mlon=${business.longitude}#map=18/${business.latitude}/${business.longitude}`
      : `https://www.openstreetmap.org/search?query=${encodeURIComponent(
          // La dirección de muestra no existe: se abre solo la ciudad.
          isDemo ? `${business.city}, ${business.province}` : `${business.address}, ${area}`,
        )}`;
  /** Ficha informativa: aparece en el mapa, pero no ofrece servicios con reserva. */
  const listed = business.services.length === 0;
  const unclaimed = business.claimStatus === 'unclaimed';
  const canBook = business.services.length > 0 && business.status === 'published';

  return (
    <>
      <Seo
        title={`${business.name}, ${categoryName(business.categorySlug)}`}
        description={t.business.seoDescription(business.name, business.city)}
      />
      <article className="wrap pb-12 sm:pt-6 lg:pb-24">
        <Gallery business={business} />

        <div className="mt-7 grid gap-10 lg:mt-10 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-16">
          <div className="grid content-start gap-10">
            <header>
              <div className="flex items-center gap-4">
                {business.logoUrl && <img src={business.logoUrl} alt="" className="size-16 rounded-control bg-white object-cover shadow-card lg:size-20" />}
                <h1 className="min-w-0 text-4xl tracking-[-0.04em] [overflow-wrap:anywhere] lg:text-5xl">{business.name}</h1>
              </div>
              {business.tagline && <p className="mt-4 max-w-[34ch] text-xl leading-snug font-semibold text-forest [overflow-wrap:anywhere] lg:text-2xl">{business.tagline}</p>}
              <p className="mt-3 text-lg">
                {categoryName(business.categorySlug)}, {business.city}
              </p>
              {business.verified && (
                <p className="mt-1.5">
                  <VerifiedBadge />
                </p>
              )}
              {!(listed && business.rating === null) && (
                <p className="mt-1">
                  <Rating business={business} />
                </p>
              )}
              {!(listed && business.hours.length === 0) && (
                <div className="mt-3">
                  <OpenStatus business={business} />
                </div>
              )}
              {business.status === 'draft' && <Notice tone="warn" className="mt-5" title={t.app.pro.draft}>{t.app.pro.draftText}</Notice>}
            </header>

            {business.description && (
              <section>
                <h2 className="text-2xl">{t.business.about}</h2>
                <p className="mt-3 max-w-[65ch] text-[17px] whitespace-pre-line">{business.description}</p>
              </section>
            )}

            {listed ? (
              <Notice title={t.map.noBookingTitle}>
                <p>{unclaimed ? t.map.noBookingText : t.map.noBookingOwned}</p>
              </Notice>
            ) : (
              <Services business={business} onBook={(service) => setRequest({ service })} />
            )}

            {/* Solo opina quien ha tenido una cita: sin reservas no hay nada que enseñar. */}
            {!(listed && business.reviews.length === 0) && (
              <section>
                <h2 className="text-2xl">{t.business.reviewsTitle}</h2>
                {business.reviews.length === 0 ? (
                  <div className="mt-4 flex items-start gap-3 text-soft">
                    <MessageSquareText className="mt-0.5 size-5 shrink-0 text-forest" aria-hidden />
                    <p>
                      <span className="font-semibold text-ink">{t.business.noReviews}.</span> {t.business.reviewsEmpty}
                    </p>
                  </div>
                ) : (
                  <ul className="mt-4 grid gap-4">
                    {business.reviews.map((r) => (
                      <li key={r.id} className="border-b border-line pb-4 last:border-0">
                        <p className="flex flex-wrap items-center gap-x-3">
                          <span className="font-bold">{r.author}</span>
                          <span role="img" aria-label={t.app.bookings.stars(r.rating)} className="flex text-forest">
                            {Array.from({ length: 5 }, (_, i) => (
                              <Star key={i} aria-hidden className={cn('size-4', i < r.rating ? 'fill-current' : 'opacity-35')} />
                            ))}
                          </span>
                          <span className="text-sm text-soft">
                            {formatDay(r.createdAt.slice(0, 10), lang, { day: 'numeric', month: 'long', year: 'numeric' })}
                          </span>
                        </p>
                        {r.comment && <p className="mt-1.5 whitespace-pre-line [overflow-wrap:anywhere]">{r.comment}</p>}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}
            {unclaimed && <ClaimSection business={business} />}
          </div>

          <aside className="grid content-start gap-8 lg:sticky lg:top-24 lg:self-start">
            {canBook && (
              <div className="hidden rounded-card bg-white p-6 shadow-card lg:block">
                <p className="text-soft">{t.business.nextSlot}</p>
                <p className="mt-1 text-xl font-bold tracking-tight first-letter:uppercase">
                  {business.nextSlot
                    ? `${formatDay(business.nextSlot.date, lang)}, ${business.nextSlot.time}`
                    : t.business.noSlots}
                </p>
                <Button size="lg" className="mt-5 w-full" onClick={() => setRequest({})}>
                  {t.business.book}
                </Button>
              </div>
            )}
            {!(listed && business.hours.length === 0) && (
              <section>
                <h2 className="mb-3 text-xl">{t.business.hours}</h2>
                <WeeklyHours hours={business.hours} timeZone={business.timeZone} />
              </section>
            )}
            <section>
              <h2 className="mb-3 text-xl">{t.business.location}</h2>
              <p className="flex gap-2.5">
                <MapPin className="mt-0.5 size-5 shrink-0 text-forest" aria-hidden />
                <span>
                  {[business.address, business.neighborhood].filter(Boolean).join(', ')}
                  <br />
                  {area}
                </span>
              </p>
              <a
                href={mapUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-1 inline-flex min-h-11 items-center gap-2 font-semibold text-forest underline underline-offset-4"
              >
                {t.business.openMap}
                <ExternalLink className="size-4" aria-hidden />
              </a>
              {business.latitude !== null && business.longitude !== null && (
                <Link
                  to="/mapa"
                  state={{ focus: { lat: business.latitude, lng: business.longitude } }}
                  className="flex min-h-11 items-center font-semibold text-forest underline underline-offset-4"
                >
                  {t.map.seeOnMap}
                </Link>
              )}
            </section>
            {(business.phone || business.email || business.website) && (
              <section>
                <h2 className="mb-3 text-xl">{t.business.contact}</h2>
                {business.phone && (
                  <a href={`tel:${business.phone.replaceAll(' ', '')}`} className="mb-1 flex min-h-11 items-center gap-2.5 font-semibold underline underline-offset-4">
                    <Phone className="size-5 shrink-0 text-forest" aria-hidden />
                    {business.phone}
                  </a>
                )}
                {business.email && (
                <p className="flex gap-2.5 [overflow-wrap:anywhere]">
                  <Mail className="mt-0.5 size-5 shrink-0 text-forest" aria-hidden />
                  {isDemo ? (
                    business.email
                  ) : (
                    <a href={`mailto:${business.email}`} className="underline underline-offset-4">
                      {business.email}
                    </a>
                  )}
                </p>
                )}
                {business.website && (
                  <a href={business.website} target="_blank" rel="noreferrer nofollow" className="mt-1 flex min-h-11 items-center gap-2.5 font-semibold underline underline-offset-4 [overflow-wrap:anywhere]">
                    <Globe className="size-5 shrink-0 text-forest" aria-hidden />
                    {business.website.replace(/^https?:\/\/(www\.)?/, '')}
                  </a>
                )}
              </section>
            )}
            {business.source !== 'owner' && (
              <p className="border-t border-line pt-4 text-sm text-soft">
                {t.map.sources[business.source]}{' '}
                {business.lastCheckedAt && t.map.checked(formatDay(business.lastCheckedAt.slice(0, 10), lang, { day: 'numeric', month: 'long', year: 'numeric' }))}{' '}
                {business.sourceUrl && (
                  <a href={business.sourceUrl} target="_blank" rel="noreferrer nofollow" className="underline underline-offset-4">
                    {t.map.sourceLink}
                  </a>
                )}
              </p>
            )}
          </aside>
        </div>
      </article>

      {canBook && (
        <div data-action-bar className="fixed inset-x-0 bottom-(--bottom-bar) z-30 flex items-center gap-4 border-t border-line bg-white px-5 py-2.5 lg:hidden">
          {business.priceFromCents !== null && (
            <p className="leading-tight">
              <span className="block text-[13px] text-soft">{t.common.from}</span>
              <span className="text-lg font-bold">{formatPrice(business.priceFromCents, lang)}</span>
            </p>
          )}
          <Button size="lg" className="flex-1" onClick={() => setRequest({})}>
            {t.business.book}
          </Button>
        </div>
      )}
      <BookingDialog business={business} request={request} onClose={() => setRequest(null)} />
    </>
  );
}
