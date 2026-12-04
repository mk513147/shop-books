import { MoneyInput } from '@/components/finance/MoneyInput';
import { Button } from '@/components/ui/button';
import { FieldError } from '@/components/ui/field';
import { formatDate } from '@/lib/dates';
import { formatInr, fromPaise, MONEY_INPUT, toPaise } from '@/lib/money';
import { cn } from '@/lib/utils';
import type { AllocationInput, OpenBill } from '@/types/api';

export type AllocationDraft = Record<string, string>;

/** Valid, non-zero entries in bill order (what is sent to the server). */
export function draftToAllocations(bills: OpenBill[], draft: AllocationDraft): AllocationInput[] {
  return bills
    .map((b) => ({ expenseId: b.id, amount: (draft[b.id] ?? '').trim() }))
    .filter((a) => MONEY_INPUT.test(a.amount) && toPaise(a.amount) > 0n);
}

/** Spreads `available` over the bills oldest first (bills arrive oldest first); the rest stays unallocated. */
export function oldestFirstDraft(bills: OpenBill[], available: string | null): AllocationDraft {
  if (available === null) return {};
  let remaining = toPaise(available);
  const next: AllocationDraft = {};
  for (const bill of bills) {
    if (remaining <= 0n) break;
    const take = toPaise(bill.payable) < remaining ? toPaise(bill.payable) : remaining;
    next[bill.id] = fromPaise(take);
    remaining -= take;
  }
  return next;
}

/** Client-side problems (the server re-checks everything under locks). */
export function draftProblems(bills: OpenBill[], draft: AllocationDraft, available: string | null): Record<string, string> {
  const problems: Record<string, string> = {};
  let total = 0n;
  for (const bill of bills) {
    const text = (draft[bill.id] ?? '').trim();
    if (!text) continue;
    if (!MONEY_INPUT.test(text)) problems[bill.id] = 'Use digits only, e.g. 1250 or 1250.50';
    else if (toPaise(text) > toPaise(bill.payable)) problems[bill.id] = `At most ${formatInr(bill.payable)} is payable`;
    else total += toPaise(text);
  }
  if (available !== null && total > toPaise(available)) problems._total = `Allocations exceed the ${formatInr(available)} available`;
  return problems;
}

/**
 * Choose how much of a payment settles which bills. Amounts are typed per bill or filled by the
 * "Fill oldest first" / "Full" buttons. With `auto` / `onAuto` (the record-payment form) the parent
 * keeps the bills filled oldest first from the payment amount until the user changes an amount.
 */
export function AllocationEditor({
  bills,
  available,
  draft,
  onChange,
  serverErrors = {},
  disabled = false,
  auto,
  onAuto,
}: {
  bills: OpenBill[];
  /** Amount that may be allocated (payment amount or its unallocated part); null while unknown. */
  available: string | null;
  draft: AllocationDraft;
  onChange: (next: AllocationDraft) => void;
  serverErrors?: Record<string, string>;
  disabled?: boolean;
  /** True while the parent fills the bills automatically from the payment amount. */
  auto?: boolean;
  /** Switch automatic filling (back) on. Without it, "Fill oldest bills first" fills once. */
  onAuto?: () => void;
}) {
  const problems = draftProblems(bills, draft, available);
  const total = draftToAllocations(bills, draft).reduce((s, a) => s + toPaise(a.amount), 0n);
  const left = available !== null ? toPaise(available) - total : null;

  function fillOldestFirst() {
    if (onAuto) onAuto();
    else if (available !== null) onChange(oldestFirstDraft(bills, available));
  }

  function fillOne(bill: OpenBill) {
    const others = total - (MONEY_INPUT.test(draft[bill.id] ?? '') ? toPaise(draft[bill.id]!) : 0n);
    const room = available !== null ? toPaise(available) - others : toPaise(bill.payable);
    const take = room < toPaise(bill.payable) ? room : toPaise(bill.payable);
    onChange({ ...draft, [bill.id]: take > 0n ? fromPaise(take) : '' });
  }

  if (bills.length === 0) {
    return <p className="callout callout-info">This supplier has no unpaid bills. The payment will stay unallocated until bills are added.</p>;
  }

  return (
    <div className="space-y-3">
      {auto ? (
        <p className="callout callout-info flex flex-wrap items-center justify-between gap-2 text-sm">
          <span>{available === null ? 'Enter the amount paid above: the bills below fill themselves, oldest first.' : 'Filled from the amount paid, oldest bills first. Change an amount only if this payment is for other bills.'}</span>
          <Button size="sm" variant="ghost" disabled={disabled || total === 0n} onClick={() => onChange({})}>
            Clear
          </Button>
        </p>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="soft" disabled={disabled || available === null} onClick={fillOldestFirst}>
            {onAuto ? 'Fill automatically again (oldest first)' : 'Fill oldest bills first'}
          </Button>
          <Button size="sm" variant="ghost" disabled={disabled || total === 0n} onClick={() => onChange({})}>
            Clear
          </Button>
        </div>
      )}
      <ul className="space-y-2">
        {bills.map((bill) => {
          const error = serverErrors[bill.id] ?? problems[bill.id];
          const inputId = `alloc-${bill.id}`;
          return (
            <li
              key={bill.id}
              className={cn('rounded-lg border bg-card p-3 transition-colors', error ? 'border-destructive/40 bg-destructive-soft/40' : draft[bill.id]?.trim() && 'border-primary/25')}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <label htmlFor={inputId} className="block truncate text-sm font-semibold">
                    {bill.description}
                  </label>
                  <p className="text-xs text-muted-foreground">
                    {formatDate(bill.expenseDate)}
                    {bill.invoiceReference && ` · ${bill.invoiceReference}`} · bill <span className="figure">{formatInr(bill.amount)}</span>
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-xs text-muted-foreground">Payable</p>
                  <p className="figure whitespace-nowrap text-sm font-semibold text-warning">{formatInr(bill.payable)}</p>
                </div>
              </div>
              <div className="mt-2.5 flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <MoneyInput
                    id={inputId}
                    value={draft[bill.id] ?? ''}
                    disabled={disabled}
                    placeholder="Not paid from this payment"
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? `${inputId}-error` : undefined}
                    onChange={(e) => onChange({ ...draft, [bill.id]: e.target.value })}
                  />
                </div>
                <Button variant="outline" className="shrink-0" disabled={disabled} onClick={() => fillOne(bill)}>
                  Full
                </Button>
              </div>
              {error && (
                <FieldError id={`${inputId}-error`} className="mt-1.5">
                  {error}
                </FieldError>
              )}
            </li>
          );
        })}
      </ul>
      <div className="space-y-1.5 rounded-lg border bg-surface-muted px-3.5 py-3 text-sm" aria-live="polite">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-muted-foreground">Allocating to bills</span>
          <strong className="figure font-semibold">{formatInr(fromPaise(total))}</strong>
        </div>
        {left !== null && (
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-muted-foreground">Stays unallocated</span>
            <strong className={cn('figure font-semibold', left < 0n ? 'text-destructive' : left > 0n ? 'text-info' : 'text-muted-foreground')}>
              {formatInr(fromPaise(left))}
            </strong>
          </div>
        )}
        {problems._total && <FieldError className="pt-0.5">{problems._total}</FieldError>}
      </div>
    </div>
  );
}
