import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { formatInr } from '@/lib/money';
import { cn } from '@/lib/utils';

const TONE_TEXT = {
  default: '',
  warning: 'text-warning',
  accent: 'text-success',
  info: 'text-info',
  muted: 'text-muted-foreground',
} as const;

const TONE_RULE = {
  default: 'border-foreground',
  warning: 'border-warning-strong',
  accent: 'border-success',
  info: 'border-info',
  muted: 'border-input',
} as const;

/**
 * One labelled money figure under a ruled line; the line is a quiet cue that the figure is owed
 * (amber), positive (green) or neutral. The words carry the meaning.
 *
 * Used for (balances, totals). Values are server-computed decimal strings.
 */
export function StatTile({
  label,
  amount,
  hint,
  tone = 'default',
  icon: Icon,
  className,
}: {
  label: string;
  amount: string;
  hint?: ReactNode;
  tone?: keyof typeof TONE_TEXT;
  icon?: LucideIcon;
  className?: string;
}) {
  return (
    <div className={cn('@container min-w-0 border-t-2 pb-1 pt-3', TONE_RULE[tone], className)}>
      <p className="flex items-center gap-1.5 text-[0.8125rem] font-medium text-muted-foreground">
        {Icon && <Icon className="size-3.5 shrink-0" aria-hidden="true" />}
        <span className="truncate">{label}</span>
      </p>
      <p className={cn('figure mt-1.5 truncate text-lg font-semibold leading-tight tracking-[-0.03em] @[11rem]:text-[1.375rem] @[14rem]:text-[1.75rem]', TONE_TEXT[tone])}>{formatInr(amount)}</p>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
