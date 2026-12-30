import { ArrowRight, Check, Map, Scissors, Store } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import groomingPhoto from '@/assets/photos/chow-porche.webp';
import trainingPhoto from '@/assets/photos/collie-camino.webp';
import vetPhoto from '@/assets/photos/collie-cama.webp';
import proPhoto from '@/assets/photos/corgi-muro.webp';
import heroPhoto from '@/assets/photos/hero-mar.webp';
import { BusinessCard, BusinessCardSkeleton } from '@/components/business/BusinessCard';
import { SearchBar } from '@/components/business/SearchBar';
import { ButtonLink } from '@/components/ui/Button';
import { EmptyState, ErrorState } from '@/components/ui/Feedback';
import { Seo } from '@/components/ui/Seo';
import { useI18n } from '@/contexts/I18nContext';
import { useBusinessSearch, useBookableCategories } from '@/hooks/queries';
import type { BookableSlug } from '@/types/domain';

const categoryPhotos: Record<BookableSlug, string> = {
  peluqueria: groomingPhoto,
  veterinario: vetPhoto,
  adiestramiento: trainingPhoto,
};

function Hero() {
  const { t } = useI18n();
  return (
    <section className="relative bg-forest text-white">
      <div className="lg:absolute lg:inset-y-0 lg:right-0 lg:w-[47%]">
        <img
          src={heroPhoto}
          alt={t.home.heroAlt}
          width={1549}
          height={1549}
          fetchPriority="high"
          className="hidden size-full object-cover object-[50%_60%] lg:block"
        />
      </div>
      <div className="wrap relative lg:min-h-[640px] lg:py-24">
        <div className="pt-9 pb-7 lg:w-[50%] lg:pt-6 lg:pb-12">
          <h1 className="display-title">{t.home.title}</h1>
          <p className="mt-5 max-w-[46ch] text-lg text-white/88 lg:text-xl">{t.home.subtitle}</p>
        </div>
        <SearchBar className="relative z-10 lg:max-w-[760px]" />
      </div>
      {/* En móvil la foto va debajo del buscador y este la solapa. */}
      <img
        src={heroPhoto}
        alt={t.home.heroAlt}
        width={1549}
        height={1549}
        className="-mt-24 aspect-[4/5] max-h-[560px] w-full object-cover object-[50%_70%] lg:hidden"
      />
    </section>
  );
}

