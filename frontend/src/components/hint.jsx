import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
export function Hint({ children, label, enabled = true }) {
  if (!enabled) return children;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
}
