import { zodResolver } from '@hookform/resolvers/zod';
import { ChevronDown } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { speciesIcon } from './species';
import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Feedback';
import { SelectField, TextAreaField, TextField } from '@/components/ui/Field';
import { ImagePicker } from '@/components/ui/ImagePicker';
import { useAuth } from '@/contexts/AuthContext';
import { useI18n } from '@/contexts/I18nContext';
import { useSave } from '@/hooks/queries';
import { useFormError } from '@/hooks/useFormError';
import { zonedNow } from '@/lib/utils/time';
import { dogSchema, parseWeight, type DogValues } from '@/lib/validation/forms';
import { saveDog } from '@/services/customer';
import type { Dog, PetSpecies } from '@/types/domain';

/** Alta y edición. También se usa dentro del proceso de reserva. */
export function DogForm({ dog, initialSpecies = 'dog', onSaved }: { dog?: Dog; initialSpecies?: PetSpecies; onSaved: (id: string) => void }) {
  const { t } = useI18n();
  const d = t.app.dogs;
  const { profile } = useAuth();
  const errorText = useFormError();
  const [photo, setPhoto] = useState<File>();
  const optional = (label: string) => `${label} (${t.app.form.optional})`;
  const save = useSave(
    (v: DogValues) =>
      saveDog(
        profile?.id ?? '',
        {
          name: v.name,
          species: v.species,
          size: v.species === 'dog' ? v.size || null : null,
          breed: v.breed || null,
          birthDate: v.birthDate || null,
          weightKg: parseWeight(v.weight),
          sex: v.sex || null,
          neutered: v.neutered ? v.neutered === 'yes' : null,
          coat: v.coat || null,
          withDogs: v.withDogs || null,
          withPeople: v.withPeople || null,
          notes: v.notes || null,
          photo,
        },
        dog,
      ),
    { success: t.app.dogs.saved, onSuccess: onSaved },
  );
  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<DogValues>({
    resolver: zodResolver(dogSchema),
    defaultValues: {
      name: dog?.name ?? '',
      breed: dog?.breed ?? '',
      species: dog?.species ?? initialSpecies,
      size: dog?.size ?? '',
      birthDate: dog?.birthDate ?? '',
      weight: dog?.weightKg != null ? String(dog.weightKg).replace('.', ',') : '',
      sex: dog?.sex ?? '',
      neutered: dog?.neutered == null ? '' : dog.neutered ? 'yes' : 'no',
      coat: dog?.coat ?? '',
      withDogs: dog?.withDogs ?? '',
      withPeople: dog?.withPeople ?? '',
      notes: dog?.notes ?? '',
    },
  });

  const species = watch('species');
  const [more, setMore] = useState(dog !== undefined);
  const extraError = Boolean(errors.weight || errors.birthDate || errors.notes);
  // Un error dentro del apartado plegado no se vería.
  useEffect(() => {
    if (extraError) setMore(true);
  }, [extraError]);
  const choices = (options: Record<string, string>) => (
    <>
      <option value="">{d.noAnswer}</option>
      {Object.entries(options).map(([value, label]) => (
        <option key={value} value={value}>
          {label}
        </option>
      ))}
    </>
  );

  return (
    <form
      noValidate
      className="grid gap-5"
      onSubmit={(e) => {
        // El formulario puede estar dentro de otro diálogo: no debe enviar nada más.
        e.stopPropagation();
        void handleSubmit((v) => save.mutate(v))(e);
      }}
    >
      <fieldset>
        <legend className="mb-1.5 text-sm font-semibold">{d.kind}</legend>
        <div className="grid grid-cols-2 gap-2">
          {(['dog', 'cat'] as const).map((s) => {
            const Icon = speciesIcon[s];
            return (
              <label
                key={s}
                className="flex min-h-13 cursor-pointer items-center justify-center gap-2.5 rounded-control border border-line bg-white font-bold transition-colors hover:border-forest/50 has-checked:border-forest has-checked:bg-sage has-focus-visible:outline-3 has-focus-visible:outline-forest/60"
              >
                <input type="radio" value={s} className="sr-only" {...register('species')} />
                <Icon className="size-6 text-forest" strokeWidth={1.8} aria-hidden />
                {d.species[s]}
              </label>
            );
          })}
        </div>
      </fieldset>
      <div className="grid grid-cols-[112px_minmax(0,1fr)] gap-4">
        <ImagePicker
          label={t.app.dogs.photo}
          action={dog?.photoUrl || photo ? t.app.form.edit : t.app.form.addPhoto}
          url={dog?.photoUrl ?? null}
          onPick={setPhoto}
          preview
          className="aspect-square p-2"
        />
        <div className="grid content-start gap-4">
          <TextField label={t.app.dogs.name} autoComplete="off" error={errorText(errors.name)} {...register('name')} />
          {species === 'dog' && <SelectField label={t.app.dogs.size} error={errorText(errors.size)} {...register('size')}>
            <option value="" disabled>
              {t.app.form.choose}
            </option>
            {(['small', 'medium', 'large'] as const).map((s) => (
              <option key={s} value={s}>
                {t.account.sizes[s]}
              </option>
            ))}
          </SelectField>}
        </div>
      </div>
      <TextField label={optional(d.breed)} autoComplete="off" error={errorText(errors.breed)} {...register('breed')} />
      {/* Abierto al editar; plegado al dar de alta, para no alargar una reserva. */}
      <details
        open={more}
        onToggle={(e) => setMore(e.currentTarget.open)}
        className="group rounded-control border border-line [&[open]>summary>svg]:rotate-180"
      >
        <summary className="flex min-h-13 list-none items-center justify-between gap-3 px-4 font-bold [&::-webkit-details-marker]:hidden">
          <span>
            {d.more} <span className="font-normal text-soft">({t.app.form.optional})</span>
          </span>
          <ChevronDown className="size-5 text-soft transition-transform" aria-hidden />
        </summary>
        <div className="grid gap-5 px-4 pb-5">
          <p className="text-[15px] text-soft">{d.moreHint}</p>
          <div className="grid grid-cols-2 items-start gap-x-3 gap-y-4">
            <TextField label={d.weight} inputMode="decimal" autoComplete="off" error={errorText(errors.weight)} {...register('weight')} />
            <TextField label={d.birth} type="date" max={zonedNow().date} error={errorText(errors.birthDate)} {...register('birthDate')} />
            <SelectField label={d.sex} {...register('sex')}>
              {choices(d.sexes)}
            </SelectField>
            <SelectField label={d.neutered} {...register('neutered')}>
              {choices(d.yesNo)}
            </SelectField>
          </div>
          <SelectField label={d.coat} {...register('coat')}>
            {choices(d.coats)}
          </SelectField>
          <SelectField label={species === 'cat' ? d.withAnimals : d.withDogs} {...register('withDogs')}>
            {choices(d.social)}
          </SelectField>
          <SelectField label={d.withPeople} {...register('withPeople')}>
            {choices(d.social)}
          </SelectField>
          <TextAreaField label={d.notes} hint={d.notesHint} error={errorText(errors.notes)} {...register('notes')} />
        </div>
      </details>
      <Notice>{d.visibility}</Notice>
      <Button type="submit" size="lg" disabled={save.isPending}>
        {save.isPending ? `${t.app.form.saving}…` : dog ? t.app.form.save : t.app.dogs.add}
      </Button>
    </form>
  );
}
