import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';

export function ResponseFeedbackDialog({ open, onClose, onSubmit, busy }) {
  const [issue, setIssue] = useState('understanding'),
    [comment, setComment] = useState('');
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
    >
      <DialogContent>
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            if (await onSubmit({ issue, comment })) onClose();
          }}
        >
          <DialogHeader>
            <DialogTitle>Юуг сайжруулах вэ?</DialogTitle>
            <DialogDescription>Санал тань энэ хариутай хамт хадгалагдана.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-2">
            {[
              ['understanding', 'Буруу ойлгосон'],
              ['timing', 'Цаг буруу'],
              ['missing-task', 'Ажил орхисон'],
              ['other', 'Бусад'],
            ].map(([key, label]) => (
              <Button
                key={key}
                type="button"
                variant={issue === key ? 'secondary' : 'outline'}
                aria-pressed={issue === key}
                disabled={busy}
                onClick={() => setIssue(key)}
                className="font-normal"
              >
                {label}
              </Button>
            ))}
          </div>
          <Textarea
            aria-label="Сайжруулах санал"
            className="mt-4 min-h-24"
            placeholder="Ямар хариу хүлээж байснаа бичиж болно…"
            value={comment}
            maxLength={600}
            disabled={busy}
            onChange={(event) => setComment(event.target.value)}
          />
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
              Болих
            </Button>
            <Button type="submit" disabled={busy}>
              Санал илгээх
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
