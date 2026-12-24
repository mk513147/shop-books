import { cva, type VariantProps } from 'class-variance-authority';
import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

/**
 * Small status label. Meaning is always in the text; the colour (and optional dot) only reinforces
 * it, so nothing relies on colour alone.
 */
const badgeVariants = cva(
  'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium',
  {
    variants: {
      tone: {
        neutral: 'bg-secondary text-muted-foreground',
        accent: 'bg-primary-soft text-primary-soft-foreground',
        success: 'bg-success-soft text-success-soft-foreground',
        danger: 'bg-destructive-soft text-destructive',
        warning: 'bg-warning-soft text-warning',
        info: 'bg-info-soft text-info',
      },
    },
    defaultVariants: { tone: 'neutral' },
  },
);

const DOT = {
  neutral: 'bg-muted-foreground/60',
  accent: 'bg-primary',
  success: 'bg-success',
  danger: 'bg-destructive',
  warning: 'bg-warning-strong',
  info: 'bg-info',
} as const;

export function Badge({
  className,
  tone,
  dot = false,
  children,
  ...props
}: HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants> & { dot?: boolean }) {
  return (
    <span className={cn(badgeVariants({ tone }), className)} {...props}>
      {dot && <span aria-hidden="true" className={cn('size-1.5 rounded-full', DOT[tone ?? 'neutral'])} />}
      {children}
    </span>
  );
}
