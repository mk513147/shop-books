import { ArrowRight, BarChart3, HandCoins, Plus, Truck, Users, Wallet, WalletCards, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { StatTile } from '@/components/finance/StatTile';
import { Page, PageHeader } from '@/components/layout/PageHeader';
import { ErrorState, LoadingState } from '@/components/states';
import { useAuth } from '@/features/auth/auth-context';
import { CompositionBar, TrendChart } from '@/features/reports/charts';
import { PeriodSelector, usePeriodParams } from '@/features/reports/PeriodSelector';
import { ChangeNote, FigureRow, GeneratedNote, SectionHeading, TransactionItem } from '@/features/reports/ReportBits';
import { useDashboard } from '@/features/reports/reports-api';
import { useApiHealth } from '@/features/system/useApiHealth';
import { TIME_ZONE } from '@/lib/dates';
import { formatInr, fromPaise, toPaise } from '@/lib/money';
import { cn } from '@/lib/utils';

/** Block of figures under a ruled line. */
const RULED = 'min-w-0 border-t border-foreground pt-4';
const BLOCK_TITLE = 'text-base font-semibold tracking-[-0.015em]';
const TEXT_LINK = 'group inline-flex min-h-9 items-center gap-1 text-sm font-medium text-primary hover:underline';

function QuickAction({ to, icon: Icon, title, text, primary }: { to: string; icon: LucideIcon; title: string; text: string; primary?: boolean }) {
  return (
    <Link
      to={to}
      className={cn(
        'group flex min-h-16 items-center gap-3 rounded-xl p-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background md:p-4',
        primary ? 'bg-action text-action-foreground hover:bg-action-hover' : 'bg-surface-muted hover:bg-surface-strong',
      )}
    >
      <Icon className="size-5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{title}</span>
        <span className={cn('block truncate text-xs', primary ? 'opacity-75' : 'text-muted-foreground')}>{text}</span>
      </span>
    </Link>
  );
}

function todayLabel(): string {
  return new Date().toLocaleDateString('en-IN', { timeZone: TIME_ZONE, weekday: 'long', day: 'numeric', month: 'long' });
}

/**
 * Overview of recorded activity. Two clearly separated groups: PERIOD activity (follows the period
 * selector) and CURRENT balances (as of now). Every figure comes from GET /reports/dashboard.
 */
export function DashboardPage() {
  const { user } = useAuth();
  const health = useApiHealth();
  const period = usePeriodParams('this_month');
  const dashboard = useDashboard(period.query ?? { period: 'this_month' });
  const d = dashboard.data;
  // Money that left the shop for bills in the period: paid when the bill was entered, plus later supplier payments.
  const paidOut = d ? fromPaise(toPaise(d.expenses.paidAtPurchase) + toPaise(d.supplierPaymentsInPeriod.amount)) : '0.00';

  return (
    <Page>
      <PageHeader
        title="Dashboard"
        description={
          <>
            {user ? `Welcome, ${user.name}.` : null} <span>{todayLabel()}</span>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-2 md:gap-3 lg:grid-cols-4">
        <QuickAction to="/expenses/new" icon={Plus} title="Add expense" text="Record a bill" primary />
        <QuickAction to="/supplier-payments/new" icon={Wallet} title="Pay a supplier" text="Record a supplier payment" />
        <QuickAction to="/customers" icon={Users} title="Customers" text="Dues and advances" />
        <QuickAction to="/reports" icon={BarChart3} title="Reports" text="Analysis and Excel export" />
      </div>

      <PeriodSelector state={period} resolved={d?.period} exclude={['all_time']} />

      {dashboard.isPending && <LoadingState label="Calculating…" skeleton="dashboard" />}
      {dashboard.isError && <ErrorState title="Could not load the dashboard" error={dashboard.error} onRetry={() => void dashboard.refetch()} />}

      {d && (
        <div className={cn('space-y-10 transition-opacity duration-200 md:space-y-14', dashboard.isPlaceholderData && 'opacity-60')}>
          <section className="space-y-5">
            <SectionHeading title={`Activity: ${d.period.label}`} kind="period" />
            <div className="grid gap-10 lg:grid-cols-12 lg:gap-x-12">
              <div className={cn(RULED, '@container space-y-6 lg:col-span-7')}>
                <h3 className={BLOCK_TITLE}>Expenses</h3>
                <div className="space-y-3">
                  <p className="eyebrow">Total expenses</p>
                  <p className="figure -ml-0.5 text-[clamp(2rem,13cqi,5.25rem)] font-semibold leading-none tracking-[-0.055em]">
                    {formatInr(d.expenses.amount)}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {d.expenses.count} expense{d.expenses.count === 1 ? '' : 's'}
                    {d.expenses.voidedCount > 0 && ` · ${d.expenses.voidedCount} voided (not counted)`}
                  </p>
                  <ChangeNote change={d.expenses.changePercent} previous={d.expenses.previous?.amount ?? null} />
                </div>
                <CompositionBar
                  total={d.expenses.amount}
                  parts={[
                    { key: 'paid', label: 'Paid at purchase', amount: d.expenses.paidAtPurchase, tone: 'accent' },
                    { key: 'settled', label: 'Settled by later supplier payments', amount: d.expenses.settledByPayments, tone: 'accentSoft' },
                    { key: 'due', label: 'Still payable on these expenses', amount: d.expenses.outstanding, tone: 'warning' },
                  ]}
                />
                <div className="grid grid-cols-1 gap-x-6 gap-y-5 @md:grid-cols-2" data-testid="money-paid-out">
                  <StatTile
                    label="Money paid out"
                    icon={Wallet}
                    amount={paidOut}
                    tone="accent"
                    hint={
                      <>
                        {formatInr(d.expenses.paidAtPurchase)} at purchase + {formatInr(d.supplierPaymentsInPeriod.amount)} in{' '}
                        {d.supplierPaymentsInPeriod.count} supplier payment{d.supplierPaymentsInPeriod.count === 1 ? '' : 's'}
                      </>
                    }
                  />
                  <StatTile
                    label="Still owed to suppliers"
                    icon={Truck}
                    amount={d.suppliers.totalPayable}
                    tone={d.suppliers.totalPayable !== '0.00' ? 'warning' : 'muted'}
                    hint="All unpaid bills, as of now"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-x-6">
                  <Link to="/expenses/all" className={TEXT_LINK}>
                    Bills and payments
                    <ArrowRight className="size-3.5 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
                  </Link>
                  <Link to="/supplier-payments" className={TEXT_LINK}>
                    Supplier payments
                    <ArrowRight className="size-3.5 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
                  </Link>
                </div>
                <p className="text-xs text-muted-foreground">Supplier payments pay for bills already counted; they never add to total expenses.</p>
              </div>

              <div className="lg:col-span-5">
                <div className={cn(RULED, 'space-y-3')}>
                  <h3 className={BLOCK_TITLE}>Customer entries</h3>
                  <div className="grid grid-cols-2 gap-6">
                    <div>
                      <p className="flex items-center gap-1.5 text-xs font-semibold text-warning">
                        <span aria-hidden="true" className="size-1.5 rounded-full bg-warning-strong" />
                        Dues
                      </p>
                      <FigureRow label="Added" amount={d.customerActivity.duesRecorded} />
                      <FigureRow label="Paid" amount={d.customerActivity.duePaymentsReceived} />
                    </div>
                    <div>
                      <p className="flex items-center gap-1.5 text-xs font-semibold text-info">
                        <span aria-hidden="true" className="size-1.5 rounded-full bg-info" />
                        Advances
                      </p>
                      <FigureRow label="Received" amount={d.customerActivity.advancesReceived} />
                      <FigureRow label="Refunded" amount={d.customerActivity.refundsIssued} />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section className="space-y-5">
            <SectionHeading title="Current balances" kind="current" />
            <div className="grid grid-cols-2 gap-x-4 gap-y-6 md:gap-x-6 lg:grid-cols-4">
              <StatTile
                label="Supplier payable"
                icon={Truck}
                amount={d.suppliers.totalPayable}
                tone={d.suppliers.totalPayable !== '0.00' ? 'warning' : 'muted'}
                hint={`${d.suppliers.suppliersWithPayable} supplier(s) owed`}
              />
              <StatTile
                label="Unallocated supplier payments"
                icon={WalletCards}
                amount={d.suppliers.totalUnallocated}
                tone={d.suppliers.totalUnallocated !== '0.00' ? 'info' : 'muted'}
                hint="Paid, not yet matched to bills"
              />
              <StatTile
                label="Customer dues"
                icon={Users}
                amount={d.customers.totalDue}
                tone={d.customers.totalDue !== '0.00' ? 'warning' : 'muted'}
                hint={`${d.customers.customersWithDue} customer(s) owe the shop`}
              />
              <StatTile
                label="Customer advances"
                icon={HandCoins}
                amount={d.customers.totalAdvance}
                tone={d.customers.totalAdvance !== '0.00' ? 'info' : 'muted'}
                hint={`${d.customers.customersWithAdvance} customer(s); refundable`}
              />
            </div>
            <p className="text-xs text-muted-foreground">Customer dues and advances are separate balances and are never netted.</p>
          </section>

          <div className="grid gap-10 lg:grid-cols-2 lg:items-start lg:gap-x-12">
            <section className={cn(RULED, 'space-y-5')}>
              <div className="space-y-0.5">
                <h2 className={BLOCK_TITLE}>Expenses by month</h2>
                <p className="text-xs text-muted-foreground">Last 6 months up to the end of the selected period</p>
              </div>
              <TrendChart points={d.trend} highlightFrom={d.period.from} />
            </section>
            <section className={cn(RULED, 'space-y-2')}>
              <div className="flex items-center justify-between gap-2">
                <h2 className={BLOCK_TITLE}>Recently recorded</h2>
                <Link to="/reports/transactions" className={TEXT_LINK}>
                  All transactions
                  <ArrowRight className="size-3.5 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
                </Link>
              </div>
              <div>
                {d.recentActivity.length === 0 ? (
                  <p className="py-6 text-center text-sm text-muted-foreground">Nothing recorded yet.</p>
                ) : (
                  <ul className="divide-y">
                    {d.recentActivity.map((t) => (
                      <li key={`${t.type}:${t.id}`}>
                        <TransactionItem t={t} />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          </div>
          <GeneratedNote at={d.generatedAt} />
        </div>
      )}

      {health.isError && <ErrorState title="Cannot reach the server" error={health.error} onRetry={() => void health.refetch()} />}
    </Page>
  );
}
