import { BadgeCheck, ClipboardCheck, ExternalLink, EyeOff, Inbox, Pencil, Plus, SearchX } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useCategories, useSave } from '@/hooks/queries';
import { AreaGuard } from '@/components/layout/AreaGuard';
import { DirectoryForm } from '@/components/map/DirectoryForm';
import { VerifiedBadge } from '@/components/map/MapCard';
import { Button, ButtonLink } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Dialog } from '@/components/ui/Dialog';
import { EmptyState, ErrorState, Notice, Skeleton } from '@/components/ui/Feedback';
import { TextField } from '@/components/ui/Field';
import { Seo } from '@/components/ui/Seo';
import { Segmented } from '@/components/ui/Tabs';
import { useI18n } from '@/contexts/I18nContext';
import { useAdminBusinesses, useAdminOverview } from '@/hooks/map';
import { formatDay } from '@/lib/utils/time';
import {
  adminRejectSuggestion,
  adminReviewClaim,
  adminSaveBusiness,
  adminSetState,
  type Claim,
  type DirectoryEntry,
  type DirectoryInput,
  type Suggestion,
} from '@/services/directory';

const card = 'rounded-card bg-white p-5 shadow-card';
const useDate = () => {
  const { lang } = useI18n();
  return (iso: string) => formatDay(iso.slice(0, 10), lang, { day: 'numeric', month: 'long', year: 'numeric' });
};
const useCategoryById = () => {
  const { lang } = useI18n();
  const { data = [] } = useCategories();
  return (id: string) => data.find((c) => c.id === id)?.name[lang] ?? '';
};

type Editing = { title: string; id?: string; suggestionId?: string; initial?: Partial<DirectoryInput>; info?: string | null };

function EditDialog({ editing, onClose }: { editing: Editing | null; onClose: () => void }) {
  const { t } = useI18n();
  const a = t.map.admin;
  const save = useSave((v: DirectoryInput) => adminSaveBusiness(v, { id: editing?.id, suggestionId: editing?.suggestionId }), {
    success: editing?.id ? a.saved : a.published,
    onSuccess: onClose,
  });
  return (
    <Dialog open={editing !== null} onOpenChange={(o) => !o && onClose()} title={editing?.title ?? ''}>
      {editing && (
        <>
          {editing.info && (
            <Notice className="mb-5" title={a.info}>
              <p className="whitespace-pre-line [overflow-wrap:anywhere]">{editing.info}</p>
            </Notice>
          )}
          <DirectoryForm full initial={editing.initial} submitLabel={editing.id ? a.save : a.publish} busy={save.isPending} onSubmit={(v) => save.mutate(v)} />
        </>
      )}
    </Dialog>
  );
}

