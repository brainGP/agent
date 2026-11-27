import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { PlanningPreferences } from '@/components/planning-preferences';

export function PlanningOnboarding({ settings, busy, onSave }) {
  const [value, setValue] = useState(settings);
  useEffect(() => setValue(settings), [settings]);
  const open = settings.onboardingComplete === false;
  function skip() {
    if (!busy) onSave({ ...settings, onboardingComplete: true });
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) skip();
      }}
    >
      <DialogContent className="max-h-[88dvh] max-w-xl overflow-y-auto">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            onSave({ ...value, onboardingComplete: true });
          }}
        >
          <DialogHeader>
            <DialogTitle>Өөрийн хэмнэлээр төлөвлөе</DialogTitle>
            <DialogDescription>
              Эхлэхээсээ өмнө тохируулаарай. Дараа нь тохиргооноос өөрчилж болно.
            </DialogDescription>
          </DialogHeader>
          <PlanningPreferences
            value={value}
            onChange={(key, next) => setValue((previous) => ({ ...previous, [key]: next }))}
            busy={busy}
          />
          <DialogFooter>
            <Button type="button" variant="ghost" disabled={busy} onClick={skip}>
              Алгасах
            </Button>
            <Button type="submit" disabled={busy}>
              {busy && <Loader2 className="animate-spin" />}Хадгалаад эхлэх
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
