import { cn } from '@/lib/utils';
export function Skeleton({ className, ...props }) {
  return (
    <div
      aria-hidden="true"
      data-slot="skeleton"
      className={cn('skeleton rounded-md', className)}
      {...props}
    />
  );
}