function Suggestions({ items, onEdit }: { items: Suggestion[]; onEdit: (e: Editing) => void }) {
  const { t } = useI18n();
  const a = t.map.admin;
  const date = useDate();
  const category = useCategoryById();
  const reject = useSave(adminRejectSuggestion, { success: a.rejected });
  if (!items.length) return <EmptyState icon={Inbox} title={a.noSuggestions} />;
  return (
    <ul className="grid gap-4">
      {items.map((s) => (
        <li key={s.id} className={card}>
          <h2 className="text-xl [overflow-wrap:anywhere]">{s.name}</h2>
          <p className="mt-1">{category(s.categoryId)}</p>
          <p className="[overflow-wrap:anywhere]">
            {s.address}, {[s.postalCode, s.city].filter(Boolean).join(' ')} ({s.province})
          </p>
          {s.website && (
            <a href={s.website} target="_blank" rel="noreferrer nofollow" className="inline-flex min-h-11 items-center gap-2 font-semibold text-forest underline underline-offset-4 [overflow-wrap:anywhere]">
              {s.website}
              <ExternalLink className="size-4 shrink-0" aria-hidden />
            </a>
          )}
          {s.info && <p className="mt-2 rounded-control bg-paper p-3 text-[15px] whitespace-pre-line [overflow-wrap:anywhere]">{s.info}</p>}
          <p className="mt-2 text-sm text-soft [overflow-wrap:anywhere]">
            {a.by(s.author ?? a.deletedUser)}, {date(s.createdAt)}
          </p>
          {s.duplicate && (
            <Notice tone="warn" className="mt-3">
              <Link to={`/negocio/${s.duplicate.slug}`} className="underline underline-offset-4">
                {a.duplicate(s.duplicate.name)}
              </Link>
            </Notice>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              onClick={() =>
                onEdit({
                  title: a.review,
                  suggestionId: s.id,
                  info: s.info,
                  initial: { name: s.name, categoryId: s.categoryId, address: s.address, city: s.city, province: s.province, postalCode: s.postalCode ?? '', lat: s.lat ?? undefined, lng: s.lng ?? undefined, exact: s.exact, website: s.website ?? '' },
                })
              }
            >
              {a.review}
            </Button>
            <Button variant="outline" disabled={reject.isPending} onClick={() => reject.mutate(s.id)}>
              {a.reject}
            </Button>
          </div>
        </li>
      ))}
    </ul>
  );
}

function ClaimCard({ claim }: { claim: Claim }) {
  const { t } = useI18n();
  const a = t.map.admin;
  const date = useDate();
  const [checked, setChecked] = useState(false);
  const approve = useSave(adminReviewClaim, { success: a.approved });
  const reject = useSave(adminReviewClaim, { success: a.rejected });
  const rows: [string, ReactNode][] = [
    [a.claimant, `${claim.name}, ${claim.email}`],
    [a.position, claim.position],
    [a.phone, claim.phone],
    [a.evidence, claim.evidence],
    [a.publicContact, [claim.businessPhone, claim.businessWebsite].filter(Boolean).join(', ') || a.noContact],
  ];
  return (
    <li className={card}>
      <h2 className="text-xl">
        <Link to={`/negocio/${claim.businessSlug}`} className="inline-flex min-h-11 items-center underline underline-offset-4 [overflow-wrap:anywhere]">
          {claim.businessName}
        </Link>
      </h2>
      <p className="mt-1 text-sm text-soft">{date(claim.createdAt)}</p>
      <dl className="mt-3 grid gap-2">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt className="text-sm font-semibold text-soft">{label}</dt>
            <dd className="whitespace-pre-line [overflow-wrap:anywhere]">{value}</dd>
          </div>
        ))}
      </dl>
      <Notice tone="warn" className="mt-4">{a.claimCheck}</Notice>
      <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-3">
        <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} className="size-5 shrink-0 accent-forest" />
        {a.claimConfirm}
      </label>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button disabled={!checked || approve.isPending} onClick={() => approve.mutate({ id: claim.id, approve: true })}>
          {a.approve}
        </Button>
        <Button variant="outline" disabled={reject.isPending} onClick={() => reject.mutate({ id: claim.id, approve: false })}>
          {a.reject}
        </Button>
      </div>
    </li>
  );
}

