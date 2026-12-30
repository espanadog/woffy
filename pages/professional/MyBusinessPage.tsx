import { useState } from 'react';
import { BusinessForm } from '@/components/professional/BusinessForm';
import { BusinessImages } from '@/components/professional/BusinessImages';
import { useSetupSteps } from '@/components/professional/WithBusiness';
import { Button, ButtonLink } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { ErrorState, Skeleton } from '@/components/ui/Feedback';
import { Seo } from '@/components/ui/Seo';
import { useI18n } from '@/contexts/I18nContext';
import { useMyBusiness, useSave } from '@/hooks/queries';
import { cn } from '@/lib/utils/cn';
import { setBusinessStatus } from '@/services/professional';
import type { MyBusiness } from '@/types/domain';

function PublishCard({ business }: { business: MyBusiness }) {
  const { t } = useI18n();
  const p = t.app.pro;
  const [hiding, setHiding] = useState(false);
  const isPublic = business.status === 'published';
  const missing = useSetupSteps(business).filter((s) => !s.done && s.key !== 'publish');
  const save = useSave(() => setBusinessStatus(business.id, isPublic ? 'draft' : 'published'), {
    success: isPublic ? p.hiddenToast : p.publishedToast,
    onSuccess: () => setHiding(false),
  });

  return (
    <section className={cn('rounded-card p-5 lg:p-6', isPublic ? 'bg-sage' : 'bg-cream')}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl">{isPublic ? p.published : p.draft}</h2>
          <p className="mt-1 text-[15px]">{isPublic ? p.publishedText : p.draftText}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <ButtonLink to={`/negocio/${business.slug}`} variant="light">
            {t.pro.preview}
          </ButtonLink>
          {isPublic ? (
            <Button variant="ghost" onClick={() => setHiding(true)}>
              {p.unpublish}
            </Button>
          ) : (
            <Button disabled={missing.length > 0 || save.isPending} onClick={() => save.mutate(undefined)}>
              {p.publish}
            </Button>
          )}
        </div>
      </div>
      {!isPublic && missing.length > 0 && (
        <div className="mt-4 text-[15px]">
          <p className="font-bold">{p.missing}</p>
          <ul className="mt-1 list-disc pl-5">
            {missing.map((s) => (
              <li key={s.key}>{p.steps[s.key]}</li>
            ))}
          </ul>
        </div>
      )}
      <ConfirmDialog
        open={hiding}
        onClose={() => setHiding(false)}
        onConfirm={() => save.mutate(undefined)}
        busy={save.isPending}
        title={p.unpublishTitle}
        confirmLabel={p.unpublish}
        cancelLabel={t.app.form.cancel}
      >
        <p>{p.unpublishText}</p>
      </ConfirmDialog>
    </section>
  );
}

export default function MyBusinessPage() {
  const { t } = useI18n();
  const { data: business, isPending, isError, refetch } = useMyBusiness();
  if (isError) return <ErrorState onRetry={() => void refetch()} />;
  if (isPending) return <Skeleton className="h-96" />;
  return (
    <div className="max-w-[860px]">
      <Seo title={t.pro.nav.business} />
      <h1 className="text-3xl tracking-[-0.035em] lg:text-4xl">{business ? business.name : t.app.pro.createTitle}</h1>
      {!business && <p className="mt-1.5 text-soft">{t.app.pro.createText}</p>}
      <div className="mt-6 grid gap-5">
        {business && <PublishCard business={business} />}
        <BusinessForm key={business?.id ?? 'new'} business={business ?? undefined} />
        {business && <BusinessImages business={business} />}
      </div>
    </div>
  );
}
