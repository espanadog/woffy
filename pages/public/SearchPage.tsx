import { LocateFixed, SearchX, SlidersHorizontal, Store } from 'lucide-react';
import { useEffect, useState } from 'react';
import { BusinessCard, BusinessCardSkeleton } from '@/components/business/BusinessCard';
import { ExploreTabs } from '@/components/map/ExploreTabs';
import { PlacePicker } from '@/components/business/PlacePicker';
import { useToast } from '@/contexts/ToastContext';
import { toAppError } from '@/services/errors';
import { locate } from '@/services/location';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { EmptyState, ErrorState } from '@/components/ui/Feedback';
import { SelectField } from '@/components/ui/Field';
import { Seo } from '@/components/ui/Seo';
import { useI18n } from '@/contexts/I18nContext';
import { useBusinessSearch, useBookableCategories, useNeighborhoods } from '@/hooks/queries';
import { RADII, useSearchFilters } from '@/hooks/useSearchFilters';
import { cn } from '@/lib/utils/cn';
import { BOOKING_HORIZON_DAYS, zonedNow, shiftDay } from '@/lib/utils/time';
import type { SortKey } from '@/types/domain';

type Filters = ReturnType<typeof useSearchFilters>;

/** Aplica el precio con una pequeña espera, para no buscar con cada tecla. */
function PriceInput({ filters, field, label, placeholder }: { filters: Filters; field: 'min' | 'max'; label: string; placeholder: string }) {
  const applied = filters.get(field);
  const [draft, setDraft] = useState(applied);
  const { set } = filters;

  useEffect(() => setDraft(applied), [applied]);
  useEffect(() => {
    if (draft === applied) return;
    const timer = setTimeout(() => set(field, draft), 350);
    return () => clearTimeout(timer);
    // `set` cambia en cada render, pero siempre actúa sobre la URL vigente.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, applied, field]);

  return (
    <div className="relative min-w-0 flex-1">
      <input
        aria-label={label}
        inputMode="numeric"
        placeholder={placeholder}
        value={draft}
        onChange={(e) => setDraft(e.target.value.replace(/\D/g, '').slice(0, 4))}
        className="min-h-12 w-full rounded-control border border-line bg-white pr-7 pl-3.5 text-base placeholder:text-soft hover:border-forest/50"
      />
      <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-soft">€</span>
    </div>
  );
}

function FilterFields({ filters }: { filters: Filters }) {
  const { t, lang } = useI18n();
  const { data: categories = [] } = useBookableCategories();
  const { data: neighborhoods = [] } = useNeighborhoods(filters.city, filters.province);
  const { get, set } = filters;
  const today = zonedNow().date;
  const customDate = /^\d/.test(get('cuando'));
  return (
    <>
      <div className="grid content-start gap-2">
        <PlacePicker
          label={t.search.location}
          placeholder={t.search.allCountry}
          value={filters.nearMe ? t.search.nearMe : filters.city}
          onPick={filters.setPlace}
          onLocate={filters.setNearMe}
          onClear={filters.clearPlace}
        />
      </div>
      {(filters.city || filters.nearMe) && (
        <SelectField label={t.search.radius} value={filters.radius ?? ''} onChange={(e) => set('radio', e.target.value)}>
          {!filters.nearMe && <option value="">{t.search.onlyCity}</option>}
          {RADII.map((km) => (
            <option key={km} value={km}>
              {t.search.within(km)}
            </option>
          ))}
        </SelectField>
      )}
      {filters.city && filters.radius === undefined && neighborhoods.length > 1 && (
        <SelectField label={t.search.neighborhood} value={get('barrio')} onChange={(e) => set('barrio', e.target.value)}>
          <option value="">{t.search.allNeighborhoods}</option>
          {neighborhoods.map((n) => (
            <option key={n}>{n}</option>
          ))}
        </SelectField>
      )}
      <SelectField
        label={t.search.pet}
        value={get('mascota')}
        onChange={(e) => {
          // El adiestramiento es solo para perros: con gatos no tendría resultados.
          const admitted = e.target.value !== 'gato' || categories.find((c) => c.slug === get('categoria'))?.species.includes('cat');
          filters.setPet(e.target.value, !admitted);
        }}
      >
        <option value="">{t.search.anyPet}</option>
        <option value="perro">{t.app.dogs.species.dog}</option>
        <option value="gato">{t.app.dogs.species.cat}</option>
      </SelectField>
      <SelectField label={t.search.category} value={get('categoria')} onChange={(e) => set('categoria', e.target.value)}>
        <option value="">{t.search.allCategories}</option>
        {categories.filter((c) => get('mascota') !== 'gato' || c.species.includes('cat')).map((c) => (
          <option key={c.slug} value={c.slug}>
            {c.name[lang]}
          </option>
        ))}
      </SelectField>
      <div className="grid content-start gap-2">
        <SelectField
          label={t.search.availability}
          value={customDate ? 'fecha' : get('cuando')}
          onChange={(e) => set('cuando', e.target.value === 'fecha' ? shiftDay(today, 1) : e.target.value)}
        >
          <option value="">{t.search.anyDay}</option>
          <option value="hoy">{t.search.today}</option>
          <option value="manana">{t.search.tomorrow}</option>
          <option value="semana">{t.search.week}</option>
          <option value="fecha">{t.search.pickDate}</option>
        </SelectField>
        {customDate && (
          <input
            type="date"
            aria-label={t.search.date}
            min={today}
            max={shiftDay(today, BOOKING_HORIZON_DAYS)}
            value={get('cuando')}
            onChange={(e) => e.target.value && set('cuando', e.target.value)}
            className="min-h-12 w-full min-w-0 rounded-control border border-line bg-white px-3.5 text-base"
          />
        )}
      </div>
      <fieldset className="min-w-0">
        <legend className="mb-1.5 text-sm font-semibold">{t.search.price}</legend>
        <div className="flex gap-2">
          <PriceInput filters={filters} field="min" label={t.search.minPrice} placeholder={t.search.min} />
          <PriceInput filters={filters} field="max" label={t.search.maxPrice} placeholder={t.search.max} />
        </div>
      </fieldset>
      <SelectField label={t.search.rating} value={get('valoracion')} onChange={(e) => set('valoracion', e.target.value)}>
        <option value="">{t.search.anyRating}</option>
        {[4.5, 4, 3].map((n) => (
          <option key={n} value={n}>
            {t.search.ratingFrom(n)}
          </option>
        ))}
      </SelectField>
    </>
  );
}

export default function SearchPage() {
  const { t } = useI18n();
  const filters = useSearchFilters();
  const [open, setOpen] = useState(false);
  const { data, isError, isPlaceholderData, refetch } = useBusinessSearch(filters.params, filters.ready);
  const toast = useToast();
  const shareLocation = () =>
    locate().then(filters.setNearMe, (e: unknown) => toast(t.app.errors[toAppError(e).code], 'error'));
  const title = filters.nearMe ? t.search.titleNear : filters.city ? t.search.titleIn(filters.city) : t.search.title;
  const hasPlace = filters.nearMe || filters.city !== '';
  const count = data?.length ?? 0;

  return (
    <>
      <Seo title={hasPlace ? title : t.meta.search} description={t.meta.searchDescription} />
      <div className="wrap py-8 lg:py-12">
        <ExploreTabs className="mb-6 sm:inline-flex" />
        <h1 className="section-title">{title}</h1>

        <div className={cn('mt-8 hidden items-start gap-3 lg:grid', 'grid-cols-4')}>
          <FilterFields filters={filters} />
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-3 lg:mt-7">
          <Button variant="outline" className="min-h-12 lg:hidden" onClick={() => setOpen(true)}>
            <SlidersHorizontal className="size-4" aria-hidden />
            {filters.activeCount ? t.search.filtersActive(filters.activeCount) : t.search.filters}
          </Button>
          <p aria-live="polite" className="order-last w-full font-bold lg:order-none lg:w-auto">
            {filters.needsLocation ? '' : data ? t.search.results(count) : t.common.loading}
          </p>
          {filters.activeCount > 0 && (
            <Button variant="ghost" className="hidden text-forest lg:inline-flex" onClick={filters.clear}>
              {t.search.clear}
            </Button>
          )}
          <SelectField
            label={t.search.sort}
            hideLabel
            className="ml-auto w-[190px]"
            value={filters.params.sort}
            onChange={(e) => filters.set('orden', e.target.value === (filters.params.near ? 'cercania' : 'recomendados') ? '' : e.target.value)}
          >
            {(Object.keys(t.search.sortOptions) as SortKey[]).filter((k) => k !== 'cercania' || filters.params.near).map((k) => (
              <option key={k} value={k}>
                {t.search.sortOptions[k]}
              </option>
            ))}
          </SelectField>
        </div>

        <div className="mt-6">
          {filters.needsLocation ? (
            <EmptyState
              icon={LocateFixed}
              title={t.search.titleNear}
              text={t.search.needLocation}
              action={<Button onClick={() => void shareLocation()}>{t.search.retryLocation}</Button>}
            />
          ) : isError ? (
            <ErrorState onRetry={() => void refetch()} />
          ) : data && count === 0 && filters.activeCount === 0 ? (
            <EmptyState
              icon={Store}
              title={t.search.emptyMarketTitle}
              text={t.search.emptyMarketText}
              action={<ButtonLink to="/profesionales">{t.home.proCta}</ButtonLink>}
            />
          ) : data && count === 0 ? (
            <EmptyState
              icon={SearchX}
              title={t.search.emptyTitle}
              text={filters.params.minRating ? t.search.emptyRating : t.search.emptyText}
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  {hasPlace && (filters.radius ?? 0) < 50 && (
                    <Button onClick={() => filters.set('radio', '50')}>{t.search.widen}</Button>
                  )}
                  <Button variant="outline" onClick={filters.clear}>
                    {t.search.clear}
                  </Button>
                </div>
              }
            />
          ) : (
            <ul className={cn('grid gap-5 transition-opacity sm:grid-cols-2 lg:grid-cols-3 lg:gap-6', isPlaceholderData && 'opacity-60')}>
              {(data ?? Array.from({ length: 6 }, () => null)).map((b, i) => (
                <li key={b?.id ?? i}>{b ? <BusinessCard business={b} cta="availability" /> : <BusinessCardSkeleton />}</li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={t.search.filters}
        footer={
          <div className="flex gap-2">
            <Button size="lg" variant="outline" onClick={filters.clear} disabled={!filters.activeCount}>
              {t.search.clear}
            </Button>
            <Button size="lg" className="flex-1 px-3" onClick={() => setOpen(false)}>
              {t.search.show(count)}
            </Button>
          </div>
        }
      >
        <div className="grid gap-5">
          <FilterFields filters={filters} />
        </div>
      </Dialog>
    </>
  );
}
