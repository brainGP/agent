import { useEffect, useState } from 'react';
import { ChevronDown, MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { ScheduleSkeleton } from '@/components/loading-states';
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
import { time } from '@/lib/api';
import { cn } from '@/lib/utils';

function TaskEditor({ task, onClose, onEdit, busy }) {
  const [value, setValue] = useState({
    ...task,
    time: time(task.start),
    minutes: task.minutes ?? '',
  });
  const field = (key, data) => setValue((previous) => ({ ...previous, [key]: data }));
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const [h, m] = value.time.split(':').map(Number);
        const ok = await onEdit({
          id: task.id,
          title: value.title,
          start: h * 60 + m,
          minutes: value.minutes === '' ? null : Number(value.minutes),
        });
        if (ok) onClose();
      }}
    >
      <DialogHeader>
        <DialogTitle>Ажил засах</DialogTitle>
        <DialogDescription>Цаг тодорхойгүй бол хугацааг хоосон үлдээгээрэй.</DialogDescription>
      </DialogHeader>
      <div className="space-y-5">
        <label className="block space-y-2 text-sm font-medium">
          Ажлын нэр
          <Input
            value={value.title}
            onChange={(e) => field('title', e.target.value)}
            maxLength={180}
            required
            className="mt-2"
          />
        </label>
        <div className="grid grid-cols-2 gap-4">
          <label className="block text-sm font-medium">
            Эхлэх цаг
            <Input
              className="mt-2"
              type="time"
              required
              value={value.time}
              onChange={(e) => field('time', e.target.value)}
            />
          </label>
          <label className="block text-sm font-medium">
            Хугацаа · минут
            <Input
              className="mt-2"
              type="number"
              min="5"
              max="480"
              placeholder="Тодорхойгүй"
              value={value.minutes}
              onChange={(e) => field('minutes', e.target.value)}
            />
          </label>
        </div>
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
          Болих
        </Button>
        <Button disabled={busy}>Хадгалах</Button>
      </DialogFooter>
    </form>
  );
}

export function Schedule({
  current,
  date,
  setDate,
  onEdit,
  busy,
  onFocusComposer,
  loading = false,
}) {
  const tasks = current?.tasks || [],
    done = tasks.filter((task) => task.done).length;
  const [editing, setEditing] = useState(null),
    [showCompleted, setShowCompleted] = useState(true);
  useEffect(() => setEditing(null), [current?.id, current?.revision]);
  if (loading) return <ScheduleSkeleton />;
  return (
    <div className="schedule-content flex h-full min-h-0 flex-col px-5 pb-5 pt-7 sm:px-6">
      <div className="mb-6 flex items-center justify-between pr-7 lg:pr-0">
        <div>
          <h2 className="text-sm font-semibold">Өдрийн хуваарь</h2>
          <p className="mt-1.5 text-xs text-muted-foreground">
            {tasks.length ? `${tasks.length} ажил · ${done} дууссан` : 'Хийх ажлуудаа нэг дор'}
          </p>
        </div>
        <Button
          size="icon"
          variant="ghost"
          disabled={busy}
          onClick={onFocusComposer}
          aria-label="Ажил нэмэх"
          className="text-muted-foreground"
        >
          <Plus />
        </Button>
      </div>
      <label className="date-field mb-6 block">
        <span className="mb-2 block text-xs text-muted-foreground">Төлөвлөх өдөр</span>
        <Input
          id="plan-date"
          type="date"
          value={current?.date || date}
          onChange={(e) => {
            if (e.target.value) setDate(e.target.value);
          }}
          disabled={busy}
          className="h-10 bg-zinc-50/50 text-sm shadow-none"
        />
      </label>
      <Separator />
      <div className="schedule-list min-h-0 flex-1 overflow-y-auto pt-6">
        {!tasks.length ? (
          <div className="schedule-empty py-12 text-center">
            <div
              aria-hidden="true"
              className="mx-auto mb-5 w-28 space-y-2.5 rounded-xl border border-dashed bg-zinc-50/70 p-4"
            >
              <div className="h-1.5 w-14 rounded bg-zinc-200" />
              <div className="h-1.5 w-20 rounded bg-zinc-100" />
              <div className="h-1.5 w-12 rounded bg-zinc-100" />
            </div>
            <p className="text-sm text-zinc-600">Хуваарь хоосон байна</p>
            <p className="mx-auto mt-2 max-w-48 text-xs leading-6 text-muted-foreground">
              Хийх зүйл, эхлэх цагаа чатад хэлээрэй.
            </p>
          </div>
        ) : (
          <div className="space-y-1">
            {tasks
              .filter((task) => showCompleted || !task.done)
              .map((task) => (
                <article
                  key={task.id}
                  className={cn(
                    'schedule-task group relative rounded-xl px-2 py-4 transition-colors hover:bg-zinc-50',
                    task.done && 'task-done',
                  )}
                >
                  <div className="task-row flex items-start gap-3">
                    <Checkbox
                      className="mt-1"
                      checked={task.done}
                      disabled={busy}
                      onCheckedChange={(checked) => onEdit({ id: task.id, done: checked })}
                      aria-label={`${task.title} дууссан`}
                    />
                    <div className="min-w-0 flex-1">
                      <p
                        className={cn(
                          'task-name break-words text-sm leading-6',
                          task.done && 'text-zinc-400 line-through',
                        )}
                      >
                        {task.title}
                      </p>
                      <div className="task-detail mt-2 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm tabular-nums text-muted-foreground">
                          {time(task.start)}
                          {task.minutes !== null && ` – ${time(task.start + task.minutes)}`}
                        </span>
                        <label className="flex items-center gap-1 text-xs text-muted-foreground">
                          <Input
                            key={`${task.id}-${task.minutes}`}
                            className="h-6 w-[70px] border-transparent px-1.5 text-sm shadow-none hover:border-input focus:border-input"
                            type="number"
                            min="5"
                            max="480"
                            step="5"
                            placeholder="Хугацаа"
                            defaultValue={task.minutes ?? ''}
                            disabled={busy}
                            aria-label={`${task.title} хугацаа минутаар`}
                            onBlur={(e) => {
                              const minutes =
                                e.target.value.trim() === '' ? null : Number(e.target.value);
                              if (minutes !== task.minutes) {
                                e.target.value = task.minutes ?? '';
                                onEdit({ id: task.id, minutes });
                              }
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') e.target.blur();
                            }}
                          />
                          <span>мин</span>
                        </label>
                      </div>
                    </div>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          disabled={busy}
                          aria-label={`${task.title} үйлдлүүд`}
                          className="task-menu -mr-1 size-7 shrink-0 text-muted-foreground sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 data-[state=open]:opacity-100"
                        >
                          <MoreHorizontal />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => setEditing(task)}>
                          <Pencil />
                          Засах
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => onEdit({ id: task.id, remove: true })}>
                          <Trash2 />
                          Устгах
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </article>
              ))}
          </div>
        )}
      </div>
      {done > 0 && (
        <div className="border-t pt-3">
          <Button
            variant="ghost"
            onClick={() => setShowCompleted((value) => !value)}
            className="h-8 w-full justify-between px-2 text-xs font-normal text-muted-foreground"
          >
            Дууссан ажлууд ({done})
            <ChevronDown className={cn('transition-transform', showCompleted && 'rotate-180')} />
          </Button>
        </div>
      )}
      <Dialog
        open={!!editing}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
      >
        <DialogContent>
          {editing && (
            <TaskEditor
              key={editing.id}
              task={editing}
              onClose={() => setEditing(null)}
              onEdit={onEdit}
              busy={busy}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
