import type { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/features/auth/auth-context';
import { cn } from '@/lib/utils';

export const REPORT_TABS = [
  { to: '/reports/expenses', label: 'Expenses' },
  { to: '/reports/categories', label: 'Categories' },
  { to: '/reports/suppliers', label: 'Suppliers' },
  { to: '/reports/customers', label: 'Customers' },
  { to: '/reports/transactions', label: 'Transactions' },
  { to: '/reports/monthly', label: 'Monthly summary' },
] as const;

/** Report navigation: a horizontally scrollable row of underlined tabs on phones (inside its own container only). */
export function ReportTabs() {
  const { user } = useAuth();
  return <LinkTabs label="Reports" tabs={[...REPORT_TABS, ...(user?.role === 'owner' ? [{ to: '/reports/email', label: 'Send report' }] : [])]} />;
}

/** Underlined tabs that are links to sibling pages. */
export function LinkTabs({ label, tabs }: { label: string; tabs: readonly { to: string; label: string; end?: boolean }[] }) {
  return (
    <nav aria-label={label} className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0 [&::-webkit-scrollbar]:hidden">
      <ul className="flex w-max min-w-full gap-5 border-b md:gap-6">
        {tabs.map((t) => (
          <li key={t.to}>
            <NavLink
              to={t.to}
              end={t.end ?? false}
              className={({ isActive }) =>
                cn(
                  '-mb-px inline-flex h-11 items-center border-b-2 text-[0.9375rem] whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  isActive ? 'border-foreground font-semibold text-foreground' : 'border-transparent font-medium text-muted-foreground hover:text-foreground',
                )
              }
            >
              {t.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Previous / next pagination row used by every paginated report. */
export function Pager({ page, totalPages, onPage }: { page: number; totalPages: number; onPage: (page: number) => void }) {
  if (totalPages <= 1) return null;
  return (
    <nav aria-label="Pagination" className="flex items-center justify-between gap-2 text-sm">
      <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        Previous
      </Button>
      <span className="text-muted-foreground">
        Page {page} of {totalPages}
      </span>
      <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>
        Next
      </Button>
    </nav>
  );
}

/** Filter row: stacks on phones, wraps on desktop. */
export function FilterBar({ children }: { children: ReactNode }) {
  return <div className="grid gap-2 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-center [&>*]:lg:w-auto">{children}</div>;
}