function Categories() {
  const { t, lang } = useI18n();
  const { data: categories = [] } = useBookableCategories();
  return (
    <section id="categorias" className="wrap py-16 lg:py-24">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h2 className="section-title">{t.home.categoriesTitle}</h2>
        <ButtonLink to="/mapa" variant="outline">
          <Map className="size-4" aria-hidden />
          {t.map.title}
        </ButtonLink>
      </div>
      <div className="mt-8 grid gap-4 md:grid-cols-3 lg:mt-10 lg:gap-6">
        {categories.map((c) => (
          <Link
            key={c.slug}
            to={`/buscar?categoria=${c.slug}`}
            className="group flex items-stretch overflow-hidden rounded-card bg-white shadow-card md:flex-col"
          >
            <div className="w-[38%] shrink-0 overflow-hidden md:aspect-[4/5] md:w-full lg:aspect-square">
              <img
                src={categoryPhotos[c.slug as BookableSlug]}
                alt=""
                loading="lazy"
                className="size-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
              />
            </div>
            <div className="flex flex-1 items-center justify-between gap-3 p-5 md:items-end lg:p-6">
              <div>
                <h3 className="text-xl lg:text-2xl">{c.name[lang]}</h3>
                <p className="mt-1.5 text-[15px] text-soft">{c.description[lang]}</p>
              </div>
              <ArrowRight
                aria-hidden
                className="hidden size-6 shrink-0 text-forest transition-transform group-hover:translate-x-1 lg:block"
              />
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

function Featured() {
  const { t } = useI18n();
  const { data, isError, refetch } = useBusinessSearch({ sort: 'recomendados' });
  return (
    <section className="wrap pb-16 lg:pb-24">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="section-title">{t.home.featuredTitle}</h2>
        </div>
        <ButtonLink to="/buscar" variant="outline">
          {t.common.all}
        </ButtonLink>
      </div>
      {isError ? (
        <div className="mt-8">
          <ErrorState onRetry={() => void refetch()} />
        </div>
      ) : data?.length === 0 ? (
        <div className="mt-8">
          <EmptyState
            icon={Store}
            title={t.search.emptyMarketTitle}
            text={t.search.emptyMarketText}
            action={<ButtonLink to="/profesionales">{t.home.proCta}</ButtonLink>}
          />
        </div>
      ) : (
        <ul className="no-bar -mx-5 mt-8 flex snap-x snap-mandatory gap-4 overflow-x-auto px-5 pb-6 [scroll-padding-inline:20px] lg:mx-0 lg:grid lg:grid-cols-3 lg:gap-6 lg:overflow-visible lg:px-0 lg:pb-0">
          {(data?.slice(0, 3) ?? [null, null, null]).map((b, i) => (
            <li key={b?.id ?? i} className="w-[82vw] max-w-[340px] shrink-0 snap-start lg:w-auto lg:max-w-none">
              {b ? <BusinessCard business={b} cta="availability" /> : <BusinessCardSkeleton />}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function HowItWorks() {
  const { t, lang } = useI18n();
  const { data: categories = [] } = useBookableCategories();
  // Cada paso enseña un fragmento de la interfaz real que el usuario encontrará.
  const previews: ReactNode[] = [
    <div key="1" className="flex flex-wrap gap-2">
      {categories.map((c, i) => (
        <span
          key={c.slug}
          className={`rounded-full px-3.5 py-2 text-sm font-semibold ${i === 0 ? 'bg-forest text-white' : 'bg-white'}`}
        >
          {c.name[lang]}
        </span>
      ))}
    </div>,
    <div key="2" className="grid grid-cols-3 gap-2 text-center text-sm font-semibold tabular-nums">
      {['09:30', '10:00', '10:30', '11:00', '11:30', '12:00'].map((h) => (
        <span
          key={h}
          className={`rounded-xl py-2.5 ${h === '11:00' ? 'bg-forest text-white' : h === '10:00' ? 'bg-white/45 text-soft line-through' : 'bg-white'}`}
        >
          {h}
        </span>
      ))}
    </div>,
    <div key="3" className="flex items-center gap-3 rounded-control bg-white p-3.5">
      <span className="grid size-10 place-items-center rounded-full bg-forest text-white">
        <Check className="size-5" />
      </span>
      <span className="text-[15px] leading-snug">
        <span className="block font-bold">{t.status.confirmed}</span>
        <span className="tabular-nums">11:00</span>
      </span>
      <Scissors className="ml-auto size-5 text-forest" />
    </div>,
  ];
  return (
    <section id="como-funciona" className="bg-sage">
      <div className="wrap py-16 lg:py-24">
        <h2 className="section-title max-w-[18ch]">{t.home.howTitle}</h2>
        <ol className="mt-10 grid gap-10 md:grid-cols-3 md:gap-8 lg:gap-14">
          {t.home.steps.map((s, i) => (
            <li key={s.title} className="flex flex-col">
              <div aria-hidden className="mb-6 flex items-end md:h-28">
                <div className="w-full max-w-[320px]">{previews[i]}</div>
              </div>
              <h3 className="text-xl lg:text-[22px]">
                {i + 1}. {s.title}
              </h3>
              <p className="mt-2 text-[#3f4a42]">{s.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function ForProfessionals() {
  const { t } = useI18n();
  return (
    <section className="bg-cream">
      <div className="grid md:grid-cols-2">
        <img src={proPhoto} alt={t.home.proAlt} loading="lazy" className="aspect-[4/3] size-full object-cover md:aspect-auto md:max-h-[520px]" />
        <div className="flex flex-col items-start justify-center px-5 py-12 md:px-12 lg:px-20">
          <h2 className="section-title">{t.home.proTitle}</h2>
          <p className="mt-4 max-w-[40ch] text-lg text-[#4b4536]">{t.home.proText}</p>
          <ButtonLink to="/profesionales" size="lg" className="mt-7">
            {t.home.proCta}
          </ButtonLink>
        </div>
      </div>
    </section>
  );
}

export default function HomePage() {
  const { t } = useI18n();
  return (
    <>
      <Seo title={t.meta.home} description={t.meta.homeDescription} />
      <Hero />
      <Categories />
      <Featured />
      <HowItWorks />
      <ForProfessionals />
    </>
  );
}
