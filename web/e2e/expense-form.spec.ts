import { expect, test, type BrowserContext, type Page } from '@playwright/test';

/** Add Expense layout in a real browser (production build, real CSS): phone and desktop. API mocked. */

const USER = { id: 'u1', email: 'manager@example.com', name: 'Manager', role: 'manager', mustChangePassword: false };
const CATEGORIES = ['Purchase', 'Transport', 'Repair'].map((name, i) => ({
  id: `10000000-0000-4000-8000-00000000000${i + 1}`,
  name,
  isActive: true,
  expenseCount: 0,
  createdAt: '',
  updatedAt: '',
}));

/** A realistic number of categories (the form lists 12 before "Show all"). */
const MANY_CATEGORIES = ['Purchase', 'Transport', 'Repair', 'Stationery', 'Electricity', 'Packaging', 'Rent', 'Wages', 'Tea and snacks', 'Printing', 'Internet', 'Cleaning', 'Furniture', 'Marketing'].map((name, i) => ({
  ...CATEGORIES[0]!,
  id: `10000000-0000-4000-8000-0000000001${String(i).padStart(2, '0')}`,
  name,
}));

async function mockApi(context: BrowserContext, categories = CATEGORIES) {
  await context.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    const json = (body: unknown, status = 200) => route.fulfill({ status, json: body });
    if (path === '/auth/me') return json({ user: USER, csrfToken: 'csrf' });
    if (path === '/version') return json({ version: '1', clientCompat: 1 });
    if (path === '/sync/changes') return json({ cursor: '1', events: [], truncated: false });
    if (path === '/categories') return json({ categories });
    if (path === '/brands') return json({ brands: [] });
    if (path === '/suppliers') return json({ items: [], pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 } });
    return json({ error: { code: 'NOT_FOUND', message: 'Not mocked' } }, 404);
  });
}

async function openForm(page: Page, context: BrowserContext, categories = CATEGORIES) {
  await mockApi(context, categories);
  await page.goto('/expenses/new');
  await expect(page.getByLabel('Total expense amount')).toBeVisible();
}

const noHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test.describe('Add expense on a narrow Android phone', () => {
  test.beforeEach(({ isMobile }) => test.skip(!isMobile, 'phone layout only'));
  test.use({ viewport: { width: 360, height: 740 } });

  test('single column, no sideways scrolling, large controls, Save always reachable above the bottom bar', async ({ page, context }, info) => {
    await openForm(page, context);
    expect(await noHorizontalScroll(page)).toBe(true);

    // Amount first, focused, numeric keyboard.
    const amount = page.getByLabel('Total expense amount');
    await expect(amount).toBeFocused();
    await expect(amount).toHaveAttribute('inputmode', 'decimal');
    expect((await amount.boundingBox())!.height).toBeGreaterThanOrEqual(60);

    // One column: the groups stack; the Save dock is docked edge to edge just above the bottom bar.
    const form = (await page.getByLabel('Total expense amount').boundingBox())!;
    const dock = page.getByTestId('expense-actions');
    expect(await dock.evaluate((el) => getComputedStyle(el).position)).toBe('sticky');
    const dockBox = (await dock.boundingBox())!;
    expect(dockBox.y).toBeGreaterThan(form.y);
    expect(Math.abs(dockBox.width - 360)).toBeLessThan(2);

    // Every control is at least 44px tall (touch target); the optional fields sit under "More details".
    await page.getByLabel('Total expense amount').fill('2500');
    const paidBy = page.getByRole('radiogroup', { name: 'Paid by' });
    for (const method of ['Cash', 'UPI']) {
      expect((await paidBy.getByRole('radio', { name: method }).boundingBox())!.height, method).toBeGreaterThanOrEqual(44);
    }
    await page.getByTestId('more-details').locator('summary').click();
    for (const label of ['Description (optional)', 'Expense date', 'Bill number (optional)']) {
      expect((await page.getByLabel(label).boundingBox())!.height, label).toBeGreaterThanOrEqual(44);
    }
    // Phones: the total and what is due are in the Save bar.
    await expect(page.getByTestId('dock-summary')).toContainText('All paid');

    // Save is reachable without scrolling: on screen from the start, fully above the bottom navigation.
    const save = page.getByRole('button', { name: 'Save expense' });
    await expect(save).toBeInViewport();
    const nav = (await page.locator('nav.fixed').first().boundingBox())!;
    let saveBox = (await save.boundingBox())!;
    expect(saveBox.y + saveBox.height).toBeLessThanOrEqual(nav.y + 1);
    expect(saveBox.height).toBeGreaterThanOrEqual(48);

    // Still docked above the bottom bar in the middle of the form…
    await paidBy.scrollIntoViewIfNeeded();
    await expect(save).toBeInViewport();
    saveBox = (await save.boundingBox())!;
    expect(saveBox.y + saveBox.height).toBeLessThanOrEqual(nav.y + 1);
    // …and the focused field is never underneath the dock.
    await page.getByLabel('Bill number (optional)').focus();
    const bill = (await page.getByLabel('Bill number (optional)').boundingBox())!;
    expect(bill.y + bill.height).toBeLessThanOrEqual((await dock.boundingBox())!.y + 1);

    // Keyboard that resizes the page (Android resizes-content mode): the dock and the bottom bar step aside.
    await page.setViewportSize({ width: 360, height: 400 });
    await expect(dock).toBeHidden();
    await expect(page.locator('nav.fixed').first()).toBeHidden();
    await page.setViewportSize({ width: 360, height: 740 });
    await expect(dock).toBeVisible();
    await expect(save).toBeInViewport();
    await amount.scrollIntoViewIfNeeded();

    await page.getByRole('radio', { name: 'Part paid' }).click();
    await page.getByLabel('Amount paid').fill('1500');
    await expect(page.getByTestId('dock-summary')).toContainText('₹1,000.00 due');
    expect(await noHorizontalScroll(page)).toBe(true);
    await page.screenshot({ path: info.outputPath('add-expense-phone-part-paid.png'), fullPage: true });
    expect(await noHorizontalScroll(page)).toBe(true);

  });

  test('a new expense on a phone is short: supplier, category, paid by, then Save', async ({ page, context }, info) => {
    await openForm(page, context);
    await page.getByLabel('Total expense amount').fill('2500');
    await page.screenshot({ path: info.outputPath('add-expense-phone.png'), fullPage: true });
    // Paid in full: no amount row, the optional fields folded away; the page height is logged for comparison.
    await expect(page.getByLabel('Amount paid')).toHaveCount(0);
    await expect(page.getByTestId('more-details')).not.toHaveAttribute('open');
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    info.annotations.push({ type: 'page height (px)', description: String(height) });
    console.log(`add-expense phone page height: ${height}px`);
  });

  test('category and supplier search still work on the redesigned form', async ({ page, context }) => {
    await openForm(page, context);
    const search = page.getByLabel('Search or add category');
    await search.fill('Tra');
    await page.getByTestId('expense-categories').getByRole('button', { name: 'Transport' }).click();
    await expect(page.getByTestId('expense-categories')).toContainText('Transport');
    await page.getByRole('button', { name: 'Supplier (optional)' }).click();
    await expect(page.getByRole('dialog', { name: 'Choose supplier' })).toBeVisible();
    // Ready to type at once: no second tap on the search box.
    await expect(page.getByRole('combobox', { name: 'Search suppliers' })).toBeFocused();
    await page.keyboard.type('ab');
    await expect(page.getByRole('combobox', { name: 'Search suppliers' })).toHaveValue('ab');
  });
});

