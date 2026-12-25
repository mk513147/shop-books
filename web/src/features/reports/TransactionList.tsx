import { Link, useNavigate } from 'react-router-dom';
import { StatusBadge } from '@/components/finance/StatusBadge';
import { formatDate } from '@/lib/dates';
import { formatInr } from '@/lib/money';
import { cn } from '@/lib/utils';
import { TRANSACTION_LABELS, transactionLink, type TransactionRow, type TransactionType } from './reports-api';

/** Transactions of any type: cards on phones, a table on larger screens. Each row opens its record. */
export function TransactionList({
  items,
  labels = TRANSACTION_LABELS,
  entityLabel = 'Supplier / customer',
}: {
  items: TransactionRow[];
  labels?: Record<TransactionType, string>;
  /** Heading of the supplier / customer column. */
  entityLabel?: string;
}) {
  const navigate = useNavigate();
  return (
    <>
      <ul className="space-y-2 md:hidden">
        {items.map((t) => {
          const cancelled = t.status !== 'active';
          return (
            <li key={`${t.type}:${t.id}`}>
              <Link to={transactionLink(t)} className="list-card">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className={cn('truncate font-semibold', cancelled && 'text-muted-foreground')}>{labels[t.type]}</p>
                    {(t.entity ?? t.description) && <p className="truncate text-sm text-muted-foreground">{t.entity ?? t.description}</p>}
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <p className={cn('figure font-semibold', cancelled && 'text-muted-foreground line-through')}>{formatInr(t.amount)}</p>
                    {cancelled && <StatusBadge status={t.status} />}
                  </div>
                </div>
                <p className="mt-2 truncate text-xs text-muted-foreground">
                  {formatDate(t.date)}
                  {t.entity && t.description && ` · ${t.description}`}
                  {t.reference && ` · ${t.reference}`}
                  {` · ${t.recordedBy}`}
                </p>
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="table-shell hidden md:block">
        <table className="data-table">
          <thead>
            <tr>
              <th className="px-4 py-3">Date</th>
              <th className="px-3 py-3">Type</th>
              <th className="px-3 py-3">{entityLabel}</th>
              <th className="px-3 py-3">Description</th>
              <th className="px-3 py-3">Reference</th>
              <th className="px-3 py-3 text-right">Amount</th>
              <th className="px-3 py-3">Status</th>
              <th className="px-4 py-3">Recorded by</th>
            </tr>
          </thead>
          <tbody>
            {items.map((t) => (
              <tr key={`${t.type}:${t.id}`} className={cn('cursor-pointer', t.status !== 'active' && 'text-muted-foreground')} onClick={() => navigate(transactionLink(t))}>
                <td className="figure whitespace-nowrap px-4 py-3 text-muted-foreground">{formatDate(t.date)}</td>
                <td className="whitespace-nowrap px-3 py-3">
                  <Link to={transactionLink(t)} className="font-medium hover:underline" onClick={(e) => e.stopPropagation()}>
                    {labels[t.type]}
                  </Link>
                </td>
                <td className="px-3 py-3">{t.entity ?? '—'}</td>
                <td className="max-w-56 px-3 py-3 text-muted-foreground">
                  <span className="line-clamp-2">{t.description ?? '—'}</span>
                </td>
                <td className="px-3 py-3 text-muted-foreground">{t.reference ?? '—'}</td>
                <td className={cn('figure whitespace-nowrap px-3 py-3 text-right font-semibold', t.status !== 'active' && 'font-medium text-muted-foreground line-through')}>
                  {formatInr(t.amount)}
                </td>
                <td className="px-3 py-3">
                  <StatusBadge status={t.status} />
                </td>
                <td className="px-4 py-3 text-muted-foreground">{t.recordedBy}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
