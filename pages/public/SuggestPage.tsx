import { CircleCheck, UserRound } from 'lucide-react';
import { useState } from 'react';
import { DirectoryForm } from '@/components/map/DirectoryForm';
import { Button, ButtonLink } from '@/components/ui/Button';
import { EmptyState, Notice, Skeleton } from '@/components/ui/Feedback';
import { Seo } from '@/components/ui/Seo';
import { useAuth } from '@/contexts/AuthContext';
import { useI18n } from '@/contexts/I18nContext';
import { useSave } from '@/hooks/queries';
import { suggestBusiness } from '@/services/directory';

/** Propuesta de un negocio que falta. Se guarda pendiente de revisión: nunca se publica sola. */
export default function SuggestPage() {
  const { t } = useI18n();
  const s = t.map.suggest;
  const { profile, status } = useAuth();
  const [form, setForm] = useState(0);
  const send = useSave(suggestBusiness, { onSuccess: () => window.scrollTo({ top: 0 }) });
  const result = send.data;
  const back = '?volver=%2Fproponer-negocio';

  return (
    <div className="mx-auto w-full max-w-[760px] px-5 py-8 lg:py-12">
      <Seo title={s.title} description={s.text} />
      <h1 className="section-title">{s.title}</h1>
      <p className="mt-2 text-lg text-soft">{s.text}</p>
      <div className="mt-7">
        {status === 'loading' ? (
          <Skeleton className="h-96" />
        ) : !profile ? (
          <EmptyState
            icon={UserRound}
            title={s.needAccount}
            text={s.needAccountText}
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <ButtonLink to={`/registro${back}`}>{t.auth.register}</ButtonLink>
                <ButtonLink to={`/acceder${back}`} variant="outline">
                  {t.auth.login}
                </ButtonLink>
              </div>
            }
          />
        ) : result?.status === 'created' ? (
          <div role="status">
            <EmptyState
              icon={CircleCheck}
              title={s.sentTitle}
              text={s.sentText}
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <ButtonLink to="/mapa">{s.backToMap}</ButtonLink>
                  <Button
                    variant="outline"
                    onClick={() => {
                      send.reset();
                      setForm((n) => n + 1);
                    }}
                  >
                    {s.another}
                  </Button>
                </div>
              }
            />
          </div>
        ) : (
          <>
            {result?.status === 'exists' && (
              <div role="alert" className="mb-5">
                <Notice title={s.existsTitle}>
                  <p>{result.name}</p>
                  <ButtonLink to={`/negocio/${result.slug}`} variant="light" className="mt-2">
                    {s.existsAction}
                  </ButtonLink>
                </Notice>
              </div>
            )}
            {result?.status === 'already_suggested' && (
              <div role="alert" className="mb-5">
                <Notice>{s.already}</Notice>
              </div>
            )}
            <div className="rounded-card bg-white p-5 shadow-card lg:p-6">
              <DirectoryForm key={form} submitLabel={s.send} busy={send.isPending} onSubmit={(v) => send.mutate(v)} />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
