/**
 * Migrations 0018–0020 against the real PostgreSQL test database:
 *  - suppliers with the same name, told apart by a label (display name everywhere);
 *  - a category's specification list (validation, history);
 *  - several models of one product saved at once (all or nothing, grouped, per-model errors,
 *    purchase-price permission, idempotency), adding a model to an existing product, listing a
 *    group's models and leaving a group;
 *  - upgrading a database that already holds data at 0017.
 */
import { randomBytes } from 'node:crypto';
import { cp, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { runMigrations } from '../src/database/migrator.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { todayInReportingZone } from '../src/utils/dates.js';
import { BROWSER_HEADERS, connectTestDatabase, silentLogger, testConfig } from './helpers.js';

const pool = await connectTestDatabase();
const MIGRATIONS_DIR = path.resolve(import.meta.dirname, '../src/database/migrations');

afterAll(async () => {
  await pool?.end();
});

describe.skipIf(!pool)('supplier labels, category specifications and product models', () => {
  const db = pool!;
  const app = createApp({ config: testConfig(), db, logger: silentLogger });
  type Session = { agent: ReturnType<typeof request.agent>; csrf: string };
  let owner: Session;
  let manager: Session;
  let stationery: string;
  let classmate: string;

  async function signIn(email: string): Promise<Session> {
    const agent = request.agent(app);
    const res = await agent.post('/api/v1/auth/login').set(BROWSER_HEADERS).send({ email, password: 'test-password-123' });
    expect(res.status).toBe(200);
    return { agent, csrf: res.body.csrfToken };
  }
  const send = (s: Session, method: 'post' | 'patch' | 'put' | 'delete', p: string, body: object = {}, headers: Record<string, string> = {}) =>
    s.agent[method](`/api/v1${p}`).set({ ...BROWSER_HEADERS, 'X-CSRF-Token': s.csrf, ...headers }).send(body);
  const get = (s: Session, p: string) => s.agent.get(`/api/v1${p}`);

  beforeAll(async () => {
    await runMigrations(db);
    await db.query('TRUNCATE users, sessions, auth_events, idempotency_keys RESTART IDENTITY CASCADE');
    const hash = await hashPassword('test-password-123');
    const users = await db.query<{ id: string }>(
      `INSERT INTO users (email, name, role, password_hash) VALUES
         ('ownerm@example.test', 'Owner', 'owner', $1), ('mgrm@example.test', 'Manager Ravi', 'manager', $1) RETURNING id`,
      [hash],
    );
    const ownerId = users.rows[0]!.id;
    stationery = (
      await db.query<{ id: string }>(`INSERT INTO expense_categories (name, is_product_usable, created_by, updated_by) VALUES ('Registers', true, $1, $1) RETURNING id`, [
        ownerId,
      ])
    ).rows[0]!.id;
    classmate = (await db.query<{ id: string }>(`INSERT INTO brands (name, created_by, updated_by) VALUES ('Classmate', $1, $1) RETURNING id`, [ownerId])).rows[0]!.id;
    owner = await signIn('ownerm@example.test');
    manager = await signIn('mgrm@example.test');
  });

  describe('suppliers with the same name', () => {
    it('a second active supplier with the same name needs a different label; every screen shows the label', async () => {
      const first = await send(manager, 'post', '/suppliers', { name: 'Gupta Traders', phone: '98765 43210' });
      expect(first.status).toBe(201);
      expect(first.body.supplier).toMatchObject({ name: 'Gupta Traders', label: null, displayName: 'Gupta Traders' });

      const unlabelled = await send(manager, 'post', '/suppliers', { name: 'gupta  traders' });
      expect(unlabelled.status).toBe(409);
      expect(unlabelled.body.error.code).toBe('SUPPLIER_NAME_TAKEN');
      expect(unlabelled.body.error.message).toMatch(/add a label/);

      const second = await send(manager, 'post', '/suppliers', { name: 'Gupta Traders', label: '  Snacks   and drinks ' });
      expect(second.status).toBe(201);
      expect(second.body.supplier).toMatchObject({ name: 'Gupta Traders', label: 'Snacks and drinks', displayName: 'Gupta Traders (Snacks and drinks)' });

      const sameLabel = await send(manager, 'post', '/suppliers', { name: 'Gupta Traders', label: 'snacks AND drinks' });
      expect(sameLabel.status).toBe(409);
      expect(sameLabel.body.error.message).toMatch(/different label/);

      // Giving the first one a label is an ordinary, audited edit.
      const labelled = await send(manager, 'patch', `/suppliers/${first.body.supplier.id}`, { label: 'Stationery', version: 1 });
      expect(labelled.status).toBe(200);
      expect(labelled.body.supplier.displayName).toBe('Gupta Traders (Stationery)');
      const history = (await get(manager, `/suppliers/${first.body.supplier.id}/history`)).body.history;
      expect(JSON.stringify(history)).toContain('Stationery');

      // Removing the label again clashes with nothing (the other one has a label).
      const cleared = await send(manager, 'patch', `/suppliers/${first.body.supplier.id}`, { label: '', version: 2 });
      expect(cleared.body.supplier).toMatchObject({ label: null, displayName: 'Gupta Traders' });

      // Search finds both by name, and the labelled one by its label.
      const found = (await get(manager, '/suppliers?q=gupta')).body.items.map((s: { displayName: string }) => s.displayName);
      expect(found).toEqual(['Gupta Traders', 'Gupta Traders (Snacks and drinks)']);
      expect((await get(manager, '/suppliers?q=snacks')).body.items).toHaveLength(1);

      // Expenses and payments name the supplier with its label.
      const bill = await send(owner, 'post', '/expenses', {
        expenseDate: todayInReportingZone(),
        categoryId: stationery,
        description: 'Chips',
        amount: '300',
        amountPaid: '0',
        paymentMode: null,
        invoiceReference: null,
        supplierId: second.body.supplier.id,
      });
      expect(bill.status, JSON.stringify(bill.body)).toBe(201);
      expect(bill.body.expense.supplier.name).toBe('Gupta Traders (Snacks and drinks)');
      const listed = (await get(owner, '/expenses?q=snacks')).body.items;
      expect(listed.map((e: { id: string }) => e.id)).toContain(bill.body.expense.id);
      const ledger = (await get(owner, `/suppliers/${second.body.supplier.id}/ledger`)).body;
      expect(JSON.stringify(ledger)).toContain('Gupta Traders (Snacks and drinks)');

      // Archived suppliers do not count: an archived same-named supplier blocks nothing.
      const archived = await send(manager, 'patch', `/suppliers/${second.body.supplier.id}`, { isActive: false, version: 1 });
      expect(archived.status).toBe(200);
      expect((await send(manager, 'post', '/suppliers', { name: 'Gupta Traders', label: 'Snacks and drinks' })).status).toBe(201);
    });

    it('rejects labels that are too long', async () => {
      const res = await send(manager, 'post', '/suppliers', { name: 'Long Label Co', label: 'x'.repeat(61) });
      expect(res.status).toBe(400);
      expect(res.body.error.details[0].path).toBe('label');
    });
  });

  describe('finding a supplier for an expense', () => {
    it('search matches linked brands and usual categories; filter by category; recently used first', async () => {
      const verma = await send(manager, 'post', '/suppliers', { name: 'Verma Agencies', brandIds: [classmate], categoryIds: [stationery] });
      expect(verma.status, JSON.stringify(verma.body)).toBe(201);
      const sharma = await send(manager, 'post', '/suppliers', { name: 'Sharma Stores' });
      expect(sharma.status).toBe(201);
      const ids = (body: { items: { id: string }[] }) => body.items.map((s) => s.id);

      // Nobody remembers the name: the brand or the category finds the supplier.
      const byBrand = (await get(manager, '/suppliers?q=classm')).body;
      expect(ids(byBrand)).toContain(verma.body.supplier.id);
      expect(ids(byBrand)).not.toContain(sharma.body.supplier.id);
      expect(ids((await get(manager, '/suppliers?q=register')).body)).toContain(verma.body.supplier.id);
      // Name matches come before brand/category matches, and the total counts what matched.
      const paged = (await get(manager, '/suppliers?q=classm&pageSize=1')).body;
      expect(paged.pagination.total).toBe(byBrand.items.length);

      const byCategory = (await get(manager, `/suppliers?categoryId=${stationery}`)).body;
      expect(ids(byCategory)).toEqual([verma.body.supplier.id]);
      expect((await get(manager, '/suppliers?categoryId=not-a-uuid')).status).toBe(400);

      // Recently used: only suppliers with expenses, the latest first.
      const bill = await send(owner, 'post', '/expenses', {
        expenseDate: todayInReportingZone(),
        categoryId: stationery,
        description: 'Pens',
        amount: '120',
        amountPaid: '0',
        paymentMode: null,
        invoiceReference: null,
        supplierId: sharma.body.supplier.id,
      });
      expect(bill.status, JSON.stringify(bill.body)).toBe(201);
      const recent = (await get(manager, '/suppliers?sort=recent&pageSize=6')).body;
      expect(recent.items[0].id).toBe(sharma.body.supplier.id);
      expect(ids(recent)).not.toContain(verma.body.supplier.id);
    });
  });

  describe('category specification lists', () => {
    it('are saved, validated, listed and recorded in the history', async () => {
      const specs = [
        { key: 'ink_colour', label: 'Ink colour', type: 'text', options: ['Blue', 'Black', 'Blue'], varies: true },
        { key: 'tip_size', label: ' Tip   size ', unit: 'mm', options: ['0.5', '0.7'] },
      ];
      const created = await send(manager, 'post', '/categories', { name: 'Pens', isProductUsable: true, productSpecs: specs });
      expect(created.status, JSON.stringify(created.body)).toBe(201);
      expect(created.body.category.productSpecs).toEqual([
        { key: 'ink_colour', label: 'Ink colour', type: 'text', unit: null, options: ['Blue', 'Black'], varies: true },
        { key: 'tip_size', label: 'Tip size', type: 'text', unit: 'mm', options: ['0.5', '0.7'], varies: false },
      ]);
      const id = created.body.category.id;

      const duplicate = await send(manager, 'patch', `/categories/${id}`, { productSpecs: [specs[0], specs[0]] });
      expect(duplicate.status).toBe(400);
      const badKey = await send(manager, 'patch', `/categories/${id}`, { productSpecs: [{ key: 'Ink Colour', label: 'x' }] });
      expect(badKey.status).toBe(400);
      const tooMany = await send(manager, 'patch', `/categories/${id}`, {
        productSpecs: Array.from({ length: 13 }, (_, i) => ({ key: `k${i}`, label: `K${i}` })),
      });
      expect(tooMany.status).toBe(400);

      const updated = await send(manager, 'patch', `/categories/${id}`, { productSpecs: [{ key: 'pen_type', label: 'Type', options: ['Gel'] }] });
      expect(updated.status).toBe(200);
      expect(updated.body.category.productSpecs).toEqual([{ key: 'pen_type', label: 'Type', type: 'text', unit: null, options: ['Gel'], varies: false }]);
      const listed = (await get(manager, '/categories?status=active&usage=products')).body.categories.find((c: { id: string }) => c.id === id);
      expect(listed.productSpecs).toHaveLength(1);

      const audit = await db.query(`SELECT after_values FROM financial_audit_events WHERE entity_type = 'expense_category' AND entity_id = $1 ORDER BY occurred_at, id`, [id]);
      expect(audit.rows.at(-1).after_values.productSpecs).toBe('Type: Gel');

      // Clearing the list goes back to the general fields.
      const cleared = await send(manager, 'patch', `/categories/${id}`, { productSpecs: [] });
      expect(cleared.body.category.productSpecs).toEqual([]);
    });
  });

  describe('several models of one product', () => {
    const model = (pages: number, sellingPrice: string, over: object = {}) => ({
      name: 'Register',
      brandId: classmate,
      categoryId: stationery,
      size: 'A4',
      pageCount: pages,
      attributes: { ruling: 'Single line' },
      sellingPrice,
      ...over,
    });

    it('saves every model in one go, grouped, each an ordinary product', async () => {
      const res = await send(manager, 'post', '/products/models', { products: [model(140, '85'), model(172, '104', { mrp: '110' }), model(240, '140')] }, { 'Idempotency-Key': 'models-key-0000001' });
      expect(res.status, JSON.stringify(res.body)).toBe(201);
      const products = res.body.products as { id: string; groupId: string; groupSize: number; pageCount: number; sellingPrice: string }[];
      expect(products.map((p) => [p.pageCount, p.sellingPrice])).toEqual([
        [140, '85.00'],
        [172, '104.00'],
        [240, '140.00'],
      ]);
      expect(new Set(products.map((p) => p.groupId)).size).toBe(1);
      expect(products[0]!.groupId).toBeTruthy();
      expect(products.every((p) => p.groupSize === 3)).toBe(true);

      // Each model has its own audit history, like any product.
      const audits = await db.query(`SELECT count(*)::int AS n FROM financial_audit_events WHERE entity_type = 'product' AND entity_id = ANY($1::uuid[])`, [products.map((p) => p.id)]);
      expect(audits.rows[0].n).toBe(3);

      // The same request again replays; the same key with other models is refused.
      const replay = await send(manager, 'post', '/products/models', { products: [model(140, '85'), model(172, '104', { mrp: '110' }), model(240, '140')] }, { 'Idempotency-Key': 'models-key-0000001' });
      expect(replay.status).toBe(201);
      expect(replay.headers['idempotent-replayed']).toBe('true');
      expect(replay.body.products.map((p: { id: string }) => p.id)).toEqual(products.map((p) => p.id));
      const reused = await send(manager, 'post', '/products/models', { products: [model(300, '150')] }, { 'Idempotency-Key': 'models-key-0000001' });
      expect(reused.status).toBe(409);

      // Every model of the group, from any one of them.
      const models = (await get(manager, `/products/${products[1]!.id}/models`)).body.products;
      expect(models.map((p: { pageCount: number }) => p.pageCount)).toEqual([140, 172, 240]);

      // The list keeps the models together.
      const listed = (await get(manager, '/products?sort=name')).body.items.filter((p: { name: string }) => p.name === 'Register');
      expect(listed.map((p: { pageCount: number }) => p.pageCount)).toEqual([140, 172, 240]);

      // Adding one more model later joins the same group.
      const more = await send(manager, 'post', '/products/models', { groupWithProductId: products[0]!.id, products: [model(300, '170')] });
      expect(more.status).toBe(201);
      expect(more.body.products[0]).toMatchObject({ groupId: products[0]!.groupId, groupSize: 4 });

      // Leaving the group changes nothing else about the product.
      const before = (await get(manager, `/products/${products[2]!.id}`)).body.product;
      const left = await send(manager, 'delete', `/products/${products[2]!.id}/group`);
      expect(left.status).toBe(200);
      expect(left.body.product).toMatchObject({ groupId: null, groupSize: 0, version: before.version, sellingPrice: before.sellingPrice });
      expect((await get(manager, `/products/${products[0]!.id}/models`)).body.products).toHaveLength(3);
      expect((await get(manager, `/products/${products[2]!.id}/models`)).body.products).toHaveLength(1);
    });

    it('adding a model to a product on its own puts both in a new group', async () => {
      const single = await send(manager, 'post', '/products', model(100, '60', { name: 'Long Book' }));
      expect(single.status).toBe(201);
      expect(single.body.product).toMatchObject({ groupId: null, groupSize: 0 });
      const added = await send(manager, 'post', '/products/models', { groupWithProductId: single.body.product.id, products: [model(200, '90', { name: 'Long Book' })] });
      expect(added.status).toBe(201);
      const base = (await get(manager, `/products/${single.body.product.id}`)).body.product;
      expect(base.groupId).toBe(added.body.products[0].groupId);
      expect(base.groupSize).toBe(2);
      expect(base.version).toBe(single.body.product.version);

      const missing = await send(manager, 'post', '/products/models', { groupWithProductId: '00000000-0000-4000-8000-000000000000', products: [model(1, '1')] });
      expect(missing.status).toBe(400);
      expect(missing.body.error.details[0].path).toBe('groupWithProductId');
    });

    it('all or nothing: one bad model saves none, and the error names the model', async () => {
      const before = (await db.query(`SELECT count(*)::int AS n FROM products`)).rows[0].n;
      const taken = await send(manager, 'post', '/products', model(50, '20', { name: 'Pad', barcode: 'BAR-0001' }));
      expect(taken.status).toBe(201);

      const res = await send(manager, 'post', '/products/models', { products: [model(60, '25', { name: 'Pad' }), model(70, '30', { name: 'Pad', barcode: 'bar-0001' })] });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('BARCODE_TAKEN');
      expect(res.body.error.message).toMatch(/^Model 2: /);
      expect(res.body.error.details).toEqual([{ path: 'products.1.barcode', message: expect.any(String) }]);

      const above = await send(manager, 'post', '/products/models', { products: [model(60, '25', { name: 'Pad' }), model(70, '99', { name: 'Pad', mrp: '50' })] });
      expect(above.status).toBe(422);
      expect(above.body.error.code).toBe('PRICE_CONFIRMATION_REQUIRED');
      expect(above.body.error.details[0].path).toBe('products.1.sellingPrice');

      const invalid = await send(manager, 'post', '/products/models', { products: [model(60, '25'), model(70, '0')] });
      expect(invalid.status).toBe(400);
      expect(invalid.body.error.details[0].path).toBe('products.1.sellingPrice');

      expect((await db.query(`SELECT count(*)::int AS n FROM products`)).rows[0].n).toBe(before + 1);
      expect((await send(manager, 'post', '/products/models', { products: [] })).status).toBe(400);

      const confirmed = await send(manager, 'post', '/products/models', {
        products: [model(60, '25', { name: 'Pad' }), model(70, '99', { name: 'Pad', mrp: '50', confirmations: ['sp_above_mrp'] })],
      });
      expect(confirmed.status).toBe(201);
    });

    it('purchase prices: only with the change permission, and never in the answer', async () => {
      const refused = await send(manager, 'post', '/products/models', { products: [model(80, '40', { name: 'Diary', defaultPurchasePrice: '30' })] });
      expect(refused.status).toBe(403);

      const saved = await send(owner, 'post', '/products/models', {
        products: [model(80, '40', { name: 'Diary', defaultPurchasePrice: '30' }), model(90, '45', { name: 'Diary', defaultPurchasePrice: '33.5' })],
      }, { 'Idempotency-Key': 'models-key-0000002' });
      expect(saved.status).toBe(201);
      expect(JSON.stringify(saved.body)).not.toMatch(/33\.5|30\.00|purchase/i);
      const stored = await db.query(`SELECT default_purchase_price::text AS price FROM product_costs WHERE product_id = ANY($1::uuid[]) ORDER BY 1`, [
        saved.body.products.map((p: { id: string }) => p.id),
      ]);
      expect(stored.rows.map((r) => r.price)).toEqual(['30.00', '33.50']);
      const key = await db.query(`SELECT response_body::text AS body FROM idempotency_keys WHERE key = 'models-key-0000002'`);
      expect(key.rows[0].body).not.toMatch(/33\.5|"30\.00"/);
      // Same key, different price: refused (the hash covers prices only through an HMAC).
      const other = await send(owner, 'post', '/products/models', {
        products: [model(80, '40', { name: 'Diary', defaultPurchasePrice: '31' }), model(90, '45', { name: 'Diary', defaultPurchasePrice: '33.5' })],
      }, { 'Idempotency-Key': 'models-key-0000002' });
      expect(other.status).toBe(409);
    });
  });
});

describe.skipIf(!pool)('migrations 0018–0020 on an existing 0017 database', () => {
  const db = pool!;
  const schema = `up18_${randomBytes(4).toString('hex')}`;
  let schemaPool: pg.Pool;
  let upTo17: string;

  beforeAll(async () => {
    await db.query(`CREATE SCHEMA ${schema}`);
    schemaPool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2, options: `-c search_path=${schema},public` });
    schemaPool.on('error', () => undefined);
    upTo17 = await mkdtemp(path.join(tmpdir(), 'sb-up18-'));
    for (const f of await readdir(MIGRATIONS_DIR)) {
      if (f < '0018') await cp(path.join(MIGRATIONS_DIR, f), path.join(upTo17, f));
    }
  });

  afterAll(async () => {
    await schemaPool.end();
    await db.query(`DROP SCHEMA ${schema} CASCADE`);
    await rm(upTo17, { recursive: true, force: true });
  });

  it('keeps existing rows, seeds specification lists by category name, and old writes keep working', async () => {
    await runMigrations(schemaPool, upTo17);
    const q = (sql: string, params: unknown[] = []) => schemaPool.query(sql, params);
    const owner = (await q(`INSERT INTO users (email, name, role, password_hash) VALUES ('o@x.test', 'Owner', 'owner', '$argon2id$x') RETURNING id`)).rows[0].id;
    const cat = async (name: string) =>
      (await q(`INSERT INTO expense_categories (name, is_product_usable, created_by, updated_by) VALUES ($1, true, $2, $2) RETURNING id`, [name, owner])).rows[0].id;
    const ids = {
      notebook: await cat('Notebook (Copy)'),
      pens: await cat('Pens & Pencils'),
      ice: await cat('Ice Cream'),
      toys: await cat('Toys'),
      stationery: await cat('Stationary'),
      rent: await cat('Rent'),
      photocopy: await cat('Photocopy'),
      water: await cat('Water colours'),
    };
    const supplier = (await q(`INSERT INTO suppliers (name, created_by, updated_by) VALUES ('Sharma Traders', $1, $1) RETURNING id`, [owner])).rows[0].id;
    const product = (
      await q(`INSERT INTO products (name, category_id, selling_price, created_by, updated_by) VALUES ('Register', $1, 50, $2, $2) RETURNING id`, [ids.notebook, owner])
    ).rows[0].id;

    const snapshot = async () => ({
      suppliers: (await q(`SELECT to_jsonb(s) - 'label' - 'display_name' AS r FROM suppliers s ORDER BY id`)).rows,
      products: (await q(`SELECT to_jsonb(p) - 'group_id' AS r FROM products p ORDER BY id`)).rows,
      categories: (await q(`SELECT to_jsonb(c) - 'product_specs' - 'updated_at' AS r FROM expense_categories c ORDER BY id`)).rows,
    });
    const before = await snapshot();

    const result = await runMigrations(schemaPool, MIGRATIONS_DIR);
    expect(result.applied.map((m) => m.slice(0, 4))).toEqual(['0018', '0019', '0020', '0021', '0022']);
    expect(await snapshot()).toEqual(before);

    expect((await q(`SELECT label, display_name FROM suppliers WHERE id = $1`, [supplier])).rows[0]).toEqual({ label: null, display_name: 'Sharma Traders' });
    expect((await q(`SELECT group_id FROM products WHERE id = $1`, [product])).rows[0].group_id).toBeNull();

    const specKeys = async (id: string) => (await q(`SELECT product_specs FROM expense_categories WHERE id = $1`, [id])).rows[0].product_specs.map((f: { key: string }) => f.key);
    expect(await specKeys(ids.notebook)).toEqual(['size', 'page_count', 'gsm', 'binding', 'ruling']);
    expect(await specKeys(ids.pens)).toEqual(['ink_colour', 'tip_size', 'pen_type']);
    expect(await specKeys(ids.ice)).toEqual(['flavour', 'quantity', 'pack_type']);
    expect(await specKeys(ids.toys)).toEqual(['age_group', 'material', 'colour']);
    expect(await specKeys(ids.stationery)).toEqual(['colour', 'size', 'material']);
    expect(await specKeys(ids.rent)).toEqual([]);
    expect(await specKeys(ids.photocopy)).toEqual([]);
    expect(await specKeys(ids.water)).toEqual([]);

    // The previously deployed application (which knows nothing of the new columns) keeps working.
    await q(`INSERT INTO suppliers (name, created_by, updated_by) VALUES ('Verma Agencies', $1, $1)`, [owner]);
    await q(`UPDATE suppliers SET name = 'Sharma Traders & Co' WHERE id = $1`, [supplier]);
    await q(`INSERT INTO products (name, category_id, selling_price, created_by, updated_by) VALUES ('Pad', $1, 20, $2, $2)`, [ids.notebook, owner]);
    await q(`INSERT INTO expense_categories (name, created_by, updated_by) VALUES ('Fuel', $1, $1)`, [owner]);
    expect((await q(`SELECT display_name FROM suppliers WHERE id = $1`, [supplier])).rows[0].display_name).toBe('Sharma Traders & Co');
    // The old uniqueness rule still holds for unlabelled suppliers.
    await expect(q(`INSERT INTO suppliers (name, created_by, updated_by) VALUES ('verma agencies', $1, $1)`, [owner])).rejects.toMatchObject({
      code: '23505',
      constraint: 'suppliers_active_name_label_unique',
    });
    expect((await runMigrations(schemaPool, MIGRATIONS_DIR)).applied).toEqual([]);
  });
});
