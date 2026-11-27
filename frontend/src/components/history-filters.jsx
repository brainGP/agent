import { useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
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
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from '@/components/ui/select';
import { DEFAULT_FILTERS, activeFilterCount } from '@/lib/search';
import { shiftDate, shiftMonth } from '@/lib/calendar';

function FilterSelect({ label, value, options, onChange }) {
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">{label}</p>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger aria-label={label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map(([key, text]) => (
            <SelectItem key={key} value={key}>
              {text}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
export function HistoryFilters({ value, onChange, today }) {
  const [open, setOpen] = useState(false),
    [draft, setDraft] = useState(value);
  const count = activeFilterCount(value);
  const invalid = draft.from && draft.to && draft.from > draft.to;
  const field = (name, next) => setDraft((previous) => ({ ...previous, [name]: next }));
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) setDraft(value);
        setOpen(next);
      }}
    >
      <Button
        variant="outline"
        onClick={() => {
          setDraft(value);
          setOpen(true);
        }}
        aria-label="Хайлтын шүүлтүүр"
        className="h-10 gap-2 bg-background font-normal"
      >
        <SlidersHorizontal />
        Шүүлтүүр
        {count > 0 && (
          <span className="rounded bg-zinc-900 px-1.5 text-[11px] text-white">{count}</span>
        )}
      </Button>
      <DialogContent>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!invalid) {
              onChange(draft);
              setOpen(false);
            }
          }}
        >
          <DialogHeader>
            <DialogTitle>Хайлтын шүүлтүүр</DialogTitle>
            <DialogDescription>
              Огноо, ажлын төлөв, төрлөөр төлөвлөгөөгөө шүүгээрэй.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-5 py-2">
            <div className="flex flex-wrap gap-2">
              {[
                ['Өнөөдөр', today, today],
                ['Сүүлийн 7 хоног', shiftDate(today, -6), today],
                [
                  'Энэ сар',
                  `${today.slice(0, 7)}-01`,
                  shiftDate(`${shiftMonth(today.slice(0, 7), 1)}-01`, -1),
                ],
              ].map(([title, from, to]) => (
                <Button
                  key={title}
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setDraft((previous) => ({ ...previous, from, to }))}
                >
                  {title}
                </Button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-4">
              <label className="space-y-2 text-sm font-medium">
                Эхлэх огноо
                <Input
                  type="date"
                  aria-label="Шүүлтүүрийн эхлэх огноо"
                  value={draft.from}
                  onChange={(event) => field('from', event.target.value)}
                />
              </label>
              <label className="space-y-2 text-sm font-medium">
                Дуусах огноо
                <Input
                  type="date"
                  aria-label="Шүүлтүүрийн дуусах огноо"
                  value={draft.to}
                  onChange={(event) => field('to', event.target.value)}
                />
              </label>
            </div>
            {invalid && (
              <p role="alert" className="text-xs text-red-600">
                Дуусах огноо эхлэх огнооноос өмнө байж болохгүй.
              </p>
            )}
            <FilterSelect
              label="Ажлын төлөв"
              value={draft.status}
              onChange={(next) => field('status', next)}
              options={[
                ['all', 'Бүх төлөв'],
                ['pending', 'Дуусаагүй ажилтай'],
                ['complete', 'Бүх ажил дууссан'],
              ]}
            />
            <FilterSelect
              label="Ажлын төрөл"
              value={draft.category}
              onChange={(next) => field('category', next)}
              options={[
                ['all', 'Бүх төрөл'],
                ['study', 'Хичээл'],
                ['work', 'Ажил'],
                ['health', 'Эрүүл мэнд'],
                ['personal', 'Хувийн'],
              ]}
            />
            <FilterSelect
              label="Эрэмбэлэх"
              value={draft.sort}
              onChange={(next) => field('sort', next)}
              options={[
                ['relevance', 'Хамаарлаар'],
                ['newest', 'Огноо: шинэ эхэнд'],
                ['oldest', 'Огноо: хуучин эхэнд'],
              ]}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setDraft(DEFAULT_FILTERS)}>
              Цэвэрлэх
            </Button>
            <Button type="submit" disabled={!!invalid}>
              Шүүлтүүр хэрэглэх
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
