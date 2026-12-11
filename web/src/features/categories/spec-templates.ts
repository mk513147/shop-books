import type { ProductSpecField } from '@/types/api';

/**
 * Specification lists for common kinds of products, offered on the Categories page. The same lists
 * were given to matching categories when specification lists were introduced (migration 0019).
 *
 * Keys "size", "page_count", "gsm" and "binding" are the product's own fields; any other key is
 * stored in the product's attributes.
 */
export const BUILT_IN_SPECS: Record<'size' | 'page_count' | 'gsm' | 'binding', ProductSpecField> = {
  size: { key: 'size', label: 'Size', type: 'text', unit: null, options: ['A3', 'A4', 'A5', 'A6'], varies: false },
  page_count: { key: 'page_count', label: 'Pages', type: 'number', unit: null, options: [], varies: true },
  gsm: { key: 'gsm', label: 'GSM (paper weight)', type: 'number', unit: null, options: [], varies: false },
  binding: { key: 'binding', label: 'Binding', type: 'text', unit: null, options: ['spiral', 'stapled', 'hardbound', 'perfect bound', 'pad'], varies: false },
};

export const BUILT_IN_KEYS = Object.keys(BUILT_IN_SPECS) as (keyof typeof BUILT_IN_SPECS)[];

export const isBuiltInKey = (key: string): key is keyof typeof BUILT_IN_SPECS => key in BUILT_IN_SPECS;

const f = (key: string, label: string, options: string[] = [], extra: Partial<ProductSpecField> = {}): ProductSpecField => ({
  key,
  label,
  type: 'text',
  unit: null,
  options,
  varies: false,
  ...extra,
});

export const SPEC_TEMPLATES: { id: string; name: string; specs: ProductSpecField[] }[] = [
  {
    id: 'notebooks',
    name: 'Notebooks, registers and copies',
    specs: [
      { ...BUILT_IN_SPECS.size, options: ['A4', 'A5', 'B5', 'Long', 'Small'] },
      BUILT_IN_SPECS.page_count,
      BUILT_IN_SPECS.gsm,
      BUILT_IN_SPECS.binding,
      f('ruling', 'Ruling', ['Single line', 'Four line', 'Square', 'Plain', 'Double line']),
    ],
  },
  {
    id: 'pens',
    name: 'Pens and pencils',
    specs: [
      f('ink_colour', 'Ink colour', ['Blue', 'Black', 'Red', 'Green'], { varies: true }),
      f('tip_size', 'Tip size', ['0.5', '0.6', '0.7', '1.0'], { unit: 'mm' }),
      f('pen_type', 'Type', ['Ball', 'Gel', 'Fountain', 'Roller', 'Pencil', 'Marker']),
    ],
  },
  {
    id: 'ice-cream',
    name: 'Ice cream',
    specs: [
      f('flavour', 'Flavour', ['Vanilla', 'Chocolate', 'Strawberry', 'Butterscotch', 'Mango', 'Kesar Pista'], { varies: true }),
      f('quantity', 'Quantity', [], { type: 'number', unit: 'ml', varies: true }),
      f('pack_type', 'Pack type', ['Cup', 'Cone', 'Stick', 'Brick', 'Tub', 'Family pack']),
    ],
  },
  {
    id: 'snacks',
    name: 'Snacks, biscuits and chocolates',
    specs: [f('flavour', 'Flavour', [], { varies: true }), f('net_weight', 'Net weight', [], { type: 'number', unit: 'g', varies: true })],
  },
  {
    id: 'drinks',
    name: 'Drinks',
    specs: [
      f('flavour', 'Flavour', [], { varies: true }),
      f('quantity', 'Quantity', [], { type: 'number', unit: 'ml', varies: true }),
      f('container', 'Container', ['Bottle', 'Can', 'Tetra pack', 'Glass bottle']),
    ],
  },
  {
    id: 'toys',
    name: 'Toys and games',
    specs: [
      f('age_group', 'Age group', ['0-2 years', '3-5 years', '6-8 years', '9+ years']),
      f('material', 'Material', ['Plastic', 'Wood', 'Soft toy', 'Metal']),
      f('colour', 'Colour', [], { varies: true }),
    ],
  },
  {
    id: 'books',
    name: 'Books',
    specs: [
      f('class', 'Class', [], { varies: true }),
      f('subject', 'Subject', [], { varies: true }),
      f('publisher', 'Publisher'),
      f('language', 'Language', ['English', 'Hindi']),
      { ...BUILT_IN_SPECS.page_count, varies: false },
    ],
  },
  {
    id: 'stationery',
    name: 'General stationery, art and craft',
    specs: [
      f('colour', 'Colour', [], { varies: true }),
      { ...BUILT_IN_SPECS.size, options: ['A3', 'A4', 'A5', 'Small', 'Medium', 'Large'] },
      f('material', 'Material'),
    ],
  },
];

/** A storage key from a name: "Tip size" -> "tip_size" (lower-case letters, digits, "_"). */
export function specKeyFor(label: string): string {
  const key = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 31);
  if (key === '') return 'detail';
  return /^[a-z]/.test(key) ? key : `d_${key}`.slice(0, 31);
}
