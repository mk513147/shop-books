import { ListOrdered, Search } from 'lucide-react';
import { useState } from 'react';
import { Page, PageHeader } from '@/components/layout/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { ExportButton } from '@/features/exports/ExportButton';
import { PeriodSelector, usePeriodParams } from '@/features/reports/PeriodSelector';
import { GeneratedNote } from '@/features/reports/ReportBits';
import { FilterBar, Pager, ReportTabs } from '@/features/reports/ReportTabs';
import { TransactionList } from '@/features/reports/TransactionList';
import { TRANSACTION_LABELS, useTransactionsReport, type TransactionType } from '@/features/reports/reports-api';
import { formatInr } from '@/lib/money';
import { cn } from '@/lib/utils';

/** Every financial transaction type in one paginated history. */
export function TransactionsReportPage() {
  const period = usePeriodParams('this_month');
  const p = period.params;
  const type = p.get('type') ?? '';
  const status = p.get('status') ?? 'all';
  const page = Math.max(1, Number(p.get('page')) || 1);
  const [search, setSearch] = useState(p.get('q') ?? '');
  const params = { ...(period.query ?? { period: 'this_month' }), type: type || undefined, status, q: p.get('q') ?? undefined };
  const report = useTransactionsReport({ ...params, page, pageSize: 25 });
  const r = report.data;

  return (
    <Page>
      <PageHeader title="Transaction history" actions={<ExportButton report="transactions" params={params} disabled={!period.query} />} />
      <ReportTabs />
      <PeriodSelector state={period} resolved={r?.period} />
      <FilterBar>
        <Select aria-label="Transaction type" value={type} onChange={(e) => period.set({ type: e.target.value })}>
          <option value="">All transaction types</option>
          {(Object.keys(TRANSACTION_LABELS) as TransactionType[]).map((t) => (
            <option key={t} value={t}>
              {TRANSACTION_LABELS[t]}
            </option>
          ))}
        </Select>
        <Select aria-label="Status" value={status} onChange={(e) => period.set({ status: e.target.value === 'all' ? '' : e.target.value })}>
          <option value="all">Any status</option>
          <option value="active">Counted only</option>
          <option value="cancelled">Voided / reversed</option>
        </Select>
        <form
          role="search"
          className="relative"
          onSubmit={(e) => {
            e.preventDefault();
            period.set({ q: search.trim() });
          }}
        >
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input type="search" className="pl-9" aria-label="Search" placeholder="Search description, reference, name" value={search} onChange={(e) => setSearch(e.target.value)} />
        </form>
      </FilterBar>

      {report.isPending && <LoadingState label="Loading…" skeleton="table" />}
      {report.isError && <ErrorState error={report.error} onRetry={() => void report.refetch()} />}
      {r && (
        <div className={cn('space-y-4', report.isPlaceholderData && 'opacity-60')}>
          <ul className="flex flex-wrap gap-2 text-xs">
            {r.totals.map((t) => (
              <li key={t.type} className="rounded-lg border bg-card px-3 py-1.5 text-muted-foreground shadow-card">
                <span className="font-medium text-foreground">{TRANSACTION_LABELS[t.type]}</span>: {t.count} ·{' '}
                <span className="figure font-semibold text-foreground">{formatInr(t.amount)}</span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">Amounts per type count only active entries. Each type is shown as what it is; payments are not added to expenses.</p>

          {r.items.length === 0 ? (
            <EmptyState icon={ListOrdered} title="No transactions match." />
          ) : (
            <TransactionList items={r.items} />
          )}
          <Pager page={page} totalPages={r.pagination.totalPages} onPage={(n) => period.set({ page: String(n) })} />
          <GeneratedNote />
        </div>
      )}
    </Page>
  );
}
