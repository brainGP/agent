import { Loader2, Mic } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Hint } from '@/components/hint';
import { cn } from '@/lib/utils';
import { MESSAGE_MAX_LENGTH } from '../../../../shared/planner-limits.js';
import { LoadingRegion } from '@/components/loading-states';
import { Skeleton } from '@/components/ui/skeleton';
export function Composer({ planner: m }) {
  const transcribing = m.voicePhase === 'transcribing';
  const hasDraft = !!m.draft.trim();
  return (
    <div className="composer-wrap mx-auto w-full max-w-[680px]">
      <form
        className={cn(
          'composer rounded-2xl border border-zinc-200 bg-background p-2.5 shadow-[0_4px_24px_-12px_#18181b25] transition-[border-color,box-shadow] focus-within:border-zinc-400 focus-within:shadow-[0_0_0_3px_#f4f4f5]',
          m.recording && 'ring-2 ring-zinc-200',
        )}
        onSubmit={m.submit}
      >
        <label className="sr-only" htmlFor="message">
          Хийх ажлаа бичих
        </label>
        <div className="relative min-h-[90px]">
          <Textarea
            id="message"
            ref={m.draftRef}
            value={m.draft}
            disabled={m.busy}
            maxLength={MESSAGE_MAX_LENGTH}
            rows={2}
            className={cn(
              'resize-none border-0 px-3 py-3 text-base leading-7 shadow-none focus-visible:ring-0 md:text-[15px]',
              transcribing && hasDraft ? 'min-h-[56px]' : 'min-h-[90px]',
            )}
            placeholder={m.voiceBusy || m.recording ? '' : 'Хийх ажлаа бичих эсвэл хэлэх…'}
            aria-busy={transcribing}
            onChange={(e) => m.changeDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) m.submit(e);
            }}
          />
          {transcribing && (
            <LoadingRegion
              label="Монгол яриаг бичвэр болгож байна"
              className={cn(
                'voice-transcription-skeleton pointer-events-none space-y-2',
                hasDraft ? 'px-3 pb-4' : 'absolute inset-x-3 top-4',
              )}
            >
              <Skeleton className="h-2 w-3/5" />
              <Skeleton className="h-2 w-2/5" />
            </LoadingRegion>
          )}
        </div>
        <div className="composer-toolbar flex items-center justify-between px-1 pb-0.5">
          <Hint label={m.recording ? 'Ярих дуусгах' : 'Ярих'}>
            <Button
              type="button"
              variant="ghost"
              disabled={!m.voiceAvailable || m.requestBusy || (m.voiceBusy && !m.recording)}
              onClick={m.toggleVoice}
              aria-label={m.recording ? 'Ярих дуусгах' : 'Ярих'}
              aria-pressed={m.recording}
              className={cn(
                'voice-button gap-2 rounded-full px-2.5 text-muted-foreground',
                m.recording && 'recording text-foreground',
              )}
            >
              <span ref={m.voiceLevelRef} className="voice-indicator" aria-hidden="true">
                {m.voiceBusy && !m.recording ? <Loader2 className="animate-spin" /> : <Mic />}
              </span>
              <span className="text-xs">
                {m.recording
                  ? 'Сонсож байна'
                  : m.voicePhase === 'preparing'
                    ? 'Бэлдэж байна…'
                    : m.voiceBusy
                      ? 'Таньж байна…'
                      : 'Voice'}
              </span>
            </Button>
          </Hint>
          <Button
            type="submit"
            aria-busy={m.submitting}
            disabled={m.busy || !m.draft.trim()}
            className="px-4"
          >
            {m.submitting && <Loader2 className="animate-spin" />}Илгээх
          </Button>
        </div>
      </form>
      <p
        className={cn(
          'mt-3 text-center text-xs leading-5 text-muted-foreground',
          !m.announcement && 'hidden sm:block',
        )}
      >
        {m.announcement || 'Enter илгээх · Shift + Enter шинэ мөр'}
      </p>
      <span className="sr-only" role="status">
        {m.announcement}
      </span>
    </div>
  );
}
