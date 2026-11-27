import {
  CalendarDays,
  Download,
  History,
  LogOut,
  Plus,
  Search,
  Settings,
  ChevronsUpDown,
  MoreHorizontal,
  Pencil,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Hint } from '@/components/hint';
import { cn } from '@/lib/utils';
import { SidebarSkeleton } from '@/components/loading-states';

export function Sidebar({
  collapsed,
  history,
  currentId,
  onNew,
  onSelect,
  onRename,
  onDelete,
  onSearch,
  busy,
  loading = false,
  user,
  onLogout,
  page,
  onNavigate,
}) {
  const nav = [
    {
      label: 'Өдрийн төлөвлөгөө',
      icon: CalendarDays,
      active: page === 'plan',
      action: () => (currentId ? onSelect(currentId) : onNew()),
      aria: 'Өдрийн төлөвлөгөө',
    },
    {
      label: 'Төлөвлөгөөнүүд',
      icon: History,
      active: page === 'history',
      action: () => onNavigate('/history'),
      aria: 'Бүх төлөвлөгөө',
    },
    {
      label: 'Тохиргоо',
      icon: Settings,
      active: page === 'settings',
      action: () => onNavigate('/settings'),
      aria: 'Тохиргоо',
    },
  ];
  return (
    <div
      className={cn(
        'sidebar-inner flex h-full min-h-0 flex-col px-3 py-6',
        collapsed && 'is-collapsed items-center',
      )}
    >
      <div
        className={cn(
          'sidebar-brand mb-7 px-3 text-[25px] font-semibold tracking-[-1.4px]',
          collapsed && 'px-0 text-[18px] tracking-[-.8px]',
        )}
      >
        API
      </div>
      <Hint label="Шинэ төлөвлөгөө" enabled={collapsed}>
        <Button
          className={cn(
            'new-plan-button w-full justify-start gap-3 shadow-sm',
            collapsed && 'size-10 justify-center p-0',
          )}
          onClick={onNew}
          disabled={busy}
          aria-label="Шинэ төлөвлөгөө"
        >
          <Plus />
          {!collapsed && 'Шинэ төлөвлөгөө'}
        </Button>
      </Hint>
      <Hint label="Төлөвлөгөө хайх · ⌘ K" enabled={collapsed}>
        <Button
          variant="ghost"
          className={cn(
            'mt-3 w-full justify-start gap-3 text-muted-foreground',
            collapsed && 'size-10 justify-center p-0',
          )}
          onClick={onSearch}
          aria-label="Төлөвлөгөө хайх"
        >
          <Search />
          {!collapsed && (
            <>
              <span className="flex-1 text-left">Хайх</span>
              <kbd className="rounded border bg-background px-1.5 py-0.5 text-[11px]">⌘ K</kbd>
            </>
          )}
        </Button>
      </Hint>
      <Separator className="my-5" />
      <nav className="w-full space-y-1" aria-label="Үндсэн цэс">
        {nav.map((item) => (
          <Hint key={item.label} label={item.label} enabled={collapsed}>
            <Button
              variant="ghost"
              disabled={busy}
              onClick={item.action}
              aria-label={item.aria}
              aria-current={item.active ? 'page' : undefined}
              className={cn(
                'w-full justify-start gap-3 font-normal text-muted-foreground',
                item.active && 'bg-white text-foreground shadow-xs ring-1 ring-border/70',
                collapsed && 'size-10 justify-center p-0',
              )}
            >
              <item.icon />
              {!collapsed && item.label}
            </Button>
          </Hint>
        ))}
      </nav>
      <div
        className="history-nav mt-8 min-h-0 w-full flex-1 overflow-y-auto"
        aria-label="Хадгалсан төлөвлөгөө"
      >
        {!collapsed && (
          <>
            <h2 className="mb-3 px-3 text-[11px] font-medium text-zinc-400">Сүүлийн төлөвлөгөө</h2>
            {loading && <SidebarSkeleton />}
            {!loading &&
              history.slice(0, 12).map((item) => (
                <div key={item.id} className="history-row group relative my-0.5 rounded-lg">
                  <Button
                    variant="ghost"
                    disabled={busy}
                    onClick={() => onSelect(item.id)}
                    className={cn(
                      'history-item h-10 w-full justify-start pl-3 pr-10 font-normal text-muted-foreground',
                      page === 'plan' &&
                        currentId === item.id &&
                        'is-active bg-zinc-200/60 text-foreground',
                    )}
                    title={item.title}
                  >
                    <span className="min-w-0 flex-1 truncate text-left text-[13px] text-zinc-700">
                      {item.title}
                    </span>
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={busy}
                        aria-label={`${item.title} төлөвлөгөөний үйлдлүүд`}
                        className="plan-actions-trigger absolute right-1 top-1 size-8 text-muted-foreground opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 data-[state=open]:opacity-100 [@media(hover:none)]:opacity-100"
                      >
                        <MoreHorizontal />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" side="bottom" className="w-44">
                      <DropdownMenuItem onSelect={() => onRename(item)}>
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
              ))}
            {!loading && !history.length && (
              <p className="px-3 text-xs leading-6 text-muted-foreground">
                Төлөвлөгөөнүүд тань энд хадгалагдана.
              </p>
            )}
          </>
        )}
      </div>
      <div className="sidebar-footer mt-4 w-full border-t pt-3">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              className={cn(
                'h-auto w-full justify-start gap-3 px-2 py-2.5',
                collapsed && 'justify-center px-0',
              )}
              aria-label="Миний бүртгэл"
            >
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-zinc-200 bg-white text-xs font-medium">
                {user.name?.slice(0, 1).toLocaleUpperCase('mn') || 'U'}
              </span>
              {!collapsed && (
                <>
                  <span className="account-label min-w-0 flex-1 text-left">
                    <span className="block truncate text-[13px] font-medium">{user.name}</span>
                    <small className="block truncate text-xs font-normal text-muted-foreground">
                      {user.email}
                    </small>
                  </span>
                  <ChevronsUpDown className="size-3.5 text-muted-foreground" />
                </>
              )}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" className="w-60">
            <div className="px-3 py-2">
              <p className="truncate text-sm font-medium">{user.name}</p>
              <p className="mt-1 truncate text-xs text-muted-foreground">{user.email}</p>
            </div>
            <Separator className="my-1" />
            <DropdownMenuItem disabled={busy} onSelect={() => onNavigate('/settings')}>
              <Settings />
              Тохиргоо
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <a href="/api/export?format=gzip" download>
                <Download />
                Өгөгдлөө татах (.gz)
              </a>
            </DropdownMenuItem>
            <Separator className="my-1" />
            <DropdownMenuItem variant="destructive" disabled={busy} onSelect={onLogout}>
              <LogOut />
              Гарах
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}
