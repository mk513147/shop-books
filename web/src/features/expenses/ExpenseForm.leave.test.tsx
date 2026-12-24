import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, Link, Outlet, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/toast';
import { confirmLeaving, isSafeToReload } from '@/features/system/unsaved-work';
import { setupUser } from '@/test/user-event';
import type { Category, Expense, ExpenseInput } from '@/types/api';
import { ExpenseForm } from './ExpenseForm';

// Whole user scenarios on the full form; see ExpenseForm.test.tsx.
vi.setConfig({ testTimeout: 15_000 });

const CATEGORIES: Category[] = [
  { id: 'c1', name: 'Packaging', description: null, isActive: true, isProductUsable: false, expenseCount: 0, productCount: 0, createdAt: '', updatedAt: '' },
];
const EXISTING = {
  id: 'e1',
  version: 3,
  amount: '1200.00',
  payments: [{ amount: '1200.00', paymentMode: 'upi' }],
  allocatedPayments: '0.00',
  supplier: null,
  brands: [],
  categories: [{ id: 'c1', name: 'Packaging', isActive: true }],
  category: { id: 'c1', name: 'Packaging', isActive: true },
  description: 'Boxes',
  expenseDate: '2026-11-01',
  invoiceReference: null,
  documentCount: 0,
} as unknown as Expense;

function renderForm(initial?: Expense) {
  const onSubmit = vi.fn<(input: ExpenseInput, v: number | undefined) => Promise<Expense>>(async () => ({ id: 'e1' }) as Expense);
  const onDone = vi.fn();
  const router = createMemoryRouter(
    [
      {
        element: (
          <>
            <Link to="/reports">Reports</Link>
            <Outlet />
          </>
        ),
        children: [
          { path: '/reports', element: <h1>Reports screen</h1> },
          {
            path: '/form',
            element: (
              <ExpenseForm
                {...(initial ? { initial } : {})}
                categories={CATEGORIES}
                submitLabel={initial ? 'Save changes' : 'Save expense'}
                cancelTo="/reports"
                onSubmit={onSubmit}
                onDone={onDone}
              />
            ),
          },
        ],
      },
    ],
    { initialEntries: ['/form'] },
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </QueryClientProvider>,
  );
  return { onSubmit, onDone, router, user: setupUser() };
}

const TITLE = /Save (this expense|your changes) before leaving\?/;
const question = () => screen.queryByRole('dialog', { name: TITLE });
const inQuestion = async (name: string) => {
  const dialog = await screen.findByRole('dialog', { name: TITLE });
  return Array.from(dialog.querySelectorAll('button')).find((b) => b.textContent === name)!;
};

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      String(url).includes('/brands')
        ? Response.json({ brands: [] })
        : Response.json({ items: [], pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 } }),
    ),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe('leaving the expense form', () => {
  it('does not ask when nothing was entered, or when it was cleared again', async () => {
    const { user } = renderForm();
    await user.type(screen.getByLabelText('Total expense amount'), '25');
    await user.clear(screen.getByLabelText('Total expense amount'));
    await user.click(screen.getByRole('link', { name: 'Reports' }));
    expect(await screen.findByText('Reports screen')).toBeInTheDocument();
  });

  it('"Keep editing" stays with everything kept; "Leave without saving" goes on', async () => {
    const { user, onSubmit } = renderForm();
    await user.type(screen.getByLabelText('Total expense amount'), '250');
    await user.click(screen.getByRole('link', { name: 'Reports' }));
    await user.click(await inQuestion('Keep editing'));
    await waitFor(() => expect(question()).not.toBeInTheDocument());
    expect(screen.getByLabelText('Total expense amount')).toHaveValue('250');

    await user.click(screen.getByRole('link', { name: 'Cancel' }));
    await user.click(await inQuestion('Leave without saving'));
    expect(await screen.findByText('Reports screen')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('"Save expense" saves once and goes where the user was heading', async () => {
    const { user, onSubmit, onDone } = renderForm();
    await user.type(screen.getByLabelText('Total expense amount'), '250');
    await user.click(screen.getByRole('button', { name: 'Packaging' }));
    await user.click(screen.getByRole('link', { name: 'Reports' }));
    await user.click(await inQuestion('Save expense'));
    expect(await screen.findByText('Reports screen')).toBeInTheDocument();
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0]![0]).toMatchObject({ amount: '250', categoryIds: ['c1'] });
    expect(onDone).not.toHaveBeenCalled();
    expect(screen.getByText('Expense saved.')).toBeInTheDocument();
  });

  it('a failed save stays on the form with everything kept, and leaving asks again', async () => {
    const { user, onSubmit } = renderForm();
    onSubmit.mockRejectedValueOnce(new Error('offline'));
    await user.type(screen.getByLabelText('Total expense amount'), '250');
    await user.click(screen.getByRole('button', { name: 'Packaging' }));
    await user.click(screen.getByRole('link', { name: 'Reports' }));
    await user.click(await inQuestion('Save expense'));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(question()).not.toBeInTheDocument());
    expect(screen.getByLabelText('Total expense amount')).toHaveValue('250');
    await user.click(screen.getByRole('link', { name: 'Reports' }));
    expect(await inQuestion('Leave without saving')).toBeInTheDocument();
  });

  it('the normal Save button never asks', async () => {
    const { user, onDone } = renderForm();
    await user.type(screen.getByLabelText('Total expense amount'), '250');
    await user.click(screen.getByRole('button', { name: 'Packaging' }));
    await user.click(screen.getByRole('button', { name: 'Save expense' }));
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(question()).not.toBeInTheDocument();
  });

  it('edit: asks only after a change, and saves the changes', async () => {
    const { user, onSubmit, router } = renderForm(EXISTING);
    await user.click(screen.getByRole('link', { name: 'Reports' }));
    expect(await screen.findByText('Reports screen')).toBeInTheDocument();

    await act(() => router.navigate(-1));
    await user.type(await screen.findByLabelText('Description (optional)'), ' and tape');
    await user.click(screen.getByRole('link', { name: 'Reports' }));
    await user.click(await inQuestion('Save changes'));
    expect(await screen.findByText('Reports screen')).toBeInTheDocument();
    expect(onSubmit.mock.calls[0]![0]).toMatchObject({ description: 'Boxes and tape' });
    expect(onSubmit.mock.calls[0]![1]).toBe(3);
  });

  it('signing out asks too, and a category picked by tap already counts as unsaved', async () => {
    const { user } = renderForm();
    const signOut = vi.fn();
    expect(isSafeToReload({ mutationsInFlight: 0, doc: document.implementation.createHTMLDocument() })).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Packaging' }));
    expect(isSafeToReload({ mutationsInFlight: 0, doc: document.implementation.createHTMLDocument() })).toBe(false);
    act(() => confirmLeaving(signOut));
    expect(signOut).not.toHaveBeenCalled();
    await user.click(await inQuestion('Leave without saving'));
    expect(signOut).toHaveBeenCalledTimes(1);
  });
});
