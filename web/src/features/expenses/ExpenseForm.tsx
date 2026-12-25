import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { Check, ChevronDown, Plus, Search, Tag, X } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { z } from 'zod';
import { errorMessage } from '@/components/states';
import { Button, buttonVariants } from '@/components/ui/button';
import { Dialog, DialogActions } from '@/components/ui/dialog';
import { errorProps, Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { MultiSelect, type MultiSelectOption } from '@/components/ui/multi-select';
import { SearchSelect } from '@/components/ui/search-select';
import { Select } from '@/components/ui/select';
import { useToast } from '@/components/ui/toast';
import { useBrands } from '@/features/brands/brands-api';
import { useBrandCreator, useCategoryCreator } from '@/features/classification/useOptionCreators';
import { DocumentPicker, usePendingFiles } from '@/features/documents/DocumentPicker';
import { MAX_DOCUMENTS_PER_EXPENSE } from '@/features/documents/limits';
import { requestPersistentStorage, useAttachmentQueue } from '@/features/documents/queue/AttachmentQueueProvider';
import { useAttachmentDrafts } from '@/features/documents/queue/drafts';
import { billAttachmentsEnabled } from '@/features/documents/attachments-feature';
import { SupplierFormDialog } from '@/features/suppliers/SupplierForm';
import { supplierDisplayName, useSuppliers } from '@/features/suppliers/suppliers-api';
import { SupplierPicker } from '@/features/suppliers/SupplierPicker';
import { reloadDiscardingChanges, useLeaveGuard } from '@/features/system/leave-guard';
import { ApiError, apiRequest } from '@/lib/api-client';
import { todayInKolkata } from '@/lib/dates';
import { formatInr, fromPaise, MONEY_INPUT, toPaise } from '@/lib/money';
import { EXIT_MS } from '@/lib/motion';
import { useMediaQuery } from '@/lib/media-query';
import { cn } from '@/lib/utils';
import { useKeyboardOpen } from '@/lib/visual-viewport';
import type { Category, ClassRef, Expense, ExpenseInput, PaymentMode, Supplier, SupplierRef } from '@/types/api';
import {
  categoriesModified,
  defaultCategoryIds,
  planBrandForSupplier,
  planSupplierForBrand,
  sameSet,
  type BrandSupplierOption,
  type SupplierPlan,
} from './brand-first';
import { PAYMENT_MODE_LABELS, PAYMENT_MODES } from './expenses-api';
import { isPaymentSplitValid, paymentStatusOf, splitPayments, type PaymentStatus } from './payment-split';

/** Same bound as the server (one row per method is plenty). */
const MAX_PAYMENT_ROWS = 10;

const money = (label: string) =>
  z.string().trim().min(1, `Enter the ${label}`).regex(MONEY_INPUT, 'Use digits only, e.g. 1250 or 1250.50');

// Mirrors the server rules for fast feedback; the server re-validates everything.
const schema = z
  .object({
    amount: money('total amount').refine((v) => !MONEY_INPUT.test(v) || toPaise(v) > 0n, 'Must be more than zero'),
    payments: z.array(z.object({ amount: z.string(), paymentMode: z.string() })).min(1).max(MAX_PAYMENT_ROWS),
    // Brand-first entry: the PRIMARY brand ('' = none); it decides which suppliers are offered.
    brandId: z.string(),
    supplierId: z.string(),
    // Ordered; the first is the primary category. Labels only: the amount is never split.
    categoryIds: z.array(z.string()).min(1, 'Choose at least one category').max(20, 'At most 20 categories'),
    // Any further brands of the expense (rare; kept for expenses that already have several).
    extraBrandIds: z.array(z.string()).max(49, 'At most 50 brands'),
    // Optional: the category is shown instead when it is left empty.
    description: z.string().trim().max(500, 'At most 500 characters'),
    expenseDate: z
      .string()
      .min(1, 'Choose a date')
      .refine((v) => v <= todayInKolkata(), 'The date cannot be in the future'),
    invoiceReference: z.string().trim().max(100, 'At most 100 characters'),
  })
  .superRefine((v, ctx) => {
    const split = splitPayments(v.amount, v.payments, v.supplierId !== '');
    split.rowErrors.forEach((e, i) => {
      if (e.amount) ctx.addIssue({ code: 'custom', path: ['payments', i, 'amount'], message: e.amount });
      if (e.paymentMode) ctx.addIssue({ code: 'custom', path: ['payments', i, 'paymentMode'], message: e.paymentMode });
    });
    if (split.problem) ctx.addIssue({ code: 'custom', path: ['payments'], message: split.problem });
  });
type FormValues = z.infer<typeof schema>;

const blankRow = (paymentMode = 'cash') => ({ amount: '', paymentMode });

/** The payment method used last on this device: new expenses start with it (most bills are paid the same way). */
const LAST_METHOD_KEY = 'shop-books.last-payment-mode';
export function lastPaymentMode(): PaymentMode {
  try {
    const saved = localStorage.getItem(LAST_METHOD_KEY);
    if (saved && (PAYMENT_MODES as string[]).includes(saved)) return saved as PaymentMode;
  } catch {
    // Storage unavailable (private mode): fall back to cash.
  }
  return 'cash';
}
function rememberPaymentMode(mode: string | undefined) {
  try {
    if (mode && (PAYMENT_MODES as string[]).includes(mode)) localStorage.setItem(LAST_METHOD_KEY, mode);
  } catch {
    // Not remembering it is harmless.
  }
}

export function toFormValues(expense?: Expense): FormValues {
  if (!expense) {
    return {
      amount: '',
      payments: [blankRow(lastPaymentMode())],
      brandId: '',
      supplierId: '',
      categoryIds: [],
      extraBrandIds: [],
      description: '',
      expenseDate: todayInKolkata(),
      invoiceReference: '',
    };
  }
  const brands = expense.brands ?? [];
  return {
    amount: expense.amount,
    // An unpaid bill loads as one blank row ("Not paid yet"): editing never marks it paid by itself.
    payments: expense.payments.length > 0 ? expense.payments.map((p) => ({ amount: p.amount, paymentMode: p.paymentMode })) : [blankRow('')],
    // The brand, supplier and categories saved on THIS expense (never the current defaults).
    brandId: brands[0]?.id ?? '',
    supplierId: expense.supplier?.id ?? '',
    categoryIds: (expense.categories?.length ? expense.categories : [expense.category]).map((c) => c.id),
    extraBrandIds: brands.slice(1).map((b) => b.id),
    description: expense.description ?? '',
    expenseDate: expense.expenseDate,
    invoiceReference: expense.invoiceReference ?? '',
  };
}

function toInput(v: FormValues): ExpenseInput {
  return {
    expenseDate: v.expenseDate,
    supplierId: v.supplierId || null,
    categoryIds: v.categoryIds,
    // The chosen brand is the primary (first) one; without it no other brands are kept.
    brandIds: v.brandId ? [v.brandId, ...v.extraBrandIds.filter((id) => id !== v.brandId)] : [],
    description: v.description.trim() || null,
    amount: v.amount.trim(),
    // A lone blank row means "not paid yet": it is not sent.
    payments: v.payments
      .filter((p) => p.amount.trim() !== '')
      .map((p) => ({ amount: p.amount.trim(), paymentMode: p.paymentMode as PaymentMode })),
    invoiceReference: v.invoiceReference.trim() || null,
  };
}

const paiseToString = (p: bigint) => `${p / 100n}.${(p % 100n).toString().padStart(2, '0')}`;

interface Defaults {
  categoryIds: string[];
  /** The supplier's brands, when known (full supplier details); undefined leaves the brand alone. */
  brands?: ClassRef[] | undefined;
  /** What was typed in the supplier search (it may name one of the supplier's brands). */
  typed?: string | undefined;
}
const NO_DEFAULTS: Defaults = { categoryIds: [] };
/** A supplier's ACTIVE default categories (archived ones are never auto-selected), and its brands. */
export const defaultsOf = (s: { categories: ClassRef[]; brands?: ClassRef[] }, typed?: string): Defaults => ({
  categoryIds: defaultCategoryIds(s),
  brands: s.brands,
  typed,
});

const STATUS_OPTIONS: { value: PaymentStatus; label: string }[] = [
  { value: 'full', label: 'Paid in full' },
  { value: 'partial', label: 'Part paid' },
  { value: 'none', label: 'Not paid yet' },
];

const GROUP = 'relative mt-6 space-y-4 border-t pt-5 md:mt-8 md:pt-7 lg:mt-3 lg:space-y-2.5 lg:pt-3';
/** Desktop: the first group of a column has nothing above it to be separated from. */
const COLUMN_TOP = 'lg:mt-0 lg:border-t-0 lg:pt-0';
const COLUMN_TOP_XL = 'xl:mt-0 xl:border-t-0 xl:pt-0';

/**
 * One group of related fields inside the single form surface: a plain heading (no numbers, no
 * card), separated from the group above by a hairline and generous space. Desktop: tighter, and the
 * heading is for screen readers only (the field labels say the same), so the form fits one screen.
 */
function Group({ title, hint, className, children }: { title: string; hint?: string; className?: string; children: ReactNode }) {
  const id = `expense-group-${title.toLowerCase().replace(/[^a-z]+/g, '-')}`;
  return (
    <section aria-labelledby={id} className={cn(GROUP, 'md:space-y-5 lg:space-y-2.5', className)} data-testid="expense-group">
      <div className="space-y-1 lg:sr-only">
        <h2 id={id} className="text-lg font-semibold tracking-tight md:text-xl">
          {title}
        </h2>
        {hint && <p className="text-sm text-muted-foreground max-sm:hidden">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

/** A tappable choice (brand, supplier, payment method); selected = aria-checked / aria-pressed. */
const CHIP =
  'inline-flex min-h-11 items-center rounded-lg border border-input bg-card px-4 text-sm lg:min-h-9 lg:px-3 font-medium transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-checked:border-primary aria-checked:bg-primary-soft aria-checked:text-primary-soft-foreground aria-pressed:border-primary aria-pressed:bg-primary-soft aria-pressed:text-primary-soft-foreground';

/** The main questions of the form (amount, category, payment, date). */
const TITLE = 'text-lg font-semibold leading-snug tracking-tight lg:leading-6';
/** The other field names. */
const FIELD_LABEL = 'text-base font-medium leading-snug lg:leading-5';

/** Larger, easier controls on phones and tablets (48px tall, 16px text); compact on desktop. */
const BIG_CONTROL = 'h-12 text-base md:h-12 md:text-base lg:h-10';

/**
 * Enter in a text field moves to the next field instead of saving the form, so the phone keyboard's
 * Enter/Go key can never save a half-filled expense. Saving is only ever the "Save expense" button.
 */
function enterMovesToNextField(e: KeyboardEvent<HTMLFormElement>) {
  const target = e.target;
  if (e.key !== 'Enter' || !(target instanceof HTMLInputElement) || e.defaultPrevented) return;
  if (['submit', 'button', 'checkbox', 'radio', 'file'].includes(target.type)) return;
  e.preventDefault();
  const fields = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('input, select, textarea, button[aria-haspopup]')).filter(
    (el) => !(el as HTMLInputElement).disabled && el.getAttribute('aria-hidden') !== 'true' && el.tabIndex >= 0,
  );
  fields[fields.indexOf(target) + 1]?.focus();
}

/** A brand change that needs the user's confirmation before it is applied. */
interface BrandChange {
  brand: ClassRef;
  options: BrandSupplierOption[];
  plan: SupplierPlan;
  /** The supplier after the change (null: none / to be chosen). */
  supplier: SupplierRef | null;
  /** Default categories of that supplier. */
  defaults: Defaults;
  /** The categories were chosen by hand and would be replaced. */
  categoriesAtRisk: boolean;
}

interface ExpenseFormProps {
  initial?: Expense;
  /** Active categories, plus the expense's current category if it has since been archived. */
  categories: Category[];
  submitLabel: string;
  cancelTo: string;
  /**
   * `baseVersion` is the version of `initial` WHEN THE FORM WAS OPENED, even if newer data has
   * arrived since. Sending it keeps optimistic concurrency honest: a stale form keeps getting 409
   * until the user reloads, instead of silently overwriting someone else's change.
   */
  onSubmit: (input: ExpenseInput, baseVersion: number | undefined) => Promise<Expense>;
  /**
   * Called once the expense is saved AND every selected file is either saved on this device for
   * upload (offline queue) or uploaded, or the user chose to continue without the failed ones.
   */
  onDone: (expense: Expense, notice: string) => void;
}

const toSupplierRef = (s: { id: string; name: string; isActive: boolean }): SupplierRef => ({ id: s.id, name: s.name, isActive: s.isActive });

export function ExpenseForm({ initial, categories, submitLabel, cancelTo, onSubmit, onDone }: ExpenseFormProps) {
  const [formError, setFormError] = useState<{ message: string; conflict: boolean } | null>(null);
  const [paymentsServerError, setPaymentsServerError] = useState<string | null>(null);
  // Files picked before saving are also kept as drafts on this device, so a refresh or a closed
  // tab does not lose them (offered again when this form is reopened).
  const drafts = useAttachmentDrafts(initial ? initial.id : 'new');
  const pending = usePendingFiles({ onAdded: drafts.keep, onRemoved: (key) => drafts.forget([key]) });
  const [confirmDiscardDrafts, setConfirmDiscardDrafts] = useState(false);
  const { queue } = useAttachmentQueue();
  const toast = useToast();
  // Phones: the sticky Save dock steps aside while the on-screen keyboard is open.
  const keyboardOpen = useKeyboardOpen();
  const queryClient = useQueryClient();
  // Set once the expense is saved but some files could not be uploaded/kept: the form then offers a retry.
  const [saved, setSaved] = useState<Expense | null>(null);
  const [queueProblems, setQueueProblems] = useState<string[]>([]);
  const savedNotice = initial ? 'Changes saved.' : 'Expense saved.';

  /** Without the offline queue (no provider): upload now, one by one. */
  async function finishUploads(expense: Expense) {
    const failed = await pending.uploadAll(expense.id);
    if (failed === 0) done(expense, pending.files.length > 0 ? `${savedNotice} Documents uploaded.` : savedNotice);
    else setSaved(expense);
  }

  /** With the offline queue: keep the files on this device; they are sent to the shop PC automatically. */
  async function queueFiles(expense: Expense) {
    if (!queue) return finishUploads(expense);
    const waiting = pending.files.filter((f) => f.status !== 'done');
    const result = await queue.enqueue(
      expense.id,
      waiting.map((f) => f.file),
      initial?.documentCount ?? 0,
    );
    const added = new Set(result.added.map((a) => a.blob));
    const queuedKeys = waiting.filter((f) => added.has(f.file)).map((f) => f.key);
    pending.markDone(queuedKeys);
    // They are in the upload queue now (saved before this point): the draft copies can go.
    drafts.forget(queuedKeys);
    if (result.added.length > 0) {
      requestPersistentStorage();
      void queue.syncNow({ force: true });
    }
    if (result.problems.length === 0) {
      const n = result.added.length;
      done(expense, `${savedNotice} ${n} bill file${n === 1 ? '' : 's'} saved on this device; sent to the shop PC automatically.`);
    } else {
      setQueueProblems(result.problems);
      setSaved(expense);
    }
  }
  const inFlight = useRef(false);
  const baseVersion = useRef(initial?.version);
  const [supplier, setSupplier] = useState<SupplierRef | null>(initial?.supplier ?? null);
  const [addSupplier, setAddSupplier] = useState<{ name: string } | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    clearErrors,
    setValue,
    setFocus,
    getValues,
    watch,
    control,
    formState: { errors, isSubmitting, submitCount },
  } = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: toFormValues(initial) });
  const { fields, append, remove } = useFieldArray({ control, name: 'payments' });

  // ---- Leaving with unsaved changes ----------------------------------------------------------------
  // Compared as they would be sent, so typing something and clearing it again is not a change.
  const [openedWith] = useState(() => JSON.stringify(toInput(toFormValues(initial))));
  const guard = useLeaveGuard(() => saved === null && (pending.pendingCount > 0 || JSON.stringify(toInput(getValues())) !== openedWith));
  const [savingToLeave, setSavingToLeave] = useState(false);
  const isDone = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!guard.asking) setSavingToLeave(false);
  }, [guard.asking]);

  /** Saved: go where the user was heading, or else to the usual screen after a save. */
  function done(expense: Expense, notice: string) {
    isDone.current = true;
    if (guard.finish()) toast({ title: notice, tone: 'success' });
    else onDone(expense, notice);
  }

  async function saveAndLeave() {
    setSavingToLeave(true); // hides the question; the Save button shows the progress
    await submitForm();
    if (isDone.current) return;
    // Something is missing or the save failed: stay, and show what needs attention.
    guard.stay();
    window.setTimeout(() => {
      const problem = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"], [role="alert"]');
      problem?.focus({ preventScroll: true });
      problem?.scrollIntoView?.({ block: 'center' });
    }, EXIT_MS + 50);
  }

  const amount = watch('amount').trim();
  const rows = watch('payments');
  const categoryIds = watch('categoryIds');
  const brandId = watch('brandId');
  const extraBrandIds = watch('extraBrandIds');
  const amountValid = MONEY_INPUT.test(amount);
  const amountPositive = amountValid && toPaise(amount) > 0n;
  const hasSupplier = supplier !== null;
  const split = splitPayments(amount, rows, hasSupplier);
  const splitOk = isPaymentSplitValid(split);

  // ---- Payment status (derived from the rows; see paymentStatusOf) -------------------------------
  // New expense: the single payment row follows the expense amount ("Paid in full" by default) until
  // the user changes the breakdown or picks another status. Choosing a supplier never changes it.
  const followAmount = useRef(!initial);
  // "Part paid" chosen while no part amount is typed yet (the derived status would say "Not paid").
  const [partialIntent, setPartialIntent] = useState(false);
  // Rows were added or removed by hand: keep showing them (until "Paid in full" or "Not paid yet").
  const [manualRows, setManualRows] = useState(false);
  useEffect(() => {
    if (!followAmount.current || getValues('payments').length !== 1) return;
    setValue('payments.0.amount', amountPositive ? amount : '', { shouldValidate: submitCount > 0 });
  }, [amount, amountPositive, getValues, setValue, submitCount]);
  const derivedStatus = paymentStatusOf(split);
  const status: PaymentStatus | null = partialIntent && derivedStatus !== 'full' ? 'partial' : derivedStatus;

  // Supplier payments already allocated to this bill (edit only) also reduce what is still payable.
  const supplierPaid = initial ? toPaise(initial.allocatedPayments) : 0n;
  const showProblem = split.problem !== null && (split.anyEntered || submitCount > 0 || status !== 'full');
  const lastIndex = rows.length - 1;

  function addRow() {
    followAmount.current = false;
    setManualRows(true);
    const used = new Set(rows.map((r) => r.paymentMode));
    const next = PAYMENT_MODES.find((m) => !used.has(m)) ?? 'cash';
    // Pre-fill what is still unallocated so the new row usually needs no typing.
    const rest = split.remaining !== null && split.remaining > 0n ? fromPaise(split.remaining) : '';
    // Move focus to the new amount field (react-hook-form focuses it once the row is registered).
    append(blankRow(next), { focusName: `payments.${rows.length}.amount` });
    if (rest) setValue(`payments.${rows.length}.amount`, rest, { shouldValidate: submitCount > 0 });
  }
  function removeRow(index: number) {
    followAmount.current = false;
    setManualRows(true);
    remove(index);
    // Keep keyboard and screen-reader users in the list: focus the row above the removed one.
    setFocus(`payments.${index - 1}.amount`);
  }
  function choosePaidInFull() {
    setPartialIntent(false);
    setManualRows(false);
    const validate = { shouldValidate: submitCount > 0 };
    if (rows.length === 1) {
      followAmount.current = true;
      setValue('payments.0.amount', amount, validate);
      if (!rows[0]!.paymentMode) setValue('payments.0.paymentMode', lastPaymentMode(), validate);
    } else if (split.remaining !== null && split.remaining > 0n) {
      // Several methods: the last row takes whatever is still unpaid.
      const last = rows[lastIndex]!;
      const own = MONEY_INPUT.test(last.amount.trim()) ? toPaise(last.amount.trim()) : 0n;
      setValue(`payments.${lastIndex}.amount`, fromPaise(own + split.remaining), validate);
    }
  }
  function choosePartial() {
    followAmount.current = false;
    setPartialIntent(true);
    // Coming from "paid in full": clear the single row so the amount paid now can be typed.
    if (derivedStatus === 'full' && rows.length === 1) {
      setValue('payments.0.amount', '', { shouldValidate: submitCount > 0 });
      if (!rows[0]!.paymentMode) setValue('payments.0.paymentMode', lastPaymentMode());
    }
    // The amount field appears only once "Part paid" is shown: focus it after that render.
    focusPaidAmount.current = true;
  }
  function chooseNotPaid() {
    followAmount.current = false;
    setPartialIntent(false);
    setManualRows(false);
    setValue('payments', [blankRow('')], { shouldValidate: submitCount > 0 });
  }

  // ---- Brand first, then its suppliers, then categories -------------------------------------------
  const brandsQuery = useBrands('active');
  const categoryCreator = useCategoryCreator();
  const brandCreator = useBrandCreator();
  const dirty = { shouldDirty: true };
  // The category defaults applied automatically for the current supplier (null: none, or editing an
  // expense, whose saved selections always count as the user's own).
  const autoApplied = useRef<Defaults | null>(null);
  const [supplierDefaults, setSupplierDefaults] = useState<Defaults>(NO_DEFAULTS);
  // `defaults: null` = loading the new supplier's defaults FAILED (the dialog then only asks what to do
  // with the previous supplier's pre-selected categories).
  const [replaceAsk, setReplaceAsk] = useState<{ next: SupplierRef | null; defaults: Defaults | null } | null>(null);
  const [loadingDefaults, setLoadingDefaults] = useState(false);
  // Set when the chosen supplier's defaults could not be loaded (cleared on success or another supplier).
  const [defaultsError, setDefaultsError] = useState<SupplierRef | null>(null);
  const supplierSeq = useRef(0);

  // Suppliers of the chosen brand (null while no brand is chosen or they could not be loaded).
  const [brandSuppliers, setBrandSuppliers] = useState<BrandSupplierOption[] | null>(null);
  const [brandLoad, setBrandLoad] = useState<'idle' | 'loading' | 'error'>('idle');
  const [brandAsk, setBrandAsk] = useState<BrandChange | null>(null);
  const [brandNotice, setBrandNotice] = useState<string | null>(null);
  const brandSeq = useRef(0);
  // The brand filled in automatically from the chosen supplier (removing that supplier removes it too).
  const autoBrand = useRef<string | null>(null);

  const categoryOptions: MultiSelectOption[] = [...categories];
  for (const c of initial?.categories ?? (initial ? [initial.category] : [])) {
    if (!categoryOptions.some((o) => o.id === c.id)) categoryOptions.push(c);
  }
  const brandOptions: MultiSelectOption[] = [...(brandsQuery.data ?? [])];
  for (const b of initial?.brands ?? []) if (!brandOptions.some((o) => o.id === b.id)) brandOptions.push(b);
  const brand: ClassRef | null = brandOptions.find((b) => b.id === brandId) ?? null;

  const fetchBrandSuppliers = (id: string) =>
    queryClient.fetchQuery({
      queryKey: ['brands', 'suppliers', id],
      queryFn: ({ signal }) => apiRequest<{ suppliers: BrandSupplierOption[] }>(`/brands/${id}/suppliers`, { signal }).then((r) => r.suppliers),
      staleTime: 10_000,
    });

  // Editing: load the saved brand's suppliers for the dropdown only. Nothing saved is replaced.
  useEffect(() => {
    const saved = initial?.brands?.[0];
    if (!saved) return;
    const seq = ++brandSeq.current;
    setBrandLoad('loading');
    fetchBrandSuppliers(saved.id)
      .then((options) => {
        if (seq !== brandSeq.current) return;
        setBrandSuppliers(options);
        setBrandLoad('idle');
      })
      .catch(() => seq === brandSeq.current && setBrandLoad('error'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * Supplier first: the brand follows the chosen supplier. A brand it is linked to stays; otherwise
   * its only brand (or the brand typed in the search) is filled in, or the brand is removed, and the
   * notice says so. Unknown brands (the supplier came from the brand's own list) change nothing.
   */
  function reconcileBrand(next: SupplierRef | null, defaults: Defaults) {
    const currentId = getValues('brandId');
    if (!next) {
      if (currentId && currentId === autoBrand.current) {
        setValue('brandId', '', dirty);
        setValue('extraBrandIds', [], dirty);
        setBrandNotice(null);
      }
      autoBrand.current = null;
      return;
    }
    if (!defaults.brands) return;
    const current = currentId ? (brandOptions.find((b) => b.id === currentId) ?? { id: currentId, name: 'The brand', isActive: true }) : null;
    const plan = planBrandForSupplier({
      supplier: { id: next.id, name: next.name, brands: defaults.brands },
      current,
      currentBrandSuppliers: brandSuppliers,
      typed: defaults.typed,
    });
    if (!plan) return;
    brandSeq.current += 1; // cancels a brand-supplier request still in flight
    setValue('brandId', plan.brand?.id ?? '', dirty);
    if (!plan.brand) setValue('extraBrandIds', [], dirty);
    setBrandSuppliers(null);
    setBrandLoad('idle');
    autoBrand.current = plan.brand?.id ?? null;
    setBrandNotice(plan.notice);
  }

  function applySupplier(next: SupplierRef | null, defaults: Defaults, replace: boolean) {
    setSupplier(next);
    setValue('supplierId', next?.id ?? '', dirty);
    clearErrors('supplierId');
    setSupplierDefaults(defaults);
    setDefaultsError(null);
    reconcileBrand(next, defaults);
    if (replace) {
      // Only the categories change; amount, payments, status, description, date and files never do.
      setValue('categoryIds', defaults.categoryIds, { shouldValidate: submitCount > 0, shouldDirty: true });
      autoApplied.current = defaults;
    } else {
      // The user kept their own selections: from now on they are theirs, not the previous supplier's.
      autoApplied.current = null;
    }
  }

  /**
   * The new supplier is chosen but its defaults could not be loaded. Nothing is guessed: the
   * previous supplier's pre-selected categories are never kept silently ('remove' drops exactly
   * those; anything the user added themselves stays) and nothing else on the form changes. 'keep'
   * is the user's explicit decision to keep their current selections as their own.
   */
  function applyDefaultsFailure(next: SupplierRef, action: 'remove' | 'keep') {
    setSupplier(next);
    setValue('supplierId', next.id, dirty);
    clearErrors('supplierId');
    setSupplierDefaults(NO_DEFAULTS);
    if (action === 'remove') {
      const previous = autoApplied.current;
      if (previous) {
        setValue('categoryIds', getValues('categoryIds').filter((id) => !previous.categoryIds.includes(id)), {
          shouldValidate: submitCount > 0,
          shouldDirty: true,
        });
      }
    }
    autoApplied.current = null;
    setDefaultsError(next);
  }

  function handleDefaultsFailure(next: SupplierRef) {
    const previous = autoApplied.current;
    if (previous && !sameSet(getValues('categoryIds'), previous.categoryIds)) {
      // The previous supplier's defaults were edited by hand: ask what to do with them.
      setReplaceAsk({ next, defaults: null });
      return;
    }
    // Untouched previous defaults are dropped; the user's own (or saved) selections are left alone.
    applyDefaultsFailure(next, 'remove');
  }

  /**
   * Manual supplier choice (or change). Loads that supplier's ACTIVE default categories; asks before
   * replacing categories chosen by hand. `detail` skips the request when the categories are known
   * (brand suppliers come with them). `force` re-loads the defaults ("Try again").
   */
  async function selectSupplier(next: SupplierRef | null, detail?: { categories: ClassRef[]; brands?: ClassRef[] }, force = false, typed?: string) {
    if (!force && (next?.id ?? null) === (supplier?.id ?? null)) return;
    const seq = ++supplierSeq.current;
    let defaults: Defaults | null = NO_DEFAULTS;
    if (next) {
      try {
        setLoadingDefaults(true);
        const full: { categories: ClassRef[]; brands?: ClassRef[] } =
          detail ??
          (await queryClient.fetchQuery<Supplier>({
            queryKey: ['suppliers', 'detail', next.id],
            queryFn: ({ signal }) => apiRequest<{ supplier: Supplier }>(`/suppliers/${next.id}`, { signal }).then((r) => r.supplier),
            staleTime: 10_000,
          }));
        defaults = defaultsOf(full, typed);
      } catch {
        defaults = null;
      } finally {
        if (seq === supplierSeq.current) setLoadingDefaults(false);
      }
    }
    if (seq !== supplierSeq.current) return; // a newer choice was made meanwhile
    if (defaults === null) {
      if (next) handleDefaultsFailure(next);
      return;
    }
    // Ask only when the user's own choices would be replaced by something different.
    const current = getValues('categoryIds');
    if (categoriesModified(current, autoApplied.current?.categoryIds ?? null) && !sameSet(current, defaults.categoryIds)) {
      setReplaceAsk({ next, defaults });
      return;
    }
    applySupplier(next, defaults, true);
  }

  /** Applies a (confirmed) brand change: brand, its supplier list, the supplier, maybe the categories. */
  function applyBrand(change: BrandChange, replaceCategories: boolean) {
    const previous = supplier;
    setValue('brandId', change.brand.id, dirty);
    setBrandSuppliers(change.options);
    setBrandLoad('idle');
    const supplierChanges = (change.supplier?.id ?? null) !== (previous?.id ?? null);
    if (supplierChanges) {
      supplierSeq.current += 1; // cancels a supplier-defaults request still in flight
      applySupplier(change.supplier, change.defaults, replaceCategories);
    }
    const removed = supplierChanges && previous ? `${previous.name} is not linked to ${change.brand.name}, so it was removed. ` : '';
    const notice =
      change.plan.kind === 'auto'
        ? `${change.plan.supplier.name} is the only supplier of ${change.brand.name}, so it was selected. You can change it.`
        : change.plan.kind === 'choose'
          ? `${removed}Choose which of ${change.brand.name}'s ${change.options.length} suppliers this bill is from.`
          : change.plan.kind === 'none'
            ? `${removed}${change.brand.name} has no linked supplier: continue without one, or add one.`
            : null;
    setBrandNotice(notice);
  }

  /**
   * Brand first: loads the brand's active suppliers, keeps a compatible supplier, selects the only
   * one automatically, or asks for a choice. Explains (and asks) before replacing or removing a
   * chosen supplier or hand-picked categories; amount, payments, date, description and files are
   * never touched.
   */
  async function selectBrand(next: ClassRef | null, force = false) {
    if (!force && (next?.id ?? '') === brandId) return;
    const seq = ++brandSeq.current;
    setBrandNotice(null);
    clearErrors('supplierId');
    if (!next) {
      // No brand: every supplier may be chosen again; the current one stays. Other brands only exist
      // next to a main brand, so they go too (said so, never silently).
      const extras = getValues('extraBrandIds').filter((id) => id !== brandId);
      setValue('brandId', '', dirty);
      setValue('extraBrandIds', [], dirty);
      setBrandSuppliers(null);
      setBrandLoad('idle');
      if (extras.length > 0) setBrandNotice(`No brand: the other brand${extras.length === 1 ? '' : 's'} of this expense ${extras.length === 1 ? 'was' : 'were'} removed too.`);
      return;
    }
    setBrandLoad('loading');
    let options: BrandSupplierOption[];
    try {
      options = await fetchBrandSuppliers(next.id);
    } catch {
      if (seq !== brandSeq.current) return;
      // The brand is applied, the supplier is left as it is (the server checks the pair on save).
      setValue('brandId', next.id, dirty);
      setBrandSuppliers(null);
      setBrandLoad('error');
      return;
    }
    if (seq !== brandSeq.current) return;
    const plan = planSupplierForBrand(supplier?.id ?? null, options);
    const nextSupplier = plan.kind === 'keep' ? supplier : plan.kind === 'auto' ? toSupplierRef(plan.supplier) : null;
    const defaults: Defaults = plan.kind === 'auto' ? defaultsOf(plan.supplier) : NO_DEFAULTS;
    const current = getValues('categoryIds');
    const atRisk = categoriesModified(current, autoApplied.current?.categoryIds ?? null) && !sameSet(current, defaults.categoryIds);
    const change: BrandChange = { brand: next, options, plan, supplier: nextSupplier, defaults, categoriesAtRisk: atRisk };
    const supplierChanges = (nextSupplier?.id ?? null) !== (supplier?.id ?? null);
    // Replacing or removing a chosen supplier, or hand-picked categories, is explained first.
    if (supplierChanges && (supplier !== null || atRisk)) {
      setBrandLoad('idle');
      setBrandAsk(change);
      return;
    }
    applyBrand(change, true);
  }

  /** A brand tapped among the chosen supplier's brands (linked to it, so nothing else changes). */
  function chooseSupplierBrand(next: ClassRef) {
    brandSeq.current += 1;
    autoBrand.current = null;
    setBrandSuppliers(null);
    setBrandLoad('idle');
    setBrandNotice(null);
    clearErrors('brandId');
    setValue('brandId', next.id === brandId ? '' : next.id, dirty);
    if (next.id === brandId) setValue('extraBrandIds', [], dirty);
  }

  // "Don't remember the supplier": choose what it was for, then one of the suppliers usually used for it.
  const [findOpen, setFindOpen] = useState(false);
  const [findCategory, setFindCategory] = useState<ClassRef | null>(null);
  const categorySuppliers = useSuppliers({ status: 'active', categoryId: findCategory?.id, pageSize: 20 }, findOpen && findCategory !== null);
  function continueWithCategory(category: ClassRef) {
    const current = getValues('categoryIds');
    if (!current.includes(category.id)) {
      setValue('categoryIds', [category.id, ...current], { shouldValidate: submitCount > 0, shouldDirty: true });
    }
    setFindOpen(false);
  }

  const supplierName = supplier?.name ?? 'this supplier';
  const suggestedCategoryIds = new Set(supplierDefaults.categoryIds);
  const categoryError = errors.categoryIds?.message ?? (errors.categoryIds as { root?: { message?: string } } | undefined)?.root?.message;
  const extraBrandOptions = brandOptions.filter((b) => b.id !== brandId);
  const [showExtraBrands, setShowExtraBrands] = useState((initial?.brands?.length ?? 0) > 1);

  const brandHasSuppliers = (brandSuppliers?.length ?? 0) > 0;
  // What is still owed on this bill after everything paid (the same split the server's rules use).
  const remainingDue = split.remaining === null ? null : split.remaining - supplierPaid;
  // The supplier's other brands, to pick with one tap (its only brand is filled in by itself).
  const supplierBrandChoices = supplier ? (supplierDefaults.brands ?? []).filter((b) => b.isActive) : [];
  // A bill paid exactly in full (or not paid at all) needs no amount rows, only the method: shorter on
  // phones. Anything else (part paid, too much, an invalid amount, several methods) shows the rows.
  const compactPayment =
    fields.length === 1 &&
    !manualRows &&
    ((status === 'full' && split.remaining === 0n && !split.rowErrors[0]?.amount) ||
      status === 'none' ||
      (status === null && followAmount.current));
  const focusPaidAmount = useRef(false);
  useEffect(() => {
    if (focusPaidAmount.current && !compactPayment) {
      focusPaidAmount.current = false;
      setFocus('payments.0.amount');
    }
  });
  const [moreOpen, setMoreOpen] = useState(
    Boolean(initial && (initial.description || initial.invoiceReference || (initial.brands?.length ?? 0) > 1)),
  );
  // Desktop has room for every field: "More details" is always open there.
  const desktop = useMediaQuery('(min-width: 1024px)');
  const moreHasError = Boolean(errors.description || errors.invoiceReference || errors.extraBrandIds);
  useEffect(() => {
    if (moreHasError) setMoreOpen(true);
  }, [moreHasError]);

  const submitForm = handleSubmit(async (values) => {
    // Synchronous re-entry guard: a fast double tap must not send twice (the server's
    // idempotency key is the second line of defence).
    if (inFlight.current || saved) return;
    // A newly chosen brand with suppliers needs one of them (the server checks the pair too).
    // An older expense keeps its saved brand without a supplier if it had none.
    const brandIsNew = !initial || values.brandId !== (initial.brands?.[0]?.id ?? '');
    if (values.brandId && brandIsNew && brandHasSuppliers && !values.supplierId) {
      setError('supplierId', { message: `Choose which of ${brand?.name ?? 'the brand'}'s suppliers this bill is from` });
      setFocus('supplierId');
      return;
    }
    inFlight.current = true;
    setFormError(null);
    setPaymentsServerError(null);
    try {
      const expense = await onSubmit(toInput(values), baseVersion.current);
      rememberPaymentMode(values.payments.find((p) => p.amount.trim() !== '')?.paymentMode);
      if (pending.pendingCount === 0) done(expense, savedNotice);
      else await queueFiles(expense);
    } catch (err) {
      // Everything typed stays in the form; only the errors are shown.
      if (err instanceof ApiError && err.details?.length) {
        for (const d of err.details) {
          if (d.path in values) setError(d.path as keyof FormValues, { message: d.message });
          else if (d.path === 'brandIds') setError('brandId', { message: d.message });
          else if (d.path.startsWith('payments')) setPaymentsServerError(d.message);
        }
      }
      setFormError({ message: errorMessage(err), conflict: err instanceof ApiError && err.code === 'VERSION_CONFLICT' });
      toast({ title: initial ? 'Changes not saved' : 'Expense not saved', description: errorMessage(err), tone: 'error' });
    } finally {
      inFlight.current = false;
    }
  });

  return (
    <>
      <form
        ref={formRef}
        noValidate
        aria-label={initial ? 'Edit expense' : 'Add expense'}
        onKeyDown={enterMovesToNextField}
        onSubmit={submitForm}
      >
        {/* Desktop: the groups sit side by side (two columns, three from xl) so a bill is entered without
            scrolling, with the bill summary and Save in a bar pinned to the bottom of the screen.
            Phones/tablets: one column; the summary and Save follow the payment details at the end. */}
        <div className="grid gap-6 lg:gap-3">
          <div className="min-w-0 rounded-2xl border bg-card px-4 py-5 shadow-card sm:px-6 md:px-8 md:py-8 lg:grid lg:grid-cols-2 lg:items-start lg:gap-x-8 lg:p-5 xl:grid-cols-3 max-lg:[&_p.text-xs]:text-sm">
            <div className="min-w-0 lg:row-span-2 xl:row-span-1">
            {/* Amount: the first and largest thing on the screen. */}
            <div className="space-y-2">
              <label htmlFor="amount" className={cn('block', TITLE, 'text-xl')}>
                Total expense amount
              </label>
              <div className="relative">
                <span aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-2xl font-medium text-muted-foreground md:text-3xl">
                  ₹
                </span>
                <Input
                  id="amount"
                  money
                  autoComplete="off"
                  enterKeyHint="next"
                  placeholder="0.00"
                  autoFocus={!initial}
                  className={cn(
                    'figure h-16 rounded-xl bg-background pl-11 text-3xl font-semibold tracking-tight md:h-[4.5rem] md:pl-12 md:text-4xl lg:h-14 lg:text-3xl',
                    amount !== '' && 'pr-14',
                  )}
                  {...errorProps('amount', errors.amount)}
                  {...register('amount')}
                />
                {amount !== '' && (
                  <button
                    type="button"
                    aria-label="Clear amount"
                    className="absolute right-2 top-1/2 inline-flex size-11 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    onClick={() => {
                      setValue('amount', '', { shouldValidate: submitCount > 0, shouldDirty: true });
                      setFocus('amount');
                    }}
                  >
                    <X className="size-5" aria-hidden="true" />
                  </button>
                )}
              </div>
              {errors.amount?.message ? (
                <p id="amount-error" className="animate-fade-in text-sm font-medium text-destructive">
                  {errors.amount.message}
                </p>
              ) : (
                <p className="figure text-sm text-muted-foreground" aria-live="polite" data-testid="amount-in-words">
                  {amountPositive ? `Amount: ${formatInr(amount)}` : 'The full bill amount, including anything not paid yet.'}
                </p>
              )}
            </div>

            <Group title="Who is the bill from?" hint="Choose the supplier: the brand and categories fill in by themselves.">
              <Field
                id="supplier"
                label="Supplier (optional)"
                labelClassName={FIELD_LABEL}
                error={errors.supplierId?.message}
                hint={
                  <button
                    type="button"
                    className="min-h-11 lg:min-h-7 text-left font-medium text-primary underline-offset-2 hover:underline max-sm:hidden"
                    onClick={() => setAddSupplier({ name: '' })}
                  >
                    {brand ? `+ Add a new supplier for ${brand.name}` : '+ Add a new supplier'}
                  </button>
                }
              >
                <SupplierPicker
                  id="supplier"
                  value={supplier}
                  onChange={(next, typed) => void selectSupplier(next, undefined, false, typed)}
                  onAddSupplier={(name) => setAddSupplier({ name })}
                  invalid={Boolean(errors.supplierId)}
                  describedBy={errors.supplierId ? 'supplier-error' : undefined}
                />
              </Field>

              {brand && !supplier && brandHasSuppliers && (
                <div className="space-y-2" role="group" aria-label={`Suppliers of ${brand.name}`} data-testid="brand-supplier-choices">
                  <p className="text-sm font-medium">Which of {brand.name}’s suppliers is this bill from?</p>
                  <div className="flex flex-wrap gap-2">
                    {(brandSuppliers ?? []).map((s) => (
                      <button key={s.id} type="button" className={CHIP} onClick={() => void selectSupplier(toSupplierRef(s), s)}>
                        {s.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {!supplier &&
                (findOpen ? (
                  <div className="space-y-3 rounded-xl border bg-surface-muted p-3" data-testid="find-by-category">
                    <Field id="find-category" label="What was it for?" hint="Shows the suppliers usually used for it.">
                      <SearchSelect
                        id="find-category"
                        noun="category"
                        icon={Tag}
                        options={categories.filter((c) => c.isActive)}
                        value={findCategory}
                        onChange={(next) => setFindCategory(next ? { id: next.id, name: next.name, isActive: next.isActive ?? true } : null)}
                        placeholder="Choose a category"
                        noneLabel={null}
                      />
                    </Field>
                    {findCategory &&
                      (categorySuppliers.isPending ? (
                        <p className="text-sm text-muted-foreground">Looking for suppliers…</p>
                      ) : categorySuppliers.isError ? (
                        <p role="alert" className="text-sm text-destructive">
                          Could not load the suppliers. Check the connection and try again.
                        </p>
                      ) : (categorySuppliers.data?.items.length ?? 0) > 0 ? (
                        <div className="space-y-2" role="group" aria-label={`Suppliers for ${findCategory.name}`}>
                          <p className="text-sm font-medium">Suppliers usually used for {findCategory.name}</p>
                          <div className="flex flex-wrap gap-2">
                            {categorySuppliers.data!.items.map((s) => (
                              <button
                                key={s.id}
                                type="button"
                                className={cn(CHIP, 'h-auto min-h-11 flex-col items-start py-1.5 text-left')}
                                onClick={() => {
                                  setFindOpen(false);
                                  void selectSupplier(toSupplierRef({ id: s.id, name: supplierDisplayName(s), isActive: s.isActive }));
                                }}
                              >
                                <span>{supplierDisplayName(s)}</span>
                                {s.brands.some((b) => b.isActive) && (
                                  <span className="text-xs font-normal text-muted-foreground">
                                    {s.brands
                                      .filter((b) => b.isActive)
                                      .map((b) => b.name)
                                      .join(', ')}
                                  </span>
                                )}
                              </button>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <p className="text-sm text-muted-foreground">No supplier is linked to {findCategory.name} yet.</p>
                      ))}
                    <div className="flex flex-wrap gap-x-4">
                      {findCategory && (
                        <button
                          type="button"
                          className="min-h-11 lg:min-h-7 text-sm font-medium text-primary underline-offset-2 hover:underline"
                          onClick={() => continueWithCategory(findCategory)}
                        >
                          No supplier: just use {findCategory.name}
                        </button>
                      )}
                      <button
                        type="button"
                        className="min-h-11 lg:min-h-7 text-sm font-medium text-muted-foreground underline-offset-2 hover:underline"
                        onClick={() => setFindOpen(false)}
                      >
                        Close
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="inline-flex min-h-11 lg:min-h-7 items-center gap-1.5 text-left text-sm font-medium text-primary underline-offset-2 hover:underline"
                    onClick={() => setFindOpen(true)}
                  >
                    <Search className="size-4 shrink-0" aria-hidden="true" /> Don’t remember the supplier? Find it by category
                  </button>
                ))}

              <Field
                id="brand"
                label="Brand (optional)"
                labelClassName={FIELD_LABEL}
                error={errors.brandId?.message}
                hint={supplier ? undefined : 'Choosing a brand finds its supplier.'}
              >
                <SearchSelect
                  id="brand"
                  noun="brand"
                  icon={Tag}
                  options={brandOptions}
                  value={brand}
                  onChange={(next) => void selectBrand(next ? { id: next.id, name: next.name, isActive: next.isActive ?? true } : null)}
                  placeholder="No brand"
                  noneLabel="No brand"
                  loading={brandsQuery.isPending}
                  emptyText="No brands yet: add them on the Brands page."
                />
              </Field>
              {supplierBrandChoices.length > 1 && (
                <div className="space-y-2" role="group" aria-label={`Brands of ${supplier?.name ?? 'the supplier'}`} data-testid="supplier-brand-choices">
                  <p className="text-sm text-muted-foreground">{supplier?.name}’s brands:</p>
                  <div className="flex flex-wrap gap-2">
                    {supplierBrandChoices.map((b) => (
                      <button key={b.id} type="button" aria-pressed={b.id === brandId} className={CHIP} onClick={() => chooseSupplierBrand(b)}>
                        {b.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {!supplier && !errors.supplierId && (
                <p className="sr-only" data-testid="no-supplier-note">
                  No supplier chosen. That is fine for expenses such as rent, wages or tea.
                </p>
              )}
              {brandLoad === 'error' && brand && (
                <div role="alert" className="space-y-2 callout callout-warning" data-testid="brand-suppliers-error">
                  <p>Could not load the suppliers of {brand.name}. The supplier was not changed; try again.</p>
                  <Button variant="outline" size="sm" onClick={() => void selectBrand(brand, true)}>
                    Try again
                  </Button>
                </div>
              )}
              {brandNotice && (
                <p role="status" className="rounded-lg bg-surface-muted px-3 py-2.5 text-sm" data-testid="brand-notice">
                  {brandNotice}
                </p>
              )}
              {loadingDefaults && <p className="text-sm text-muted-foreground">Loading the supplier’s usual categories…</p>}
              {defaultsError && supplier?.id === defaultsError.id && (
                <div role="alert" className="space-y-2 callout callout-warning" data-testid="defaults-error">
                  <p>
                    Could not load the usual categories of <strong>{defaultsError.name}</strong>. Nothing was pre-selected: choose them below,
                    or try again. Everything else you entered is unchanged.
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    loading={loadingDefaults}
                    onClick={() => void selectSupplier(supplier, brandSuppliers?.find((s) => s.id === supplier.id), true)}
                  >
                    {loadingDefaults ? 'Loading…' : 'Try again'}
                  </Button>
                </div>
              )}
            </Group>

            </div>

            <Group title="What was it for?" className={COLUMN_TOP}>
              <MultiSelect
                label="Category"
                labelClassName={TITLE}
                noun="category"
                options={categoryOptions}
                selected={categoryIds}
                onChange={(ids) => setValue('categoryIds', ids, { shouldValidate: submitCount > 0, shouldDirty: true })}
                suggestedIds={suggestedCategoryIds}
                suggestedLabel={`Usual for ${supplierName}`}
                onCreate={categoryCreator.create}
                creating={categoryCreator.creating}
                note={categoryCreator.note}
                firstBadge="Main"
                hint={
                  <>
                    {supplier ? `Filled in from ${supplier.name}’s usual categories; change them if needed.` : 'Choose one or more.'}{' '}
                    <span className="max-sm:hidden lg:hidden">The first is the main category in reports.</span>
                    {categories.length === 0 && (
                      <>
                        {' '}
                        No categories yet: type a name to add one, or{' '}
                        <Link to="/categories" className="text-primary underline">
                          manage categories
                        </Link>
                        .
                      </>
                    )}
                  </>
                }
                error={categoryError}
                testId="expense-categories"
              />
            </Group>

            <div className="min-w-0">
            <Group title="Payment" className={COLUMN_TOP_XL}>
              {status !== null && (
                <div className="space-y-2 lg:space-y-1">
                  <p id="payment-status-label" className={TITLE}>
                    Was it paid?
                  </p>
                  <div role="radiogroup" aria-labelledby="payment-status-label" className="grid grid-cols-3 gap-1 rounded-xl bg-surface-muted p-1" data-testid="payment-status">
                    {STATUS_OPTIONS.map((o) => (
                      <button
                        key={o.value}
                        type="button"
                        role="radio"
                        aria-checked={status === o.value}
                        onClick={() => (o.value === 'full' ? choosePaidInFull() : o.value === 'partial' ? choosePartial() : chooseNotPaid())}
                        className={cn(
                          'min-h-12 rounded-lg px-2 text-base leading-tight lg:min-h-10 lg:px-1 lg:text-sm transition-[background-color,color,box-shadow,transform] duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          status === o.value
                            ? 'bg-segment font-semibold text-foreground ring-2 ring-primary'
                            : 'font-medium text-muted-foreground hover:text-foreground',
                        )}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                  <p className={cn('text-sm text-muted-foreground', status === 'full' && 'sr-only')} role="status">
                    {status === 'full' && 'The whole amount was paid now.'}
                    {status !== 'full' &&
                      (hasSupplier ? `Anything not paid now stays due to ${supplier?.name}.` : 'Choose the supplier above: an unpaid or part-paid bill stays due to them.')}
                    {status === 'partial' && split.allocated === 0n && ' Enter the amount paid now.'}
                  </p>
                </div>
              )}

              {compactPayment && status !== 'none' && (
                <div className="space-y-2 lg:space-y-1">
                  <p id="payment-method-label" className={TITLE}>
                    Paid by
                  </p>
                  <div role="radiogroup" aria-labelledby="payment-method-label" className="flex flex-wrap gap-2" data-testid="payment-method">
                    {PAYMENT_MODES.map((m) => (
                      <button
                        key={m}
                        type="button"
                        role="radio"
                        aria-checked={rows[0]?.paymentMode === m}
                        className={CHIP}
                        onClick={() => setValue('payments.0.paymentMode', m, { shouldValidate: submitCount > 0, shouldDirty: true })}
                      >
                        {PAYMENT_MODE_LABELS[m]}
                      </button>
                    ))}
                  </div>
                  {errors.payments?.[0]?.paymentMode?.message && (
                    <p className="text-sm font-medium text-destructive">Payment method: {errors.payments[0].paymentMode.message}</p>
                  )}
                </div>
              )}

              {!compactPayment && (
                <fieldset className="space-y-4">
                <legend className="sr-only">{status === 'none' ? 'Paid now (nothing yet)' : 'How it was paid'}</legend>
                {fields.map((field, i) => {
                  const rowErrors = errors.payments?.[i];
                  const suffix = i === 0 ? '' : ` (payment ${i + 1})`;
                  return (
                    <div key={field.id} className="space-y-1.5" data-testid="payment-row">
                      <div
                        className={cn(
                          'grid items-end gap-3',
                          fields.length > 1 ? 'grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]' : 'grid-cols-2',
                        )}
                      >
                        <div className="min-w-0 space-y-1.5">
                          <label htmlFor={`payment-${i}-amount`} className={cn('block', FIELD_LABEL)}>
                            Amount paid{suffix}
                          </label>
                          <div className="relative">
                            <span aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">
                              ₹
                            </span>
                            <Input
                              id={`payment-${i}-amount`}
                              money
                              autoComplete="off"
                              enterKeyHint="next"
                              placeholder="0.00"
                              className={cn('figure pl-7', BIG_CONTROL)}
                              {...errorProps(`payment-${i}-amount`, rowErrors?.amount)}
                              {...register(`payments.${i}.amount`, {
                                onChange: () => {
                                  if (i === 0) followAmount.current = false;
                                },
                              })}
                            />
                          </div>
                        </div>
                        <div className="min-w-0 space-y-1.5">
                          <label htmlFor={`payment-${i}-method`} className={cn('block', FIELD_LABEL)}>
                            Payment method{suffix}
                          </label>
                          <Select
                            id={`payment-${i}-method`}
                            className={BIG_CONTROL}
                            {...errorProps(`payment-${i}-method`, rowErrors?.paymentMode)}
                            {...register(`payments.${i}.paymentMode`)}
                          >
                            <option value="">Choose…</option>
                            {PAYMENT_MODES.map((m) => (
                              <option key={m} value={m}>
                                {PAYMENT_MODE_LABELS[m]}
                              </option>
                            ))}
                          </Select>
                        </div>
                        {i > 0 ? (
                          <Button variant="ghost" size="icon" className="size-12 shrink-0 md:size-12" aria-label={`Remove payment ${i + 1}`} onClick={() => removeRow(i)}>
                            <X aria-hidden="true" />
                          </Button>
                        ) : (
                          // The first row is never removable; keep its columns aligned with the rows below.
                          fields.length > 1 && <span className="size-12 shrink-0" aria-hidden="true" />
                        )}
                      </div>
                      {rowErrors?.amount?.message && (
                        <p id={`payment-${i}-amount-error`} className="animate-fade-in text-sm font-medium text-destructive">
                          Payment {i + 1} amount: {rowErrors.amount.message}
                        </p>
                      )}
                      {rowErrors?.paymentMode?.message && (
                        <p id={`payment-${i}-method-error`} className="animate-fade-in text-sm font-medium text-destructive">
                          Payment {i + 1} method: {rowErrors.paymentMode.message}
                        </p>
                      )}
                      {i === lastIndex && split.remaining !== null && split.remaining > 0n && split.anyEntered && (
                        <button
                          type="button"
                          className="min-h-11 lg:min-h-7 text-sm font-medium text-primary underline-offset-2 hover:underline"
                          onClick={() => {
                            followAmount.current = false;
                            const own = MONEY_INPUT.test(rows[i]!.amount.trim()) ? toPaise(rows[i]!.amount.trim()) : 0n;
                            setValue(`payments.${i}.amount`, fromPaise(own + split.remaining!), { shouldValidate: submitCount > 0 });
                          }}
                        >
                          Use remaining {formatInr(fromPaise(split.remaining))}
                        </button>
                      )}
                    </div>
                  );
                })}
                <button
                  type="button"
                  disabled={fields.length >= MAX_PAYMENT_ROWS}
                  onClick={addRow}
                  className="inline-flex min-h-11 lg:min-h-7 items-center gap-1.5 text-sm font-medium text-primary underline-offset-2 hover:underline disabled:opacity-50"
                >
                  <Plus className="size-4" aria-hidden="true" /> Add payment (another method)
                </button>
              </fieldset>
              )}
              {compactPayment && status !== 'none' && (
                <button
                  type="button"
                  disabled={status === null}
                  onClick={addRow}
                  className="inline-flex min-h-11 lg:min-h-7 items-center gap-1.5 text-sm font-medium text-primary underline-offset-2 hover:underline disabled:opacity-50"
                >
                  <Plus className="size-4" aria-hidden="true" /> Paid with more than one method
                </button>
              )}
              {(showProblem || paymentsServerError) && (
                <p role="alert" className="text-sm text-destructive">
                  {showProblem ? split.problem : paymentsServerError}
                </p>
              )}
              {!splitOk && submitCount > 0 && !showProblem && !paymentsServerError && !hasSupplier && split.total !== null && !split.anyEntered && (
                <p role="alert" className="text-sm text-destructive">
                  Enter how the expense was paid.
                </p>
              )}
            </Group>

            <section aria-label="Date and more details" className={GROUP} data-testid="expense-group">
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="expenseDate" className={TITLE}>
                  Expense date
                </label>
                <Input
                  id="expenseDate"
                  type="date"
                  max={todayInKolkata()}
                  className={cn(BIG_CONTROL, 'w-auto min-w-[11rem]')}
                  {...errorProps('expenseDate', errors.expenseDate)}
                  {...register('expenseDate')}
                />
              </div>
              {errors.expenseDate?.message && (
                <p id="expenseDate-error" className="text-sm font-medium text-destructive">
                  {errors.expenseDate.message}
                </p>
              )}

              <details
                open={desktop || moreOpen}
                onToggle={(e) => setMoreOpen(e.currentTarget.open)}
                className="group rounded-xl border lg:rounded-none lg:border-0"
                data-testid="more-details"
              >
                <summary className="lg:hidden flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-2 font-medium [&::-webkit-details-marker]:hidden">
                  <span>
                    More details <span className="text-sm font-normal text-muted-foreground">(description, bill number, other brands)</span>
                  </span>
                  <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
                </summary>
                <div className="space-y-5 border-t px-4 pb-4 pt-4 lg:space-y-2.5 lg:border-t-0 lg:p-0">
                  <Field id="description" label="Description (optional)" labelClassName={FIELD_LABEL} error={errors.description?.message} hint={<span className="lg:hidden">For example the shop name, or what was bought.</span>}>
                    <Input
                      id="description"
                      autoComplete="off"
                      enterKeyHint="next"
                      className={BIG_CONTROL}
                      {...errorProps('description', errors.description)}
                      {...register('description')}
                    />
                  </Field>
                  <Field
                    id="invoiceReference"
                    label="Bill number (optional)"
                    labelClassName={FIELD_LABEL}
                    error={errors.invoiceReference?.message}
                    className="lg:flex lg:flex-wrap lg:items-center lg:gap-x-3 lg:gap-y-1.5 lg:space-y-0 lg:[&>p]:basis-full"
                  >
                    <Input
                      id="invoiceReference"
                      autoComplete="off"
                      enterKeyHint="done"
                      className={cn(BIG_CONTROL, 'lg:w-0 lg:flex-1')}
                      {...errorProps('invoiceReference', errors.invoiceReference)}
                      {...register('invoiceReference')}
                    />
                  </Field>
                  {brand &&
                    (showExtraBrands ? (
                      <MultiSelect
                        label="Other brands (optional)"
                        labelClassName={FIELD_LABEL}
                        noun="brand"
                        options={extraBrandOptions}
                        selected={extraBrandIds.filter((id) => id !== brandId)}
                        onChange={(ids) => setValue('extraBrandIds', ids, { shouldValidate: submitCount > 0, shouldDirty: true })}
                        onCreate={brandCreator.create}
                        creating={brandCreator.creating}
                        note={brandCreator.note}
                        loading={brandsQuery.isPending}
                        hint={`Only if the bill also covers other brands. ${brand.name} stays the main brand.`}
                        error={errors.extraBrandIds?.message}
                        testId="expense-brands"
                      />
                    ) : (
                      <button type="button" className="min-h-11 lg:min-h-7 text-sm font-medium text-primary underline-offset-2 hover:underline" onClick={() => setShowExtraBrands(true)}>
                        + The bill covers other brands too
                      </button>
                    ))}
                </div>
              </details>
            </section>

        {/* Bill attachments are postponed: no upload step at all (docs/bill-attachments-postponed.md). */}
        {billAttachmentsEnabled() && (
          <Group title="Bill photos and documents">
            {initial && initial.documentCount > 0 && (
              <p className="text-sm text-muted-foreground">
                {initial.documentCount} document{initial.documentCount === 1 ? ' is' : 's are'} already attached; manage them on the expense
                details page.
              </p>
            )}
            {drafts.recoverable.length > 0 && (
              <div role="status" className="space-y-2 callout callout-warning" data-testid="draft-recovery">
                {confirmDiscardDrafts ? (
                  <>
                    <p>
                      Delete {drafts.recoverable.length === 1 ? 'this file' : `these ${drafts.recoverable.length} files`} from this device? They
                      were never uploaded, so this cannot be undone.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="destructive" onClick={() => void drafts.discardRecoverable().then(() => setConfirmDiscardDrafts(false))}>
                        Delete from device
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => setConfirmDiscardDrafts(false)}>
                        Keep them
                      </Button>
                    </div>
                  </>
                ) : (
                  <>
                    <p>
                      {drafts.recoverable.length} bill file{drafts.recoverable.length === 1 ? '' : 's'} chosen earlier for{' '}
                      {initial ? 'this expense' : 'a new expense'} {drafts.recoverable.length === 1 ? 'is' : 'are'} still on this device (the page
                      was closed or refreshed before saving): {drafts.recoverable.map((d) => d.fileName).join(', ')}.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        onClick={() => pending.add(drafts.restore(), MAX_DOCUMENTS_PER_EXPENSE - (initial?.documentCount ?? 0))}
                      >
                        Add them to this expense
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => setConfirmDiscardDrafts(true)}>
                        Discard…
                      </Button>
                    </div>
                  </>
                )}
              </div>
            )}
            {drafts.problem && (
              <p role="alert" className="text-sm text-warning">
                {drafts.problem}
              </p>
            )}
            <DocumentPicker
              pending={pending}
              maxCount={MAX_DOCUMENTS_PER_EXPENSE - (initial?.documentCount ?? 0)}
              disabled={isSubmitting || saved !== null}
            />
            {queue && pending.files.length > 0 && (
              <p className="text-xs text-muted-foreground">
                When you save, the files are kept on this device and sent to the shop PC automatically (also later, if it is offline now).
              </p>
            )}
          </Group>
        )}
            </div>

          </div>

          {/* The bill summary and the actions belong together: check the figures, then save.
              Desktop: one bar pinned to the bottom of the screen. Phones/tablets: the aside dissolves into the
              grid (display: contents) so the Save dock can stay docked while the whole form scrolls. */}
          <aside aria-label="Summary and save" className="max-lg:contents lg:sticky lg:bottom-0 lg:z-10 lg:flex lg:items-end lg:gap-6 lg:rounded-2xl lg:border lg:bg-card lg:px-5 lg:py-3 lg:shadow-dock">
            <div className="lg:min-w-0 lg:flex-1">
              <div data-testid="payment-summary" className="flex items-center gap-6 max-lg:hidden">
                <dl className="flex items-end gap-6 text-sm xl:gap-8" aria-live="polite">
                  <div>
                    <dt className="text-muted-foreground">Total expense</dt>
                    <dd className="figure text-base font-medium">{split.total === null ? '—' : formatInr(fromPaise(split.total))}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Paid</dt>
                    <dd className="figure text-base font-medium">{formatInr(fromPaise(split.allocated))}</dd>
                  </div>
                  {supplierPaid > 0n && (
                    <div>
                      <dt className="text-muted-foreground">Supplier payments</dt>
                      <dd className="figure text-base">{formatInr(paiseToString(supplierPaid))}</dd>
                    </div>
                  )}
                  <div>
                    <dt className="font-semibold">Remaining due</dt>
                    <dd
                      className={cn(
                        'figure text-xl leading-6 font-semibold tracking-tight',
                        remainingDue !== null && remainingDue > 0n && 'text-foreground',
                        remainingDue !== null && remainingDue < 0n && 'text-destructive',
                      )}
                      data-testid="payment-remaining"
                    >
                      {remainingDue === null ? '—' : formatInr(fromPaise(remainingDue))}
                    </dd>
                  </div>
                </dl>
                {remainingDue !== null && remainingDue >= 0n && (
                  <p
                    data-testid="payment-badge"
                    className={cn(
                      'flex animate-fade-in items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-sm max-xl:hidden font-semibold ring-1 ring-inset',
                      remainingDue === 0n ? 'bg-success-soft text-success-soft-foreground ring-success/20' : 'bg-warning-soft text-foreground ring-warning-strong/30',
                    )}
                  >
                    <span aria-hidden="true" className={cn('size-2 rounded-full', remainingDue === 0n ? 'bg-success' : 'bg-warning-strong')} />
                    {remainingDue === 0n ? 'Fully paid' : 'Payment pending'}
                  </p>
                )}
              </div>

        {saved && (
          <div role="alert" className="mt-4 space-y-3 callout callout-warning p-4">
            <p>
              <strong>{savedNotice}</strong> {pending.pendingCount} file{pending.pendingCount === 1 ? '' : 's'} could not be{' '}
              {queue ? 'kept for upload' : 'uploaded'} (see the errors {queue ? 'below' : 'above'}). The expense is stored; you can retry now or add
              documents later from its details page.
            </p>
            {queueProblems.length > 0 && (
              <ul className="space-y-1 text-destructive">
                {queueProblems.map((m) => (
                  <li key={m} className="break-words">
                    {m}
                  </li>
                ))}
              </ul>
            )}
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button size="sm" loading={pending.uploading} onClick={() => void queueFiles(saved)}>
                {pending.uploading ? 'Uploading…' : 'Retry'}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={pending.uploading}
                onClick={() => {
                  drafts.forget(pending.files.map((f) => f.key));
                  done(saved, `${savedNotice} Some documents were not uploaded.`);
                }}
              >
                Continue without them
              </Button>
            </div>
          </div>
        )}

        {formError && (
          <div role="alert" className="mt-4 space-y-2 callout callout-danger p-4">
            <p>{formError.message}</p>
            {formError.conflict && (
              <Button size="sm" variant="outline" onClick={() => reloadDiscardingChanges()}>
                Reload latest version
              </Button>
            )}
          </div>
        )}

            </div>

            {/* Phones/tablets: a dock just above the bottom navigation that follows the form while it
                scrolls and rests after the summary; hidden at once while the keyboard is open so it
                never covers the field being typed in. Desktop: plain buttons at the end of the summary bar. */}
            <div
              className="action-dock"
              data-action-dock
              data-keyboard={keyboardOpen ? 'open' : undefined}
              data-testid="expense-actions"
            >
              {split.total !== null && (
                <p className="mx-auto mb-2 flex max-w-4xl items-baseline justify-between gap-3 text-sm lg:hidden" data-testid="dock-summary">
                  <span>
                    Total <span className="figure font-semibold">{formatInr(fromPaise(split.total))}</span>
                  </span>
                  {remainingDue !== null && (
                    <span className={cn('figure font-semibold', remainingDue > 0n && 'text-warning', remainingDue < 0n && 'text-destructive')}>
                      {remainingDue === 0n
                        ? 'All paid'
                        : remainingDue > 0n
                          ? `${formatInr(fromPaise(remainingDue))} due`
                          : `${formatInr(fromPaise(-remainingDue))} too much`}
                    </span>
                  )}
                </p>
              )}
              <div className="mx-auto flex max-w-4xl items-center gap-2.5">
                <Button
                  type="submit"
                  size="lg"
                  className="h-12 min-w-0 text-base order-2 max-lg:flex-1 md:h-12 lg:h-11 lg:px-8"
                  loading={isSubmitting || pending.uploading}
                  disabled={saved !== null}
                >
                  {!isSubmitting && !pending.uploading && <Check strokeWidth={2.5} aria-hidden="true" />}
                  {pending.uploading ? 'Uploading files…' : isSubmitting ? (initial ? 'Updating…' : 'Saving…') : submitLabel}
                </Button>
                <Link
                  to={cancelTo}
                  className={buttonVariants({
                    variant: 'ghost',
                    size: 'lg',
                    className: 'h-12 shrink-0 px-5 text-base text-muted-foreground order-1 max-lg:border max-lg:border-input max-lg:bg-card lg:h-11',
                  })}
                >
                  Cancel
                </Link>
              </div>
            </div>
          </aside>
        </div>
      </form>

      <Dialog
        open={guard.asking && !savingToLeave && !isSubmitting && !pending.uploading}
        title={initial ? 'Save your changes before leaving?' : 'Save this expense before leaving?'}
        size="md"
        onClose={guard.stay}
        footer={
          <DialogActions>
            <Button variant="outline" onClick={guard.stay}>
              Keep editing
            </Button>
            <Button variant="destructive" onClick={guard.leave}>
              Leave without saving
            </Button>
            <Button onClick={() => void saveAndLeave()}>{submitLabel}</Button>
          </DialogActions>
        }
      >
        <p className="text-sm">
          {initial ? 'You changed this expense and have not saved it yet.' : 'This expense has not been saved yet.'} If you leave without saving,
          what you entered is lost.
        </p>
      </Dialog>

      <Dialog
        open={replaceAsk !== null}
        title={replaceAsk?.defaults === null ? 'Remove the previous supplier’s categories?' : 'Replace categories?'}
        size="sm"
        onClose={() => setReplaceAsk(null)}
        footer={
          <DialogActions>
            <Button variant="outline" onClick={() => setReplaceAsk(null)}>
              Cancel
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                if (replaceAsk?.next && replaceAsk.defaults === null) applyDefaultsFailure(replaceAsk.next, 'keep');
                else if (replaceAsk?.defaults) applySupplier(replaceAsk.next, replaceAsk.defaults, false);
                setReplaceAsk(null);
              }}
            >
              Keep my selections
            </Button>
            <Button
              onClick={() => {
                if (replaceAsk?.next && replaceAsk.defaults === null) applyDefaultsFailure(replaceAsk.next, 'remove');
                else if (replaceAsk?.defaults) applySupplier(replaceAsk.next, replaceAsk.defaults, true);
                setReplaceAsk(null);
              }}
            >
              {replaceAsk?.defaults === null ? 'Remove them' : replaceAsk?.next ? `Use ${replaceAsk.next.name}’s` : 'Clear them'}
            </Button>
          </DialogActions>
        }
      >
        <p className="text-sm">
          {replaceAsk?.defaults === null
            ? `The usual categories of ${replaceAsk.next?.name ?? 'the new supplier'} could not be loaded. Categories that came from the previous supplier are still selected. Remove those (anything you added yourself stays), or keep your selections as they are?`
            : replaceAsk?.next
              ? `You changed the categories of this expense. Replace them with the usual ones for ${replaceAsk.next.name}?`
              : 'You changed the categories of this expense. Clear them along with the supplier?'}
        </p>
        <p className="mt-2 text-sm text-muted-foreground">
          Cancel keeps the current supplier and everything entered. Brand, amounts, payments, description, date and bill photos are never
          changed here.
        </p>
      </Dialog>

      <Dialog
        open={brandAsk !== null}
        title={`Change brand to ${brandAsk?.brand.name ?? ''}?`}
        size="sm"
        onClose={() => setBrandAsk(null)}
        footer={
          <DialogActions>
            <Button variant="outline" onClick={() => setBrandAsk(null)}>
              Cancel
            </Button>
            {brandAsk?.categoriesAtRisk && (
              <Button
                variant="secondary"
                onClick={() => {
                  if (brandAsk) applyBrand(brandAsk, false);
                  setBrandAsk(null);
                }}
              >
                Keep my categories
              </Button>
            )}
            <Button
              onClick={() => {
                if (brandAsk) applyBrand(brandAsk, true);
                setBrandAsk(null);
              }}
            >
              Change brand
            </Button>
          </DialogActions>
        }
      >
        {brandAsk && (
          <ul className="list-disc space-y-1.5 pl-5 text-sm">
            {supplier && (
              <li>
                {brandAsk.supplier
                  ? `${supplier.name} is not linked to ${brandAsk.brand.name}. ${brandAsk.supplier.name}, its only supplier, will be selected instead.`
                  : brandAsk.plan.kind === 'none'
                    ? `${brandAsk.brand.name} has no linked supplier, so ${supplier.name} will be removed.`
                    : `${supplier.name} is not linked to ${brandAsk.brand.name}, so it will be removed and you choose one of its ${brandAsk.options.length} suppliers.`}
              </li>
            )}
            {brandAsk.categoriesAtRisk && (
              <li>
                You chose the categories by hand.{' '}
                {brandAsk.supplier ? `“Change brand” replaces them with ${brandAsk.supplier.name}’s usual categories.` : '“Change brand” clears them.'}{' '}
                “Keep my categories” keeps them.
              </li>
            )}
            <li className="text-muted-foreground">Cancel keeps everything as it is. Amount, payments, date, description and bill photos never change here.</li>
          </ul>
        )}
      </Dialog>

      <SupplierFormDialog
        open={addSupplier !== null}
        initialName={addSupplier?.name ?? ''}
        {...(brand ? { initialBrandIds: [brand.id] } : {})}
        onClose={() => setAddSupplier(null)}
        onSaved={(created) => {
          setAddSupplier(null);
          if (brand && created.brands.some((b) => b.id === brand.id)) {
            const option: BrandSupplierOption = {
              id: created.id,
              name: supplierDisplayName(created),
              phone: created.phone,
              isActive: created.isActive,
              categories: created.categories,
            };
            setBrandSuppliers((list) => [...(list ?? []).filter((s) => s.id !== created.id), option]);
            void queryClient.invalidateQueries({ queryKey: ['brands', 'suppliers', brand.id] });
          }
          void selectSupplier(toSupplierRef({ ...created, name: supplierDisplayName(created) }), created);
        }}
      />
    </>
  );
}
