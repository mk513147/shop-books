import { LinkTabs } from '@/features/reports/ReportTabs';

const TABS = [
  { to: '/expenses', label: 'Bills', end: true },
  { to: '/supplier-payments', label: 'Supplier payments' },
  { to: '/expenses/all', label: 'All' },
] as const;

/** The three views of the Expenses section: bills, money paid to suppliers for them, and both by date. */
export function ExpenseTabs() {
  return <LinkTabs label="Expenses" tabs={TABS} />;
}
