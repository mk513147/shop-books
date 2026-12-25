import { ListOrdered, Plus, Search } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { StatTile } from '@/components/finance/StatTile';
import { Page, PageHeader } from '@/components/layout/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { ExpenseTabs } from '@/features/expenses/ExpenseTabs';
import { ExportButton } from '@/features/exports/ExportButton';
import { PeriodSelector, usePeriodParams } from '@/features/reports/PeriodSelector';
import { FilterBar, Pager } from '@/features/reports/ReportTabs';
import { TransactionList } from '@/features/reports/TransactionList';
import { TRANSACTION_LABELS, useTransactionsReport } from '@/features/reports/reports-api';
import { cn } from '@/lib/utils';

const BOTH = 'expense,supplier_payment';
const LABELS = { ...TRANSACTION_LABELS, expense: 'Bill', supplier_payment: 'Payment to supplier' };

/**
 * Bills and supplier payments in one list by date. A payment settles bills that are already counted,
 * so the two totals are always shown side by side and never added together.
 */
export function AllExpensesPage() {
  const period = usePeriodParams('this_month');
  const p = period.params;
  const type = p.get('type') ?? '';
  const status = p.get('status') ?? 'active';
  const page = Math.max(1, Number(p.get('page')) || 1);
  const [search, setSearch] = useState(p.get('q') ?? '');
  const params = { ...(period.query ?? { period: 'this_month' }), type: type || BOTH, status, q: p.get('q') ?? undefined };
  const list = useTransactionsReport({ ...params, page, pageSize: 25 });
  const r = list.data;
  const total = (t: 'expense' | 'supplier_payment') => r?.totals.find((x) => x.type === t) ?? { count: 0, amount: '0.00' };

  return (
    <Page>
      <PageHeader
        title="Expenses"
        actions={
          <>
            <ExportButton report="transactions" params={params} disabled={!period.query} />
            <Link to="/expenses/new" className={cn(buttonVariants(), 'max-md:hidden')}>
              <Plus aria-hidden="true" /> Add expense
            </Link>
          </>
        }
      />
      <ExpenseTabs />
      <PeriodSelector state={period} resolved={r?.period} />
      <FilterBar>
        <Select aria-label="Show" value={type} onChange={(e) => period.set({ type: e.target.value })}>
          <option value="">Bills and payments</option>
          <option value="expense">Bills only</option>
          <option value="supplier_payment">Payments to suppliers only</option>
        </Select>
        <Select aria-label="Status" value={status} onChange={(e) => period.set({ status: e.target.value === 'active' ? '' : e.target.value })}>
          <option value="active">Counted only</option>
          <option value="cancelled">Voided / reversed</option>
          <option value="all">Any status</option>
        </Select>
        <form
          role="search"
          className="relative lg:flex-1"
          onSubmit={(e) => {
            e.preventDefault();
            period.set({ q: search.trim() });
          }}
        >
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            type="search"
            className="pl-9"
            aria-label="Search bills and payments"
            placeholder="Search supplier, description or reference"
            enterKeyHint="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              if (e.target.value === '' && p.get('q')) period.set({ q: '' });
            }}
          />
        </form>
      </FilterBar>

      {list.isPending && <LoadingState label="Loading…" skeleton="table" />}
      {list.isError && <ErrorState error={list.error} onRetry={() => void list.refetch()} />}
      {r && (
        <div className={cn('space-y-6', list.isPlaceholderData && 'opacity-60')}>
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-x-4 md:gap-x-6">
              {type !== 'supplier_payment' && <StatTile label={`Bills (${total('expense').count})`} amount={total('expense').amount} hint="Your expenses" />}
              {type !== 'expense' && (
                <StatTile
                  label={`Payments to suppliers (${total('supplier_payment').count})`}
                  amount={total('supplier_payment').amount}
                  tone="accent"
                  hint="Settle bills already counted"
                />
              )}
            </div>
            <p className="text-xs text-muted-foreground">A payment to a supplier is not a new expense, so the two totals are not added together.</p>
          </div>
          {r.items.length === 0 ? (
            <EmptyState icon={ListOrdered} title="No bills or payments match." />
          ) : (
            <TransactionList items={r.items} labels={LABELS} entityLabel="Supplier" />
          )}
          <Pager page={page} totalPages={r.pagination.totalPages} onPage={(n) => period.set({ page: String(n) })} />
        </div>
      )}
    </Page>
  );
}