test.describe('Add expense on desktop', () => {
  test.beforeEach(({ isMobile }) => test.skip(isMobile, 'desktop layout only'));

  for (const [width, height] of [[1280, 650], [1366, 650], [1536, 730], [1920, 950]] as const) {
    test(`everything fits on a ${width}x${height} screen without scrolling`, async ({ page, context }, info) => {
      await page.setViewportSize({ width, height });
      await openForm(page, context, MANY_CATEGORIES);
      await page.getByLabel('Total expense amount').fill('2500');
      await expect(page.getByTestId('payment-badge')).toHaveText(/Fully paid/);
      await page.screenshot({ path: info.outputPath('add-expense-desktop.png') });
      expect(await noHorizontalScroll(page)).toBe(true);

      // Every field, the optional ones included, is on screen and above the summary bar.
      const bar = (await page.getByRole('complementary', { name: 'Summary and save' }).boundingBox())!;
      for (const field of [
        page.getByLabel('Total expense amount'),
        page.getByRole('button', { name: 'Supplier (optional)' }),
        page.getByRole('button', { name: 'Brand (optional)' }),
        page.getByLabel('Search or add category'),
        page.getByRole('radiogroup', { name: 'Paid by' }),
        page.getByLabel('Expense date'),
        page.getByLabel('Description (optional)'),
        page.getByLabel('Bill number (optional)'),
      ]) {
        const box = (await field.boundingBox())!;
        expect(box.y).toBeGreaterThanOrEqual(56);
        expect(box.y + box.height).toBeLessThanOrEqual(bar.y);
      }
      await expect(page.getByRole('button', { name: 'Save expense' })).toBeInViewport({ ratio: 1 });
    });
  }

  test('small desktop: two columns, Save stays on screen while scrolling', async ({ page, context }, info) => {
    await page.setViewportSize({ width: 1024, height: 650 });
    await openForm(page, context, MANY_CATEGORIES);
    const save = page.getByRole('button', { name: 'Save expense' });
    await expect(save).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: info.outputPath('add-expense-1024.png') });
    expect(await noHorizontalScroll(page)).toBe(true);
    const amount = (await page.getByLabel('Total expense amount').boundingBox())!;
    const category = (await page.getByLabel('Search or add category').boundingBox())!;
    expect(category.x).toBeGreaterThan(amount.x + amount.width);
    // A field reached with the keyboard is never left underneath the bar.
    await page.getByLabel('Bill number (optional)').focus();
    const bill = (await page.getByLabel('Bill number (optional)').boundingBox())!;
    const bar = (await page.getByRole('complementary', { name: 'Summary and save' }).boundingBox())!;
    expect(bill.y + bill.height).toBeLessThanOrEqual(bar.y);
    await page.mouse.wheel(0, 2000);
    await expect(save).toBeInViewport({ ratio: 1 });
  });
});

test.describe('Leaving a half-filled expense', () => {
  const question = (page: Page) => page.getByRole('dialog', { name: 'Save this expense before leaving?' });

  test('links and the browser Back button ask first; an untouched form does not', async ({ page, context }, info) => {
    await mockApi(context);
    await page.goto('/categories');
    await page.getByRole('link', { name: 'Add expense' }).filter({ visible: true }).first().click();
    await expect(page.getByLabel('Total expense amount')).toBeVisible();
    // Untouched: Back just leaves.
    await page.goBack();
    await expect(page).toHaveURL(/\/categories$/);

    await page.goForward();
    await page.getByLabel('Total expense amount').fill('2500');
    await page.goBack();
    await expect(question(page)).toBeVisible();
    await page.screenshot({ path: info.outputPath('leave-question.png') });
    await page.keyboard.press('Escape');
    await expect(question(page)).toBeHidden();
    await expect(page).toHaveURL(/\/expenses\/new$/);
    await expect(page.getByLabel('Total expense amount')).toHaveValue('2500');

    // Save with the category missing: stays, and the category search is focused.
    await page.getByRole('link', { name: 'Cancel' }).click();
    await question(page).getByRole('button', { name: 'Save expense' }).click();
    await expect(page.getByText('Choose at least one category')).toBeVisible();
    await expect(page.getByLabel('Search or add category')).toBeFocused();
    await expect(page).toHaveURL(/\/expenses\/new$/);

    await page.goBack();
    await question(page).getByRole('button', { name: 'Leave without saving' }).click();
    await expect(page).toHaveURL(/\/categories$/);
  });

  test('refreshing the tab shows the browser question only when something was entered', async ({ page, context }) => {
    await openForm(page, context);
    const asked: string[] = [];
    page.on('dialog', (d) => {
      asked.push(d.type());
      void d.accept();
    });
    await page.reload();
    expect(asked).toEqual([]);
    await page.getByLabel('Total expense amount').fill('2500');
    await page.reload();
    expect(asked).toEqual(['beforeunload']);
  });
});
