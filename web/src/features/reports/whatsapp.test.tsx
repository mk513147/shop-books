import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MonthlyEmailPage } from '@/routes/reports/MonthlyEmailPage';
import type { MonthlySummary } from './reports-api';
import { monthlyReportText, whatsappShareUrl } from './whatsapp-share';

vi.mock('@/features/auth/auth-context', () => ({ useAuth: () => ({ user: { role: 'owner' } }) }));

const summary = {
  label: 'November 2026',
  expenses: { count: 2, amount: '1234567.50', paidAtPurchase: '1000.00', settledByPayments: '0.00', outstanding: '234.50' },
  categories: Array.from({ length: 7 }, (_, i) => ({ categoryId: `c${i}`, name: `Cat & ${i}`, count: 1, amount: '10.00' })),
  supplierActivity: { payments: '500.00' },
  suppliers: { totalPayable: '700.00' },
  customers: { totalDue: '5000.00', totalAdvance: '2000.00' },
} as unknown as MonthlySummary;

describe('monthly report on WhatsApp', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('writes the figures as text; dues and advances stay separate; the link carries it unchanged', () => {
    const text = monthlyReportText(summary);
    expect(text).toContain('Total (2): ₹12,34,567.50');
    expect(text).toContain('Dues to collect now: ₹5,000.00');
    expect(text).toContain('Advances held now: ₹2,000.00');
    expect(text).toContain('and 2 more');
    const url = new URL(whatsappShareUrl(text));
    expect(url.origin).toBe('https://wa.me');
    expect(url.searchParams.get('text')).toBe(text);
  });

  function setup(whatsapp: object | undefined) {
    const calls: { url: string; method: string; body: unknown }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({ url: String(url), method: init?.method ?? 'GET', body: init?.body ? JSON.parse(init.body as string) : undefined });
        const settings = { enabled: false, deliveryDay: 1, deliveryTime: '08:00', includeExcel: true, version: 1, updatedAt: '2026-12-01T00:00:00Z', updatedBy: null, nextRunAt: null };
        const body = String(url).includes('/settings')
          ? { settings, email: { provider: 'none', deliversForReal: false, from: 'x', schedulerEnabled: true }, ...(whatsapp ? { whatsapp } : {}) }
          : String(url).includes('/recipients')
            ? { recipients: [{ id: 'r1', email: null, phone: '+919876543210', name: 'Owner', isActive: true, version: 1 }], recipient: {} }
            : String(url).includes('/reports/monthly')
              ? { summary }
              : { items: [], pagination: { totalPages: 1 } };
        return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }),
    );
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter>
          <MonthlyEmailPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    return calls;
  }

  it('adds a WhatsApp number, says when automatic sending is not set up, and shares by link', async () => {
    const calls = setup({ provider: 'none', deliversForReal: false });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('radio', { name: 'WhatsApp' }));
    expect(screen.getByText(/Automatic WhatsApp sending is not set up/)).toBeInTheDocument();
    await user.type(screen.getByLabelText('WhatsApp number'), '98765 43210');
    await user.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ phone: '98765 43210', name: null }));

    await user.click(screen.getByRole('button', { name: 'Share on WhatsApp' }));
    const link = await screen.findByRole('link', { name: 'Open WhatsApp' });
    expect(new URL(link.getAttribute('href')!).searchParams.get('text')).toBe(monthlyReportText(summary));
  });

  it('an older server without WhatsApp: only e-mail recipients are offered', async () => {
    setup(undefined);
    expect(await screen.findByLabelText('E-mail address')).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: 'WhatsApp' })).not.toBeInTheDocument();
  });
});
