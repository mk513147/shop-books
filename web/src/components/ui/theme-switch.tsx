import { Moon, Sun } from 'lucide-react';
import { setTheme, useTheme } from '@/lib/theme';
import { cn } from '@/lib/utils';

/** Light / dark switch: a sliding knob that carries the sun or the moon. 44px touch target. */
export function ThemeSwitch({ className }: { className?: string }) {
  const dark = useTheme() === 'dark';
  const Icon = dark ? Moon : Sun;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      aria-label="Dark mode"
      title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      onClick={() => setTheme(dark ? 'light' : 'dark')}
      className={cn(
        'group inline-flex h-11 w-14 shrink-0 items-center justify-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        className,
      )}
    >
      <span className="flex h-6 w-11 items-center rounded-full border border-input bg-surface-muted p-0.5 transition-colors group-hover:border-input-hover">
        <span
          className={cn(
            'inline-flex size-[1.125rem] items-center justify-center rounded-full bg-action text-action-foreground transition-transform duration-200 ease-out',
            dark && 'translate-x-5',
          )}
        >
          <Icon className="size-3" aria-hidden="true" />
        </span>
      </span>
    </button>
  );
}
