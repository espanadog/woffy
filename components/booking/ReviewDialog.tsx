import { Star } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { TextAreaField } from '@/components/ui/Field';
import { useI18n } from '@/contexts/I18nContext';
import { useSave } from '@/hooks/queries';
import { cn } from '@/lib/utils/cn';
import { createReview } from '@/services/customer';
import type { CustomerBooking } from '@/types/domain';

export function ReviewDialog({ booking, onClose }: { booking: CustomerBooking; onClose: () => void }) {
  const { t } = useI18n();
  const r = t.app.bookings;
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [missing, setMissing] = useState(false);
  const save = useSave(() => createReview(booking.id, rating, comment), { success: r.reviewed, onSuccess: onClose });

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={r.reviewTitle(booking.businessName)}
      footer={
        <Button size="lg" className="w-full" disabled={save.isPending} onClick={() => (rating ? save.mutate(undefined) : setMissing(true))}>
          {r.reviewSend}
        </Button>
      }
    >
      <div role="radiogroup" aria-label={r.rating} className="-ml-1.5 flex">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={rating === n}
            aria-label={r.stars(n)}
            onClick={() => setRating(n)}
            className="grid size-13 place-items-center rounded-control hover:bg-sage"
          >
            <Star className={cn('size-8 text-forest', n <= rating && 'fill-current')} strokeWidth={1.6} aria-hidden />
          </button>
        ))}
      </div>
      {missing && !rating && (
        <p role="alert" className="text-sm font-medium text-danger">
          {r.reviewMissing}
        </p>
      )}
      <TextAreaField
        className="mt-5"
        label={`${r.comment} (${t.app.form.optional})`}
        hint={r.reviewHint}
        rows={4}
        maxLength={1000}
        value={comment}
        onChange={(e) => setComment(e.target.value)}
      />
    </Dialog>
  );
}
