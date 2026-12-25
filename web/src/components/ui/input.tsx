import type { ChangeEvent, InputHTMLAttributes, Ref } from 'react';
import { cleanAmountText } from '@/lib/money';
import { cn } from '@/lib/utils';

/** Shared look of every text-like control (input, select, textarea). 16px text on phones prevents iOS zoom. */
export const controlClass =
  'w-full rounded-lg border border-input bg-card px-3 text-base text-foreground shadow-card transition-[border-color,box-shadow,background-color] duration-150 ease-out placeholder:text-muted-foreground/80 hover:border-input-hover focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/20 disabled:cursor-not-allowed disabled:bg-surface-muted disabled:opacity-60 aria-invalid:border-destructive aria-invalid:focus-visible:ring-destructive/20 md:text-sm';

/** Removes what does not belong in an amount before anyone reads the value, keeping the cursor in place. */
function keepAmountOnly(el: HTMLInputElement) {
  const cleaned = cleanAmountText(el.value);
  if (cleaned === el.value) return;
  const caret = cleanAmountText(el.value.slice(0, el.selectionStart ?? el.value.length)).length;
  el.value = cleaned;
  el.setSelectionRange(caret, caret);
}

/** `money`: an amount in rupees. Shows the number keypad and accepts digits and one decimal point only. */
export function Input({
  className,
  ref,
  onChange,
  money = false,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement>; money?: boolean }) {
  const handleMoney = (e: ChangeEvent<HTMLInputElement>) => {
    keepAmountOnly(e.currentTarget);
    onChange?.(e);
  };
  return (
    <input
      ref={ref}
      className={cn(controlClass, 'flex h-11 md:h-10', className)}
      onChange={money ? handleMoney : onChange}
      {...(money ? { inputMode: 'decimal' as const } : {})}
      {...props}
    />
  );
}
