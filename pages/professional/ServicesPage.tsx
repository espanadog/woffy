import { Plus, Scissors } from 'lucide-react';
import { useState } from 'react';
import { AdmittedPets } from '@/components/dogs/species';
import { ServiceForm } from '@/components/professional/ServiceForm';
import { WithBusiness } from '@/components/professional/WithBusiness';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Dialog } from '@/components/ui/Dialog';
import { EmptyState } from '@/components/ui/Feedback';
import { Switch } from '@/components/ui/Field';
import { useI18n } from '@/contexts/I18nContext';
import { useSave } from '@/hooks/queries';
import { cn } from '@/lib/utils/cn';
import { formatDuration, formatPrice } from '@/lib/utils/time';
import { deleteService, setServiceActive } from '@/services/professional';
import type { Service } from '@/types/domain';

export default function ServicesPage() {
  const { t, lang } = useI18n();
  const p = t.app.pro;
  const [editing, setEditing] = useState<Service | 'new' | null>(null);
  const [removing, setRemoving] = useState<Service | null>(null);
  const closeRemoving = () => setRemoving(null);
  const turnOn = useSave((id: string) => setServiceActive(id, true), { success: p.serviceOn });
  const turnOff = useSave((id: string) => setServiceActive(id, false), { success: p.serviceOff });
  const remove = useSave(deleteService, { success: p.serviceDeleted, onSuccess: closeRemoving, onError: closeRemoving });

  return (
    <WithBusiness
      title={t.pro.nav.services}
      text={p.priceOwner}
      action={(b) =>
        b.services.length > 0 && (
          <Button onClick={() => setEditing('new')}>
            <Plus className="size-4" aria-hidden />
            {p.serviceAdd}
          </Button>
        )
      }
    >
      {(business) => (
        <>
          {business.services.length === 0 ? (
            <EmptyState
              icon={Scissors}
              title={p.servicesEmpty}
              text={p.servicesEmptyText}
              action={<Button onClick={() => setEditing('new')}>{p.serviceAdd}</Button>}
            />
          ) : (
            <ul className="divide-y divide-line rounded-card bg-white px-5 shadow-card lg:px-6">
              {business.services.map((s) => (
                <li key={s.id} className="grid gap-3 py-5 lg:grid-cols-[1fr_auto] lg:items-center">
                  <div className={cn(!s.isActive && 'opacity-60')}>
                    <div className="flex items-baseline justify-between gap-4 lg:justify-start">
                      <h2 className="text-lg tracking-tight">{s.name}</h2>
                      <p className="font-bold tabular-nums">
                        {s.sizes.length ? t.app.booking.fromPrice(formatPrice(s.priceCents, lang)) : formatPrice(s.priceCents, lang)}
                      </p>
                    </div>
                    <p className="mt-0.5 text-[15px] text-soft">
                      {s.sizes.length
                        ? s.sizes.map((z) => `${t.account.sizes[z.size]}: ${formatPrice(z.priceCents, lang)}, ${formatDuration(z.durationMinutes)}`).join('. ')
                        : formatDuration(s.durationMinutes)}
                      {s.description && `. ${s.description}`}
                    </p>
                    <AdmittedPets species={s.species} className="mt-1 text-[15px]" />
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    <Switch
                      checked={s.isActive}
                      disabled={turnOn.isPending || turnOff.isPending}
                      label={`${p.serviceActive}: ${s.name}`}
                      onChange={(on) => (on ? turnOn : turnOff).mutate(s.id)}
                    />
                    <span className="mr-auto w-20 text-[15px] lg:mr-3">{s.isActive ? t.pro.active : t.pro.inactive}</span>
                    <Button variant="soft" aria-label={`${t.app.form.edit}: ${s.name}`} onClick={() => setEditing(s)}>
                      {t.app.form.edit}
                    </Button>
                    <Button variant="ghost" className="px-3 text-danger" aria-label={`${t.app.form.delete}: ${s.name}`} onClick={() => setRemoving(s)}>
                      {t.app.form.delete}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)} title={editing === 'new' ? p.serviceAdd : p.serviceEdit}>
            {editing && (
              <ServiceForm businessId={business.id} categoryId={business.categoryId} service={editing === 'new' ? undefined : editing} onSaved={() => setEditing(null)} />
            )}
          </Dialog>
          <ConfirmDialog
            open={removing !== null}
            onClose={closeRemoving}
            onConfirm={() => removing && remove.mutate(removing.id)}
            busy={remove.isPending}
            title={p.serviceDeleteTitle(removing?.name ?? '')}
            confirmLabel={t.app.form.delete}
            cancelLabel={t.app.form.cancel}
          >
            <p>{p.serviceDeleteText}</p>
          </ConfirmDialog>
        </>
      )}
    </WithBusiness>
  );
}
