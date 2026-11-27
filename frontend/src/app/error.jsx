'use client';
import { Button } from '@/components/ui/button';
export default function ErrorPage({ reset }) {
  return (
    <div role="alert" className="flex h-full flex-col items-center justify-center gap-4 p-8">
      <p>Хуудсыг ачаалж чадсангүй.</p>
      <Button variant="outline" onClick={reset}>
        Дахин оролдох
      </Button>
    </div>
  );
}
