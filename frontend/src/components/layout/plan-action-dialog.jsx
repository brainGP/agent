import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
export function PlanActionDialog({ planner: m }) {
  const action = m.planAction;
  const [title, setTitle] = useState('');
  useEffect(() => setTitle(action?.item.title || ''), [action]);
  const item = m.history.find((plan) => plan.id === action?.item.id) || action?.item;
  const deleting = action?.type === 'delete';
  return (
    <Dialog
      open={!!action}
      onOpenChange={(open) => {
        if (!open && !m.busy) m.setPlanAction(null);
      }}
    >
      <DialogContent hideClose={m.busy}>
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            if (m.busy || !item || (!deleting && !title.trim())) return;
            const success = deleting
              ? await m.deletePlan(item)
              : await m.rename(item, title.trim());
            if (success) m.setPlanAction(null);
          }}
        >
          <DialogHeader>
            <DialogTitle>{deleting ? 'Төлөвлөгөө устгах уу?' : 'Нэр солих'}</DialogTitle>
            <DialogDescription>
              {deleting
                ? `“${item?.title || ''}” төлөвлөгөө болон холбогдох яриа, ажлууд, хадгалсан жишээг устгана. Энэ үйлдлийг буцаах боломжгүй.`
                : 'Дараа нь олоход хялбар нэр өгөөрэй.'}
            </DialogDescription>
          </DialogHeader>
          {!deleting && (
            <Input
              aria-label="Төлөвлөгөөний нэр"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={80}
              disabled={m.busy}
              required
            />
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={m.busy}
              onClick={() => m.setPlanAction(null)}
            >
              Болих
            </Button>
            <Button
              type="submit"
              variant={deleting ? 'destructive' : 'default'}
              disabled={m.busy || (!deleting && !title.trim())}
            >
              {deleting ? 'Устгах' : 'Хадгалах'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
