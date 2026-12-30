import { CircleCheck, Eye, Plus, SearchX } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { DogForm } from '@/components/dogs/DogForm';
import { AdmittedPets, refusal, speciesIcon, tariffOf } from '@/components/dogs/species';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { EmptyState, Notice, Skeleton } from '@/components/ui/Feedback';
import { TextAreaField } from '@/components/ui/Field';
import { useAuth } from '@/contexts/AuthContext';
import { useI18n } from '@/contexts/I18nContext';
import { useToast } from '@/contexts/ToastContext';
import { useDogs, useSave, useSlots } from '@/hooks/queries';
import { cn } from '@/lib/utils/cn';
import { formatDay, formatDuration, formatPrice, toMinutes, toTime } from '@/lib/utils/time';
import { createBooking } from '@/services/customer';
import type { Business, Dog, Service, Tariff } from '@/types/domain';
import { StatusBadge } from './BookingRow';
import { MonthCalendar } from './MonthCalendar';
import { SlotPicker } from './SlotPicker';

export interface BookingRequest {
  service?: Service;
  /** Tarifa y hora ya elegidas antes de iniciar sesión. */
  size?: Tariff;
  date?: string;
  time?: string;
}

interface Props {
  business: Business;
  request: BookingRequest | null;
  onClose: () => void;
}

/**
 * Con mascotas guardadas: mascota → servicios que la admiten → día y hora → resumen.
 * Sin cuenta: servicio → tarifa (si cambia el precio) → día y hora → acceso y mascota → resumen.
 */
