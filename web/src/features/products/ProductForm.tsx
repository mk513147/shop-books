import { zodResolver } from '@hookform/resolvers/zod';
import { AlertTriangle, Eye, EyeOff, Layers, Plus, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { z } from 'zod';
import { MoneyInput } from '@/components/finance/MoneyInput';
import { errorMessage } from '@/components/states';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogActions } from '@/components/ui/dialog';
import { errorProps, Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { SearchSelect, type SearchSelectOption } from '@/components/ui/search-select';
import { Select, Textarea } from '@/components/ui/select';
import { useAuth } from '@/features/auth/auth-context';
import { useBrands } from '@/features/brands/brands-api';
import { useCategories } from '@/features/categories/categories-api';
import { isBuiltInKey } from '@/features/categories/spec-templates';
import { useBrandCreator } from '@/features/classification/useOptionCreators';
import { ApiError } from '@/lib/api-client';
import { formatInr, MONEY_INPUT, toPaise } from '@/lib/money';
import type { Product, ProductInput, ProductSpecField, SellingUnit } from '@/types/api';
import { productTitle, UNIT_LABELS } from './product-display';
import { useDebouncedValue, useSimilarProducts } from './products-api';

const optionalInt = (max: number, label: string) =>
  z
    .string()
    .trim()
    .refine((v) => v === '' || (/^\d+$/.test(v) && Number(v) >= 1 && Number(v) <= max), `${label}: a whole number from 1 to ${max}`);

const money = (required: boolean, label: string) =>
  z
    .string()
    .trim()
    .refine((v) => (required ? v !== '' : true), `Enter the ${label}`)
    .refine((v) => v === '' || MONEY_INPUT.test(v), 'Enter an amount like 45 or 45.50')
    .refine((v) => v === '' || label === 'purchase price' || toPaise(v) > 0n, 'Must be more than 0');

const skuField = z.string().trim().refine((v) => v === '' || /^[A-Za-z0-9][A-Za-z0-9._/-]{0,39}$/.test(v), '1–40 letters, digits, ".", "_", "/" or "-"');
const barcodeField = z.string().trim().refine((v) => v === '' || /^[A-Za-z0-9-]{4,64}$/.test(v), '4–64 letters, digits or "-"');
const wholeNumber = (v: string, max: number) => /^\d+$/.test(v) && Number(v) >= 1 && Number(v) <= max;

/** One model when several are added at once: what differs (by specification key), prices and codes. */
const modelSchema = z.object({
  values: z.record(z.string(), z.string().trim().max(80, 'At most 80 characters')),
  sellingPrice: money(false, 'selling price'),
  mrp: money(false, 'MRP'),
  purchasePrice: money(false, 'purchase price'),
  sku: skuField,
  barcode: barcodeField,
});
type ModelValues = z.infer<typeof modelSchema>;

const emptyModel = (): ModelValues => ({ values: {}, sellingPrice: '', mrp: '', purchasePrice: '', sku: '', barcode: '' });

// Mirrors the server rules for fast feedback; the server re-validates everything.
const schema = z
  .object({
    name: z.string().trim().min(1, 'Enter the product name').max(160, 'At most 160 characters'),
    brandId: z.string(),
    categoryId: z.string().min(1, 'Choose a category'),
    description: z.string().trim().max(1000, 'At most 1000 characters'),
    size: z.string().trim().max(20, 'At most 20 characters'),
    pageCount: optionalInt(10_000, 'Pages'),
    gsm: optionalInt(2000, 'GSM'),
    binding: z.string().trim().max(40, 'At most 40 characters'),
    sellingUnit: z.enum(['piece', 'pack', 'box', 'set', 'ream']),
    packQty: z.string().trim().refine((v) => /^\d+$/.test(v) && Number(v) >= 1 && Number(v) <= 100_000, 'A whole number from 1'),
    attributes: z.array(z.object({ key: z.string().trim(), value: z.string().trim().max(80, 'At most 80 characters') })),
    /** Values of the category's own specifications (stored in the product's attributes). */
    specs: z.record(z.string(), z.string().trim().max(80, 'At most 80 characters')),
    aliases: z.string().trim().max(1200),
    mrp: money(false, 'MRP'),
    sellingPrice: money(false, 'selling price'),
    purchasePrice: money(false, 'purchase price'),
    sku: skuField,
    barcode: barcodeField,
    /** Several models at once (new products only). */
    multi: z.boolean(),
    /** Specification keys that differ between the models (entered per model). */
    differing: z.array(z.string()),
    models: z.array(modelSchema),
  })
  .refine((v) => v.sellingUnit !== 'piece' || v.packQty === '1', { path: ['packQty'], message: 'A product sold by the piece has a pack quantity of 1' })
  .refine((v) => v.attributes.every((a) => (a.key === '' && a.value === '') || /^[a-z][a-z0-9_]{0,30}$/.test(a.key.toLowerCase().replace(/\s+/g, '_'))), {
    path: ['attributes'],
    message: 'Detail names: letters, digits and spaces',
  })
  .superRefine((v, ctx) => {
    if (!v.multi) {
      if (v.sellingPrice === '') ctx.addIssue({ code: 'custom', path: ['sellingPrice'], message: 'Enter the selling price' });
      return;
    }
    if (v.models.length === 0) ctx.addIssue({ code: 'custom', path: ['models'], message: 'Add at least one model' });
    const seen = new Map<string, number>();
    v.models.forEach((m, i) => {
      if (m.sellingPrice === '') ctx.addIssue({ code: 'custom', path: ['models', i, 'sellingPrice'], message: 'Enter the selling price' });
      const pages = (m.values.page_count ?? '').trim();
      if (v.differing.includes('page_count') && pages && !wholeNumber(pages, 10_000))
        ctx.addIssue({ code: 'custom', path: ['models', i, 'values', 'page_count'], message: 'A whole number from 1 to 10000' });
      const gsm = (m.values.gsm ?? '').trim();
      if (v.differing.includes('gsm') && gsm && !wholeNumber(gsm, 2000))
        ctx.addIssue({ code: 'custom', path: ['models', i, 'values', 'gsm'], message: 'A whole number from 1 to 2000' });
      if (v.differing.length > 0) {
        const marks = v.differing.map((k) => (m.values[k] ?? '').trim().toLowerCase());
        if (marks.every((x) => x === '')) {
          ctx.addIssue({ code: 'custom', path: ['models', i, 'values', v.differing[0]!], message: 'Fill in what makes this model different' });
        } else {
          const signature = marks.join('\u0000');
          const first = seen.get(signature);
          if (first !== undefined) ctx.addIssue({ code: 'custom', path: ['models', i, 'values', v.differing[0]!], message: `Same as model ${first + 1}` });
          else seen.set(signature, i);
        }
      }
    });
  });
type Values = z.infer<typeof schema>;

export interface ProductFormResult {
  input: ProductInput;
  /** Only when the user may see purchase prices and entered/changed one; undefined = untouched. */
  purchasePrice?: string | null;
}

const DETAIL_SUGGESTIONS = ['ruling', 'colour', 'material', 'tip size', 'ink colour'];

function toValues(p: Product | undefined): Values {
  return {
    name: p?.name ?? '',
    brandId: p?.brand?.id ?? '',
    categoryId: p?.category.id ?? '',
    description: p?.description ?? '',
    size: p?.size ?? '',
    pageCount: p?.pageCount ? String(p.pageCount) : '',
    gsm: p?.gsm ? String(p.gsm) : '',
    binding: p?.binding ?? '',
    sellingUnit: p?.sellingUnit ?? 'piece',
    packQty: String(p?.packQty ?? 1),
    // Every stored detail starts here; those the category lists move to `specs` once it is known.
    attributes: Object.entries(p?.attributes ?? {}).map(([key, value]) => ({ key: key.replace(/_/g, ' '), value: String(value) })),
    specs: {},
    aliases: (p?.searchAliases ?? []).join(', '),
    mrp: p?.mrp ?? '',
    sellingPrice: p?.sellingPrice ?? '',
    purchasePrice: '',
    sku: p?.sku ?? '',
    barcode: p?.barcode ?? '',
    multi: false,
    differing: [],
    models: [],
  };
}

/**
 * "Add another model" of an existing product: everything the models share is copied; prices,
 * codes and the purchase price are not. Starts with one model row.
 */
function fromTemplate(t: Product): Values {
  return { ...toValues(t), mrp: '', sellingPrice: '', sku: '', barcode: '', multi: true, models: [emptyModel()] };
}

const attributeKey = (name: string) => name.toLowerCase().trim().replace(/\s+/g, '_');

/** Built-in specification keys and their form fields. */
const BUILT_IN_FIELD = { size: 'size', page_count: 'pageCount', gsm: 'gsm', binding: 'binding' } as const;
/** Their element ids (kept from before specification lists existed). */
const BUILT_IN_ID = { size: 'product-size', page_count: 'product-pages', gsm: 'product-gsm', binding: 'product-binding' } as const;

/** The general fields shown when a category has no specification list. */
const GENERAL_SPECS: ProductSpecField[] = [
  { key: 'size', label: 'Size', type: 'text', unit: null, options: ['A3', 'A4', 'A5', 'A6'], varies: false },
  { key: 'page_count', label: 'Pages', type: 'number', unit: null, options: [], varies: true },
  { key: 'gsm', label: 'GSM (paper weight)', type: 'number', unit: null, options: [], varies: false },
  { key: 'binding', label: 'Binding', type: 'text', unit: null, options: ['spiral', 'register', 'pad', 'hardbound', 'stapled', 'perfect bound'], varies: false },
];

function toInput(v: Values): ProductInput {
  return {
    name: v.name,
    brandId: v.brandId || null,
    categoryId: v.categoryId,
    description: v.description || null,
    size: v.size || null,
    pageCount: v.pageCount ? Number(v.pageCount) : null,
    gsm: v.gsm ? Number(v.gsm) : null,
    binding: v.binding || null,
    sellingUnit: v.sellingUnit as SellingUnit,
    packQty: Number(v.packQty),
    attributes: {
      ...Object.fromEntries(v.attributes.filter((a) => a.key && a.value).map((a) => [attributeKey(a.key), a.value])),
      // The category's specifications (a value kept from another category is never dropped).
      ...Object.fromEntries(Object.entries(v.specs).filter(([, value]) => value.trim() !== '').map(([k, value]) => [k, value.trim()])),
    },
    searchAliases: v.aliases
      .split(',')
      .map((a) => a.trim())
      .filter(Boolean),
    mrp: v.mrp || null,
    sellingPrice: v.sellingPrice,
    sku: v.sku || null,
    barcode: v.barcode || null,
  };
}

const spAboveMrp = (sp: string, mrp: string) => MONEY_INPUT.test(sp) && MONEY_INPUT.test(mrp) && toPaise(sp) > toPaise(mrp);

const anyAboveMrp = (v: Values) => (v.multi ? v.models.some((m) => spAboveMrp(m.sellingPrice, m.mrp)) : spAboveMrp(v.sellingPrice, v.mrp));

/** One model's product input: the shared part, then what differs, its prices and codes. */
function modelInput(shared: ProductInput, differing: string[], m: ModelValues): ProductInput {
  const input: ProductInput = { ...shared, attributes: { ...shared.attributes }, mrp: m.mrp || null, sellingPrice: m.sellingPrice, sku: m.sku || null, barcode: m.barcode || null };
  for (const key of differing) {
    const value = (m.values[key] ?? '').trim();
    if (key === 'size') input.size = value || null;
    else if (key === 'binding') input.binding = value || null;
    else if (key === 'page_count') input.pageCount = value ? Number(value) : null;
    else if (key === 'gsm') input.gsm = value ? Number(value) : null;
    else if (value) input.attributes[key] = value;
    else delete input.attributes[key];
  }
  return input;
}

/**
 * Add / edit a product. Sections: basics, specifications, prices, codes & aliases. A selling price
 * above the MRP needs an explicit confirmation (the server enforces it too). Typed values stay on
 * failure.
 *
 * Purchase price (only for users allowed to SEE it; editable only with the CHANGE permission) is
 * hidden until the eye is pressed:
 *  - hiding an UNCHANGED price clears it from the form and from memory;
 *  - hiding a CHANGED price never silently drops the change: the user chooses "hide and keep my
 *    change" (masked; saved with the product) or "discard my change";
 *  - the tab going to the background hides it the same way (a change is kept, masked);
 *  - a manager who may see but not change prices gets a read-only value.
 */
export function ProductForm({
  product,
  template,
  onSubmitModels,
  initialPurchasePrice,
  purchasePriceLoading = false,
  purchasePriceError = false,
  onRevealPurchasePrice,
  onHidePurchasePrice,
  submitLabel,
  cancelTo,
  onSubmit,
}: {
  product?: Product;
  /** New product only: a model of this product is being added (shared details are copied). */
  template?: Product | undefined;
  /**
   * New product only: offers "several models" and saves them together (all or nothing). Errors on
   * one model come back with paths like "products.2.barcode".
   */
  onSubmitModels?: (results: ProductFormResult[], confirmations: 'sp_above_mrp'[]) => Promise<void>;
  /** Current default purchase price (edit form, after the user revealed it). */
  initialPurchasePrice?: string | null | undefined;
  purchasePriceLoading?: boolean;
  /** The stored purchase price could not be loaded (e.g. permission revoked): hide again. */
  purchasePriceError?: boolean;
  /** Edit form: load the stored purchase price when the user reveals it. */
  onRevealPurchasePrice?: () => void;
  /** The price was hidden: the page forgets the loaded price (never kept in memory while hidden). */
  onHidePurchasePrice?: () => void;
  submitLabel: string;
  cancelTo: string;
  onSubmit: (result: ProductFormResult, confirmations: 'sp_above_mrp'[]) => Promise<void>;
}) {
  const { user } = useAuth();
  const canSeeCosts = user?.canViewPurchasePrices === true;
  const canEditCosts = canSeeCosts && user?.canEditPurchasePrices === true;
  const brands = useBrands('all');
  const categories = useCategories('all');
  const brandCreator = useBrandCreator();
  const [newBrand, setNewBrand] = useState<string | null>(null);
  const [costVisible, setCostVisible] = useState(false);
  /** A changed purchase price the user chose to keep while hiding it (saved with the product). */
  const [hasPendingCost, setHasPendingCost] = useState(false);
  const [askHideCost, setAskHideCost] = useState(false);
  const [costLoadFailed, setCostLoadFailed] = useState(false);
  const [confirmAboveMrp, setConfirmAboveMrp] = useState<Values | null>(null);
  const [submitError, setSubmitError] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);

  const {
    register,
    handleSubmit,
    setValue,
    setError,
    control,
    getValues,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: product ? toValues(product) : template ? fromTemplate(template) : toValues(undefined),
  });
  const watched = useWatch({ control });
  const attributes = watched.attributes ?? [];
  const multi = !product && onSubmitModels !== undefined && watched.multi === true;
  const models = watched.models ?? [];
  const differing = watched.differing ?? [];

  // The stored purchase price arrives after "reveal" on the edit form: fill it in once.
  const filledCost = useRef(false);
  if (canEditCosts && costVisible && initialPurchasePrice !== undefined && !filledCost.current) {
    filledCost.current = true;
    if (getValues('purchasePrice') === '') setValue('purchasePrice', initialPurchasePrice ?? '');
  }

  const typedCost = watched.purchasePrice ?? '';
  const costBaseline = product ? (initialPurchasePrice ?? '') : '';
  const typedModelCost = models.some((m) => (m.purchasePrice ?? '') !== '');
  const costChanged = canEditCosts && (hasPendingCost || (costVisible && (multi ? typedModelCost : typedCost !== costBaseline)));

  /** Hide and forget: the value leaves the form and the loaded price leaves memory. */
  const forgetCost = useCallback(() => {
    setValue('purchasePrice', '');
    getValues('models').forEach((_, i) => setValue(`models.${i}.purchasePrice`, ''));
    filledCost.current = false;
    setCostVisible(false);
    setHasPendingCost(false);
    setAskHideCost(false);
    onHidePurchasePrice?.();
  }, [setValue, getValues, onHidePurchasePrice]);

  /** Hide but keep the user's change (masked) so it is saved with the product. */
  const keepCostChangeHidden = useCallback(() => {
    setCostVisible(false);
    setHasPendingCost(true);
    setAskHideCost(false);
    onHidePurchasePrice?.();
  }, [onHidePurchasePrice]);

  // Tab in the background: hide (an unsaved change is kept, masked; never dropped).
  const changedRef = useRef(costChanged);
  changedRef.current = costChanged;
  const visibleRef = useRef(costVisible);
  visibleRef.current = costVisible;
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState !== 'hidden' || !visibleRef.current) return;
      if (changedRef.current) keepCostChangeHidden();
      else forgetCost();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [forgetCost, keepCostChangeHidden]);

  // Loading failed (connection, or the permission was revoked): hide, nothing stale stays visible.
  useEffect(() => {
    if (purchasePriceError && costVisible) {
      setCostLoadFailed(true);
      if (changedRef.current) keepCostChangeHidden();
      else forgetCost();
    }
  }, [purchasePriceError, costVisible, forgetCost, keepCostChangeHidden]);

  const brandOptions: SearchSelectOption[] = useMemo(
    () => (brands.data ?? []).filter((b) => b.isActive || b.id === product?.brand?.id).map((b) => ({ id: b.id, name: b.name, isActive: b.isActive })),
    [brands.data, product?.brand?.id],
  );
  const selectedBrand = brandOptions.find((b) => b.id === watched.brandId) ?? null;
  const categoryOptions = (categories.data ?? []).filter((c) => (c.isActive && c.isProductUsable) || c.id === product?.category.id);
  const noUsableCategories = categories.isSuccess && !categories.data.some((c) => c.isActive && c.isProductUsable);

  // The chosen category's specification list (empty: the general fields, as before lists existed).
  const categorySpecs = useMemo(() => (categories.data ?? []).find((c) => c.id === watched.categoryId)?.productSpecs ?? [], [categories.data, watched.categoryId]);
  const hasSpecList = categorySpecs.length > 0;
  const specFields = hasSpecList ? categorySpecs : GENERAL_SPECS;
  const listedKeys = useMemo(() => categorySpecs.filter((f) => !isBuiltInKey(f.key)).map((f) => f.key), [categorySpecs]);
  const listedKeysId = listedKeys.join(',');

  // Details the category lists get their own field; details it does not list go back to
  // "More details". Nothing typed is ever dropped when the category changes.
  useEffect(() => {
    const keys = listedKeysId ? listedKeysId.split(',') : [];
    const rows = getValues('attributes');
    const specs = { ...getValues('specs') };
    const keep = rows.filter((r) => {
      const key = attributeKey(r.key);
      if (!keys.includes(key) || !r.value.trim()) return true;
      if (!(specs[key] ?? '').trim()) specs[key] = r.value;
      return false;
    });
    const back = Object.entries(specs).filter(([k, v]) => !keys.includes(k) && v.trim() !== '');
    for (const [k] of back) delete specs[k];
    if (keep.length === rows.length && back.length === 0 && JSON.stringify(specs) === JSON.stringify(getValues('specs'))) return;
    setValue('specs', specs);
    setValue('attributes', [...keep, ...back.map(([k, v]) => ({ key: k.replace(/_/g, ' '), value: v }))]);
  }, [listedKeysId, getValues, setValue]);

  // Several models: pre-tick what usually differs for this category, until the user changes it.
  const differingTouched = useRef(false);
  const specFieldsId = specFields.map((f) => `${f.key}:${f.varies ? 1 : 0}`).join(',');
  useEffect(() => {
    if (differingTouched.current) return;
    const varying = specFields.filter((f) => f.varies).map((f) => f.key);
    setValue('differing', varying.length ? varying : [specFields[0]!.key]);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the list's content
  }, [specFieldsId, setValue]);

  const debouncedName = useDebouncedValue(watched.name ?? '', 400);
  const similar = useSimilarProducts({
    name: debouncedName,
    brandId: watched.brandId || null,
    size: watched.size ?? '',
    pageCount: watched.pageCount ?? '',
    gsm: watched.gsm ?? '',
    binding: watched.binding ?? '',
    excludeId: product?.id,
  });

  const sp = watched.sellingPrice ?? '';
  const mrp = watched.mrp ?? '';
  const cost = typedCost;
  const aboveMrp = !multi && spAboveMrp(sp, mrp);

  // Shared fields: the list (without what differs between models), plus any built-in field this
  // product already has a value for although its category does not list it (never hidden away).
  const builtInValue = (key: keyof typeof BUILT_IN_FIELD) => String(watched[BUILT_IN_FIELD[key]] ?? '').trim() !== '';
  const shownSpecFields = [
    ...specFields,
    ...(hasSpecList ? GENERAL_SPECS.filter((g) => !categorySpecs.some((f) => f.key === g.key) && builtInValue(g.key as keyof typeof BUILT_IN_FIELD)) : []),
  ].filter((f) => !(multi && differing.includes(f.key)));
  const differingFields = specFields.filter((f) => differing.includes(f.key));
  const modelsAboveMrp = multi ? models.map((m, i) => (spAboveMrp(m.sellingPrice ?? '', m.mrp ?? '') ? i + 1 : 0)).filter(Boolean) : [];
  const costAboveSp = canSeeCosts && costVisible && MONEY_INPUT.test(cost) && MONEY_INPUT.test(sp) && toPaise(cost) > toPaise(sp);

  async function save(values: Values, confirmations: 'sp_above_mrp'[]) {
    if (inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setSubmitError(null);
    try {
      if (values.multi && onSubmitModels && !product) {
        const shared = toInput(values);
        const results = values.models.map((m): ProductFormResult => {
          const result: ProductFormResult = { input: modelInput(shared, values.differing, m) };
          if (canEditCosts && (costVisible || hasPendingCost) && m.purchasePrice) result.purchasePrice = m.purchasePrice;
          return result;
        });
        await onSubmitModels(results, confirmations);
        return;
      }
      const result: ProductFormResult = { input: toInput(values) };
      if (canEditCosts && (costVisible || hasPendingCost)) {
        const entered = values.purchasePrice || null;
        const changed = hasPendingCost || (product === undefined ? entered !== null : entered !== (initialPurchasePrice ?? null));
        if (changed) result.purchasePrice = entered;
      }
      await onSubmit(result, confirmations);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'PRICE_CONFIRMATION_REQUIRED') {
        setConfirmAboveMrp(values);
      } else {
        for (const d of err instanceof ApiError ? (err.details ?? []) : []) {
          const model = /^products\.(\d+)\.(\w+)/.exec(d.path);
          if (model && values.multi) {
            const [, index, field] = model;
            const builtIn = Object.entries(BUILT_IN_FIELD).find(([, f]) => f === field)?.[0];
            if (field === 'sellingPrice' || field === 'mrp' || field === 'sku' || field === 'barcode') setError(`models.${Number(index)}.${field}`, { message: d.message });
            else if (builtIn && values.differing.includes(builtIn)) setError(`models.${Number(index)}.values.${builtIn}`, { message: d.message });
            else if (field && field in values) setError(field as keyof Values, { message: d.message });
          } else if (d.path in values) setError(d.path as keyof Values, { message: d.message });
        }
        setSubmitError(err);
      }
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <form
      noValidate
      className="space-y-5"
      onSubmit={handleSubmit((values) => {
        if (anyAboveMrp(values)) setConfirmAboveMrp(values);
        else void save(values, []);
      })}
    >
      <Card>
        <CardHeader>
          <CardTitle>Basics</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <Field id="product-name" label="Product name (without the brand)" error={errors.name?.message} hint="For example “Spiral Notebook” or “Register”." className="md:col-span-2">
            <Input id="product-name" autoComplete="off" autoFocus={!product} {...errorProps('product-name', errors.name)} {...register('name')} />
          </Field>
          <div className="space-y-1.5">
            <label htmlFor="product-brand" className="text-sm font-medium">
              Brand (optional)
            </label>
            <SearchSelect
              id="product-brand"
              noun="brand"
              options={brandOptions}
              value={selectedBrand}
              onChange={(o) => setValue('brandId', o?.id ?? '', { shouldDirty: true })}
              placeholder="No brand"
              noneLabel="No brand"
              loading={brands.isPending}
            />
            {newBrand === null ? (
              <button type="button" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline" onClick={() => setNewBrand('')}>
                <Plus className="size-3.5" aria-hidden="true" /> New brand
              </button>
            ) : (
              <div className="flex gap-2">
                <Input aria-label="New brand name" placeholder="Brand name" value={newBrand} onChange={(e) => setNewBrand(e.target.value)} />
                <Button
                  type="button"
                  variant="outline"
                  loading={brandCreator.creating}
                  disabled={!newBrand.trim()}
                  onClick={async () => {
                    const created = await brandCreator.create(newBrand.trim());
                    if (created) {
                      setValue('brandId', created.id, { shouldDirty: true });
                      setNewBrand(null);
                    }
                  }}
                >
                  Add
                </Button>
                <Button type="button" variant="ghost" aria-label="Cancel new brand" onClick={() => setNewBrand(null)}>
                  <X aria-hidden="true" />
                </Button>
              </div>
            )}
            {brandCreator.note && <p className={brandCreator.note.error ? 'text-sm text-destructive' : 'text-xs text-muted-foreground'}>{brandCreator.note.text}</p>}
          </div>
          <Field id="product-category" label="Category" error={errors.categoryId?.message}>
            <Select id="product-category" {...errorProps('product-category', errors.categoryId)} {...register('categoryId')}>
              <option value="">Choose a category</option>
              {categoryOptions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {!c.isActive ? ' (archived)' : !c.isProductUsable ? ' (not for products)' : ''}
                </option>
              ))}
            </Select>
          </Field>
          {noUsableCategories && (
            <p className="callout callout-warning md:col-span-2">
              No category is marked for products yet. Open <Link to="/categories" className="font-medium underline">Categories</Link> and switch on “Use for
              products” for the categories you sell.
            </p>
          )}
          <Field id="product-description" label="Description (optional)" error={errors.description?.message} className="md:col-span-2">
            <Textarea id="product-description" rows={2} {...register('description')} />
          </Field>
          {template && (
            <p role="status" className="callout callout-info md:col-span-2" data-testid="adding-model">
              Adding a model of <strong>{productTitle(template)}</strong>. What the models share is copied; enter what is different, its price and its barcode.
            </p>
          )}
          {!product && !template && onSubmitModels && (
            <label className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 md:col-span-2">
              <input
                type="checkbox"
                className="mt-0.5 size-4 accent-[var(--color-primary)]"
                {...register('multi', {
                  onChange: (e) => {
                    if (e.target.checked && getValues('models').length === 0) setValue('models', [emptyModel(), emptyModel()]);
                  },
                })}
              />
              <span>
                <span className="flex items-center gap-1.5 font-medium">
                  <Layers className="size-4" aria-hidden="true" /> This product comes in several models
                </span>
                <span className="block text-sm text-muted-foreground">
                  For example a register in 140, 172 and 240 pages, or a pen in blue, black and red. Enter what they share once, then each model’s price and
                  barcode. Each model is saved as its own product.
                </span>
              </span>
            </label>
          )}
          {!template && similar.data && similar.data.length > 0 && (
            <div role="status" className="callout callout-warning space-y-1 md:col-span-2" data-testid="similar-products">
              <p className="flex items-center gap-1.5 font-medium">
                <AlertTriangle className="size-4" aria-hidden="true" />
                {similar.data.some((s) => s.sameSpecs) ? 'This product may already exist' : 'Similar products exist'}
              </p>
              <ul className="list-disc pl-5 text-sm">
                {similar.data.map((s) => (
                  <li key={s.product.id}>
                    <Link to={`/products/${s.product.id}`} className="underline" target="_blank" rel="noreferrer">
                      {productTitle(s.product)}
                    </Link>
                    {[s.product.size, s.product.pageCount ? `${s.product.pageCount} pages` : null].filter(Boolean).length > 0 &&
                      ` · ${[s.product.size, s.product.pageCount ? `${s.product.pageCount} pages` : null].filter(Boolean).join(' · ')}`}
                    {s.sameSpecs && <strong> (same details)</strong>}
                  </li>
                ))}
              </ul>
              <p className="text-xs">Save anyway only if this is a different item (for example another colour or ruling).</p>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{multi ? 'What the models share' : 'Specifications'}</CardTitle>
          {watched.categoryId && !hasSpecList && categories.isSuccess && (
            <CardDescription>This category has no specification list yet: the general fields are shown. Set one on the Categories page.</CardDescription>
          )}
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 md:grid-cols-4">
          {shownSpecFields.map((f) => {
            const builtIn = isBuiltInKey(f.key) ? BUILT_IN_FIELD[f.key] : null;
            const id = builtIn ? BUILT_IN_ID[f.key as keyof typeof BUILT_IN_ID] : `product-spec-${f.key}`;
            const error = builtIn ? errors[builtIn]?.message : errors.specs?.[f.key]?.message;
            const label = f.unit ? `${f.label} (${f.unit})` : f.label;
            return (
              <Field key={f.key} id={id} label={label} error={error}>
                <Input
                  id={id}
                  list={f.options.length ? `${id}-options` : undefined}
                  inputMode={f.type === 'number' ? (builtIn ? 'numeric' : 'decimal') : undefined}
                  autoComplete="off"
                  {...errorProps(id, builtIn ? errors[builtIn] : errors.specs?.[f.key])}
                  {...(builtIn ? register(builtIn) : register(`specs.${f.key}`))}
                />
                {f.options.length > 0 && (
                  <datalist id={`${id}-options`}>
                    {f.options.map((o) => (
                      <option key={o} value={o} />
                    ))}
                  </datalist>
                )}
              </Field>
            );
          })}
          <Field id="product-unit" label="Sold by the" error={errors.sellingUnit?.message}>
            <Select
              id="product-unit"
              {...register('sellingUnit', {
                onChange: (e) => {
                  if (e.target.value === 'piece') setValue('packQty', '1');
                },
              })}
            >
              {Object.entries(UNIT_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          <Field id="product-pack" label="Pieces in it" error={errors.packQty?.message} hint="Prices are for one selling unit.">
            <Input id="product-pack" inputMode="numeric" disabled={watched.sellingUnit === 'piece'} {...errorProps('product-pack', errors.packQty)} {...register('packQty')} />
          </Field>
          <div className="space-y-2 sm:col-span-2 md:col-span-4">
            <p className="text-sm font-medium">More details (optional)</p>
            {attributes.map((_, i) => (
              <div key={i} className="grid grid-cols-[1fr_1fr_auto] gap-2">
                <Input aria-label={`Detail ${i + 1} name`} placeholder="e.g. ruling" list="product-detail-names" {...register(`attributes.${i}.key` as const)} />
                <Input aria-label={`Detail ${i + 1} value`} placeholder="e.g. Single line" {...register(`attributes.${i}.value` as const)} />
                <Button
                  type="button"
                  variant="ghost"
                  aria-label={`Remove detail ${i + 1}`}
                  onClick={() =>
                    setValue(
                      'attributes',
                      getValues('attributes').filter((__, j) => j !== i),
                      { shouldDirty: true },
                    )
                  }
                >
                  <X aria-hidden="true" />
                </Button>
              </div>
            ))}
            <datalist id="product-detail-names">
              {DETAIL_SUGGESTIONS.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
            {errors.attributes && <p className="text-sm text-destructive">{errors.attributes.message ?? 'Check the details'}</p>}
            {attributes.length < 20 && (
              <Button type="button" variant="outline" size="sm" onClick={() => setValue('attributes', [...getValues('attributes'), { key: '', value: '' }], { shouldDirty: true })}>
                <Plus aria-hidden="true" /> Add a detail
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {multi && (
        <Card>
          <CardHeader>
            <CardTitle>Models</CardTitle>
            <CardDescription>Each model is saved as its own product, with its own price, barcode and suppliers.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">What differs between the models?</legend>
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                {specFields.map((f) => (
                  <label key={f.key} className="inline-flex cursor-pointer items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="size-4 accent-[var(--color-primary)]"
                      checked={differing.includes(f.key)}
                      onChange={(e) => {
                        differingTouched.current = true;
                        const next = e.target.checked ? [...differing, f.key] : differing.filter((k) => k !== f.key);
                        setValue('differing', specFields.map((x) => x.key).filter((k) => next.includes(k)));
                      }}
                    />
                    {f.label}
                  </label>
                ))}
              </div>
              {differingFields.map(
                (f) =>
                  f.options.length > 0 && (
                    <datalist key={f.key} id={`model-${f.key}-options`}>
                      {f.options.map((o) => (
                        <option key={o} value={o} />
                      ))}
                    </datalist>
                  ),
              )}
            </fieldset>
            <ol className="space-y-3">
              {models.map((_, i) => {
                const rowErrors = errors.models?.[i];
                return (
                  <li key={i} className="space-y-3 rounded-lg border p-3" data-testid="model-row">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-medium">Model {i + 1}</p>
                      {models.length > 1 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          aria-label={`Remove model ${i + 1}`}
                          onClick={() => setValue('models', getValues('models').filter((__, j) => j !== i), { shouldDirty: true })}
                        >
                          <X aria-hidden="true" />
                        </Button>
                      )}
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-4">
                      {differingFields.map((f) => {
                        const id = `model-${i}-${f.key}`;
                        const err = rowErrors?.values?.[f.key];
                        return (
                          <Field key={f.key} id={id} label={f.unit ? `${f.label} (${f.unit})` : f.label} error={err?.message}>
                            <Input
                              id={id}
                              autoComplete="off"
                              list={f.options.length ? `model-${f.key}-options` : undefined}
                              inputMode={f.type === 'number' ? 'decimal' : undefined}
                              {...errorProps(id, err)}
                              {...register(`models.${i}.values.${f.key}`)}
                            />
                          </Field>
                        );
                      })}
                      <Field id={`model-${i}-sp`} label="Selling price" error={rowErrors?.sellingPrice?.message}>
                        <MoneyInput id={`model-${i}-sp`} {...errorProps(`model-${i}-sp`, rowErrors?.sellingPrice)} {...register(`models.${i}.sellingPrice`)} />
                      </Field>
                      <Field id={`model-${i}-mrp`} label="MRP (optional)" error={rowErrors?.mrp?.message}>
                        <MoneyInput id={`model-${i}-mrp`} {...errorProps(`model-${i}-mrp`, rowErrors?.mrp)} {...register(`models.${i}.mrp`)} />
                      </Field>
                      {canEditCosts && costVisible && (
                        <Field id={`model-${i}-cost`} label="Purchase price (optional)" error={rowErrors?.purchasePrice?.message}>
                          <MoneyInput id={`model-${i}-cost`} className="bg-info-soft/40" {...errorProps(`model-${i}-cost`, rowErrors?.purchasePrice)} {...register(`models.${i}.purchasePrice`)} />
                        </Field>
                      )}
                      <Field id={`model-${i}-barcode`} label="Barcode (optional)" error={rowErrors?.barcode?.message}>
                        <Input id={`model-${i}-barcode`} inputMode="numeric" autoComplete="off" {...errorProps(`model-${i}-barcode`, rowErrors?.barcode)} {...register(`models.${i}.barcode`)} />
                      </Field>
                      <Field id={`model-${i}-sku`} label="SKU (optional)" error={rowErrors?.sku?.message}>
                        <Input id={`model-${i}-sku`} autoComplete="off" {...errorProps(`model-${i}-sku`, rowErrors?.sku)} {...register(`models.${i}.sku`)} />
                      </Field>
                    </div>
                  </li>
                );
              })}
            </ol>
            {errors.models?.message && <p className="text-sm text-destructive">{errors.models.message}</p>}
            <div className="flex flex-wrap gap-2">
              {models.length < 50 && (
                <Button type="button" variant="outline" size="sm" onClick={() => setValue('models', [...getValues('models'), emptyModel()], { shouldDirty: true })}>
                  <Plus aria-hidden="true" /> Add another model
                </Button>
              )}
              {canEditCosts &&
                (costVisible ? (
                  <Button type="button" variant="ghost" size="sm" onClick={() => (costChanged ? setAskHideCost(true) : forgetCost())}>
                    <EyeOff aria-hidden="true" /> Hide purchase prices
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setCostVisible(true);
                      setHasPendingCost(false);
                    }}
                  >
                    <Eye aria-hidden="true" /> {hasPendingCost ? 'Show my purchase prices' : 'Enter purchase prices'}
                  </Button>
                ))}
            </div>
            {askHideCost && (
              <div role="group" aria-label="Unsaved purchase prices" className="callout callout-warning space-y-2">
                <p className="text-sm">You entered purchase prices. Hiding them does not save or discard them.</p>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" onClick={keepCostChangeHidden}>
                    Hide and keep them
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={forgetCost}>
                    Discard them
                  </Button>
                </div>
              </div>
            )}
            {!costVisible && hasPendingCost && (
              <div role="status" className="callout callout-info flex flex-wrap items-center gap-2 text-sm" data-testid="pending-cost">
                <span className="flex-1">The purchase prices you entered (hidden) will be saved with the models.</span>
                <Button type="button" size="sm" variant="outline" onClick={forgetCost}>
                  Discard them
                </Button>
              </div>
            )}
            {modelsAboveMrp.length > 0 && (
              <p role="status" className="callout callout-warning">
                {modelsAboveMrp.length === 1 ? `Model ${modelsAboveMrp[0]} has` : `Models ${modelsAboveMrp.join(', ')} have`} a selling price above the MRP. You will
                be asked to confirm before saving.
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {!multi && (
      <Card>
        <CardHeader>
          <CardTitle>Prices</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
          <Field id="product-sp" label="Selling price" error={errors.sellingPrice?.message}>
            <MoneyInput id="product-sp" large {...errorProps('product-sp', errors.sellingPrice)} {...register('sellingPrice')} />
          </Field>
          <Field id="product-mrp" label="MRP (optional)" error={errors.mrp?.message}>
            <MoneyInput id="product-mrp" {...errorProps('product-mrp', errors.mrp)} {...register('mrp')} />
          </Field>
          {canSeeCosts && (product !== undefined || canEditCosts) && (
            <div className="space-y-1.5" data-testid="purchase-price-field">
              <label htmlFor="product-cost" className="text-sm font-medium">
                Default purchase price (optional)
              </label>
              {costVisible && canEditCosts ? (
                <div className="flex gap-2">
                  <MoneyInput id="product-cost" className="bg-info-soft/40" {...errorProps('product-cost', errors.purchasePrice)} {...register('purchasePrice')} />
                  <Button type="button" variant="ghost" aria-label="Hide purchase price" onClick={() => (costChanged ? setAskHideCost(true) : forgetCost())}>
                    <EyeOff aria-hidden="true" />
                  </Button>
                </div>
              ) : costVisible ? (
                <div className="flex items-center gap-2">
                  <p className="figure flex-1 rounded-lg border bg-info-soft/40 px-3 py-2" data-testid="form-cost-readonly">
                    {purchasePriceLoading || initialPurchasePrice === undefined ? '…' : initialPurchasePrice === null ? 'Not set' : formatInr(initialPurchasePrice)}
                  </p>
                  <Button type="button" variant="ghost" aria-label="Hide purchase price" onClick={forgetCost}>
                    <EyeOff aria-hidden="true" />
                  </Button>
                </div>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  className="w-full justify-start"
                  onClick={() => {
                    setCostLoadFailed(false);
                    // A kept change is shown again as typed (the stored price must not overwrite it).
                    if (hasPendingCost) filledCost.current = true;
                    setCostVisible(true);
                    onRevealPurchasePrice?.();
                  }}
                >
                  <Eye aria-hidden="true" /> {hasPendingCost ? 'Show my new purchase price' : product ? 'Show purchase price' : 'Enter purchase price'}
                </Button>
              )}
              {!canEditCosts && product !== undefined && <p className="text-xs text-muted-foreground">You can see but not change purchase prices.</p>}
              {askHideCost && (
                <div role="group" aria-label="Unsaved purchase price" className="callout callout-warning space-y-2">
                  <p className="text-sm">You changed the purchase price. Hiding it does not save or discard the change.</p>
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" size="sm" onClick={keepCostChangeHidden}>
                      Hide and keep my change
                    </Button>
                    <Button type="button" size="sm" variant="outline" onClick={forgetCost}>
                      Discard my change
                    </Button>
                  </div>
                </div>
              )}
              {!costVisible && hasPendingCost && (
                <div role="status" className="callout callout-info flex flex-wrap items-center gap-2 text-sm" data-testid="pending-cost">
                  <span className="flex-1">New purchase price (hidden) will be saved with the product.</span>
                  <Button type="button" size="sm" variant="outline" onClick={forgetCost}>
                    Discard my change
                  </Button>
                </div>
              )}
              {costVisible && purchasePriceLoading && <p className="text-xs text-muted-foreground">Loading…</p>}
              {costLoadFailed && <p className="text-sm text-destructive">Could not load the purchase price. Check the connection and try again.</p>}
              {errors.purchasePrice && <p className="text-sm text-destructive">{errors.purchasePrice.message}</p>}
            </div>
          )}
          {aboveMrp && (
            <p role="status" className="callout callout-warning sm:col-span-2 md:col-span-3">
              The selling price {formatInr(sp)} is above the MRP {formatInr(mrp)}. You will be asked to confirm before saving.
            </p>
          )}
          {costAboveSp && (
            <p role="status" className="callout callout-warning sm:col-span-2 md:col-span-3">
              The purchase price is above the selling price: this product would be sold at a loss.
            </p>
          )}
        </CardContent>
      </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>{multi ? 'Search words' : 'Codes and search words'}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          {!multi && (
            <>
              <Field id="product-sku" label="SKU / item code (optional)" error={errors.sku?.message}>
                <Input id="product-sku" autoComplete="off" {...errorProps('product-sku', errors.sku)} {...register('sku')} />
              </Field>
              <Field id="product-barcode" label="Barcode (optional)" error={errors.barcode?.message}>
                <Input id="product-barcode" inputMode="numeric" autoComplete="off" {...errorProps('product-barcode', errors.barcode)} {...register('barcode')} />
              </Field>
            </>
          )}
          <Field id="product-aliases" label="Other names people search for (optional)" hint="Separate with commas, e.g. copy, long book" className="md:col-span-2">
            <Input id="product-aliases" autoComplete="off" {...register('aliases')} />
          </Field>
        </CardContent>
      </Card>

      {submitError !== null && (
        <div role="alert" className="callout callout-danger space-y-1">
          <p>{errorMessage(submitError)}</p>
          {submitError instanceof ApiError && submitError.code === 'VERSION_CONFLICT' && (
            <p className="text-muted-foreground">Someone else changed this product. Your typed values are kept; reload the page to see their changes, then edit again.</p>
          )}
        </div>
      )}

      <div className="action-dock flex justify-end gap-2" data-action-dock>
        <Link to={cancelTo} className={buttonVariants({ variant: 'outline' })} aria-disabled={saving}>
          Cancel
        </Link>
        <Button type="submit" loading={saving}>
          {saving ? 'Saving…' : submitLabel}
        </Button>
      </div>

      <Dialog
        open={confirmAboveMrp !== null}
        title="Sell above the MRP?"
        onClose={() => setConfirmAboveMrp(null)}
        size="sm"
        footer={
          <DialogActions>
            <Button variant="outline" onClick={() => setConfirmAboveMrp(null)}>
              Go back
            </Button>
            <Button
              onClick={() => {
                const values = confirmAboveMrp;
                setConfirmAboveMrp(null);
                if (values) void save(values, ['sp_above_mrp']);
              }}
            >
              Confirm and save
            </Button>
          </DialogActions>
        }
      >
        {confirmAboveMrp?.multi ? (
          <p className="text-sm">
            {confirmAboveMrp.models.filter((m) => spAboveMrp(m.sellingPrice, m.mrp)).length === 1 ? 'One model has' : 'Some models have'} a selling price above
            the MRP. Save only if this is correct. Your confirmation is recorded with your name and the time.
          </p>
        ) : (
          <p className="text-sm">
            The selling price {confirmAboveMrp ? formatInr(confirmAboveMrp.sellingPrice || '0') : ''} is above the MRP{' '}
            {confirmAboveMrp?.mrp ? formatInr(confirmAboveMrp.mrp) : ''}. Save it only if this is correct. Your confirmation is recorded with your name and the time.
          </p>
        )}
      </Dialog>
    </form>
  );
}
