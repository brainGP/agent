import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

export function LoadingRegion({ label = 'Уншиж байна', className, children }) {
  return (
    <div role="status" aria-busy="true" className={cn('loading-surface', className)}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

export function SidebarSkeleton() {
  return (
    <LoadingRegion label="Төлөвлөгөөнүүдийг уншиж байна" className="space-y-2 px-3">
      {[80, 65, 90, 70, 85, 55].map((width, index) => (
        <div key={index} className="flex h-10 items-center">
          <Skeleton className="h-3" style={{ width: `${width}%` }} />
        </div>
      ))}
    </LoadingRegion>
  );
}

export function MessageSkeleton({ pending = false }) {
  return (
    <LoadingRegion
      label={pending ? 'Хүсэлтийг боловсруулж байна' : 'Харилцан яриаг уншиж байна'}
      className="message-skeleton w-full max-w-[680px] space-y-6"
    >
      {!pending && <Skeleton className="ml-auto h-20 w-2/3 rounded-2xl rounded-br-md" />}
      <div className="space-y-3 py-2">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-3 w-[88%]" />
        <Skeleton className="h-3 w-[72%]" />
        <Skeleton className="h-3 w-[46%]" />
      </div>
    </LoadingRegion>
  );
}

export function ScheduleSkeleton() {
  return (
    <LoadingRegion
      label="Өдрийн хуваарийг уншиж байна"
      className="schedule-content flex h-full flex-col gap-6 px-5 py-7 sm:px-6"
    >
      <div className="space-y-3">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-3 w-24" />
      </div>
      <Skeleton className="h-10 w-full" />
      {[0, 1, 2].map((index) => (
        <div key={index} className="space-y-3 border-t pt-5">
          <Skeleton className="h-4 w-4/5" />
          <Skeleton className="h-3 w-2/5" />
        </div>
      ))}
    </LoadingRegion>
  );
}

export function PageSkeleton({ page = 'plan' }) {
  if (page === 'history')
    return (
      <LoadingRegion
        label="Хуанлийг уншиж байна"
        className="history-page min-h-0 flex-1 overflow-hidden px-4 py-5 sm:px-6 sm:py-6"
      >
        <div className="history-inner mx-auto w-full max-w-6xl">
          <div className="space-y-3">
            <Skeleton className="h-7 w-60" />
            <Skeleton className="h-3 w-72 max-w-full" />
          </div>
          <Skeleton className="my-4 h-10 w-72 max-w-full shrink-0" />
          <div className="history-layout grid min-h-0 gap-4">
            <div className="calendar-panel overflow-hidden rounded-xl border">
              <div className="flex h-14 shrink-0 items-center justify-between border-b px-4">
                <Skeleton className="h-4 w-28" />
                <Skeleton className="h-7 w-24" />
              </div>
              <div className="grid h-9 shrink-0 grid-cols-7 items-center gap-5 px-3">
                {Array.from({ length: 7 }, (_, index) => (
                  <Skeleton key={index} className="mx-auto h-2 w-4" />
                ))}
              </div>
              <div className="calendar-grid grid grid-cols-7">
                {Array.from({ length: 42 }, (_, index) => (
                  <div key={index} className="calendar-cell min-h-20 border-r border-t p-2">
                    <Skeleton className="h-4 w-4 rounded-full" />
                    {index % 4 === 1 && <Skeleton className="mt-3 h-4 w-full" />}
                  </div>
                ))}
              </div>
            </div>
            <div className="day-details space-y-5 rounded-xl border p-4">
              <Skeleton className="h-4 w-36" />
              <Skeleton className="h-3 w-24" />
              {[0, 1].map((index) => (
                <Skeleton key={index} className="h-28 w-full rounded-lg" />
              ))}
            </div>
          </div>
        </div>
      </LoadingRegion>
    );
  if (page === 'settings')
    return (
      <LoadingRegion
        label="Тохиргоог уншиж байна"
        className="min-h-0 flex-1 overflow-hidden px-5 py-8 sm:px-10 sm:py-10"
      >
        <div className="mx-auto max-w-[760px] space-y-6">
          <Skeleton className="h-7 w-36" />
          <Skeleton className="h-3 w-64 max-w-full" />
          <Skeleton className="h-20 w-full rounded-xl" />
          {[0, 1].map((index) => (
            <div key={index} className="space-y-6 rounded-xl border p-6">
              <Skeleton className="h-4 w-32" />
              {[0, 1, 2].map((row) => (
                <div key={row} className="flex items-center justify-between gap-5">
                  <div className="w-1/2 space-y-3">
                    <Skeleton className="h-3 w-3/5" />
                    <Skeleton className="h-2 w-full" />
                  </div>
                  <Skeleton className="h-10 w-1/3" />
                </div>
              ))}
            </div>
          ))}
        </div>
      </LoadingRegion>
    );
  return (
    <div className="flex min-h-0 flex-1 flex-col justify-between gap-8 overflow-hidden px-5 py-10 sm:px-8">
      <div className="mx-auto w-full max-w-[680px]">
        <MessageSkeleton />
      </div>
      <div
        aria-hidden="true"
        className="mx-auto w-full max-w-[680px] shrink-0 rounded-2xl border p-4"
      >
        <Skeleton className="h-3 w-2/5" />
        <div className="mt-16 flex justify-between">
          <Skeleton className="h-8 w-24 rounded-full" />
          <Skeleton className="h-8 w-20" />
        </div>
      </div>
    </div>
  );
}

export function WorkspaceSkeleton() {
  return (
    <div className="app-shell" aria-label="Орон зайг уншиж байна">
      <aside className="desktop-sidebar px-3 py-6">
        <span className="mb-9 block px-3 text-[25px] font-semibold tracking-tight">API</span>
        <Skeleton className="mb-8 h-10 w-full" />
        <SidebarSkeleton />
      </aside>
      <div className="main-shell">
        <div
          className="flex h-[72px] shrink-0 items-center justify-between border-b px-6"
          aria-hidden="true"
        >
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-8 w-24" />
        </div>
        <PageSkeleton />
      </div>
    </div>
  );
}
