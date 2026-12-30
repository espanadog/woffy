import { differenceInMonths } from 'date-fns';
import { useI18n } from '@/contexts/I18nContext';
import { parseDay } from '@/lib/utils/time';
import type { DogFile } from '@/types/domain';

/** Datos rellenados de la ficha, ya traducidos. Lo que no se indicó no aparece. */
export function useDogFacts() {
  const { t, lang } = useI18n();
  const d = t.app.dogs;
  return (dog: DogFile): [label: string, value: string][] => {
    const months = dog.birthDate ? Math.max(0, differenceInMonths(new Date(), parseDay(dog.birthDate))) : null;
    const rows: [string, string | null][] = [
      [d.breed, dog.breed],
      [d.size, dog.size && t.account.sizes[dog.size]],
      [d.ageLabel, months === null ? null : d.age(Math.floor(months / 12), months)],
      [d.weightLabel, dog.weightKg === null ? null : d.kilos(dog.weightKg.toLocaleString(lang))],
      [d.sex, dog.sex && d.sexes[dog.sex]],
      [d.neutered, dog.neutered === null ? null : d.yesNo[dog.neutered ? 'yes' : 'no']],
      [d.coat, dog.coat && d.coats[dog.coat]],
      [dog.species === 'cat' ? d.withAnimals : d.withDogs, dog.withDogs && d.social[dog.withDogs]],
      [d.withPeople, dog.withPeople && d.social[dog.withPeople]],
    ];
    return rows.filter((r): r is [string, string] => Boolean(r[1]));
  };
}

export function DogFacts({ dog }: { dog: DogFile }) {
  const facts = useDogFacts()(dog);
  return (
    <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-5 gap-y-2 text-[15px]">
      {facts.map(([label, value]) => (
        <div key={label} className="contents *:last:text-right *:last:font-semibold *:first:text-soft">
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
