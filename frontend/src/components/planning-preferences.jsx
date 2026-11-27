import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { time } from '@/lib/api';
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from '@/components/ui/select';
const zones = [
  ['Asia/Ulaanbaatar', 'Улаанбаатар · UTC+8'],
  ['Asia/Hovd', 'Ховд · UTC+7'],
  ['Asia/Seoul', 'Сөүл · UTC+9'],
  ['Asia/Tokyo', 'Токио · UTC+9'],
  ['Asia/Shanghai', 'Бээжин · UTC+8'],
  ['Europe/Berlin', 'Берлин'],
  ['Europe/London', 'Лондон'],
  ['America/New_York', 'Нью-Йорк'],
  ['America/Los_Angeles', 'Лос-Анжелес'],
  ['UTC', 'UTC'],
];
const starts = [360, 420, 480, 540, 600, 660, 720];
function SettingRow({ title, description, children }) {
  return (
    <div className="grid gap-4 py-5 sm:grid-cols-[minmax(0,1fr)_200px] sm:items-center">
      <div>
        <p className="text-sm font-medium">{title}</p>
        {description && (
          <p className="mt-1.5 max-w-sm text-xs leading-6 text-muted-foreground">{description}</p>
        )}
      </div>
      <div>{children}</div>
    </div>
  );
}
export function PlanningPreferences({ value, onChange, busy }) {
  const [customStart, setCustomStart] = useState(false);
  const update = onChange;
  return (
    <>
      <SettingRow title="Цагийн бүс" description="Өнөөдөр, маргааш гэх огноог энэ бүсээр тооцно.">
        <Select
          value={value.timezone}
          onValueChange={(zone) => update('timezone', zone)}
          disabled={busy}
        >
          <SelectTrigger aria-label="Цагийн бүс">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {!zones.some(([zone]) => zone === value.timezone) && (
              <SelectItem value={value.timezone}>{value.timezone}</SelectItem>
            )}
            {zones.map(([zone, label]) => (
              <SelectItem key={zone} value={zone}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="mt-2 h-auto px-0 text-xs text-muted-foreground"
          disabled={busy}
          onClick={() => update('timezone', Intl.DateTimeFormat().resolvedOptions().timeZone)}
        >
          Төхөөрөмжийн бүсийг ашиглах
        </Button>
      </SettingRow>
      <Separator />
      <SettingRow title="Өдрийн эхлэх цаг" description="Зөвхөн та эхлэх цаг хэлээгүй үед ашиглана.">
        <Select
          value={starts.includes(value.dayStart) ? String(value.dayStart) : 'custom'}
          onValueChange={(start) => {
            setCustomStart(start === 'custom');
            if (start !== 'custom') update('dayStart', Number(start));
            else setCustomStart(true);
          }}
          disabled={busy}
        >
          <SelectTrigger aria-label="Өдрийн эхлэх цагийн сонголт">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {starts.map((start) => (
              <SelectItem key={start} value={String(start)}>
                {time(start)}
                {start === 540 ? ' · Анхдагч' : ''}
              </SelectItem>
            ))}
            <SelectItem value="custom">Өөр цаг сонгох</SelectItem>
          </SelectContent>
        </Select>
        {(customStart || !starts.includes(value.dayStart)) && (
          <Input
            className="mt-2"
            type="time"
            value={time(value.dayStart)}
            onChange={(e) => {
              if (!e.target.value) return;
              const [h, m] = e.target.value.split(':').map(Number);
              update('dayStart', h * 60 + m);
            }}
            aria-label="Өдрийн эхлэх цаг"
            required
            disabled={busy}
          />
        )}
      </SettingRow>
      <Separator />
      <SettingRow
        title="Ажлуудын хоорондох завсар"
        description="Өмнөх ажлын дуусах цаг тодорхой үед завсар оруулна."
      >
        <div className="setting-number flex items-center gap-3">
          <Input
            type="number"
            min="0"
            max="120"
            value={value.breakMinutes}
            onChange={(e) => update('breakMinutes', Number(e.target.value))}
            aria-label="Завсар минутаар"
            disabled={busy}
          />
          <span className="text-sm text-muted-foreground">минут</span>
        </div>
      </SettingRow>
      <div className="mb-4 flex flex-wrap gap-2">
        {[0, 5, 10, 15, 30].map((minutes) => (
          <Button
            key={minutes}
            type="button"
            variant={value.breakMinutes === minutes ? 'secondary' : 'outline'}
            size="sm"
            disabled={busy}
            onClick={() => update('breakMinutes', minutes)}
          >
            {minutes === 0 ? 'Завсаргүй' : `${minutes} мин`}
          </Button>
        ))}
      </div>
      <div className="rounded-lg bg-zinc-50 px-4 py-3 text-xs leading-6 text-muted-foreground">
        Үргэлжлэх хугацаа хэлээгүй ажлын дуусах цагийг таахгүй.
      </div>
    </>
  );
}
