import { CalendarDays, PanelLeft, Search, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Separator } from '@/components/ui/separator';
import { Sidebar } from '@/components/sidebar';
import { Hint } from '@/components/hint';
import { CommandMenu } from './command-menu';
import { PlanActionDialog } from './plan-action-dialog';
import { cn } from '@/lib/utils';
import { Skeleton } from '@/components/ui/skeleton';
export function WorkspaceShell({ planner: m, children }) {
  const title =
    m.page === 'settings'
      ? 'Тохиргоо'
      : m.page === 'history'
        ? 'Төлөвлөгөөнүүд'
        : m.current?.title || 'Шинэ төлөвлөгөө';
  return (
    <TooltipProvider delayDuration={200}>
      <div
        className={cn(
          'app-shell',
          m.collapsed && 'sidebar-collapsed',
          !m.planOpen && 'plan-hidden',
        )}
      >
        <aside className="desktop-sidebar">
          <Sidebar {...m.sidebarProps} collapsed={m.collapsed} />
        </aside>
        <Sheet open={m.mobileSidebar} onOpenChange={m.setMobileSidebar}>
          <SheetContent side="left" className="mobile-nav w-72 bg-zinc-50">
            <SheetTitle className="sr-only">Төлөвлөгөөнүүд</SheetTitle>
            <SheetDescription className="sr-only">
              Үндсэн цэс болон хадгалсан төлөвлөгөө.
            </SheetDescription>
            <Sidebar {...m.sidebarProps} collapsed={false} />
          </SheetContent>
        </Sheet>
        <section className="main-shell">
          <header className="app-header flex h-[72px] shrink-0 items-center justify-between gap-3 border-b border-zinc-100 px-4 sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <Hint label="Цэс нээх / эвхэх · ⌘ B">
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={m.toggleSidebar}
                  aria-label="Цэс нээх / эвхэх"
                  className="shrink-0 text-muted-foreground"
                >
                  <PanelLeft />
                </Button>
              </Hint>
              <span className="mobile-wordmark text-lg font-semibold tracking-tight md:hidden">
                API
              </span>
              <Separator orientation="vertical" className="!h-5" />
              <div className="min-w-0">
                {!m.settings || m.loadingPlan ? (
                  <div className="space-y-2" aria-label="Төлөвлөгөө уншиж байна">
                    <Skeleton className="h-2 w-20" />
                    <Skeleton className="h-3 w-36" />
                  </div>
                ) : (
                  <>
                    <span className="header-title block max-w-[48vw] truncate text-sm font-medium sm:max-w-[36vw]">
                      {title}
                    </span>
                  </>
                )}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <Hint label="Хайх · ⌘ K">
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => m.setCommandOpen(true)}
                  aria-label="Хайх"
                  className="text-muted-foreground"
                >
                  <Search />
                </Button>
              </Hint>
              {m.page === 'plan' && (
                <Button
                  variant="outline"
                  className="schedule-toggle ml-1 gap-2 px-2.5 font-normal sm:px-3"
                  onClick={m.togglePlan}
                  aria-label="Хуваарь нээх / хаах"
                  aria-expanded={m.scheduleExpanded}
                >
                  <CalendarDays />
                  <span className="hidden sm:inline">Хуваарь</span>
                </Button>
              )}
            </div>
          </header>
          {children}
        </section>
        <CommandMenu planner={m} />
        <PlanActionDialog planner={m} />
        {m.error && (
          <div
            className="error-notice fixed bottom-5 left-1/2 z-[70] flex w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 rounded-xl border bg-background p-3 pl-4 shadow-lg"
            role="alert"
          >
            <p className="max-w-lg text-sm leading-relaxed">{m.error}</p>
            <Button
              variant="ghost"
              size="icon"
              className="shrink-0"
              aria-label="Мэдэгдэл хаах"
              onClick={() => m.setError('')}
            >
              <X />
            </Button>
          </div>
        )}
      </div>
    </TooltipProvider>
  );
}
