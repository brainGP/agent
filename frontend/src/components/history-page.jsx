import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  MoreHorizontal,
  Pencil,
  Trash2,
  Search,
  Plus,
  CalendarDays,
  Check,
  X,
} from 'lucide-react';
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { HoverCard, HoverCardTrigger, HoverCardContent } from '@/components/ui/hover-card';
import { calendarDays, dateLabel, monthKey, shiftMonth, shiftDate } from '@/lib/calendar';
import { localDate, time } from '@/lib/api';
import { cn } from '@/lib/utils';
import { createSearchIndex, searchPlans, DEFAULT_FILTERS, activeFilterCount } from '@/lib/search';
import { HistoryFilters } from '@/components/history-filters';

function TaskPreview({ tasks = [], limit = 5 }) {
  return (
    <div className="space-y-2.5">
      {tasks.slice(0, limit).map((task) => (
        <div key={task.id} className="flex items-start gap-2 text-xs">
          <span className="w-10 shrink-0 tabular-nums text-muted-foreground">
            {time(task.start)}
          </span>
          <span
            className={cn(
              'min-w-0 flex-1 break-words',
              task.done && 'text-muted-foreground line-through',
            )}
          >
            {task.title}
          </span>
          {task.done && <Check className="size-3 text-muted-foreground" />}
        </div>
      ))}
      {tasks.length > limit && (
        <p className="text-xs text-muted-foreground">Өөр {tasks.length - limit} ажил</p>
      )}
      {!tasks.length && <p className="text-xs text-muted-foreground">Одоогоор ажил нэмээгүй.</p>}
    </div>
  );
}
export function HistoryPage({
  history,
  onSelect,
  onRename,
  onDelete,
  busy,
  onNew,
  timezone = 'Asia/Ulaanbaatar',
}) {
  const today = localDate(timezone);
  const [month, setMonth] = useState(() => monthKey(today));
  const [selected, setSelected] = useState(today);
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const calendarRef = useRef(null),
    focusDate = useRef(false);
  const [editing, setEditing] = useState(null),
    [title, setTitle] = useState('');
  const index = useMemo(() => createSearchIndex(history), [history]);
  const results = useMemo(
    () => searchPlans(index, deferredSearch, filters),
    [index, deferredSearch, filters],
  );
  const items = useMemo(() => results.map(({ plan }) => plan), [results]);
  const matches = useMemo(
    () => new Map(results.map(({ plan, matchedTask }) => [plan.id, matchedTask])),
    [results],
  );
  const filtering = !!search.trim() || activeFilterCount(filters) > 0;
  const byDate = useMemo(() => {
    const result = new Map();
    for (const item of items) result.set(item.date, [...(result.get(item.date) || []), item]);
    return result;
  }, [items]);
  const chosen = byDate.get(selected) || [];
  const taskCount = chosen.reduce((count, plan) => count + (plan.tasks?.length || 0), 0);
  const freshEditing = history.find((item) => item.id === editing?.id) || editing;
  useEffect(() => {
    if ((!deferredSearch.trim() && !activeFilterCount(filters)) || !items.length) return;
    if (!items.some((item) => item.date === selected)) {
      setMonth(monthKey(items[0].date));
      setSelected(items[0].date);
    }
  }, [deferredSearch, filters, items]);
  function chooseMonth(next) {
    setMonth(next);
    setSelected(`${next}-01`);
  }
  useEffect(() => {
    if (!focusDate.current) return;
    calendarRef.current?.querySelector(`[data-date="${selected}"]`)?.focus({ preventScroll: true });
    focusDate.current = false;
  }, [selected, month]);
  function moveSelection(event, date) {
    const offsets = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    let offset = offsets[event.key];
    const weekday = (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7;
    if (event.key === 'Home') offset = -weekday;
    if (event.key === 'End') offset = 6 - weekday;
    if (event.key === 'Enter') {
      event.preventDefault();
      if (!busy) onNew(date);
      return;
    }
    if (offset === undefined) return;
    event.preventDefault();
    const next = shiftDate(date, offset);
    focusDate.current = true;
    setSelected(next);
    setMonth(monthKey(next));
  }
  return (
    <main className="history-page content-page enter min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6 sm:py-6">
      <div className="history-inner mx-auto w-full max-w-6xl">
        <div className="history-heading flex shrink-0 flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Төлөвлөгөөний хуанли</h1>
          </div>
          <Button onClick={() => onNew(selected)} disabled={busy}>
            <Plus />
            Шинэ төлөвлөгөө
          </Button>
        </div>
        <div className="history-toolbar my-4 flex shrink-0 flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <div className="relative min-w-0 flex-1 sm:max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground" />
              <Input
                className="history-search h-10 bg-zinc-50/50 pl-9 pr-9 shadow-none"
                placeholder="Будаа, budaa, agshaah…"
                aria-label="Түүхээс хайх"
                value={search}
                maxLength={200}
                aria-busy={search !== deferredSearch}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') setSearch('');
                }}
                onChange={(e) => setSearch(e.target.value)}
              />
              {search && (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Хайлтыг цэвэрлэх"
                  onClick={() => setSearch('')}
                  className="absolute right-1 top-1 size-8"
                >
                  <X className="size-3.5" />
                </Button>
              )}
            </div>
            <HistoryFilters value={filters} onChange={setFilters} today={today} />
            {activeFilterCount(filters) > 0 && (
              <Button
                variant="ghost"
                size="icon"
                aria-label="Бүх шүүлтүүрийг цэвэрлэх"
                onClick={() => setFilters(DEFAULT_FILTERS)}
                className="size-9 shrink-0"
              >
                <X className="size-3.5" />
              </Button>
            )}
          </div>
          <p className="text-xs text-muted-foreground" aria-live="polite">
            {filtering
              ? `${items.length} / ${history.length} төлөвлөгөө`
              : `${items.length} төлөвлөгөө`}{' '}
          </p>
        </div>
        <div className="history-layout grid items-start gap-4">
          <section
            className="calendar-panel min-w-0 overflow-hidden rounded-xl border bg-background"
            aria-label="Сарын хуанли"
          >
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
              <h2 className="text-sm font-semibold" aria-live="polite">
                {dateLabel(`${month}-01`, { year: 'numeric', month: 'long', day: undefined })}
              </h2>
              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setMonth(monthKey(today));
                    setSelected(today);
                  }}
                >
                  Өнөөдөр
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-8"
                  aria-label="Өмнөх сар"
                  onClick={() => chooseMonth(shiftMonth(month, -1))}
                >
                  <ChevronLeft />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-8"
                  aria-label="Дараах сар"
                  onClick={() => chooseMonth(shiftMonth(month, 1))}
                >
                  <ChevronRight />
                </Button>
              </div>
            </div>
            <div className="grid shrink-0 grid-cols-7 border-b bg-zinc-50/70">
              {['Да', 'Мя', 'Лх', 'Пү', 'Ба', 'Бя', 'Ня'].map((day) => (
                <div
                  key={day}
                  className="py-2 text-center text-[11px] font-medium text-muted-foreground"
                >
                  {day}
                </div>
              ))}
            </div>
            <div ref={calendarRef} className="calendar-grid grid grid-cols-7" aria-label="Өдрүүд">
              {calendarDays(month).map((date) => {
                const plans = byDate.get(date) || [];
                return (
                  <div
                    key={date}
                    className={cn(
                      'calendar-cell relative min-h-24 min-w-0 border-b border-r p-1.5 transition-colors hover:bg-zinc-50 sm:p-2',
                      monthKey(date) !== month && 'bg-zinc-50/60 text-muted-foreground',
                      selected === date && 'bg-zinc-100/70 ring-1 ring-inset ring-zinc-300',
                    )}
                  >
                    <button
                      type="button"
                      onClick={(event) => {
                        setSelected(date);
                        event.currentTarget.focus({ preventScroll: true });
                      }}
                      onDoubleClick={() => !busy && onNew(date)}
                      onKeyDown={(event) => moveSelection(event, date)}
                      data-date={date}
                      tabIndex={selected === date ? 0 : -1}
                      aria-label={`${date}, ${plans.length} төлөвлөгөө`}
                      aria-pressed={selected === date}
                      aria-current={date === today ? 'date' : undefined}
                      className="absolute inset-0 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                    />
                    <span
                      className={cn(
                        'calendar-date-marker pointer-events-none relative mb-1 inline-flex size-6 items-center justify-center rounded-full text-xs tabular-nums',
                        date === today && 'bg-zinc-900 font-medium text-white',
                      )}
                    >
                      {Number(date.slice(-2))}
                    </span>
                    {plans.length > 1 && (
                      <span className="pointer-events-none absolute right-2 top-2 text-[10px] tabular-nums text-muted-foreground">
                        {plans.length}
                      </span>
                    )}
                    <div className="relative space-y-1">
                      {plans.slice(0, 1).map((item) => (
                        <HoverCard key={item.id} openDelay={220}>
                          <HoverCardTrigger asChild>
                            <button
                              disabled={busy}
                              onClick={() => {
                                setSelected(date);
                                onSelect(item.id);
                              }}
                              className="calendar-plan block w-full truncate rounded bg-white px-1.5 py-1 text-left text-[10px] font-medium shadow-xs ring-1 ring-zinc-200/70 outline-none hover:bg-zinc-50 focus-visible:ring-2 focus-visible:ring-ring sm:text-[11px]"
                              aria-label={`${item.title}, ${date}`}
                            >
                              {item.title}
                            </button>
                          </HoverCardTrigger>
                          <HoverCardContent>
                            <p className="mb-1 text-sm font-semibold">{item.title}</p>
                            <p className="mb-4 text-xs text-muted-foreground">
                              {dateLabel(date)} · {item.tasks?.length || 0} ажил
                            </p>
                            <TaskPreview tasks={item.tasks} />
                          </HoverCardContent>
                        </HoverCard>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
          <aside
            className="day-details min-w-0 rounded-xl border bg-zinc-50/30 p-4"
            aria-label="Сонгосон өдрийн төлөвлөгөө"
          >
            <div className="mb-2 flex shrink-0 items-center gap-2">
              <CalendarDays className="size-4 text-muted-foreground" />
              <h2 className="text-sm font-semibold">{dateLabel(selected, { weekday: 'long' })}</h2>
            </div>
            <p className="mb-4 shrink-0 text-xs text-muted-foreground">
              {chosen.length} төлөвлөгөө · {taskCount} ажил
            </p>
            <div className="history-page-list min-h-0 space-y-3">
              {chosen.map((item) => (
                <article
                  key={item.id}
                  className="history-page-item rounded-lg border bg-zinc-50/40 p-3"
                >
                  <div className="mb-3 flex items-start gap-1">
                    <button
                      disabled={busy}
                      onClick={() => onSelect(item.id)}
                      className="history-open min-w-0 flex-1 break-words text-left text-sm font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {item.title}
                    </button>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-7 shrink-0"
                          disabled={busy}
                          aria-label={`${item.title} үйлдлүүд`}
                        >
                          <MoreHorizontal />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem
                          onSelect={() => {
                            setEditing(item);
                            setTitle(item.title);
                          }}
                        >
                          <Pencil />
                          Нэр солих
                        </DropdownMenuItem>
                        <DropdownMenuItem variant="destructive" onSelect={() => onDelete(item)}>
                          <Trash2 />
                          Устгах
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                  {deferredSearch.trim() && matches.get(item.id) && (
                    <p className="history-match mb-3 rounded bg-zinc-100 px-2 py-1.5 text-xs leading-5 text-zinc-600">
                      Тохирсон ажил: {matches.get(item.id).title}
                    </p>
                  )}
                  <TaskPreview tasks={item.tasks} />
                  <p className="mt-4 border-t pt-2 text-[11px] text-muted-foreground">
                    {item.tasks?.filter((t) => t.done).length || 0}/{item.tasks?.length || 0} ажил
                    дууссан
                  </p>
                </article>
              ))}
              {!chosen.length && (
                <div className="py-8 text-center">
                  <p className="text-xs leading-6 text-muted-foreground">
                    {filtering
                      ? 'Энэ өдөр хайлтад тохирох төлөвлөгөө алга.'
                      : 'Энэ өдөр төлөвлөгөө алга.'}
                  </p>
                </div>
              )}
            </div>
            <div className="day-add-plan mt-4 shrink-0 border-t pt-4">
              <Button
                className="w-full bg-background"
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => onNew(selected)}
              >
                <Plus />
                Төлөвлөгөө нэмэх
              </Button>
              <p className="mt-2 text-center text-[11px] leading-5 text-muted-foreground">
                Энэ өдөрт шинэ төлөвлөгөө эхлүүлэх
              </p>
            </div>
          </aside>
        </div>
        {filtering && !items.length && (
          <p role="status" className="mt-4 text-sm text-muted-foreground">
            Илэрц олдсонгүй.
          </p>
        )}
        <Dialog
          open={!!editing}
          onOpenChange={(open) => {
            if (!open) setEditing(null);
          }}
        >
          <DialogContent>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (await onRename(freshEditing, title.trim())) setEditing(null);
              }}
            >
              <DialogHeader>
                <DialogTitle>Нэр солих</DialogTitle>
                <DialogDescription>Дараа нь олоход хялбар нэр өгөөрэй.</DialogDescription>
              </DialogHeader>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={80}
                required
                aria-label="Төлөвлөгөөний нэр"
              />
              <DialogFooter>
                <Button variant="outline" type="button" onClick={() => setEditing(null)}>
                  Болих
                </Button>
                <Button disabled={busy || !title.trim()}>Хадгалах</Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>
    </main>
  );
}
