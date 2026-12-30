import { UsersRound } from 'lucide-react';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/Feedback';
import { Seo } from '@/components/ui/Seo';
import { useI18n } from '@/contexts/I18nContext';
import { useBusinessBookings } from '@/hooks/queries';
import { formatDay } from '@/lib/utils/time';

export default function ClientsPage() {
  const { t, lang } = useI18n();
  const { data, isError, refetch } = useBusinessBookings();
  if (isError) return <ErrorState onRetry={() => void refetch()} />;
  if (!data) return <Skeleton className="h-96" />;

  // Las reservas llegan ordenadas por fecha: la última que se lee es la más reciente.
  const clients = new Map<string, { name: string; phone: string | null; dogs: Set<string>; visits: number; last: string }>();
  for (const b of data) {
    if (b.status === 'cancelled') continue;
    // Los clientes apuntados a mano no tienen cuenta: se agrupan por nombre y teléfono.
    const key = b.customerId ?? (b.source === 'manual' ? `${b.customerName?.toLowerCase()}|${b.customerPhone ?? ''}` : null);
    if (!key) continue;
    const c = clients.get(key) ?? { name: '', phone: null, dogs: new Set<string>(), visits: 0, last: '' };
    if (b.dogName) c.dogs.add(`${b.dogName} (${t.app.dogs.species[b.dogSpecies].toLowerCase()})`);
    clients.set(key, {
      ...c,
      name: b.customerName ?? t.app.pro.unknownClient,
      phone: b.customerPhone,
      visits: c.visits + 1,
      last: b.date,
    });
  }
  const rows = [...clients].sort(([, a], [, b]) => a.name.localeCompare(b.name, lang));

  return (
    <>
      <Seo title={t.pro.nav.clients} />
      <h1 className="text-3xl tracking-[-0.035em] lg:text-4xl">{t.pro.nav.clients}</h1>
      <p className="mt-1.5 mb-6 text-soft">{t.pro.clientsText}</p>
      {rows.length === 0 ? (
        <EmptyState icon={UsersRound} title={t.app.pro.noClients} text={t.app.pro.noClientsText} />
      ) : (
        <ul className="divide-y divide-line rounded-card bg-white px-5 shadow-card lg:px-6">
          {rows.map(([id, c]) => (
            <li key={id} className="flex items-center gap-4 py-4">
              <span aria-hidden className="grid size-12 shrink-0 place-items-center rounded-full bg-cream text-lg font-bold text-[#5b4423]">
                {c.name[0]}
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-bold [overflow-wrap:anywhere]">{c.name}</p>
                {c.dogs.size > 0 && (
                  <p className="text-[15px] text-soft">
                    {t.pro.dog}: {[...c.dogs].join(', ')}
                  </p>
                )}
                {c.phone && (
                  <a href={`tel:${c.phone.replaceAll(' ', '')}`} className="inline-flex min-h-11 items-center text-[15px] font-semibold text-forest underline underline-offset-4">
                    {c.phone}
                  </a>
                )}
              </div>
              <div className="text-right">
                <p className="font-bold tabular-nums">{t.pro.visits(c.visits)}</p>
                <p className="text-sm text-soft">
                  <span className="sr-only">{t.pro.lastVisit}: </span>
                  {formatDay(c.last, lang, { day: 'numeric', month: 'short' })}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
