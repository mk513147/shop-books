import { z } from 'zod';

/**
 * A category's specification list (migration 0019): what the product form asks for on products of
 * that category. Keys "size", "page_count", "gsm" and "binding" are the product's own columns; any
 * other key is stored in products.attributes under that key (same key rules as attributes).
 */
export const BUILT_IN_SPEC_KEYS = ['size', 'page_count', 'gsm', 'binding'] as const;

const collapse = (v: string) => v.trim().replace(/\s+/g, ' ');

const specFieldSchema = z.strictObject({
  key: z.string().regex(/^[a-z][a-z0-9_]{0,30}$/, 'Specification keys: lower-case letters, digits and "_" (start with a letter)'),
  label: z
    .string()
    .transform(collapse)
    .pipe(z.string().min(1, 'Each specification needs a name').max(40, 'Specification names: at most 40 characters')),
  type: z.enum(['text', 'number']).default('text'),
  unit: z
    .string()
    .transform(collapse)
    .pipe(z.string().max(12, 'Units: at most 12 characters'))
    .nullish()
    .transform((v) => (v ? v : null)),
  options: z
    .array(
      z
        .string()
        .transform(collapse)
        .pipe(z.string().min(1).max(40, 'Suggestions: at most 40 characters each')),
    )
    .max(30, 'At most 30 suggestions per specification')
    .default([])
    .transform((v) => [...new Set(v)]),
  varies: z.boolean().default(false),
});

export const productSpecsSchema = z
  .array(specFieldSchema)
  .max(12, 'At most 12 specifications per category')
  .refine((list) => new Set(list.map((f) => f.key)).size === list.length, 'Each specification can be listed only once');

export type ProductSpecField = z.infer<typeof specFieldSchema>;
