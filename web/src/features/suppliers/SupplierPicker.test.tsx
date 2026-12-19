import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setupUser } from '@/test/user-event';
import type { SupplierOption, SupplierRef } from '@/types/api';
import { SupplierPicker } from './SupplierPicker';

const ref = (id: string, name: string, isActive = true) => ({ id, name, isActive });
const opt = (id: string, name: string, extra: Partial<SupplierOption> = {}): SupplierOption => ({
  id,
  name,
  label: null,
  displayName: name,
  phone: null,
  isActive: true,
  categories: [],
  brands: [],
  payable: null,
  ...extra,
});
const RAMESH = opt('s1', 'Ramesh Stationers', { phone: '98765 43210', brands: [ref('b1', 'Kores')], categories: [ref('c1', 'Pens')] });
const SHARMA = opt('s2', 'Sharma Traders', { categories: [ref('c2', 'Transport')] });
const GUPTA = opt('s3', 'Gupta Paper Mart', { categories: [ref('c3', 'Paper')] });
const ALL = [RAMESH, SHARMA, GUPTA];

const category = (id: string, name: string, expenseCount: number) => ({ id, name, isActive: true, expenseCount, description: null, isProductUsable: false, productCount: 0, createdAt: '', updatedAt: '' });
const CATEGORIES = [category('c1', 'Pens', 9), category('c2', 'Transport', 3), category('c3', 'Paper', 5)];
const BRANDS = [{ id: 'b1', name: 'Kores', isActive: true, expenseCount: 0, supplierCount: 1, productCount: 0, createdAt: '', updatedAt: '' }];

/** Holds server answers for supplier searches until released (to see the instant on-device narrowing). */
let hold: Promise<void> | null = null;
let fetchMock: ReturnType<typeof vi.fn>;

async function fakeApi(input: RequestInfo | URL): Promise<Response> {
  const url = new URL(String(input), 'http://localhost');
  if (url.pathname.endsWith('/suppliers')) {
    if (hold) await hold;
    const p = url.searchParams;
    const words = (p.get('q') ?? '').split(' ').filter(Boolean);
    const doc = (s: SupplierOption) => [s.displayName, s.phone, ...s.brands.map((b) => b.name), ...s.categories.map((c) => c.name)].join(' ').toLowerCase();
    let items = ALL.filter((s) => !p.get('categoryId') || s.categories.some((c) => c.id === p.get('categoryId')))
      .filter((s) => !p.get('brandId') || s.brands.some((b) => b.id === p.get('brandId')))
      .filter((s) => words.every((w) => doc(s).includes(w)));
    let fuzzy = false;
    if (items.length === 0 && p.get('q') === 'ramsh') {
      items = [RAMESH];
      fuzzy = true;
    }
    return Response.json({ items, pagination: { page: 1, pageSize: 30, total: items.length, totalPages: 1 }, fuzzy });
  }
  if (url.pathname.endsWith('/categories')) return Response.json({ categories: CATEGORIES });
  if (url.pathname.endsWith('/brands')) return Response.json({ brands: BRANDS });
  return Response.json({}, { status: 404 });
}

function renderPicker(value: SupplierRef | null = null) {
  hold = null;
  fetchMock = vi.fn(fakeApi);
  vi.stubGlobal('fetch', fetchMock);
  const onChange = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <SupplierPicker id="supplier" value={value} onChange={onChange} onAddSupplier={() => undefined} />
    </QueryClientProvider>,
  );
  return { onChange, user: setupUser() };
}

const search = () => screen.getByRole('combobox', { name: 'Search suppliers' });
const optionNames = () =>
  screen
    .getAllByRole('option')
    .map((o) => o.textContent ?? '')
    .filter((t) => !t.startsWith('Add') && t !== 'No supplier');
