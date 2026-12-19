import type pg from 'pg';
import type { Database, Queryable } from '../../database/connection.js';
import type { Actor } from '../../middleware/auth.js';
import { AppError, NotFoundError, ValidationError } from '../../utils/errors.js';
import { escapeLike, searchTokens } from '../products/search.js';
import { listAuditHistory, recordFinancialAudit, type AuditHistoryEntry, type AuditSnapshot } from '../audit/financialAudit.js';
import { withSessionTransaction } from '../auth/sessionTransaction.js';
import type { SupplierCreateInput, SupplierListQuery, SupplierUpdateInput } from './suppliers.schemas.js';

export interface CategoryRef {
  id: string;
  name: string;
  isActive: boolean;
}

export interface Supplier {
  id: string;
  name: string;
  /** Tells same-named suppliers apart (a town, what they supply); null when not needed. */
  label: string | null;
  /** "Name (label)", or the name alone: what every screen shows. */
  displayName: string;
  phone: string | null;
  address: string | null;
  notes: string | null;
  isActive: boolean;
  version: number;
  /** Default categories (pre-selected on new expenses), including archived ones, sorted by name. */
  categories: CategoryRef[];
  /** Default brands (pre-selected on new expenses), including archived ones, sorted by name. */
  brands: CategoryRef[];
  expenseCount: number;
  /** Derived (Stage 3C): still owed on active bills, and payments not yet allocated to bills. */
  payable: string;
  unallocated: string;
  createdAt: string;
  updatedAt: string;
}

interface SupplierRow {
  id: string;
  name: string;
  label: string | null;
  display_name: string;
  phone: string | null;
  address: string | null;
  notes: string | null;
  is_active: boolean;
  version: number;
  categories: CategoryRef[];
  brands: CategoryRef[];
  expense_count: number;
  payable: string;
  unallocated: string;
  created_at: Date;
  updated_at: Date;
}

/** Default categories / brands of `s` as JSON arrays, sorted by name (archived ones included). */
const CLASS_COLUMNS = `COALESCE((SELECT json_agg(json_build_object('id', c.id, 'name', c.name, 'isActive', c.is_active) ORDER BY lower(c.name))
              FROM supplier_categories sc JOIN expense_categories c ON c.id = sc.category_id
             WHERE sc.supplier_id = s.id), '[]'::json) AS categories,
  COALESCE((SELECT json_agg(json_build_object('id', b.id, 'name', b.name, 'isActive', b.is_active) ORDER BY lower(b.name))
              FROM supplier_brands sb JOIN brands b ON b.id = sb.brand_id
             WHERE sb.supplier_id = s.id), '[]'::json) AS brands`;

const SUPPLIER_COLUMNS = `s.id, s.name, s.label, s.display_name, s.phone, s.address, s.notes, s.is_active, s.version, s.created_at, s.updated_at,
  ${CLASS_COLUMNS},
  (SELECT count(*)::int FROM expenses e WHERE e.supplier_id = s.id) AS expense_count,
  (SELECT b.payable FROM supplier_balances b WHERE b.supplier_id = s.id) AS payable,
  (SELECT b.unallocated FROM supplier_balances b WHERE b.supplier_id = s.id) AS unallocated`;

/**
 * What the supplier picker shows (GET /suppliers?view=picker): no expense count and no unallocated
 * payments, and the balance only when the list is about outstanding balances. Much cheaper per row.
 */
const optionColumns = (withPayable: boolean) => `s.id, s.name, s.label, s.display_name, s.phone, s.is_active,
  ${CLASS_COLUMNS},
  ${withPayable ? '(SELECT b.payable FROM supplier_balances b WHERE b.supplier_id = s.id)' : 'NULL::numeric'} AS payable`;

/** A supplier as the supplier picker lists it. */
export interface SupplierOption {
  id: string;
  name: string;
  label: string | null;
  displayName: string;
  phone: string | null;
  isActive: boolean;
  categories: CategoryRef[];
  brands: CategoryRef[];
  /** Still owed; only with balance=payable (null otherwise). */
  payable: string | null;
}

