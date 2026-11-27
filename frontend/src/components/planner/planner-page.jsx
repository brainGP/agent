import { BookOpen, Dumbbell } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { MessageSkeleton } from '@/components/loading-states';
import { Sheet, SheetContent, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { Schedule } from '@/components/schedule';
import { Composer } from './composer';
import { Messages } from './messages';
import { cn } from '@/lib/utils';
import { dateLabel } from '@/lib/calendar';
import { localDate } from '@/lib/api';
const suggestions = [
  {
    title: 'Хичээл, ажлаа төлөвлөх',
    description: 'Хичээл давтах, төсөл дээр ажиллах',
    icon: BookOpen,
    text: '9:00 цагаас хичээл давтах 1 цаг, 11:00 цагаас төсөл дээр ажиллах',
  },
  {
    title: 'Өөртөө цаг гаргах',
    description: 'Дасгал хийх, ном унших',
    icon: Dumbbell,
    text: '18:00 цагаас фитнес явах, 20:00 цагт ном унших',
  },
];
export function PlannerPage({ planner: m }) {
  const planningDate = m.current?.date || m.date;
  const isToday = planningDate === localDate(m.settings?.timezone);
  return (
    <>
      <div className="main-content">
        <main
          className={cn(
            'chat-panel flex min-h-0 min-w-0 flex-col',
            !m.messages.length && !m.submitting && 'is-empty',
          )}
        >
          {m.loadingPlan ? (
            <div
              className="mx-auto w-full max-w-[680px] flex-1 space-y-5 px-8 pt-14"
              aria-label="Төлөвлөгөө уншиж байна"
            >
              <MessageSkeleton />
            </div>
          ) : m.messages.length || m.submitting ? (
            <Messages planner={m} />
          ) : (
            <div className="empty-heading enter mx-auto w-full max-w-[680px] px-5 pb-8 pt-10 text-center sm:px-8">
              <h1 className="text-[27px] font-medium tracking-[-.9px] sm:text-[30px]">
                {isToday
                  ? 'Өнөөдөр юу төлөвлөх вэ?'
                  : `${dateLabel(planningDate)}-нд юу төлөвлөх вэ?`}
              </h1>
              <p className="mt-3 text-sm leading-7 text-muted-foreground">
                {isToday
                  ? 'Хийх зүйлсээ бичих эсвэл voice хэлээрэй.'
                  : `${dateLabel(planningDate, { year: 'numeric' })} өдрийн ажлуудаа бичих эсвэл voice хэлээрэй.`}
              </p>
            </div>
          )}
          <div className={cn('px-5 pb-5 sm:px-8 sm:pb-6', m.messages.length && 'pt-4')}>
            <Composer planner={m} />
            {!m.messages.length && !m.loadingPlan && !m.submitting && (
              <div className="prompt-list mx-auto mt-5 grid w-full max-w-[680px] gap-2.5 sm:grid-cols-2">
                {suggestions.map((item) => (
                  <Button
                    key={item.title}
                    variant="outline"
                    disabled={m.busy}
                    className="h-auto justify-start gap-3 rounded-xl border-zinc-200/80 px-4 py-4 text-left font-normal shadow-none"
                    onClick={() => m.usePrompt(item.text)}
                  >
                    <item.icon className="!size-[18px] text-zinc-400" />
                    <span className="min-w-0">
                      <span className="block text-sm text-zinc-700">{item.title}</span>
                      <span className="mt-1 block truncate text-xs text-muted-foreground">
                        {item.description}
                      </span>
                    </span>
                  </Button>
                ))}
              </div>
            )}
          </div>
        </main>
        <aside className="desktop-schedule" hidden={!m.planOpen} inert={!m.planOpen}>
          <Schedule {...m.scheduleProps} />
        </aside>
      </div>
      <Sheet open={m.mobilePlan} onOpenChange={m.setMobilePlan}>
        <SheetContent side="right" className="w-[min(94vw,380px)]">
          <SheetTitle className="sr-only">Өдрийн хуваарь</SheetTitle>
          <SheetDescription className="sr-only">
            Ажил, эхлэх цаг болон үргэлжлэх хугацааг засах.
          </SheetDescription>
          <Schedule {...m.scheduleProps} />
        </SheetContent>
      </Sheet>
    </>
  );
}
