import { List, LoaderCircle, LocateFixed, Map as MapIcon, MapPinPlus, Minus, Plus, RotateCw, Store } from 'lucide-react';
import { lazy, Suspense, useCallback, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { CategoryChips } from '@/components/map/CategoryChips';
import { ExploreTabs } from '@/components/map/ExploreTabs';
import type { MapHandle, MapView } from '@/components/map/MapCanvas';
import { MapCard } from '@/components/map/MapCard';
import { MapSearch } from '@/components/map/MapSearch';
import { Button, ButtonLink } from '@/components/ui/Button';
import { EmptyState, ErrorState, Notice, Skeleton } from '@/components/ui/Feedback';
import { Seo } from '@/components/ui/Seo';
import { useI18n } from '@/contexts/I18nContext';
import { useToast } from '@/contexts/ToastContext';
import { useMapBusinesses } from '@/hooks/map';
import { boundsAround, centerOf, contains, distanceKm, SPAIN, type Bounds } from '@/lib/map/geo';
import { isDemo } from '@/lib/supabase/client';
import { cn } from '@/lib/utils/cn';
import { toAppError } from '@/services/errors';
import { currentPosition, locate } from '@/services/location';
import type { MapItem, Point } from '@/types/domain';

const MapCanvas = lazy(() => import('@/components/map/MapCanvas'));

const PAGE = 20;
/** Vista de esta visita. Vive en memoria: al volver de una ficha, el mapa sigue donde estaba. */
const remembered: { view: MapView | null; selected: MapItem | null } = { view: null, selected: null };

const pill = 'pointer-events-auto inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-4 font-semibold shadow-float';

export default function MapPage() {
  const { t } = useI18n();
  const toast = useToast();
  const [query, setQuery] = useSearchParams();
  const focus = (useLocation().state as { focus?: Point } | null)?.focus;
  const categories = useMemo(() => (query.get('categorias') ?? '').split(',').filter(Boolean), [query]);

  const map = useRef<MapHandle>(null);
  const list = useRef<HTMLDivElement>(null);
  const [initial] = useState(() => (focus ? { center: focus, zoom: 16 } : (remembered.view ?? SPAIN)));
  const [bounds, setBounds] = useState<Bounds | null>(null);
  const [selected, setSelected] = useState<MapItem | null>(focus ? null : remembered.selected);
  const [stack, setStack] = useState<string[] | null>(null);
  const [mode, setMode] = useState<'map' | 'list'>('map');
  const [shown, setShown] = useState(PAGE);
  const [noMap, setNoMap] = useState(false);
  const [simple, setSimple] = useState(false);
  const [user, setUser] = useState<Point | null>(currentPosition);
  const [locating, setLocating] = useState(false);

  const { data, isError, isFetching, isPending, refetch } = useMapBusinesses(bounds, categories);
  const listing = noMap || mode === 'list';

  // La respuesta cubre algo más que la pantalla: la lista enseña solo lo que se ve.
  const visible = useMemo(() => {
    if (!data || !bounds) return [];
    const from = user && contains(bounds, user) ? user : centerOf(bounds);
    return data.items.filter((i) => contains(bounds, i)).sort((a, b) => distanceKm(a, from) - distanceKm(b, from));
  }, [data, bounds, user]);
  const rows = stack ? visible.filter((i) => stack.includes(i.id)) : visible;
  const total = data?.groups.length ? data.total : visible.length;

  const select = useCallback((item: MapItem | null) => {
    remembered.selected = item;
    setSelected(item);
    if (item) list.current?.querySelector(`[data-row="${item.id}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, []);
  const onView = useCallback((view: MapView) => {
    remembered.view = view;
    setBounds(view.bounds);
    setStack(null);
    setShown(PAGE);
  }, []);
  const goTo = (point: Point, zoom: number) => {
    if (noMap) setBounds(boundsAround(point, zoom));
    else map.current?.goTo(point, zoom);
  };
  const pickRow = (item: MapItem) => {
    select(item);
    setMode('map');
    map.current?.focus(item, item.exact ? 15 : 13);
  };
  const setCategories = (next: string[]) => {
    setStack(null);
    setShown(PAGE);
    if (selected && next.length && !next.includes(selected.categorySlug)) select(null);
    setQuery(next.length ? { categorias: next.join(',') } : {}, { replace: true, preventScrollReset: true });
  };
  const locateMe = async () => {
    setLocating(true);
    try {
      const point = await locate();
      setUser(point);
      goTo(point, 13);
    } catch (e) {
      toast(t.app.errors[toAppError(e).code], 'error');
    } finally {
      setLocating(false);
    }
  };

  const suggest = (
    <Link to="/proponer-negocio" className="inline-flex min-h-11 items-center gap-2 font-semibold text-forest underline underline-offset-4">
      <MapPinPlus className="size-5" aria-hidden />
      {t.map.suggest.link}
    </Link>
  );
  const emptyText = categories.length ? t.map.emptyFilter : t.map.emptyText;
  const empty = data !== undefined && !isFetching && total === 0;

  return (
    <>
      <Seo title={t.map.title} description={t.map.description} />
      <div className="absolute inset-0 overflow-hidden lg:left-[420px]">
        {!noMap && (
          <Suspense fallback={<div className="absolute inset-0 bg-[#cfe0dc]" />}>
            <MapCanvas
              ref={map}
              view={initial}
              items={data?.items ?? []}
              groups={data?.groups ?? []}
              selected={selected}
              user={user}
              onSelect={select}
              onStack={(items) => {
                setStack(items.map((i) => i.id));
                setMode('list');
              }}
              onView={onView}
              onBase={(base) => setSimple(base === 'simple')}
              onUnavailable={() => {
                setNoMap(true);
                setBounds(remembered.view?.bounds ?? (focus ? boundsAround(focus, 13) : SPAIN));
              }}
            />
          </Suspense>
        )}

        {!noMap && (
          <div className={cn('absolute right-3 z-10 gap-2 lg:top-4 lg:right-4 lg:grid', listing ? 'hidden' : 'top-[178px] grid')}>
            <button type="button" aria-label={t.map.near} disabled={locating} onClick={() => void locateMe()} className="grid size-11 place-items-center rounded-control bg-white text-forest shadow-card hover:bg-sage disabled:opacity-60">
              <LocateFixed className={cn('size-5', locating && 'animate-pulse')} />
            </button>
            <button type="button" aria-label={t.map.zoomIn} onClick={() => map.current?.zoomBy(1)} className="hidden size-11 place-items-center rounded-control bg-white shadow-card hover:bg-sage lg:grid">
              <Plus className="size-5" />
            </button>
            <button type="button" aria-label={t.map.zoomOut} onClick={() => map.current?.zoomBy(-1)} className="hidden size-11 place-items-center rounded-control bg-white shadow-card hover:bg-sage lg:grid">
              <Minus className="size-5" />
            </button>
          </div>
        )}
      </div>

      {/* Escritorio: panel lateral. Móvil: buscador sobre el mapa y, al pedirla, la lista a pantalla completa. */}
      <section
        aria-label={t.map.title}
        className={cn(
          'pointer-events-none absolute inset-0 z-20 flex flex-col lg:pointer-events-auto lg:right-auto lg:w-[420px] lg:border-r lg:border-line lg:bg-paper',
          listing && 'pointer-events-auto bg-paper',
        )}
      >
        <div className={cn('relative z-10 shrink-0 pt-3 lg:px-5 lg:pt-6', listing && 'border-b border-line pb-2 lg:border-0')}>
          <h1 className="sr-only lg:not-sr-only lg:text-3xl lg:tracking-[-0.035em]">{t.map.title}</h1>
          <p className="mt-1 mb-4 hidden text-soft lg:block">{t.map.intro}</p>
          <ExploreTabs className="pointer-events-auto mx-3 mb-2 shadow-card lg:hidden" />
          <div className="mx-3 mb-2 lg:mx-0">
            <MapSearch
              onPlace={(p) => {
                select(null);
                goTo(p, p.zoom);
              }}
              onBusiness={(item) => {
                if (categories.length && !categories.includes(item.categorySlug)) setCategories([]);
                select(item);
                setMode(noMap ? 'list' : 'map');
                goTo(item, item.exact ? 16 : 14);
              }}
            />
          </div>
          <CategoryChips value={categories} onChange={setCategories} />
        </div>

        <div ref={list} className={cn('min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pt-3 pb-24 lg:block lg:px-5 lg:pb-6', !listing && 'hidden')}>
          {noMap && <Notice tone="warn" className="mb-4">{t.map.noMap}</Notice>}
          {isError ? (
            <ErrorState onRetry={() => void refetch()} />
          ) : isPending ? (
            <div className="grid gap-3" aria-label={t.map.loading}>
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-40" />
              ))}
            </div>
          ) : (
            <>
              <div className="mb-3 flex min-h-11 flex-wrap items-center justify-between gap-x-4">
                <p aria-live="polite" className="font-bold">
                  {stack ? t.map.stack(rows.length) : t.map.results(total)}
                </p>
                {stack && (
                  <Button variant="ghost" className="text-forest" onClick={() => setStack(null)}>
                    {t.map.stackClear}
                  </Button>
                )}
              </div>
              {data.groups.length > 0 && <p className="text-soft">{t.map.tooMany}</p>}
              {empty && <EmptyState icon={Store} title={t.map.emptyTitle} text={emptyText} action={<ButtonLink to="/proponer-negocio">{t.map.suggest.link}</ButtonLink>} />}
              <ul className="grid gap-3">
                {rows.slice(0, shown).map((item) => (
                  <li key={item.id} data-row={item.id}>
                    <MapCard item={item} selected={item.id === selected?.id} onPick={noMap ? undefined : () => pickRow(item)} />
                  </li>
                ))}
              </ul>
              {rows.length > shown && (
                <Button variant="outline" className="mt-4 w-full" onClick={() => setShown((n) => n + PAGE)}>
                  {t.map.more}
                </Button>
              )}
              {!empty && <div className="mt-5">{suggest}</div>}
            </>
          )}
        </div>
      </section>

      {/* Avisos, cambio de vista y tarjeta del negocio elegido. Deja libre la atribución de los datos. */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-30 flex flex-col items-center gap-2.5 px-3 pb-8 lg:left-[420px] lg:items-start lg:px-5">
        {!noMap && (
          <>
            {!listing && isFetching && (
              <p role="status" className={pill}>
                <LoaderCircle className="size-4 animate-spin text-forest" aria-hidden />
                {t.map.loading}
              </p>
            )}
            {!listing && isError && (
              <button type="button" onClick={() => void refetch()} className={cn(pill, 'text-danger lg:hidden')}>
                <RotateCw className="size-4" aria-hidden />
                {t.common.errorTitle}. {t.common.retry}
              </button>
            )}
            {!listing && empty && !selected && (
              <div className="pointer-events-auto w-full max-w-sm rounded-card bg-white p-4 text-center shadow-float lg:hidden">
                <p className="font-bold">{t.map.emptyTitle}</p>
                <p className="mt-0.5 text-[15px] text-soft">{emptyText}</p>
                <div className="mt-1">{suggest}</div>
              </div>
            )}
            <button type="button" onClick={() => setMode(listing ? 'map' : 'list')} className={cn(pill, 'bg-forest-deep text-white lg:hidden')}>
              {listing ? <MapIcon className="size-[18px]" aria-hidden /> : <List className="size-[18px]" aria-hidden />}
              {listing ? t.map.showMap : t.map.showList(total)}
            </button>
            {!listing && selected && (
              <div className="sheet-in pointer-events-auto w-full max-w-[420px]">
                <MapCard item={selected} selected={false} onClose={() => select(null)} />
              </div>
            )}
            {!listing && simple && !selected && (
              <p className="pointer-events-auto flex items-center gap-2 rounded-full bg-cream px-3.5 py-1.5 text-center text-[13px] font-semibold text-[#5b4423]">
                {isDemo ? t.map.simpleDemo : t.map.simple}
                {!isDemo && (
                  <button type="button" onClick={() => map.current?.retry()} className="min-h-8 underline underline-offset-2">
                    {t.common.retry}
                  </button>
                )}
              </p>
            )}
          </>
        )}
      </div>
    </>
  );
}