export function BookingDialog({ business, request, onClose }: Props) {
  const { t, lang } = useI18n();
  const { profile, status } = useAuth();
  const [service, setService] = useState<Service | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const [size, setSize] = useState<Tariff | null>(null);
  const [step, setStep] = useState<'loading' | 'service' | 'size' | 'time' | 'dog' | 'review' | 'done'>('loading');
  const [dogId, setDogId] = useState<string | null>(null);
  const [addingDog, setAddingDog] = useState(false);
  const [notes, setNotes] = useState('');
  const slotsRef = useRef<HTMLDivElement>(null);
  const { data: dogs } = useDogs();
  const { data: slots } = useSlots(service?.id ?? '', size, service ? date : null);
  const slot = slots?.find((s) => s.time === time && s.status === 'free');
  const dog: Dog | undefined = dogs?.find((d) => d.id === dogId);
  const bySize = (service?.sizes.length ?? 0) > 0;
  /** La mascota se elige al principio y decide qué servicios se ven. */
  const petFirst = profile?.role === 'customer' && (dogs?.length ?? 0) > 0;
  const kind = (d: Dog) => (d.species === 'cat' || !d.size ? t.app.dogs.species[d.species] : `${t.app.dogs.species[d.species]}, ${t.account.sizes[d.size].toLowerCase()}`);
  // Precio y duración que corresponden a la mascota elegida. Los fija el negocio.
  const terms = service && (bySize ? service.sizes.find((z) => z.size === size) : service);

  useEffect(() => {
    if (!request) return;
    const chosen = request.service ?? null;
    setService(chosen);
    setDate((chosen && request.date) ?? null);
    setTime((chosen && request.time) ?? null);
    setSize(request.size ?? null);
    setStep('loading');
    setAddingDog(false);
    setNotes('');
  }, [request]);

  // El primer paso depende de si hay mascotas guardadas: se espera a saberlo.
  const known = status !== 'loading' && (profile?.role !== 'customer' || dogs !== undefined);
  useEffect(() => {
    if (!request || step !== 'loading' || !known) return;
    const chosen = request.service;
    const needsSize = (chosen?.sizes.length ?? 0) > 0 && !chosen?.sizes.some((z) => z.size === request.size);
    if (petFirst || (chosen && request.date && request.time && !needsSize)) {
      // Con una sola mascota ya queda marcada, pero siempre se ve cuál es.
      const only = dogs?.length === 1 ? dogs[0] : undefined;
      setDogId((id) => dogs?.find((d) => d.id === id)?.id ?? only?.id ?? null);
      setStep('dog');
    } else setStep(!chosen ? 'service' : needsSize ? 'size' : 'time');
  }, [request, step, known, petFirst, dogs]);

  const confirm = useSave(createBooking, {
    onSuccess: () => setStep('done'),
    onError: (code) => {
      // La hora se ocupó mientras se confirmaba: se vuelve a elegir con datos frescos.
      if (code === 'slotTaken' || code === 'slotUnavailable') {
        setTime(null);
        setStep('time');
      }
      // El servicio que se muestra ya no es el actual: se empieza por elegirlo otra vez.
      if (code === 'priceChanged' || code === 'sizeNotOffered' || code === 'serviceUnavailable' || code === 'speciesNotOffered') setStep('service');
    },
  });

  // La hora elegida puede ocuparse antes de confirmar, por ejemplo mientras se inicia sesión.
  const toast = useToast();
  const lost = date !== null && (step === 'dog' || step === 'review') && slots !== undefined && !slot && !confirm.isPending;
  useEffect(() => {
    if (!lost) return;
    toast(t.app.errors.slotUnavailable, 'error');
    setTime(null);
    setStep('time');
  }, [lost, toast, t]);

  // La mascota elegida o recién añadida manda: fija la tarifa, y si cambia hay que volver a elegir hora.
  const tariff = dog ? tariffOf(dog) : null;
  const refused = dog && service ? refusal(service, dog) : null;
  useEffect(() => {
    if (!dog || !service || step === 'loading' || step === 'done') return;
    if (refused) {
      setDogId(null);
      return;
    }
    if (!bySize || tariff === size) return;
    setSize(tariff);
    if (!time) return;
    toast(t.app.booking.otherSize(dog.name, t.account.sizes[tariff!].toLowerCase()));
    setTime(null);
    setStep('time');
  }, [dog, service, step, refused, bySize, tariff, size, time, toast, t]);

  const pickDate = (next: string) => {
    setDate(next);
    setTime(null);
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    requestAnimationFrame(() => slotsRef.current?.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' }));
  };

  const title = {
    loading: t.booking.chooseService,
    service: t.booking.chooseService,
    size: t.app.booking.chooseSize,
    time: t.booking.chooseTime,
    dog: t.app.booking.chooseDog,
    review: t.booking.review,
    done: t.app.booking.doneTitle,
  }[step];

  const resume = new URLSearchParams({ servicio: service?.id ?? '', fecha: date ?? '', hora: time ?? '', ...(size && { tamano: size }) });
  const volver = encodeURIComponent(`/negocio/${business.slug}?${resume}`);
  const canChooseDog = profile?.role === 'customer';
  const showDogForm = canChooseDog && dogs !== undefined && (addingDog || dogs.length === 0);

  const footer = {
    loading: undefined,
    service: undefined,
    size: undefined,
    time: (
      <Button size="lg" className="w-full" disabled={!slot} onClick={() => setStep(dog ? 'review' : 'dog')}>
        {date && slot
          ? `${t.booking.continue}: ${formatDay(date, lang, { weekday: 'short', day: 'numeric', month: 'short' })}, ${slot.time}`
          : t.booking.continue}
      </Button>
    ),
    dog: showDogForm ? undefined : (
      <div className="flex flex-wrap gap-2 *:flex-1">
        {service && time && (
          <Button size="lg" variant="outline" onClick={() => setStep('time')}>
            {t.booking.otherTime}
          </Button>
        )}
        {canChooseDog && (
          <Button size="lg" disabled={!dog || refused !== null} onClick={() => setStep(!service ? 'service' : time ? 'review' : 'time')}>
            {t.booking.continue}
          </Button>
        )}
      </div>
    ),
    review: (
      <div className="flex flex-wrap gap-2 *:flex-1">
        <Button size="lg" variant="outline" disabled={confirm.isPending} onClick={() => setStep('time')}>
          {t.common.back}
        </Button>
        <Button
          size="lg"
          disabled={!slot || !dog || !service || !terms || confirm.isPending}
          onClick={() =>
            slot &&
            dog &&
            service &&
            terms &&
            confirm.mutate({ serviceId: service.id, dogId: dog.id, startsAt: slot.startsAt, notes, priceCents: terms.priceCents })
          }
        >
          {confirm.isPending ? `${t.app.booking.confirming}…` : t.app.booking.confirm}
        </Button>
      </div>
    ),
    done: (
      <div className="flex flex-wrap gap-2 *:flex-1">
        <Button size="lg" variant="outline" onClick={onClose}>
          {t.common.close}
        </Button>
        <ButtonLink size="lg" to="/cuenta/reservas">
          {t.app.booking.seeBookings}
        </ButtonLink>
      </div>
    ),
  }[step];

  /** Con la mascota ya elegida, solo los servicios que la admiten. */
  const offered = business.services.filter((s) => !dog || refusal(s, dog) === null);

  const summary = service && terms && date && time && (
    <>
      <div className="rounded-card bg-sage p-5">
        <p className="text-2xl font-bold tracking-tight first-letter:uppercase">{formatDay(date, lang)}</p>
        <p className="mt-1 text-lg tabular-nums">
          {time} – {toTime(toMinutes(time) + terms.durationMinutes)}
        </p>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2.5 *:even:text-right *:even:font-semibold *:odd:text-soft">
        <dt>{t.booking.business}</dt>
        <dd>{business.name}</dd>
        <dt>{t.booking.service}</dt>
        <dd>{service.name}</dd>
        <dt>{t.app.booking.dog}</dt>
        <dd>{dog && `${dog.name} (${kind(dog).toLowerCase()})`}</dd>
        <dt>{t.booking.duration}</dt>
        <dd>{formatDuration(terms.durationMinutes)}</dd>
        <dt>{t.booking.price}</dt>
        <dd>{formatPrice(terms.priceCents, lang)}</dd>
        {step === 'done' && (
          <>
            <dt>{t.app.booking.status}</dt>
            <dd>
              <StatusBadge status="confirmed" />
            </dd>
          </>
        )}
      </dl>
      <p className="text-[15px] text-soft">{t.app.booking.policy(business.cancellationHours)}</p>
    </>
  );

  return (
    <Dialog open={request !== null} onOpenChange={(open) => !open && !confirm.isPending && onClose()} title={title} footer={footer}>
      {step === 'loading' && <Skeleton className="h-40" />}

      {step === 'service' && (
        <div className="grid gap-4">
          {dog && (
            <div className="flex items-center justify-between gap-3 rounded-control bg-paper py-1.5 pr-1.5 pl-4">
              <p className="text-[15px] font-semibold">{t.app.booking.forPet(dog.name, kind(dog))}</p>
              <Button variant="ghost" className="text-forest" onClick={() => setStep('dog')}>
                {t.booking.change}
              </Button>
            </div>
          )}
          {offered.length === 0 && dog ? (
            <EmptyState
              icon={SearchX}
              title={dog.species === 'cat' ? t.app.booking.noneForCat : t.app.booking.noneForDog}
              text={t.app.booking.noneText}
              action={
                <ButtonLink to={dog.species === 'cat' ? '/buscar?mascota=gato' : '/buscar?mascota=perro'} onClick={onClose}>
                  {dog.species === 'cat' ? t.app.booking.seeForCat : t.app.booking.seeForDog}
                </ButtonLink>
              }
            />
          ) : (
            <ul className="grid gap-2">
              {offered.map((s) => {
                const known = dog && s.sizes.length ? s.sizes.find((z) => z.size === tariffOf(dog)) : s.sizes.length ? null : s;
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setService(s);
                        setDate(null);
                        setTime(null);
                        setSize(dog && s.sizes.length ? tariffOf(dog) : null);
                        setStep(s.sizes.length && !dog ? 'size' : 'time');
                      }}
                      className="flex min-h-16 w-full items-center justify-between gap-4 rounded-control border border-line px-4 py-3 text-left transition-colors hover:border-forest hover:bg-sage/40"
                    >
                      <span>
                        <span className="block font-bold">{s.name}</span>
                        <span className="block text-sm text-soft">{known ? formatDuration(known.durationMinutes) : t.app.booking.sizeText}</span>
                        {!dog && <AdmittedPets species={s.species} className="mt-0.5 text-sm text-soft" />}
                      </span>
                      <span className="shrink-0 font-bold tabular-nums">
                        {known ? formatPrice(known.priceCents, lang) : t.app.booking.fromPrice(formatPrice(s.priceCents, lang))}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {step === 'size' && service && (
        <div className="grid gap-4">
          <p className="text-soft">
            {service.name}. {t.app.booking.sizeText}
          </p>
          <ul className="grid gap-2">
            {service.sizes.map((z) => {
              return (
                <li key={z.size}>
                  <button
                    type="button"
                    onClick={() => {
                      setSize(z.size);
                      setDate(null);
                      setTime(null);
                      setStep('time');
                    }}
                    className="flex min-h-16 w-full items-center justify-between gap-4 rounded-control border border-line px-4 py-3 text-left transition-colors hover:border-forest hover:bg-sage/40"
                  >
                    <span>
                      <span className="block font-bold">
                        {z.size === 'cat' ? t.account.sizes.cat : `${t.app.dogs.species.dog}, ${t.account.sizes[z.size].toLowerCase()}`}
                      </span>
                      <span className="text-sm text-soft">{formatDuration(z.durationMinutes)}</span>
                    </span>
                    <span className="font-bold tabular-nums">{formatPrice(z.priceCents, lang)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {step === 'time' && service && terms && (
        <div className="grid gap-5">
          <div className="flex items-center justify-between gap-3 rounded-control bg-paper py-1.5 pr-1.5 pl-4">
            <p className="text-[15px]">
              <span className="font-bold">{service.name}</span>{' '}
              <span className="text-soft">
                {bySize && size && `${t.account.sizes[size].toLowerCase()}, `}
                {formatDuration(terms.durationMinutes)}, {formatPrice(terms.priceCents, lang)}
              </span>
            </p>
            <Button variant="ghost" className="text-forest" onClick={() => setStep('service')}>
              {t.booking.change}
            </Button>
          </div>
          <MonthCalendar key={`${service.id}${size}`} serviceId={service.id} size={size} value={date} onChange={pickDate} />
          <div ref={slotsRef} aria-live="polite" className="border-t border-line pt-5">
            {date && <p className="mb-3 font-bold first-letter:uppercase">{formatDay(date, lang)}</p>}
            <SlotPicker serviceId={service.id} size={size} date={date} value={time} onChange={setTime} />
          </div>
        </div>
      )}

      {step === 'dog' &&
        (status === 'loading' || (canChooseDog && !dogs) ? (
          <Skeleton className="h-40" />
        ) : !profile ? (
          <div className="grid gap-4 py-2">
            <p>{t.app.booking.loginNeeded}</p>
            <div className="grid gap-2 sm:grid-cols-2">
              <ButtonLink size="lg" to={`/registro?volver=${volver}`}>
                {t.app.booking.register}
              </ButtonLink>
              <ButtonLink size="lg" variant="soft" to={`/acceder?volver=${volver}`}>
                {t.app.booking.login}
              </ButtonLink>
            </div>
          </div>
        ) : !canChooseDog ? (
          <Notice tone="warn">{t.app.booking.proAccount}</Notice>
        ) : showDogForm ? (
          <div className="grid gap-4">
            {dogs?.length === 0 && <p className="text-soft">{t.app.booking.firstDog}</p>}
            <DogForm
              initialSpecies={size === 'cat' || (service && !service.species.includes('dog')) ? 'cat' : 'dog'}
              onSaved={(id) => {
                setDogId(id);
                setAddingDog(false);
              }}
            />
          </div>
        ) : (
          <div className="grid gap-5">
            <div role="radiogroup" aria-label={t.app.booking.chooseDog} className="grid gap-2">
              {dogs?.map((d) => {
                const Icon = speciesIcon[d.species];
                const no = service ? refusal(service, d) : null;
                return (
                  <button
                    key={d.id}
                    type="button"
                    role="radio"
                    aria-checked={dogId === d.id}
                    disabled={no !== null}
                    onClick={() => setDogId(d.id)}
                    className={cn(
                      'flex min-h-18 items-center gap-4 rounded-control border p-2.5 text-left transition-colors',
                      no ? 'border-line bg-paper' : dogId === d.id ? 'border-forest bg-sage' : 'border-line hover:border-forest',
                    )}
                  >
                    {d.photoUrl ? (
                      <img src={d.photoUrl} alt="" className={cn('size-14 rounded-[10px] object-cover', no && 'opacity-50')} />
                    ) : (
                      <span className={cn('grid size-14 place-items-center rounded-[10px] bg-paper text-forest', no && 'opacity-50')}>
                        <Icon className="size-6" aria-hidden />
                      </span>
                    )}
                    <span>
                      <span className={cn('block font-bold', no && 'text-soft')}>{d.name}</span>
                      <span className="block text-sm text-soft">{[kind(d), d.breed].filter(Boolean).join(', ')}</span>
                      {no && <span className="block text-sm font-semibold text-warn">{t.app.booking[no]}</span>}
                    </span>
                  </button>
                );
              })}
              <Button variant="ghost" className="justify-self-start text-forest" onClick={() => setAddingDog(true)}>
                <Plus className="size-4" aria-hidden />
                {t.app.booking.addDog}
              </Button>
            </div>
            {service && dogs?.every((d) => refusal(service, d) !== null) && (
              <Button
                variant="soft"
                className="justify-self-start"
                onClick={() => {
                  setService(null);
                  setSize(null);
                  setDate(null);
                  setTime(null);
                }}
              >
                {t.app.booking.otherService}
              </Button>
            )}
            <p className="flex items-start gap-2 text-[15px] text-soft">
              <Eye className="mt-0.5 size-5 shrink-0 text-forest" aria-hidden />
              {t.app.booking.fileShared(business.name)}
            </p>
          </div>
        ))}

      {step === 'review' && (
        <div className="grid gap-5">
          {summary}
          <TextAreaField
            label={`${t.app.booking.notes} (${t.app.form.optional})`}
            hint={t.app.booking.notesHint}
            maxLength={500}
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>
      )}

      {step === 'done' && (
        <div className="grid gap-5">
          <p role="status" className="flex items-center gap-3 font-semibold">
            <CircleCheck className="size-7 shrink-0 text-forest" aria-hidden />
            {t.app.booking.doneText}
          </p>
          {summary}
        </div>
      )}
    </Dialog>
  );
}
