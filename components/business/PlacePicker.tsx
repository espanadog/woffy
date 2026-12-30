import { LocateFixed, MapPin, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { useI18n } from '@/contexts/I18nContext';
import { useToast } from '@/contexts/ToastContext';
import { searchPlaces, type IndexedPlace } from '@/lib/places';
import { cn } from '@/lib/utils/cn';
import { toAppError } from '@/services/errors';
import { locate } from '@/services/location';

interface Props {
  label: string;
  /** Texto del municipio elegido, o "Cerca de mí". */
  value: string;
  onPick: (place: IndexedPlace) => void;
  onClear?: () => void;
  /** Muestra "Cerca de mí" y avisa cuando ya hay ubicación. */
  onLocate?: () => void;
  placeholder?: string;
  error?: string;
  /** `bar`: dentro del buscador de la portada. */
  look?: 'field' | 'bar';
}

/** Buscador de municipios de España, con teclado y lector de pantalla. */
export function PlacePicker({ label, value, onPick, onClear, onLocate, placeholder, error, look = 'field' }: Props) {
  const { t } = useI18n();
  const toast = useToast();
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const [text, setText] = useState(value);
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<IndexedPlace[] | null>(null);
  const [active, setActive] = useState(-1);
  const [locating, setLocating] = useState(false);
  // Al enfocar con un municipio ya elegido se ofrecen los principales, no solo ese.
  const query = text === value ? '' : text;

  useEffect(() => setText(value), [value]);
  useEffect(() => {
    if (!open) return;
    let current = true;
    searchPlaces(query).then(
      (found) => {
        if (!current) return;
        setOptions(found);
        setActive(query ? 0 : -1);
      },
      (e: unknown) => current && toast(t.app.errors[toAppError(e).code], 'error'),
    );
    return () => {
      current = false;
    };
  }, [open, query, toast, t]);

  const close = () => {
    setOpen(false);
    setText(value);
  };
  const pick = (p: IndexedPlace) => {
    setOpen(false);
    setText(p.name);
    onPick(p);
  };
  const useMine = async () => {
    setLocating(true);
    try {
      await locate();
      setOpen(false);
      onLocate?.();
    } catch (e) {
      toast(t.app.errors[toAppError(e).code], 'error');
    } finally {
      setLocating(false);
    }
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const count = options?.length ?? 0;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) return setOpen(true);
      if (count) setActive((a) => (a + (e.key === 'ArrowDown' ? 1 : count - 1) + (a < 0 && e.key === 'ArrowUp' ? 1 : 0)) % count);
    } else if (e.key === 'Enter' && open && options?.[active]) {
      e.preventDefault();
      pick(options[active]);
    } else if (e.key === 'Escape' && open) {
      e.stopPropagation();
      close();
    }
  };
  const bar = look === 'bar';

  return (
    <div
      ref={root}
      className={cn('relative min-w-0', bar && 'flex-1 rounded-control transition-colors hover:bg-paper')}
      onBlur={(e) => !root.current?.contains(e.relatedTarget) && close()}
    >
      {bar && <MapPin className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-forest" aria-hidden />}
      <label
        htmlFor={id}
        className={bar ? 'pointer-events-none absolute top-2.5 left-11 text-[13px] leading-none font-semibold text-soft' : 'mb-1.5 block text-sm font-semibold'}
      >
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          role="combobox"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={open && active >= 0 ? `${id}-${active}` : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-help` : undefined}
          autoComplete="off"
          spellCheck={false}
          placeholder={placeholder ?? t.search.placePlaceholder}
          value={text}
          onFocus={(e) => {
            setOpen(true);
            e.target.select();
          }}
          onClick={() => setOpen(true)}
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
          }}
          onKeyDown={onKeyDown}
          className={cn(
            'w-full min-w-0 text-ellipsis text-base',
            bar
              ? 'h-15 rounded-control bg-transparent pt-5 pr-11 pl-[43px] font-semibold placeholder:text-ink'
              : 'min-h-12 rounded-control border border-line bg-white pr-11 pl-3.5 placeholder:text-soft hover:border-forest/50 aria-invalid:border-danger',
          )}
        />
        {value && onClear && (
          <button
            type="button"
            aria-label={t.search.clearPlace}
            onClick={() => {
              setText('');
              onClear();
            }}
            className="absolute top-1/2 right-0.5 grid size-11 -translate-y-1/2 place-items-center rounded-full text-soft hover:text-ink"
          >
            <X className="size-4" />
          </button>
        )}
      </div>
      {error && (
        <p id={`${id}-help`} className="mt-1.5 text-sm font-medium text-danger">
          {error}
        </p>
      )}
      {open && (
        <div className="overlay-in absolute top-full right-0 left-0 z-30 mt-1.5 max-h-[340px] min-w-[min(300px,80vw)] overflow-y-auto rounded-control border border-line bg-white p-1.5 text-ink shadow-float">
          {onLocate && (
            <button
              type="button"
              disabled={locating}
              // Evita que el campo pierda el foco antes del clic.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => void useMine()}
              className="flex min-h-12 w-full items-center gap-3 rounded-[10px] px-3 text-left font-semibold text-forest hover:bg-sage/60"
            >
              <LocateFixed className="size-5" aria-hidden />
              {locating ? `${t.search.locating}…` : t.search.useLocation}
            </button>
          )}
          <ul role="listbox" id={`${id}-list`} aria-label={label}>
            {options?.map((p, i) => (
              <li
                key={`${p.name}|${p.province}`}
                id={`${id}-${i}`}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => e.preventDefault()}
                onMouseMove={() => setActive(i)}
                onClick={() => pick(p)}
                className={cn('min-h-12 cursor-pointer rounded-[10px] px-3 py-1.5 leading-snug', i === active && 'bg-sage/60')}
              >
                <span className="block font-semibold">
                  {p.name}
                  {p.alias && <span className="font-normal text-soft"> ({p.alias})</span>}
                </span>
                <span className="text-sm text-soft">{p.province}</span>
              </li>
            ))}
          </ul>
          {options?.length === 0 && <p className="px-3 py-3 text-soft">{t.search.placeEmpty}</p>}
        </div>
      )}
    </div>
  );
}
