import { Mic, CalendarDays, Check, LockKeyhole } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { useGoogleAuth } from '@/features/auth/use-google-auth';
import { LoadingRegion } from '@/components/loading-states';
import { Skeleton } from '@/components/ui/skeleton';

function AuthPreview() {
  const examples = [
    { time: '09:00', title: 'Математикийн хичээл', done: true },
    { time: '11:00', title: 'Ном унших', done: false },
    { time: '14:00', title: 'Фитнес явах', done: false },
  ];
  return (
    <aside className="auth-preview relative hidden overflow-hidden bg-zinc-950 text-white lg:flex lg:flex-col lg:justify-between">
      <div aria-hidden="true" className="auth-grid absolute inset-0 opacity-30" />
      <div className="relative text-[25px] font-semibold tracking-[-1px]">API</div>
      <div className="relative mx-auto w-full max-w-[400px] py-14">
        <p className="mb-5 text-sm text-zinc-400">Төлөвлөгөөний харагдац</p>
        <div className="rounded-2xl border border-white/10 bg-white/[.045] p-6 shadow-2xl shadow-black/10 backdrop-blur-sm">
          <div className="mb-7 flex items-center justify-between">
            <span className="text-sm font-medium">Өдрийн хуваарь</span>
            <CalendarDays className="size-4 text-zinc-500" />
          </div>
          <div className="space-y-5">
            {examples.map((item) => (
              <div key={item.time} className="flex items-center gap-4">
                <span className="w-10 text-xs tabular-nums text-zinc-500">{item.time}</span>
                <span className="flex size-5 items-center justify-center rounded-full border border-zinc-700 text-zinc-400">
                  {item.done && <Check className="size-3" />}
                </span>
                <span
                  className={`text-sm ${item.done ? 'text-zinc-500 line-through' : 'text-zinc-200'}`}
                >
                  {item.title}
                </span>
              </div>
            ))}
          </div>
          <div className="mt-8 rounded-xl border border-white/10 bg-zinc-900/80 px-4 py-3">
            <p className="text-sm leading-relaxed text-zinc-400">Маргааш 14 цагт фитнес явах</p>
            <div className="mt-4 flex items-center justify-between">
              <Mic className="size-4 text-zinc-600" />
              <span className="rounded-md bg-zinc-200 px-3 py-1.5 text-xs text-zinc-800">
                Илгээх
              </span>
            </div>
          </div>
        </div>
        <p className="mt-4 text-xs text-zinc-600">Дээрх нь жишээ хуваарь.</p>
      </div>
      <p className="relative text-sm text-zinc-500">Монгол хэлээр · Бичгээр болон Voice</p>
    </aside>
  );
}

export function AuthScreen({ onAuthenticated }) {
  const auth = useGoogleAuth({ onAuthenticated });
  return (
    <main className="auth-page grid min-h-dvh bg-background lg:grid-cols-[minmax(0,.9fr)_minmax(0,1.1fr)]">
      <AuthPreview />
      <section className="auth-form-side flex min-h-dvh flex-col">
        <header className="flex h-24 shrink-0 items-center justify-between px-6 sm:px-10 lg:justify-end">
          <span className="auth-wordmark text-2xl font-semibold tracking-[-1px] lg:hidden">
            API
          </span>
          <div className="flex items-center gap-1 text-sm text-muted-foreground">
            <span className="hidden sm:inline">
              {auth.signup ? 'Бүртгэлтэй юу?' : 'Бүртгэлгүй юу?'}
            </span>
            <Button
              variant="ghost"
              size="sm"
              disabled={auth.loading}
              onClick={() => {
                auth.setError('');
                auth.setSignup(!auth.signup);
              }}
            >
              {auth.signup ? 'Нэвтрэх' : 'Бүртгүүлэх'}
            </Button>
          </div>
        </header>
        <div className="flex flex-1 items-center justify-center px-6 pb-24 pt-10 sm:px-10">
          <Card className="auth-card enter w-full max-w-[360px] border-0 bg-transparent shadow-none">
            <CardContent className="p-0">
              <div className="mb-9">
                <h1 className="text-[29px] font-semibold tracking-[-1px]">
                  {auth.signup ? 'Бүртгэл үүсгэх' : 'Нэвтрэх'}
                </h1>
                <p className="mt-3 text-sm leading-7 text-muted-foreground">
                  {auth.signup
                    ? 'Google бүртгэлээрээ төлөвлөлтийн орон зайгаа үүсгээрэй.'
                    : 'Өөрийн төлөвлөгөөг үргэлжлүүлэхийн тулд Google бүртгэлээрээ нэвтэрнэ үү.'}
                </p>
              </div>
              <div className="relative min-h-11">
                <div
                  className="google-button-host min-h-11 w-full [&[aria-busy=true]]:pointer-events-none"
                  ref={auth.buttonRef}
                  aria-busy={auth.loading}
                />
                {auth.loading && (
                  <LoadingRegion
                    label="Google нэвтрэлтийг уншиж байна"
                    className="pointer-events-none absolute inset-0 bg-background"
                  >
                    <Skeleton className="h-11 w-full rounded-lg" />
                  </LoadingRegion>
                )}
              </div>
              {auth.error && (
                <div role="alert" className="mt-5 rounded-lg border bg-muted/40 p-4">
                  <p className="text-sm leading-relaxed text-muted-foreground">{auth.error}</p>
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-3"
                    onClick={() => {
                      auth.setError('');
                      auth.retry((value) => value + 1);
                    }}
                  >
                    Дахин оролдох
                  </Button>
                </div>
              )}
              <Separator className="my-7" />
              <div className="flex items-start gap-3 text-muted-foreground">
                <LockKeyhole className="mt-0.5 size-4 shrink-0" />
                <p className="text-xs leading-6">
                  {auth.signup
                    ? 'Анхны нэвтрэлтээр таны бүртгэл үүснэ.'
                    : 'Нэвтрэх болон бүртгүүлэхэд нэг Google бүртгэл ашиглана.'}
                  <br />
                  Төлөвлөгөө тань зөвхөн таны бүртгэлд хадгалагдана.
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      </section>
    </main>
  );
}
