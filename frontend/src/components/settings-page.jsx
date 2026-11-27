import { useEffect, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { api } from '@/lib/api';
import { LoadingRegion } from '@/components/loading-states';
import { Skeleton } from '@/components/ui/skeleton';
import { PlanningPreferences } from '@/components/planning-preferences';
export function SettingsPage({ settings, user, onSave, busy }) {
  const [value, setValue] = useState(settings),
    [system, setSystem] = useState(null),
    [error, setError] = useState(''),
    [checking, setChecking] = useState(false),
    [saved, setSaved] = useState(false);
  useEffect(() => setValue(settings), [settings]);
  async function check() {
    setChecking(true);
    try {
      setSystem(await api('/system'));
      setError('');
    } catch (e) {
      setError(e.message);
    } finally {
      setChecking(false);
    }
  }
  useEffect(() => {
    check();
  }, []);
  function update(key, data) {
    setSaved(false);
    setValue((previous) => ({ ...previous, [key]: data }));
  }
  return (
    <main className="content-page settings-page enter min-h-0 flex-1 overflow-y-auto px-5 py-8 sm:px-10 sm:py-10">
      <div className="mx-auto max-w-[760px]">
        <h1 className="text-2xl font-semibold tracking-tight">Тохиргоо</h1>
        <p className="mb-8 mt-2 text-sm leading-7 text-muted-foreground">
          Төлөвлөлтөө өөрийн хэмнэлд тохируулаарай.
        </p>
        <Card className="mb-5 flex items-center gap-4 p-5 shadow-none">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-sm font-medium">
            {user.name?.slice(0, 1).toLocaleUpperCase('mn')}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{user.name}</p>
            <p className="mt-1 truncate text-xs text-muted-foreground">{user.email}</p>
          </div>
          <span className="ml-auto hidden text-xs text-muted-foreground sm:inline">
            Google бүртгэл
          </span>
        </Card>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (await onSave(value)) setSaved(true);
          }}
          className="space-y-5"
        >
          <Card className="shadow-none">
            <CardHeader className="pb-0">
              <CardTitle className="text-sm">Төлөвлөлт</CardTitle>
              <CardDescription className="text-xs">
                Эдгээр тохиргоо таны бүртгэлд хадгалагдана.
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-1">
              <PlanningPreferences value={value} onChange={update} busy={busy} />
            </CardContent>
          </Card>
          <Card className="shadow-none">
            <CardHeader className="pb-4">
              <CardTitle className="text-sm">Миний засвараас жишээ авах</CardTitle>
              <CardDescription className="text-xs">
                Танд тохирсон хариу гаргахад хувийн жишээг ашиглана.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <label className="flex items-start gap-3">
                <Checkbox
                  className="mt-1"
                  checked={value.learningEnabled}
                  onCheckedChange={(checked) => update('learningEnabled', checked)}
                  disabled={busy}
                />
                <span className="text-sm leading-7">
                  Миний зассан болон тустай гэж үнэлсэн хуваарийг дараагийн хүсэлтэд жишээ болгох
                </span>
              </label>
              <p className="ml-7 mt-3 text-xs leading-6 text-muted-foreground">
                Зөвхөн таны бүртгэлийн мэдээлэл. Унтраавал хадгалсан жишээг хүсэлтэд ашиглахгүй.
                Загварын жинг автоматаар сургахгүй.
              </p>
            </CardContent>
          </Card>
          <div className="settings-save flex items-center justify-end gap-4">
            <span className="text-xs text-muted-foreground" role="status">
              {saved ? 'Өөрчлөлтийг хадгаллаа' : ''}
            </span>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => {
                setValue(settings);
                setSaved(false);
              }}
            >
              Буцаах
            </Button>
            <Button
              disabled={busy || JSON.stringify(value) === JSON.stringify(settings)}
              type="submit"
            >
              Хадгалах
            </Button>
          </div>
        </form>
        <Card className="model-section mb-4 mt-8 shadow-none">
          <CardHeader className="pb-4">
            <CardTitle className="text-sm">Локал туслах</CardTitle>
            <CardDescription className="text-xs">
              Мэдээллийг өөрийн төхөөрөмж дээр боловсруулах хөдөлгүүр.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex items-center justify-between gap-4">
              {checking ? (
                <LoadingRegion
                  label="Локал туслахын холболтыг шалгаж байна"
                  className="min-w-0 flex-1 space-y-3 py-1"
                >
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-3 w-64 max-w-full" />
                </LoadingRegion>
              ) : (
                <div>
                  <p className="text-sm font-medium">{system?.model?.model || 'Qwen3.5 2B'}</p>
                  <p className="mt-1.5 text-xs leading-6 text-muted-foreground">
                    {system?.model?.available
                      ? 'Текстийг локал хөдөлгүүр боловсруулна.'
                      : 'Загвар бэлэн болоогүй үед суурь дүрмээр ажиллана.'}
                  </p>
                </div>
              )}
              <Button
                variant="outline"
                size="icon"
                disabled={checking}
                onClick={check}
                aria-label="Локал туслахыг дахин шалгах"
              >
                {checking ? <Loader2 className="animate-spin" /> : <RefreshCw />}
              </Button>
            </div>
            {!system?.model?.available && !checking && (
              <details className="mt-5 border-t pt-4">
                <summary className="cursor-pointer text-xs text-muted-foreground">
                  Тохируулах заавар
                </summary>
                <p className="mt-3 text-xs leading-6 text-muted-foreground">
                  Ollama суулгаж асаасны дараа дараах командыг ажиллуулна.
                </p>
                <code className="mt-3 block rounded-md bg-muted px-3 py-2 text-xs">
                  npm run setup:llm
                </code>
              </details>
            )}
            {error && (
              <p role="alert" className="mt-3 text-xs text-muted-foreground">
                {error}
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
