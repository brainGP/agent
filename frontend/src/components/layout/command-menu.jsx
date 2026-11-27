import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, History, Plus, Settings } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import {
  Command,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandGroup,
  CommandItem,
} from '@/components/ui/command';
import { createSearchIndex, searchPlans, searchTextScore } from '@/lib/search';

export function CommandMenu({ planner: m }) {
  const [query, setQuery] = useState('');
  const index = useMemo(() => createSearchIndex(m.history), [m.history]);
  const results = useMemo(() => searchPlans(index, query), [index, query]);
  useEffect(() => {
    if (m.commandOpen) setQuery('');
  }, [m.commandOpen]);
  function action(fn) {
    m.setCommandOpen(false);
    fn();
  }
  const actions = [
    {
      id: 'new',
      title: 'Шинэ төлөвлөгөө',
      keywords: 'шинэ төлөвлөгөө new plan',
      icon: Plus,
      run: m.newPlan,
    },
    {
      id: 'history',
      title: 'Төлөвлөгөөнүүд',
      keywords: 'төлөвлөгөөнүүд хуваарь хуанли history calendar',
      icon: History,
      run: () => m.go('/history'),
    },
    {
      id: 'settings',
      title: 'Тохиргоо',
      keywords: 'тохиргоо settings',
      icon: Settings,
      run: () => m.go('/settings'),
    },
  ].filter((item) => searchTextScore(item.keywords, query));
  return (
    <Dialog open={m.commandOpen} onOpenChange={m.setCommandOpen}>
      <DialogContent className="overflow-hidden p-0" hideClose>
        <DialogTitle className="sr-only">Төлөвлөгөө хайх</DialogTitle>
        <DialogDescription className="sr-only">
          Төлөвлөгөө болон ажлын нэрээр хайна уу.
        </DialogDescription>
        <Command shouldFilter={false}>
          <CommandInput
            placeholder="Төлөвлөгөө, ажил хайх…"
            value={query}
            onValueChange={setQuery}
            maxLength={200}
          />
          <CommandList>
            <CommandEmpty>Илэрц олдсонгүй.</CommandEmpty>
            {actions.length > 0 && (
              <CommandGroup heading="Үйлдлүүд">
                {actions.map((item) => (
                  <CommandItem
                    key={item.id}
                    value={item.id}
                    disabled={m.busy}
                    onSelect={() => action(item.run)}
                  >
                    <item.icon />
                    {item.title}
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {results.length > 0 && (
              <CommandGroup
                heading={
                  query.trim() ? `Тохирсон төлөвлөгөө · ${results.length}` : 'Төлөвлөгөөнүүд'
                }
              >
                {results.slice(0, 30).map(({ plan: item, matchedTask }) => (
                  <CommandItem
                    key={item.id}
                    disabled={m.busy}
                    value={item.id}
                    onSelect={() => action(() => m.select(item.id))}
                  >
                    <CalendarDays />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{item.title}</span>
                      {query.trim() && matchedTask && (
                        <span className="mt-1 block truncate text-xs text-muted-foreground">
                          {matchedTask.title}
                        </span>
                      )}
                    </span>
                    <span className="text-xs tabular-nums text-muted-foreground">{item.date}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </CommandList>
          <div className="flex justify-between border-t px-4 py-3 text-[11px] text-muted-foreground">
            <span>↑ ↓ сонгох · Enter нээх</span>
            {results.length > 30 && <span>Эхний 30 илэрц · Хайлтаа нарийвчлаарай</span>}
          </div>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
