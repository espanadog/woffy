import { CircleAlert, CircleCheck } from 'lucide-react';
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils/cn';

type Tone = 'success' | 'error';
type ShowToast = (text: string, tone?: Tone) => void;

const ToastContext = createContext<ShowToast | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<{ id: number; text: string; tone: Tone }[]>([]);
  const nextId = useRef(0);

  const show = useCallback<ShowToast>((text, tone = 'success') => {
    const id = nextId.current++;
    // Un solo aviso a la vez: el más reciente es el que importa.
    setToasts([{ id, text, tone }]);
    setTimeout(() => setToasts((list) => list.filter((x) => x.id !== id)), tone === 'error' ? 7000 : 4000);
  }, []);

  return (
    <ToastContext value={show}>
      {children}
      <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-4 top-20 z-[70] grid justify-items-center gap-2">
        {toasts.map(({ id, text, tone }) => {
          const Icon = tone === 'error' ? CircleAlert : CircleCheck;
          return (
            <p
              key={id}
              className={cn(
                'overlay-in flex max-w-md items-start gap-3 rounded-control px-4 py-3 text-[15px] font-semibold text-white shadow-float',
                tone === 'error' ? 'bg-danger' : 'bg-forest-deep',
              )}
            >
              <Icon className="mt-0.5 size-5 shrink-0" aria-hidden />
              {text}
            </p>
          );
        })}
      </div>
    </ToastContext>
  );
}

export function useToast(): ShowToast {
  const show = useContext(ToastContext);
  if (!show) throw new Error('useToast debe usarse dentro de ToastProvider');
  return show;
}
