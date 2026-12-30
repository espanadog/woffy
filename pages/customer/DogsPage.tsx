import { Eye, PawPrint, Plus } from 'lucide-react';
import { useState } from 'react';
import { DogFacts } from '@/components/dogs/DogFacts';
import { DogForm } from '@/components/dogs/DogForm';
import { SpeciesBadge, speciesIcon } from '@/components/dogs/species';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Dialog } from '@/components/ui/Dialog';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/Feedback';
import { Seo } from '@/components/ui/Seo';
import { useI18n } from '@/contexts/I18nContext';
import { useDogs, useSave } from '@/hooks/queries';
import { deleteDog } from '@/services/customer';
import type { Dog } from '@/types/domain';

export default function DogsPage() {
  const { t } = useI18n();
  const d = t.app.dogs;
  const { data: dogs, isError, refetch } = useDogs();
  const [editing, setEditing] = useState<Dog | 'new' | null>(null);
  const [removing, setRemoving] = useState<Dog | null>(null);
  const remove = useSave(deleteDog, { success: d.deleted, onSuccess: () => setRemoving(null), onError: () => setRemoving(null) });

  return (
    <>
      <Seo title={t.nav.dogs} />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="section-title">{t.nav.dogs}</h1>
          <p className="mt-2 flex max-w-[62ch] items-start gap-2 text-soft">
            <Eye className="mt-0.5 size-5 shrink-0 text-forest" aria-hidden />
            {t.account.dogsText}
          </p>
        </div>
        {dogs && dogs.length > 0 && (
          <Button onClick={() => setEditing('new')}>
            <Plus className="size-4" aria-hidden />
            {d.add}
          </Button>
        )}
      </div>

      <div className="mt-7">
        {isError && <ErrorState onRetry={() => void refetch()} />}
        {!dogs && !isError && <Skeleton className="h-80" />}
        {dogs?.length === 0 && (
          <EmptyState icon={PawPrint} title={d.empty} text={d.emptyText} action={<Button onClick={() => setEditing('new')}>{d.add}</Button>} />
        )}
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 lg:gap-6">
          {dogs?.map((dog) => {
            const Icon = speciesIcon[dog.species];
            return (
            <li key={dog.id} className="relative flex flex-col overflow-hidden rounded-card bg-white shadow-card">
              {dog.photoUrl ? (
                <img src={dog.photoUrl} alt={dog.name} className="aspect-[4/3] w-full object-cover" />
              ) : (
                <div className="grid aspect-[4/3] place-items-center bg-sage text-forest">
                  <Icon className="size-14" strokeWidth={1.4} aria-hidden />
                </div>
              )}
              <SpeciesBadge species={dog.species} className="absolute top-3.5 left-3.5 shadow-card" />
              <div className="flex flex-1 flex-col p-5">
                <h2 className="text-2xl">{dog.name}</h2>
                <div className="mt-3">
                  <DogFacts dog={dog} />
                </div>
                {dog.notes && <p className="mt-3 border-t border-line pt-3 text-[15px] [overflow-wrap:anywhere]">{dog.notes}</p>}
                <div className="mt-auto flex gap-2 pt-5">
                  <Button variant="soft" className="flex-1" aria-label={d.editTitle(dog.name)} onClick={() => setEditing(dog)}>
                    {t.app.form.edit}
                  </Button>
                  <Button variant="ghost" className="text-danger" aria-label={`${t.app.form.delete}: ${dog.name}`} onClick={() => setRemoving(dog)}>
                    {t.app.form.delete}
                  </Button>
                </div>
              </div>
            </li>
            );
          })}
        </ul>
      </div>

      <Dialog
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        title={editing && editing !== 'new' ? d.editTitle(editing.name) : d.add}
      >
        {editing && <DogForm dog={editing === 'new' ? undefined : editing} onSaved={() => setEditing(null)} />}
      </Dialog>
      <ConfirmDialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        onConfirm={() => removing && remove.mutate(removing)}
        busy={remove.isPending}
        title={d.deleteTitle(removing?.name ?? '')}
        confirmLabel={t.app.form.delete}
        cancelLabel={t.app.form.cancel}
      >
        <p>{d.deleteText}</p>
      </ConfirmDialog>
    </>
  );
}