function Businesses({ onEdit }: { onEdit: (e: Editing) => void }) {
  const { t } = useI18n();
  const a = t.map.admin;
  const category = useCategoryById();
  const [draft, setDraft] = useState('');
  const [text, setText] = useState('');
  const [page, setPage] = useState(0);
  const [verifying, setVerifying] = useState<DirectoryEntry | null>(null);
  const { data, isError, refetch } = useAdminBusinesses(text, page);
  const state = useSave(adminSetState, { success: t.app.form.saved, onSuccess: () => setVerifying(null) });
  useEffect(() => {
    const timer = setTimeout(() => {
      setText(draft.trim());
      setPage(0);
    }, 300);
    return () => clearTimeout(timer);
  }, [draft]);
  if (isError) return <ErrorState onRetry={() => void refetch()} />;
  return (
    <>
      <div className="flex flex-wrap items-end gap-3">
        <TextField className="min-w-[220px] flex-1" label={a.search} value={draft} onChange={(e) => setDraft(e.target.value)} />
        <Button className="min-h-12" onClick={() => onEdit({ title: a.add })}>
          <Plus className="size-4" aria-hidden />
          {a.add}
        </Button>
      </div>
      {!data ? (
        <Skeleton className="mt-5 h-64" />
      ) : data.total === 0 ? (
        <div className="mt-5">
          <EmptyState icon={SearchX} title={a.noBusinesses} />
        </div>
      ) : (
        <>
          <p className="mt-5 font-bold">{a.total(data.total)}</p>
          <ul className="mt-3 grid gap-3">
            {data.items.map((b) => (
              <li key={b.id} className={card}>
                <h2 className="text-lg">
                  <Link to={`/negocio/${b.slug}`} className="inline-flex min-h-11 items-center underline underline-offset-4 [overflow-wrap:anywhere]">
                    {b.name}
                  </Link>
                </h2>
                <p className="text-[15px]">
                  {category(b.categoryId)}, {b.city}
                </p>
                <p className="mt-1 text-sm text-soft">{b.claimStatus === 'unclaimed' ? a.claimStates.unclaimed : `${a.claimStates[b.claimStatus]}. ${a.ownerManaged}`}</p>
                {b.verified && <VerifiedBadge className="mt-1 text-sm" />}
                {b.status === 'draft' && (
                  <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-warn">
                    <EyeOff className="size-4" aria-hidden />
                    {a.hidden}
                  </p>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  {b.claimStatus === 'unclaimed' && (
                    <Button
                      variant="soft"
                      onClick={() =>
                        onEdit({
                          title: a.edit,
                          id: b.id,
                          initial: { ...b, postalCode: b.postalCode ?? '', lat: b.lat ?? undefined, lng: b.lng ?? undefined, phone: b.phone ?? '', website: b.website ?? '', sourceUrl: b.sourceUrl ?? '' },
                        })
                      }
                    >
                      <Pencil className="size-4" aria-hidden />
                      {a.edit}
                    </Button>
                  )}
                  {b.verified ? (
                    <Button variant="outline" disabled={state.isPending} onClick={() => state.mutate({ id: b.id, verified: false })}>
                      {a.unverify}
                    </Button>
                  ) : (
                    <Button variant="outline" onClick={() => setVerifying(b)}>
                      <BadgeCheck className="size-4" aria-hidden />
                      {a.verify}
                    </Button>
                  )}
                  {(b.status === 'published' || b.claimStatus === 'unclaimed') && (
                    <Button variant="ghost" disabled={state.isPending} onClick={() => state.mutate({ id: b.id, published: b.status === 'draft' })}>
                      {b.status === 'draft' ? a.show : a.hide}
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
          {data.total > 25 && (
            <div className="mt-5 flex items-center justify-between gap-3">
              <Button variant="outline" disabled={page === 0} onClick={() => setPage((n) => n - 1)}>
                {a.previous}
              </Button>
              <span className="text-soft">{a.page(page + 1)}</span>
              <Button variant="outline" disabled={(page + 1) * 25 >= data.total} onClick={() => setPage((n) => n + 1)}>
                {a.next}
              </Button>
            </div>
          )}
        </>
      )}
      <ConfirmDialog
        open={verifying !== null}
        onClose={() => setVerifying(null)}
        onConfirm={() => verifying && state.mutate({ id: verifying.id, verified: true })}
        busy={state.isPending}
        tone="primary"
        title={a.verifyTitle}
        confirmLabel={a.verify}
        cancelLabel={t.app.form.cancel}
      >
        <p>{a.verifyText}</p>
      </ConfirmDialog>
    </>
  );
}

function Admin() {
  const { t } = useI18n();
  const a = t.map.admin;
  const [tab, setTab] = useState<'suggestions' | 'claims' | 'businesses'>('suggestions');
  const [editing, setEditing] = useState<Editing | null>(null);
  const { data, isError, refetch } = useAdminOverview();
  return (
    <div className="mx-auto w-full max-w-[860px] px-5 py-8 lg:py-12">
      <Seo title={a.title} />
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="section-title">{a.title}</h1>
          <p className="mt-1.5 text-soft">{a.text}</p>
        </div>
        <ButtonLink to="/mapa" variant="outline">
          {t.map.title}
        </ButtonLink>
      </div>
      <div className="mt-6 mb-5">
        <Segmented
          label={a.tabs}
          value={tab}
          onChange={setTab}
          options={[
            { value: 'suggestions', label: a.suggestions(data?.suggestions.length ?? 0) },
            { value: 'claims', label: a.claims(data?.claims.length ?? 0) },
            { value: 'businesses', label: a.businesses },
          ]}
        />
      </div>
      {tab === 'businesses' ? (
        <Businesses onEdit={setEditing} />
      ) : isError ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : !data ? (
        <Skeleton className="h-64" />
      ) : tab === 'suggestions' ? (
        <Suggestions items={data.suggestions} onEdit={setEditing} />
      ) : data.claims.length ? (
        <ul className="grid gap-4">
          {data.claims.map((c) => (
            <ClaimCard key={c.id} claim={c} />
          ))}
        </ul>
      ) : (
        <EmptyState icon={ClipboardCheck} title={a.noClaims} />
      )}
      <EditDialog editing={editing} onClose={() => setEditing(null)} />
    </div>
  );
}

/** Panel del equipo. El permiso real lo comprueba cada función de la base de datos. */
export default function AdminPage() {
  return (
    <AreaGuard role="admin">
      <Admin />
    </AreaGuard>
  );
}
