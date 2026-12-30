import { useLocation } from 'react-router';
import { Notice } from '@/components/ui/Feedback';
import { Seo } from '@/components/ui/Seo';
import { useI18n } from '@/contexts/I18nContext';

/** Páginas informativas y borradores legales. El contenido vive en las traducciones. */
export default function TextPage() {
  const { t } = useI18n();
  const { pathname } = useLocation();
  const key = pathname.replaceAll('/', '') as keyof typeof t.legal.pages;
  const content = t.legal.pages[key];
  return (
    <article className="mx-auto max-w-[720px] px-5 py-12 lg:py-20">
      <Seo title={content.title} />
      <h1 className="section-title">{content.title}</h1>
      {content.draft && <Notice tone="warn" className="mt-6">{t.legal.draft}</Notice>}
      <div className="mt-10 grid gap-8">
        {content.sections.map((s) => (
          <section key={s.title}>
            <h2 className="text-xl">{s.title}</h2>
            <p className="mt-2 text-[17px] text-soft">{s.text}</p>
          </section>
        ))}
      </div>
    </article>
  );
}