const supplierRequests = () => fetchMock.mock.calls.map(([u]) => String(u)).filter((u) => /\/suppliers\?/.test(u));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('SupplierPicker', () => {
  it('fetches the first page before it is opened, then opens with the search box focused', async () => {
    const { user } = renderPicker();
    await waitFor(() => expect(supplierRequests()).toEqual([expect.stringContaining('view=picker')]));
    await user.click(screen.getByRole('button', { name: /No supplier/ }));
    expect(search()).toHaveFocus();
    // The prefetched list shows straight away: no second request for the same page.
    await screen.findByRole('option', { name: /Ramesh Stationers/ });
    expect(supplierRequests()).toHaveLength(1);
    expect(screen.getByRole('option', { name: 'No supplier' })).toBeInTheDocument();
  });

  it('words combine across name, phone, brand and category; matches are highlighted; Enter picks the best', async () => {
    const { onChange, user } = renderPicker();
    await user.click(screen.getByRole('button', { name: /No supplier/ }));
    await user.keyboard('ram pens');
    await waitFor(() => expect(optionNames()).toEqual([expect.stringContaining('Ramesh Stationers')]));
    // "No supplier" is not offered while searching, so Enter picks the first match.
    expect(screen.queryByRole('option', { name: 'No supplier' })).not.toBeInTheDocument();
    const marks = [...screen.getByRole('option', { name: /Ramesh/ }).querySelectorAll('mark')].map((m) => m.textContent);
    expect(marks).toEqual(['Ram', 'Pens']);
    await user.keyboard('{Enter}');
    expect(onChange).toHaveBeenCalledWith({ id: 's1', name: 'Ramesh Stationers', isActive: true }, 'ram pens');
  });

  it('narrows the list on the device at once, before the server answers', async () => {
    const { user } = renderPicker();
    await user.click(screen.getByRole('button', { name: /No supplier/ }));
    await screen.findByRole('option', { name: /Gupta/ });
    let release!: () => void;
    hold = new Promise((r) => (release = r));
    await user.keyboard('sharma');
    expect(optionNames()).toEqual([expect.stringContaining('Sharma Traders')]);
    expect(screen.getByTestId('supplier-search-busy')).toBeInTheDocument();
    release();
    await waitFor(() => expect(screen.queryByTestId('supplier-search-busy')).not.toBeInTheDocument());
    expect(optionNames()).toEqual([expect.stringContaining('Sharma Traders')]);
  });

  it('a word naming a category becomes a filter chip; Backspace on an empty search removes it', async () => {
    const { onChange, user } = renderPicker();
    await user.click(screen.getByRole('button', { name: /No supplier/ }));
    // Before typing: the most used categories to browse by.
    const browse = await screen.findByRole('group', { name: 'Browse by category' });
    expect(within(browse).getAllByRole('button').map((b) => b.textContent)).toEqual(['CategoryPens', 'CategoryPaper', 'CategoryTransport']);

    await user.keyboard('trans');
    const chips = await screen.findByRole('group', { name: 'Filter by category or brand' });
    await user.click(within(chips).getByRole('button', { name: /Transport/ }));
    expect(search()).toHaveValue('');
    expect(search()).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Remove filter Transport' })).toBeInTheDocument();
    await waitFor(() => expect(supplierRequests().at(-1)).toContain('categoryId=c2'));
    await waitFor(() => expect(optionNames()).toEqual([expect.stringContaining('Sharma Traders')]));

    await user.keyboard('{Backspace}');
    expect(screen.queryByRole('button', { name: 'Remove filter Transport' })).not.toBeInTheDocument();
    await waitFor(() => expect(optionNames()).toHaveLength(3));

    // A brand filter tells the form which brand the bill is about.
    await user.keyboard('kor');
    await user.click(within(await screen.findByRole('group', { name: 'Filter by category or brand' })).getByRole('button', { name: /Kores/ }));
    await waitFor(() => expect(supplierRequests().at(-1)).toContain('brandId=b1'));
    await user.click(await screen.findByRole('option', { name: /Ramesh/ }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ id: 's1' }), 'Kores');
  });

  it('offers close spellings when nothing matches, and says so', async () => {
    const { user } = renderPicker();
    await user.click(screen.getByRole('button', { name: /No supplier/ }));
    await user.keyboard('ramsh');
    expect(await screen.findByTestId('supplier-close-matches')).toHaveTextContent('No exact match for “ramsh”');
    expect(optionNames()).toEqual([expect.stringContaining('Ramesh Stationers')]);
  });

  it('says plainly when nothing matches', async () => {
    const { user } = renderPicker();
    await user.click(screen.getByRole('button', { name: /No supplier/ }));
    await user.keyboard('zzzz');
    expect(await screen.findByText('No active supplier matches “zzzz”.')).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Add supplier “zzzz”' })).toBeInTheDocument();
  });
});
