import { CalendarOff, ClipboardList, Tags } from 'lucide-react';
import photo from '@/assets/photos/collie-camino.webp';
import { ButtonLink } from '@/components/ui/Button';
import { Seo } from '@/components/ui/Seo';
import { useI18n } from '@/contexts/I18nContext';

const icons = [Tags, CalendarOff, ClipboardList];

export default function ForProfessionalsPage() {
  const { t } = useI18n();
  const p = t.proLanding;
  return (
    <>
      <Seo title={t.footer.forPros} description={p.text} />
      <section className="bg-cream">
        <div className="grid md:grid-cols-2">
          <div className="flex flex-col items-start justify-center px-5 py-12 md:order-first md:px-12 md:py-20 lg:pr-16 lg:pl-[max(32px,calc((100vw-1240px)/2+32px))]">
            <h1 className="display-title">{p.title}</h1>
            <p className="mt-5 max-w-[44ch] text-lg text-[#4b4536]">{p.text}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <ButtonLink to="/registro?tipo=profesional" size="lg">
                {p.cta}
              </ButtonLink>
            </div>
          </div>
          <img src={photo} alt={p.alt} className="aspect-[4/3] size-full object-cover md:aspect-auto md:h-[600px]" />
        </div>
      </section>
      <section className="wrap py-16 lg:py-24">
        <h2 className="section-title">{p.pointsTitle}</h2>
        <ul className="mt-10 grid gap-9 md:grid-cols-3 lg:gap-14">
          {p.points.map((point, i) => {
            const Icon = icons[i] ?? Tags;
            return (
              <li key={point.title}>
                <Icon className="size-7 text-forest" strokeWidth={1.75} aria-hidden />
                <h3 className="mt-4 text-xl">{point.title}</h3>
                <p className="mt-2 text-soft">{point.text}</p>
              </li>
            );
          })}
        </ul>
      </section>
      <section className="bg-sage">
        <div className="wrap grid gap-4 py-14 md:grid-cols-2 lg:py-20">
          <h2 className="section-title">{p.pilotTitle}</h2>
          <p className="max-w-[52ch] text-lg">{p.pilotText}</p>
        </div>
      </section>
    </>
  );
}
