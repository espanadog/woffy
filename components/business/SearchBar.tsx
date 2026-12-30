import { PawPrint, Search } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { buttonStyles } from '@/components/ui/Button';
import { useI18n } from '@/contexts/I18nContext';
import { useBookableCategories } from '@/hooks/queries';
import { cn } from '@/lib/utils/cn';
import type { Place } from '@/types/domain';
import { PlacePicker } from './PlacePicker';

export function SearchBar({ className }: { className?: string }) {
  const { t, lang } = useI18n();
  const navigate = useNavigate();
  const id = useId();
  const { data: categories = [] } = useBookableCategories();
  const [category, setCategory] = useState('');
  const [place, setPlace] = useState<Place | 'me' | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const query = new URLSearchParams();
    if (place === 'me') query.set('cerca', '1');
    else if (place) {
      query.set('ciudad', place.name);
      query.set('provincia', place.province);
    }
    if (category) query.set('categoria', category);
    const text = query.toString();
    void navigate(text ? `/buscar?${text}` : '/buscar');
  };

  return (
    <form
      role="search"
      onSubmit={submit}
      className={cn('flex flex-col gap-1 rounded-card bg-white p-2 text-ink shadow-float sm:flex-row sm:items-center', className)}
    >
      <PlacePicker
        look="bar"
        label={t.search.location}
        placeholder={t.search.allCountry}
        value={place === 'me' ? t.search.nearMe : (place?.name ?? '')}
        onPick={setPlace}
        onLocate={() => setPlace('me')}
        onClear={() => setPlace(null)}
      />
      <div className="mx-3 h-px bg-line sm:mx-0 sm:h-9 sm:w-px" />
      <div className="relative min-w-0 flex-1 rounded-control transition-colors hover:bg-paper">
        <PawPrint className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-forest" aria-hidden />
        <label htmlFor={id} className="pointer-events-none absolute top-2.5 left-11 text-[13px] leading-none font-semibold text-soft">
          {t.search.category}
        </label>
        <select
          id={id}
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="h-15 w-full appearance-none truncate rounded-control bg-transparent pt-5 pr-3 pl-[43px] text-base font-semibold"
        >
          <option value="">{t.search.allCategories}</option>
          {categories.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.name[lang]}
            </option>
          ))}
        </select>
      </div>
      <button type="submit" className={cn(buttonStyles({ size: 'lg' }), 'h-14')}>
        <Search className="size-5" aria-hidden />
        {t.search.submit}
      </button>
    </form>
  );
}
