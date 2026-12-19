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

async function mockApi(context: BrowserContext) {
  await context.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    const json = (body: unknown, status = 200) => route.fulfill({ status, json: body });
    if (path === '/auth/me') return json({ user: USER, csrfToken: 'csrf' });
    if (path === '/version') return json({ version: '1', clientCompat: 1 });
    if (path === '/sync/changes') return json({ cursor: '1', events: [], truncated: false });
    if (path === '/categories') return json({ categories: CATEGORIES });
    if (path === '/brands') return json({ brands: [] });
    if (path === '/suppliers') return json({ items: [], pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 } });
    return json({ error: { code: 'NOT_FOUND', message: 'Not mocked' } }, 404);
  });
}

async function openForm(page: Page, context: BrowserContext) {
  await mockApi(context);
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

  test('form on the left, summary with Save on the right that stays in view while scrolling', async ({ page, context }, info) => {
    await openForm(page, context);
    expect(await noHorizontalScroll(page)).toBe(true);

    // The date: its label and field on one row.
    const date = (await page.getByLabel('Expense date').boundingBox())!;
    const dateLabel = (await page.locator('label[for="expenseDate"]').boundingBox())!;
    expect(Math.abs(date.y + date.height / 2 - (dateLabel.y + dateLabel.height / 2))).toBeLessThan(8);
    const amount = (await page.getByLabel('Total expense amount').boundingBox())!;
    // The summary column (summary card + Save dock) sits beside the top of the form.
    const panel = (await page.getByRole('complementary', { name: 'Summary and save' }).boundingBox())!;
    expect(panel.x).toBeGreaterThan(amount.x + amount.width);
    expect(Math.abs(panel.y - amount.y)).toBeLessThan(120); // beside the top of the form
    // Desktop: the Save buttons are plain buttons under the summary, not a docked bar.
    expect(await page.getByTestId('expense-actions').evaluate((el) => getComputedStyle(el).position)).toBe('static');

    await page.getByLabel('Total expense amount').fill('2500');
    await expect(page.getByTestId('payment-badge')).toHaveText(/Fully paid/);
    await page.screenshot({ path: info.outputPath('add-expense-desktop.png'), fullPage: true });

    // Scrolled down to the last fields, Save is still on screen.
    await page.getByTestId('more-details').locator('summary').click();
    await page.getByLabel('Bill number (optional)').scrollIntoViewIfNeeded();
    await page.mouse.wheel(0, 2000);
    await expect(page.getByRole('button', { name: 'Save expense' })).toBeInViewport();
    await page.screenshot({ path: info.outputPath('add-expense-desktop-scrolled.png') });
  });
});
