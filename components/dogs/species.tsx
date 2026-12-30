import { Cat, Dog, type LucideIcon } from 'lucide-react';
import { useI18n } from '@/contexts/I18nContext';
import { cn } from '@/lib/utils/cn';
import type { DogFile, PetSpecies, Service, Tariff } from '@/types/domain';

export const speciesIcon: Record<PetSpecies, LucideIcon> = { dog: Dog, cat: Cat };

/** Etiqueta con icono: perro o gato. */
export function SpeciesBadge({ species, className }: { species: PetSpecies; className?: string }) {
  const { t } = useI18n();
  const Icon = speciesIcon[species];
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-[13px] leading-none font-bold text-forest-deep', className)}>
      <Icon className="size-4" aria-hidden />
      {t.app.dogs.species[species]}
    </span>
  );
}

/** "Para perros y gatos", con sus iconos. */
export function AdmittedPets({ species, className }: { species: PetSpecies[]; className?: string }) {
  const { t } = useI18n();
  if (species.length === 0) return null;
  const list = (['dog', 'cat'] as const).filter((s) => species.includes(s));
  return (
    <span className={cn('inline-flex items-center gap-1.5', className)}>
      {list.map((s) => {
        const Icon = speciesIcon[s];
        return <Icon key={s} className="size-4 shrink-0 text-forest" aria-hidden />;
      })}
      {t.business.forPets[list.length === 2 ? 'both' : list[0]!]}
    </span>
  );
}

/** Tarifa que le corresponde: el tamaño en perros, y una propia para gatos. */
export const tariffOf = (pet: Pick<DogFile, 'species' | 'size'>): Tariff => (pet.species === 'cat' ? 'cat' : (pet.size ?? 'medium'));

/** Motivo por el que un servicio no admite a una mascota, o null si la admite. */
export function refusal(service: Service, pet: Pick<DogFile, 'species' | 'size'>): 'notForCat' | 'notForDog' | 'notForSize' | null {
  if (!service.species.includes(pet.species)) return pet.species === 'cat' ? 'notForCat' : 'notForDog';
  if (service.sizes.length > 0 && !service.sizes.some((z) => z.size === tariffOf(pet))) return 'notForSize';
  return null;
}
