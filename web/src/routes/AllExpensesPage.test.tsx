import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isNavItemActive, NAV_ITEMS } from '@/app/navigation';
import { AuthProvider } from '@/features/auth/auth-context';
import { setupUser } from '@/test/user-event';
import { AllExpensesPage } from './AllExpensesPage';
import { DashboardPage } from './DashboardPage';

const PERIOD = { preset: 'this_month', label: 'This month', from: '2026-12-01', to: '2026-12-31', previous: null };
const row = (type: string, id: string, amount: string) => ({
  type, id, date: '2026-12-20', createdAt: '', reference: null, entity: 'ABC Distributors', entityId: 's1', description: null, amount, status: 'active', recordedBy: 'Owner',
});
const TRANSACTIONS = {
  period: PERIOD,
  items: [row('supplier_payment', 'p1', '400.00'), row('expense', 'e1', '1000.00')],
  pagination: { page: 1, pageSize: 25, total: 2, totalPages: 1 },
  totals: [{ type: 'expense', count: 1, amount: '1000.00' }, { type: 'supplier_payment', count: 1, amount: '400.00' }],
};
const DASHBOARD = {
  period: PERIOD,
  generatedAt: '2026-12-25T00:00:00Z',
  expenses: { count: 2, amount: '1000.10', voidedCount: 0, paidAtPurchase: '250.10', settledByPayments: '400.00', outstanding: '350.00', previous: null, changePercent: null },
  supplierPaymentsInPeriod: { count: 1, amount: '400.20' },
  customerActivity: { duesRecorded: '0.00', duePaymentsReceived: '0.00', advancesReceived: '0.00', refundsIssued: '0.00' },
  suppliers: { totalPayable: '775.00', suppliersWithPayable: 1, totalUnallocated: '0.00' },
  customers: { totalDue: '0.00', customersWithDue: 0, totalAdvance: '0.00', customersWithAdvance: 0 },
  trend: [],
  recentActivity: [],
};

function show(page: React.ReactNode, path: string) {
  const urls: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    urls.push(decodeURIComponent(url));
    if (url.includes('/auth/me')) return Response.json({ user: { id: 'u', email: 'o@example.com', name: 'Owner', role: 'owner', mustChangePassword: false }, csrfToken: 'c' });
    if (url.includes('/reports/transactions')) return Response.json(TRANSACTIONS);
    if (url.includes('/reports/dashboard')) return Response.json({ dashboard: DASHBOARD });
    return Response.json({});
  }));
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthProvider>
        <MemoryRouter initialEntries={[path]}>{page}</MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
  return urls;
}

afterEach(() => vi.unstubAllGlobals());

describe('Expenses and supplier payments in one place', () => {
  it('"All" lists bills and payments together, names payments clearly and keeps the totals apart', async () => {
    const urls = show(<AllExpensesPage />, '/expenses/all');
    expect((await screen.findAllByText('Payment to supplier')).length).toBeGreaterThan(0);
    expect(urls.some((u) => u.includes('type=expense,supplier_payment') && u.includes('status=active'))).toBe(true);
    expect(screen.getByText('Bills (1)')).toBeInTheDocument();
    expect(screen.getByText('Payments to suppliers (1)')).toBeInTheDocument();
    // Never one combined figure.
    expect(screen.queryByText('₹1,400.00')).not.toBeInTheDocument();
    const links = screen.getAllByRole('link').map((l) => l.getAttribute('href'));
    expect(links).toEqual(expect.arrayContaining(['/expenses/e1', '/supplier-payments/p1']));
  });

  it('can show one kind only', async () => {
    const urls = show(<AllExpensesPage />, '/expenses/all');
    await setupUser().selectOptions(await screen.findByLabelText('Show'), 'supplier_payment');
    await vi.waitFor(() => expect(urls.some((u) => /type=supplier_payment(&|$)/.test(u))).toBe(true));
  });

  it('has the three tabs, with the current one marked', () => {
    show(<AllExpensesPage />, '/expenses/all');
    const tabs = within(screen.getByRole('navigation', { name: 'Expenses' }));
    expect(tabs.getAllByRole('link').map((l) => [l.textContent, l.getAttribute('href')])).toEqual([
      ['Bills', '/expenses'],
      ['Supplier payments', '/supplier-payments'],
      ['All', '/expenses/all'],
    ]);
    expect(tabs.getByRole('link', { name: 'All' })).toHaveAttribute('aria-current', 'page');
    expect(tabs.getByRole('link', { name: 'Bills' })).not.toHaveAttribute('aria-current');
  });

  it('the menu has one entry for both, current on supplier payment pages too', () => {
    expect(NAV_ITEMS.some((i) => i.to === '/supplier-payments')).toBe(false);
    const expenses = NAV_ITEMS.find((i) => i.to === '/expenses')!;
    for (const path of ['/expenses', '/expenses/new', '/supplier-payments', '/supplier-payments/p1']) expect(isNavItemActive(expenses, path), path).toBe(true);
    for (const path of ['/', '/suppliers', '/expensesx']) expect(isNavItemActive(expenses, path), path).toBe(false);
  });

  it('the dashboard adds purchase and later payments up as money paid out, not as expenses', async () => {
    show(<DashboardPage />, '/');
    const box = within(await screen.findByTestId('money-paid-out'));
    expect(box.getByText('₹650.30')).toBeInTheDocument(); // 250.10 at purchase + 400.20 later
    expect(box.getByText('₹775.00')).toBeInTheDocument();
    expect(screen.getByText('Total expenses').nextSibling).toHaveTextContent('₹1,000.10');
  });
});