function toSupplier(row: SupplierRow): Supplier {
  return {
    id: row.id,
    name: row.name,
    label: row.label,
    displayName: row.display_name,
    phone: row.phone,
    address: row.address,
    notes: row.notes,
    isActive: row.is_active,
    version: row.version,
    categories: row.categories,
    brands: row.brands,
    expenseCount: row.expense_count,
    payable: row.payable,
    unallocated: row.unallocated,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

type Details = Pick<SupplierRow, 'name' | 'label' | 'phone' | 'address' | 'notes' | 'is_active'>;

function snapshot(row: Details): AuditSnapshot {
  return { name: row.name, label: row.label, phone: row.phone, address: row.address, notes: row.notes, isActive: row.is_active };
}

function nameTaken(err: unknown): boolean {
  const e = err as { code?: string; constraint?: string };
  return e.code === '23505' && e.constraint === 'suppliers_active_name_label_unique';
}

/**
 * Two active suppliers may share a name only when their labels differ. The message says what to do
 * (the web form shows it under the label field).
 */
const NAME_TAKEN = (label: string | null) =>
  new AppError(
    409,
    'SUPPLIER_NAME_TAKEN',
    label
      ? 'An active supplier with this name and label already exists. Use a different label to tell them apart.'
      : 'An active supplier with this name already exists. If this is a different business, add a label (for example the town or what they supply) to tell them apart.',
  );

async function selectSupplier(client: Queryable, id: string, lock = false): Promise<SupplierRow> {
  const result = await client.query<SupplierRow>(
    `SELECT ${SUPPLIER_COLUMNS} FROM suppliers s WHERE s.id = $1 ${lock ? 'FOR UPDATE OF s' : ''}`,
    [id],
  );
  const row = result.rows[0];
  if (!row) throw new NotFoundError('Supplier not found');
  return row;
}

type SupplierOptionRow = Pick<SupplierRow, 'id' | 'name' | 'label' | 'display_name' | 'phone' | 'is_active' | 'categories' | 'brands'> & {
  payable: string | null;
};

function toSupplierOption(row: SupplierOptionRow): SupplierOption {
  return {
    id: row.id,
    name: row.name,
    label: row.label,
    displayName: row.display_name,
    phone: row.phone,
    isActive: row.is_active,
    categories: row.categories,
    brands: row.brands,
    payable: row.payable,
  };
}

export interface SupplierListResult<T = Supplier> {
  items: T[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
  /**
   * True when nothing contained every typed word and the items are close spellings instead
   * ("ramsh" finds Ramesh Traders).
   */
  fuzzy: boolean;
}

/** Shortest normalised search text for which close spellings are tried when nothing matched. */
const FUZZY_MIN_LENGTH = 3;
/** Least trigram word similarity of a close spelling. */
const FUZZY_THRESHOLD = 0.45;

/**
 * GET /suppliers. Search (`q`): every typed word must occur in the supplier's search document
 * (migration 0021: name, label, phone, and the names of its active brands and usual categories),
 * so words combine freely ("sharma pens", "classmate 98765"). Best matches first: names starting
 * with the text, then names with a word starting with it, then names containing every word, then
 * brand / category / phone matches. When nothing matches, close spellings are offered (`fuzzy`).
 * The total comes from the same query (one database round trip).
 */
export async function listSuppliers(db: Queryable, query: SupplierListQuery): Promise<SupplierListResult<Supplier | SupplierOption>> {
  const tokens = query.q ? searchTokens(query.q) : [];
  const searching = tokens.length > 0;
  const picker = query.view === 'picker';
  const columns = picker ? optionColumns(query.balance === 'payable') : SUPPLIER_COLUMNS;
  const from = searching ? 'suppliers s JOIN supplier_search ss ON ss.supplier_id = s.id' : 'suppliers s';

  type Bind = (value: unknown) => string;
  /** The search condition and its ranking (bound after the filters, the ranking after the condition). */
  type Search = { match: (bind: Bind) => string[]; order: (bind: Bind) => string };

  /** One page; `search` adds the search condition and ranking (bound after the filters). */
  async function page(search: Search | null) {
    const params: unknown[] = [];
    const bind = (value: unknown) => {
      params.push(value);
      return `$${params.length}`;
    };
    const where: string[] = [];
    if (query.status === 'active') where.push('s.is_active');
    if (query.status === 'archived') where.push('NOT s.is_active');
    if (query.balance === 'payable') {
      where.push('EXISTS (SELECT 1 FROM supplier_balances b WHERE b.supplier_id = s.id AND b.payable > 0)');
    }
    if (query.categoryId) {
      where.push(`EXISTS (SELECT 1 FROM supplier_categories fc WHERE fc.supplier_id = s.id AND fc.category_id = ${bind(query.categoryId)})`);
    }
    if (query.brandId) {
      where.push(`EXISTS (SELECT 1 FROM supplier_brands fb WHERE fb.supplier_id = s.id AND fb.brand_id = ${bind(query.brandId)})`);
    }
    if (query.sort === 'recent' && !searching) where.push('EXISTS (SELECT 1 FROM expenses re WHERE re.supplier_id = s.id)');
    if (search) where.push(...search.match(bind));
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const whereParams = params.length; // the ranking and paging parameters come after these
    const order = search ? search.order(bind) : '';
    const recentOrder =
      query.sort === 'recent' && !searching ? '(SELECT max(re.created_at) FROM expenses re WHERE re.supplier_id = s.id) DESC NULLS LAST,' : '';
    const limit = bind(query.pageSize);
    const offset = bind((query.page - 1) * query.pageSize);
    const rows = (
      await db.query<(SupplierRow | SupplierOptionRow) & { total_count: number }>(
        `SELECT ${columns}, count(*) OVER ()::int AS total_count FROM ${from} ${whereSql}
          ORDER BY s.is_active DESC, ${recentOrder} ${order} lower(s.display_name), s.id
          LIMIT ${limit} OFFSET ${offset}`,
        params,
      )
    ).rows;
    let total = rows[0]?.total_count ?? 0;
    if (rows.length === 0 && query.page > 1) {
      // Past the last page: the window count had no row to ride on.
      total = (await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${from} ${whereSql}`, params.slice(0, whereParams))).rows[0]!.n;
    }
    return { rows, total };
  }

  const name = 'product_search_norm(s.display_name)';
  const like = (bind: Bind, column: string, pattern: string) => `${column} LIKE ${bind(pattern)} ESCAPE '\\'`;
  const phrase = escapeLike(tokens.join(' '));
  let result = await page(
    searching
      ? {
          match: (bind) => tokens.map((t) => like(bind, 'ss.document', `%${escapeLike(t)}%`)),
          order: (bind) => {
            const inName = tokens.map((t) => like(bind, name, `%${escapeLike(t)}%`)).join(' AND ');
            return `CASE WHEN ${like(bind, name, `${phrase}%`)} THEN 0
                         WHEN ${like(bind, name, `% ${phrase}%`)} THEN 1
                         WHEN ${inName} THEN 2
                         ELSE 3 END,`;
          },
        }
      : null,
  );

  let fuzzy = false;
  const text = tokens.join(' ');
  if (searching && result.rows.length === 0 && query.page === 1 && text.length >= FUZZY_MIN_LENGTH && !/^[0-9 ]+$/.test(text)) {
    // Nothing contains every word: offer close spellings (trigram word similarity). Only runs when
    // the exact search found nothing, over a small table; pg_trgm's default 0.6 misses one dropped
    // letter in a short word ("ramsh" -> "ramesh" scores 0.5), hence the explicit threshold.
    const close = await page({
      match: (bind) => [`word_similarity(${bind(text)}, ss.document) >= ${FUZZY_THRESHOLD}`],
      order: (bind) => `word_similarity(${bind(text)}, ss.document) DESC,`,
    });
    if (close.rows.length > 0) {
      result = close;
      fuzzy = true;
    }
  }

  const { rows, total } = result;
  return {
    items: picker ? rows.map((r) => toSupplierOption(r as SupplierOptionRow)) : rows.map((r) => toSupplier(r as SupplierRow)),
    pagination: {
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
    },
    fuzzy,
  };
}

export async function getSupplier(db: Queryable, id: string): Promise<Supplier> {
  return toSupplier(await selectSupplier(db, id));
}

export async function getSupplierHistory(db: Queryable, id: string): Promise<AuditHistoryEntry[]> {
  await selectSupplier(db, id);
  return listAuditHistory(db, 'supplier', id);
}

/** Share-locks the categories and checks they exist; `allowArchived` ids may be archived. */
async function loadCategories(
  client: Queryable,
  ids: string[],
  allowArchived: Set<string> = new Set(),
): Promise<Map<string, CategoryRef>> {
  if (ids.length === 0) return new Map();
  const result = await client.query<{ id: string; name: string; is_active: boolean }>(
    `SELECT id, name, is_active FROM expense_categories WHERE id = ANY($1::uuid[]) ORDER BY id FOR SHARE`,
    [ids],
  );
  const found = new Map(result.rows.map((r) => [r.id, { id: r.id, name: r.name, isActive: r.is_active }]));
  const problems = ids.flatMap((id) => {
    const c = found.get(id);
    if (!c) return ['A selected category no longer exists'];
    if (!c.isActive && !allowArchived.has(id)) return [`“${c.name}” is archived and cannot be linked`];
    return [];
  });
  if (problems.length > 0) throw new ValidationError(problems.map((message) => ({ path: 'categoryIds', message })));
  return found;
}

/** Share-locks the brands and checks they exist and are active (only active brands can be newly linked). */
async function loadBrands(client: Queryable, ids: string[]): Promise<Map<string, CategoryRef>> {
  if (ids.length === 0) return new Map();
  const result = await client.query<{ id: string; name: string; is_active: boolean }>(
    `SELECT id, name, is_active FROM brands WHERE id = ANY($1::uuid[]) ORDER BY id FOR SHARE`,
    [ids],
  );
  const found = new Map(result.rows.map((r) => [r.id, { id: r.id, name: r.name, isActive: r.is_active }]));
  const problems = ids.flatMap((id) => {
    const b = found.get(id);
    if (!b) return ['A selected brand no longer exists'];
    if (!b.isActive) return [`“${b.name}” is archived and cannot be linked`];
    return [];
  });
  if (problems.length > 0) throw new ValidationError(problems.map((message) => ({ path: 'brandIds', message })));
  return found;
}

/** Supplier default brands (migration 0012): only pre-select brands on NEW expenses. */
async function linkBrand(client: pg.PoolClient, supplierId: string, brand: CategoryRef, actor: Actor): Promise<void> {
  await client.query(`INSERT INTO supplier_brands (supplier_id, brand_id, created_by) VALUES ($1, $2, $3)`, [
    supplierId,
    brand.id,
    actor.userId,
  ]);
  await recordFinancialAudit(client, {
    entityType: 'supplier',
    entityId: supplierId,
    action: 'link_brand',
    actorUserId: actor.userId,
    before: { brandId: brand.id, brandName: brand.name, linked: false },
    after: { brandId: brand.id, brandName: brand.name, linked: true },
  });
}

/** Removing a default never touches saved expenses. */
async function unlinkBrand(client: pg.PoolClient, supplierId: string, brand: CategoryRef, actor: Actor): Promise<void> {
  await client.query(`DELETE FROM supplier_brands WHERE supplier_id = $1 AND brand_id = $2`, [supplierId, brand.id]);
  await recordFinancialAudit(client, {
    entityType: 'supplier',
    entityId: supplierId,
    action: 'unlink_brand',
    actorUserId: actor.userId,
    before: { brandId: brand.id, brandName: brand.name, linked: true },
    after: { brandId: brand.id, brandName: brand.name, linked: false },
  });
}

async function link(client: pg.PoolClient, supplierId: string, category: CategoryRef, actor: Actor): Promise<void> {
  await client.query(
    `INSERT INTO supplier_categories (supplier_id, category_id, created_by) VALUES ($1, $2, $3)`,
    [supplierId, category.id, actor.userId],
  );
  await recordFinancialAudit(client, {
    entityType: 'supplier',
    entityId: supplierId,
    action: 'link_category',
    actorUserId: actor.userId,
    before: { categoryId: category.id, categoryName: category.name, linked: false },
    after: { categoryId: category.id, categoryName: category.name, linked: true },
  });
}

async function unlink(client: pg.PoolClient, supplierId: string, category: CategoryRef, actor: Actor): Promise<void> {
  await client.query(`DELETE FROM supplier_categories WHERE supplier_id = $1 AND category_id = $2`, [
    supplierId,
    category.id,
  ]);
  await recordFinancialAudit(client, {
    entityType: 'supplier',
    entityId: supplierId,
    action: 'unlink_category',
    actorUserId: actor.userId,
    before: { categoryId: category.id, categoryName: category.name, linked: true },
    after: { categoryId: category.id, categoryName: category.name, linked: false },
  });
}

async function withNameCheck<T>(work: () => Promise<T>, label: () => string | null): Promise<T> {
  try {
    return await work();
  } catch (err) {
    if (nameTaken(err)) throw NAME_TAKEN(label());
    throw err;
  }
}

export async function createSupplier(db: Database, input: SupplierCreateInput, actor: Actor): Promise<Supplier> {
  return withNameCheck(() =>
    withSessionTransaction(db, actor.sessionId, async (client) => {
      const categories = await loadCategories(client, input.categoryIds);
      const brands = await loadBrands(client, input.brandIds);
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO suppliers (name, label, phone, address, notes, created_by, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $6) RETURNING id`,
        [input.name, input.label, input.phone, input.address, input.notes, actor.userId],
      );
      const id = inserted.rows[0]!.id;
      await recordFinancialAudit(client, {
        entityType: 'supplier',
        entityId: id,
        action: 'create',
        actorUserId: actor.userId,
        before: null,
        after: snapshot({ ...input, is_active: true }),
      });
      for (const category of categories.values()) await link(client, id, category, actor);
      for (const brand of brands.values()) await linkBrand(client, id, brand, actor);
      return toSupplier(await selectSupplier(client, id));
    }),
    () => input.label,
  );
}

function assertVersion(row: SupplierRow, expected: number): void {
  if (row.version !== expected) {
    throw new AppError(
      409,
      'VERSION_CONFLICT',
      'This supplier was changed by someone else after you opened it. Reload to see the latest version.',
    );
  }
}

/** Details, archive/reactivate and (optionally) the full set of linked categories, in one change. */
/**
 * A product's effective purchase price is its PREFERRED supplier's price while that supplier is
 * active (productCosts.service.ts). Archiving or reactivating a supplier that is still preferred
 * would therefore silently switch the effective price of those products, without the
 * purchase-price CHANGE permission. So a supplier that is the preferred supplier of any product
 * (active or not: an inactive product can be reactivated) cannot change its archived state: the
 * user first chooses another preferred supplier, or none, on each product (an explicit change that
 * follows the purchase-price rules). The same applies to everyone, the owner included.
 *
 * Concurrency: the supplier row is locked FOR UPDATE before this check (selectSupplier), and every
 * path that makes a link preferred takes the supplier row FOR SHARE and re-checks it is active
 * (productCosts.service.ts), so a link cannot become preferred between this check and the commit.
 * The error names the products (not secret) but never a price.
 */
async function assertNotPreferredSupplier(client: Queryable, id: string, name: string, reactivating: boolean): Promise<void> {
  const rows = (
    await client.query<{ name: string; total: number }>(
      `SELECT p.name, count(*) OVER ()::int AS total
         FROM product_suppliers ps JOIN products p ON p.id = ps.product_id
        WHERE ps.supplier_id = $1 AND ps.is_preferred
        ORDER BY p.is_active DESC, lower(p.name), p.id
        LIMIT 3`,
      [id],
    )
  ).rows;
  if (rows.length === 0) return;
  const total = rows[0]!.total;
  const names = rows.map((r) => `“${r.name}”`).join(', ') + (total > rows.length ? ` and ${total - rows.length} more` : '');
  throw new AppError(
    409,
    'SUPPLIER_IS_PREFERRED',
    `“${name}” is the preferred supplier of ${total === 1 ? '1 product' : `${total} products`} (${names}). ` +
      `Choose another preferred supplier, or none, on ${total === 1 ? 'that product' : 'those products'} first, then ${reactivating ? 'reactivate' : 'archive'} it.`,
  );
}

export async function updateSupplier(
  db: Database,
  id: string,
  changes: SupplierUpdateInput,
  expectedVersion: number,
  actor: Actor,
): Promise<Supplier> {
  let nextLabel: string | null = null;
  return withNameCheck(() =>
    withSessionTransaction(db, actor.sessionId, async (client) => {
      const before = await selectSupplier(client, id, true);
      assertVersion(before, expectedVersion);

      const next: Details = {
        name: changes.name ?? before.name,
        label: changes.label === undefined ? before.label : changes.label,
        phone: changes.phone === undefined ? before.phone : changes.phone,
        address: changes.address === undefined ? before.address : changes.address,
        notes: changes.notes === undefined ? before.notes : changes.notes,
        is_active: changes.isActive ?? before.is_active,
      };
      nextLabel = next.label;
      const beforeSnap = snapshot(before);
      const afterSnap = snapshot(next);
      const detailsChanged = JSON.stringify(beforeSnap) !== JSON.stringify(afterSnap);

      const current = new Set(before.categories.map((c) => c.id));
      const wanted = new Set(changes.categoryIds ?? current);
      const toAdd = [...wanted].filter((cid) => !current.has(cid));
      const toRemove = before.categories.filter((c) => !wanted.has(c.id));
      const currentBrands = new Set(before.brands.map((b) => b.id));
      const wantedBrands = new Set(changes.brandIds ?? currentBrands);
      const brandsToAdd = [...wantedBrands].filter((bid) => !currentBrands.has(bid));
      const brandsToRemove = before.brands.filter((b) => !wantedBrands.has(b.id));
      if ((toAdd.length > 0 || brandsToAdd.length > 0) && !next.is_active) {
        throw new AppError(409, 'SUPPLIER_ARCHIVED', 'Reactivate this supplier before linking categories or brands to it.');
      }
      const added = await loadCategories(client, toAdd);
      const addedBrands = await loadBrands(client, brandsToAdd);

      const linksChanged = toAdd.length + toRemove.length + brandsToAdd.length + brandsToRemove.length > 0;
      if (!detailsChanged && !linksChanged) return toSupplier(before);
      if (before.is_active !== next.is_active) await assertNotPreferredSupplier(client, id, before.display_name, next.is_active);

      await client.query(
        `UPDATE suppliers SET name = $2, label = $3, phone = $4, address = $5, notes = $6, is_active = $7,
                updated_by = $8, version = version + 1
          WHERE id = $1`,
        [id, next.name, next.label, next.phone, next.address, next.notes, next.is_active, actor.userId],
      );
      if (detailsChanged) {
        await recordFinancialAudit(client, {
          entityType: 'supplier',
          entityId: id,
          action: before.is_active === next.is_active ? 'update' : next.is_active ? 'reactivate' : 'archive',
          actorUserId: actor.userId,
          before: beforeSnap,
          after: afterSnap,
        });
      }
      for (const category of toRemove) await unlink(client, id, category, actor);
      for (const category of added.values()) await link(client, id, category, actor);
      for (const brand of brandsToRemove) await unlinkBrand(client, id, brand, actor);
      for (const brand of addedBrands.values()) await linkBrand(client, id, brand, actor);
      return toSupplier(await selectSupplier(client, id));
    }),
    () => nextLabel,
  );
}

/**
 * Adds one category link without a version check (used from the expense form's "remember this
 * category" offer). Still bumps the version, so an edit form opened earlier cannot silently drop it.
 * Linking an already-linked category is a no-op.
 */
export async function linkSupplierCategory(db: Database, id: string, categoryId: string, actor: Actor): Promise<Supplier> {
  return withSessionTransaction(db, actor.sessionId, async (client) => {
    const supplier = await selectSupplier(client, id, true);
    if (supplier.categories.some((c) => c.id === categoryId)) return toSupplier(supplier);
    if (!supplier.is_active) {
      throw new AppError(409, 'SUPPLIER_ARCHIVED', 'Reactivate this supplier before linking categories to it.');
    }
    const category = (await loadCategories(client, [categoryId])).get(categoryId)!;
    await link(client, id, category, actor);
    await client.query(`UPDATE suppliers SET updated_by = $2, version = version + 1 WHERE id = $1`, [id, actor.userId]);
    return toSupplier(await selectSupplier(client, id));
  });
}

/** Removes one link. Existing expenses are never affected. Removing a missing link is a no-op. */
export async function unlinkSupplierCategory(db: Database, id: string, categoryId: string, actor: Actor): Promise<Supplier> {
  return withSessionTransaction(db, actor.sessionId, async (client) => {
    const supplier = await selectSupplier(client, id, true);
    const category = supplier.categories.find((c) => c.id === categoryId);
    if (!category) return toSupplier(supplier);
    await unlink(client, id, category, actor);
    await client.query(`UPDATE suppliers SET updated_by = $2, version = version + 1 WHERE id = $1`, [id, actor.userId]);
    return toSupplier(await selectSupplier(client, id));
  });
}
