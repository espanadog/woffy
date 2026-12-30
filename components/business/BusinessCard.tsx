import { Clock, MapPin, Star } from 'lucide-react';
import { Link } from 'react-router';
import { AdmittedPets } from '@/components/dogs/species';
import { LogoMark } from '@/components/layout/Logo';
import { buttonStyles } from '@/components/ui/Button';
import { DemoBadge, Skeleton } from '@/components/ui/Feedback';
import { useI18n } from '@/contexts/I18nContext';
import { useCategories } from '@/hooks/queries';
import { isDemo } from '@/lib/supabase/client';
import { cn } from '@/lib/utils/cn';
import { formatDay, formatPrice } from '@/lib/utils/time';
import type { BusinessSummary } from '@/types/domain';

export function useCategoryName() {
  const { lang } = useI18n();
  const { data = [] } = useCategories();
  return (slug: string) => data.find((c) => c.slug === slug)?.name[lang] ?? '';
}

export function PhotoPlaceholder({ className }: { className?: string }) {
  const { t } = useI18n();
  return (
    <div className={cn('grid place-content-center justify-items-center gap-3 bg-sage text-forest', className)}>
      <LogoMark className="h-14 w-auto opacity-80" />
      <span className="text-sm font-semibold">{t.business.noPhoto}</span>
    </div>
  );
}

export function Rating({ business }: { business: BusinessSummary }) {
  const { t, lang } = useI18n();
  if (business.rating === null) return <span className="text-soft">{t.business.noReviews}</span>;
  return (
    <span className="inline-flex items-center gap-1 font-semibold">
      <Star className="size-4 fill-current text-forest" aria-hidden />
      {business.rating.toLocaleString(lang, { maximumFractionDigits: 1 })}
      <span className="font-normal text-soft">({t.business.reviews(business.reviewCount)})</span>
    </span>
  );
}

export function BusinessCard({ business, cta }: { business: BusinessSummary; cta: 'profile' | 'availability' }) {
  const { t, lang } = useI18n();
  const categoryName = useCategoryName();
  const { nextSlot } = business;
  const distanceText = () => {
    const km = business.distanceKm;
    // Sin punto exacto, la distancia se mide al centro del municipio: de cerca no diría nada útil.
    if (km == null || (!business.exactLocation && km < 5)) return null;
    return km < 1 ? t.search.lessThanKm : t.search.distance(km.toLocaleString(lang, { maximumFractionDigits: km < 10 ? 1 : 0 }));
  };
  const distance = distanceText();

  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-card bg-white shadow-card transition-shadow duration-200 hover:shadow-float">
      <div className="relative aspect-[4/3] overflow-hidden bg-sage">
        {business.coverUrl ? (
          <img
            src={business.coverUrl}
            alt=""
            loading="lazy"
            decoding="async"
            className="size-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
          />
        ) : (
          <PhotoPlaceholder className="size-full" />
        )}
        {isDemo && <DemoBadge className="absolute top-3.5 left-3.5" />}
      </div>
      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h3 className="text-xl">{business.name}</h3>
            <p className="mt-1 text-[15px] text-soft">{categoryName(business.categorySlug)}</p>
          </div>
          {business.priceFromCents !== null && (
            <p className="shrink-0 text-right leading-tight">
              <span className="block text-[13px] text-soft">{t.common.from}</span>
              <span className="text-lg font-bold tabular-nums">{formatPrice(business.priceFromCents, lang)}</span>
            </p>
          )}
        </div>
        <ul className="mt-4 mb-5 grid gap-1.5 text-[15px]">
          <li className="flex items-center gap-2">
            <MapPin className="size-4 shrink-0 text-forest" aria-hidden />
            <span>
              {[business.neighborhood, business.city].filter(Boolean).join(', ')}
              {distance && <span className="text-soft">. {distance}</span>}
            </span>
          </li>
          <li>
            <AdmittedPets species={business.species} className="gap-2" />
          </li>
          <li className="flex items-center gap-2">
            <Clock className="size-4 shrink-0 text-forest" aria-hidden />
            {nextSlot
              ? `${t.business.nextSlot}: ${formatDay(nextSlot.date, lang, { weekday: 'short', day: 'numeric', month: 'short' })}, ${nextSlot.time}`
              : t.business.noSlots}
          </li>
          <li className="flex items-center gap-2">
            <Star className="size-4 shrink-0 text-forest" aria-hidden />
            <Rating business={business} />
          </li>
        </ul>
        {/* El enlace cubre toda la tarjeta para que sea fácil de tocar. */}
        <Link
          to={`/negocio/${business.slug}`}
          aria-label={`${cta === 'availability' ? t.business.viewAvailability : t.business.viewProfile}: ${business.name}`}
          className={cn(buttonStyles({ variant: 'soft' }), 'mt-auto after:absolute after:inset-0')}
        >
          {cta === 'availability' ? t.business.viewAvailability : t.business.viewProfile}
        </Link>
      </div>
    </article>
  );
}

export function BusinessCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-card bg-white shadow-card">
      <Skeleton className="aspect-[4/3] rounded-none" />
      <div className="grid gap-3 p-5">
        <Skeleton className="h-6 w-2/3" />
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-11" />
      </div>
    </div>
  );
}
