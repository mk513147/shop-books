import { z } from 'zod';

/** Trimmed, runs of whitespace collapsed (the database requires this form, see suppliers_name_valid). */
const nameSchema = z
  .string()
  .transform((v) => v.trim().replace(/\s+/g, ' '))
  .pipe(z.string().min(1, 'Name is required').max(120, 'Name must be at most 120 characters'));

/** Optional short tag that tells same-named suppliers apart; single spaces (the database requires it). */
const labelSchema = z
  .string()
  .transform((v) => v.trim().replace(/\s+/g, ' '))
  .pipe(z.string().max(60, 'Label must be at most 60 characters'))
  .nullish()
  .transform((v) => (v ? v : null));

/** Optional text: trimmed; empty or missing becomes null. */
const optionalText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} must be at most ${max} characters`)
    .nullish()
    .transform((v) => (v ? v : null));

const phoneSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/\s+/g, ' '))
  .refine((v) => v === '' || /^\+?[0-9][0-9 ()-]{4,18}[0-9]$/.test(v), 'Enter a phone number using digits, spaces, +, - or ( )')
  .nullish()
  .transform((v) => (v ? v : null));

const categoryIdsSchema = z
  .array(z.uuid('Invalid category'))
  .max(100, 'Too many categories')
  .transform((ids) => [...new Set(ids)]);

const brandIdsSchema = z
  .array(z.uuid('Invalid brand'))
  .max(200, 'Too many brands')
  .transform((ids) => [...new Set(ids)]);

const detailFields = {
  name: nameSchema,
  label: labelSchema,
  phone: phoneSchema,
  address: optionalText(300, 'Address'),
  notes: optionalText(1000, 'Notes'),
};

export const supplierCreateSchema = z.strictObject({
  ...detailFields,
  categoryIds: categoryIdsSchema.default([]),
  brandIds: brandIdsSchema.default([]),
});
export type SupplierCreateInput = z.infer<typeof supplierCreateSchema>;

/**
 * PATCH: any subset of the fields, plus the version the client last saw. `categoryIds` / `brandIds`,
 * when sent, are the complete desired sets of default categories / brands.
 */
export const supplierUpdateSchema = z
  .strictObject({
    name: nameSchema.optional(),
    label: labelSchema.optional(),
    phone: phoneSchema.optional(),
    address: optionalText(300, 'Address').optional(),
    notes: optionalText(1000, 'Notes').optional(),
    isActive: z.boolean().optional(),
    categoryIds: categoryIdsSchema.optional(),
    /** When sent: the complete desired set of default brands. */
    brandIds: brandIdsSchema.optional(),
    version: z.number().int().positive(),
  })
  .refine((v) => Object.keys(v).length > 1, 'Nothing to update');
export type SupplierUpdateInput = Omit<z.infer<typeof supplierUpdateSchema>, 'version'>;

export const linkCategorySchema = z.strictObject({ categoryId: z.uuid('Choose a category') });

export const supplierListQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(['active', 'archived', 'all']).default('active'),
  /** payable = only suppliers that are still owed something. */
  balance: z.enum(['all', 'payable']).default('all'),
  /** Only suppliers linked to this category (their usual categories): "find the supplier by category". */
  categoryId: z.uuid('Choose a category').optional(),
  /** Only suppliers linked to this brand. */
  brandId: z.uuid('Choose a brand').optional(),
  /** picker: the lighter rows the supplier picker shows (no expense count; balance only with balance=payable). */
  view: z.enum(['full', 'picker']).default('full'),
  /** name (default) or recent: suppliers of the most recently recorded expenses first, only those with expenses. */
  sort: z.enum(['name', 'recent']).default('name'),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});
export type SupplierListQuery = z.infer<typeof supplierListQuerySchema>;
