import { Badge } from '@/components/ui/badge';
import { formatInr } from '@/lib/money';
import { cn } from '@/lib/utils';
import type { CustomerTxnType } from '@/types/api';

/**
 * Colour of an entry's amount by what it does (the entry type is always shown in words too):
 * due added = amber (owed), due payment = green (settling), advance = violet (held), refund = plain.
 */
export const TXN_AMOUNT_TONE: Record<CustomerTxnType, string> = {
  due: 'text-warning',
  due_payment: 'text-success',
  advance: 'text-info',
  advance_refund: '',
};

/**
 * The two independent customer balances, side by side and never combined into a net figure
 * (business rule: a due is not paid from an advance unless someone records that explicitly).
 * Amber + "Due" = the customer still owes the shop; violet + "Advance" = money held for them;
 * muted/green + "No dues" = nothing outstanding. The meaning is always in words, not colour alone.
 */
export function CustomerBalances({ due, advance, compact = false }: { due: string; advance: string; compact?: boolean }) {
  const owes = due !== '0.00';
  const holds = advance !== '0.00';
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-x-4 md:gap-x-6">
        <div
          className={cn('min-w-0 border-t-2 pb-1 pt-3', owes ? 'border-warning-strong' : 'border-input')}
        >
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <p className="text-xs font-medium text-muted-foreground">Customer due</p>
            {owes ? (
              <Badge tone="warning" dot>
                Due
              </Badge>
            ) : (
              <Badge tone="success" dot>
                No dues
              </Badge>
            )}
          </div>
          <p
            className={cn(
              'figure mt-1 truncate font-semibold tracking-[-0.03em]',
              compact ? 'text-lg' : 'text-2xl md:text-[2.25rem] md:leading-tight',
              owes ? 'text-warning' : 'text-muted-foreground',
            )}
          >
            {formatInr(due)}
          </p>
          {!compact && <p className="mt-0.5 text-xs text-muted-foreground">Amount the customer owes the shop</p>}
        </div>
        <div
          className={cn('min-w-0 border-t-2 pb-1 pt-3', holds ? 'border-info' : 'border-input')}
        >
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <p className="text-xs font-medium text-muted-foreground">Customer advance</p>
            {holds ? (
              <Badge tone="info" dot>
                Advance
              </Badge>
            ) : (
              <Badge tone="neutral">No advance</Badge>
            )}
          </div>
          <p
            className={cn(
              'figure mt-1 truncate font-semibold tracking-[-0.03em]',
              compact ? 'text-lg' : 'text-2xl md:text-[2.25rem] md:leading-tight',
              holds ? 'text-info' : 'text-muted-foreground',
            )}
          >
            {formatInr(advance)}
          </p>
          {!compact && <p className="mt-0.5 text-xs text-muted-foreground">Held for the customer; can be refunded</p>}
        </div>
      </div>
      {!compact && (
        <p className="text-xs text-muted-foreground">
          These are separate balances. An advance is never used to pay a due automatically.
        </p>
      )}
    </div>
  );
}
