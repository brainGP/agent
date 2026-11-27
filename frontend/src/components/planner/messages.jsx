import { useEffect, useState } from 'react';
import { ThumbsDown, ThumbsUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Hint } from '@/components/hint';
import { cn } from '@/lib/utils';
import { cleanAssistantReply } from '../../../../shared/assistant-reply.js';
import { MessageSkeleton } from '@/components/loading-states';
import { ResponseFeedbackDialog } from './response-feedback-dialog';
export function Messages({ planner: m }) {
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  useEffect(() => setFeedbackOpen(false), [m.current?.id]);
  const latest = [...m.messages].reverse().find((message) => message.role === 'assistant');
  const rating = latest && (m.current?.feedback?.[latest.id]?.rating || m.ratings[latest.id]);
  return (
    <div
      ref={m.logRef}
      className="message-scroll min-h-0 flex-1 overflow-y-auto px-5 pb-6 pt-8 sm:px-8"
      role="log"
      aria-label="Харилцан яриа"
      aria-live="polite"
    >
      <div className="message-list mx-auto flex max-w-[680px] flex-col gap-6">
        {m.messages.map((message) => (
          <div
            key={message.id}
            className={cn(
              'chat-message enter w-fit max-w-[94%] whitespace-pre-wrap break-words text-[15px] leading-8',
              message.role,
              message.role === 'user'
                ? 'ml-auto rounded-2xl rounded-br-md bg-zinc-100 px-5 py-3'
                : 'pr-5 text-zinc-700',
            )}
          >
            <span className="sr-only">{message.role === 'user' ? 'Та: ' : 'Туслах: '}</span>
            <p>
              {message.role === 'assistant'
                ? cleanAssistantReply(message.content)
                : message.content}
            </p>
          </div>
        ))}
        {m.submitting && (
          <div className="pending-reply space-y-6">
            <div className="ml-auto w-fit max-w-[94%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-zinc-100 px-5 py-3 text-[15px] leading-8">
              {m.draft}
            </div>
            <MessageSkeleton pending />
          </div>
        )}
        {!m.submitting && m.current && latest && (
          <div className="-mt-3">
            <div className="feedback-actions flex gap-1 text-muted-foreground">
              {[
                ['helpful', 'Тустай байсан', ThumbsUp],
                ['unhelpful', 'Сайжруулах хэрэгтэй', ThumbsDown],
              ].map(([rating, label, Icon]) => (
                <Hint label={label} key={rating}>
                  <Button
                    variant="ghost"
                    size="icon"
                    disabled={m.busy}
                    className={cn(
                      'size-8 [&_svg]:size-3.5',
                      (m.current?.feedback?.[latest.id]?.rating || m.ratings[latest.id]) ===
                        rating && 'bg-accent text-foreground',
                    )}
                    onClick={() =>
                      rating === 'helpful'
                        ? m.rate(rating, { messageId: latest.id })
                        : setFeedbackOpen(true)
                    }
                    aria-label={label}
                    aria-pressed={
                      (m.current?.feedback?.[latest.id]?.rating || m.ratings[latest.id]) === rating
                    }
                  >
                    <Icon />
                  </Button>
                </Hint>
              ))}
            </div>
            {rating && (
              <p className="mt-2 text-xs leading-5 text-muted-foreground" role="status">
                {rating === 'helpful' ? 'Сайн хариу гэж хадгаллаа.' : 'Сайжруулах санал хадгаллаа.'}
              </p>
            )}
            <ResponseFeedbackDialog
              key={latest.id}
              open={feedbackOpen}
              onClose={() => setFeedbackOpen(false)}
              onSubmit={(details) => m.rate('unhelpful', { ...details, messageId: latest.id })}
              busy={m.busy}
            />
          </div>
        )}
      </div>
    </div>
  );
}
