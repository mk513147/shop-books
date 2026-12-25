import { useQueryClient } from '@tanstack/react-query';
import { Check, ChevronDown, ChevronsUpDown, Loader2, Plus, Search, Tag, Truck, X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Dialog, SEARCH_SHEET_CLASS } from '@/components/ui/dialog';
import { controlClass } from '@/components/ui/input';
import { useBrands } from '@/features/brands/brands-api';
import { useCategories } from '@/features/categories/categories-api';
import { formatInr } from '@/lib/money';
import { cn } from '@/lib/utils';
import type { ClassRef, SupplierOption, SupplierRef } from '@/types/api';
import { filterSuppliersLocally, highlightParts, searchWords, suggestFilters, withoutWord, type Suggestion } from './supplier-search';
import { supplierDisplayName, supplierOptionsQuery, useSupplierOptions, type SupplierListParams } from './suppliers-api';

function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

/** Waits this long after the last keystroke before asking the server (the list narrows on the device at once). */
const SEARCH_DEBOUNCE_MS = 120;
const PAGE_SIZE = 30;
/** Categories / brands offered as filters before anything is typed. */
const BROWSE_LIMIT = 10;

/** Text with the searched words highlighted. */
function Highlight({ text, words }: { text: string; words: string[] }) {
  return (
    <>
      {highlightParts(text, words).map((part, i) =>
        part.match ? (
          <mark key={i} className="rounded-sm bg-warning/25 px-px text-inherit">
            {part.text}
          </mark>
        ) : (
          <span key={i}>{part.text}</span>
        ),
      )}
    </>
  );
}

/**
 * Second line of an option: phone, brands, then usual categories. The ones a search matched come
 * first, so the reason a supplier is listed is always visible even when the line is cut short.
 */
function SupplierDetail({ supplier, words }: { supplier: SupplierOption; words: string[] }) {
  const names = (list: ClassRef[]) => {
    const active = list.filter((x) => x.isActive).map((x) => x.name);
    if (words.length === 0) return active;
    const hit = (name: string) => highlightParts(name, words).some((p) => p.match);
    return [...active.filter(hit), ...active.filter((n) => !hit(n))];
  };
  const parts = [supplier.phone, names(supplier.brands).join(', '), names(supplier.categories).join(', ')].filter(Boolean) as string[];
  if (parts.length === 0) return null;
  return (
    <span className="block truncate text-xs font-normal text-muted-foreground">
      <Highlight text={parts.join(' · ')} words={words} />
    </span>
  );
}

interface SupplierPickerProps {
  id: string;
  value: SupplierRef | null;
  /** `typed` is what was in the search box (or the brand filtered by) when the supplier was picked (it may name a brand). */
  onChange: (supplier: SupplierRef | null, typed?: string) => void;
  /** Opens the "Add supplier" form, prefilled with what was typed. Omit to hide that option. */
  onAddSupplier?: (typedName: string) => void;
  /** Label of the "no supplier" option; null hides it (a supplier is required). */
  noneLabel?: string | null;
  invalid?: boolean;
  describedBy?: string;
  /**
   * Only suppliers still owed money (unpaid or partly paid, non-voided bills), archived ones
   * included, each with the amount outstanding. Used by the supplier payment form; the server
   * applies the same rule when the payment is saved.
   */
  outstandingOnly?: boolean;
  /** Plain down arrow, like a native select. */
  plainChevron?: boolean;
}

/** A category or brand the list is narrowed to. */
interface Filter {
  kind: 'category' | 'brand';
  id: string;
  name: string;
}

type Option = { kind: 'none' } | { kind: 'supplier'; supplier: SupplierOption } | { kind: 'add' };

/**
 * Searchable supplier selector. Opens as a sheet on phones and a dialog on desktop, with the search
 * box focused, so it works the same with touch, mouse and keyboard.
 *
 * Search: every typed word may match the name, phone, a brand or a usual category ("sharma pens",
 * "classmate 9876"), names first; close spellings when nothing matches. A word that names a
 * category or brand is offered as a filter chip; tapping it narrows the list to that category's or
 * brand's suppliers. Fast by design: the first page is fetched before the picker opens, each
 * keystroke narrows the list already on screen at once, and the server (one indexed query) fills
 * in the rest a moment later.
 */
export function SupplierPicker({
  id,
  value,
  onChange,
  onAddSupplier,
  noneLabel = 'No supplier',
  invalid,
  describedBy,
  outstandingOnly = false,
  plainChevron = false,
}: SupplierPickerProps) {
  const Chevron = plainChevron ? ChevronDown : ChevronsUpDown;
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter | null>(null);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();

  const typedWords = useMemo(() => searchWords(query), [query]);
  const q = useDebounced(typedWords.join(' '), SEARCH_DEBOUNCE_MS);
  const base: SupplierListParams = outstandingOnly
    ? { status: 'all', balance: 'payable', pageSize: PAGE_SIZE }
    : { status: 'active', pageSize: PAGE_SIZE };
  const params: SupplierListParams = {
    ...base,
    q,
    categoryId: filter?.kind === 'category' ? filter.id : undefined,
    brandId: filter?.kind === 'brand' ? filter.id : undefined,
  };
  const list = useSupplierOptions(params, open);

  // The first page, before the picker is opened (on mount and on hover / press / focus of the button).
  const prefetch = () => void queryClient.prefetchQuery(supplierOptionsQuery({ ...base, q: '' }));
  useEffect(prefetch, [outstandingOnly]);

  const categories = useCategories('active', open);
  const brands = useBrands('active', open);

  // Results for the current search and filter, or (while the server answers) the previous ones
  // narrowed on the device with the same rules, so the list follows every keystroke at once.
  const current = q === typedWords.join(' ') && !list.isPlaceholderData;
  const items = useMemo(() => {
    const rows = list.data?.items ?? [];
    if (current) return rows;
    const narrowed = filter
      ? rows.filter((s) => (filter.kind === 'category' ? s.categories : s.brands).some((x) => x.id === filter.id))
      : rows;
    // Close spellings from the previous answer would not contain the new words: none stay.
    return list.data?.fuzzy ? [] : filterSuppliersLocally(narrowed, typedWords);
  }, [list.data, current, filter, typedWords]);
  const fuzzy = current && Boolean(list.data?.fuzzy);
  const total = current ? (list.data?.pagination.total ?? 0) : items.length;
  const settled = current && list.isSuccess;

  // Filters: categories and brands a typed word names; before anything is typed, the most used ones.
  const suggestions: Suggestion[] = useMemo(() => {
    if (filter) return [];
    const cats = (categories.data ?? []).filter((c) => c.isActive);
    const brs = (brands.data ?? []).filter((b) => b.isActive && b.supplierCount > 0);
    if (typedWords.length > 0) return suggestFilters(typedWords, cats, brs);
    return [...cats]
      .sort((a, b) => b.expenseCount - a.expenseCount || a.name.localeCompare(b.name))
      .slice(0, BROWSE_LIMIT)
      .map((c) => ({ kind: 'category' as const, id: c.id, name: c.name, word: '' }));
  }, [filter, categories.data, brands.data, typedWords]);

  const searching = typedWords.length > 0 || filter !== null;
  const options: Option[] = [
    // "No supplier" only on the plain list: with a search, Enter picks the best match.
    ...(noneLabel !== null && !searching ? [{ kind: 'none' as const }] : []),
    ...items.map((s) => ({ kind: 'supplier' as const, supplier: s })),
    ...(onAddSupplier ? [{ kind: 'add' as const }] : []),
  ];

  useEffect(() => setActive(0), [query, filter]);
  useEffect(() => {
    if (open) document.getElementById(`${listId}-opt-${active}`)?.scrollIntoView?.({ block: 'nearest' });
  }, [open, active, listId]);

  function openPicker() {
    setQuery('');
    setFilter(null);
    setActive(0);
    setOpen(true);
  }

  function applyFilter(s: Suggestion) {
    setFilter({ kind: s.kind, id: s.id, name: s.name });
    // The word that named it is now the filter; the rest of the search stays.
    if (s.word) setQuery(withoutWord(query, s.word));
    inputRef.current?.focus();
  }

  function clearFilter() {
    setFilter(null);
    inputRef.current?.focus();
  }

  function choose(option: Option) {
    if (option.kind === 'add') {
      setOpen(false);
      onAddSupplier?.(query.trim());
      return;
    }
    // A brand filter says which of the supplier's brands this is about.
    const typed = filter?.kind === 'brand' ? filter.name : query.trim();
    onChange(
      option.kind === 'none' ? null : { id: option.supplier.id, name: supplierDisplayName(option.supplier), isActive: option.supplier.isActive },
      typed,
    );
    setOpen(false);
  }

  const optionId = (i: number) => `${listId}-opt-${i}`;
  const waiting = !current || list.isFetching;
  const firstLoad = list.isPending && !list.data;

  return (
    <>
      <div className="relative">
        <button
          id={id}
          type="button"
          aria-haspopup="dialog"
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          onPointerEnter={prefetch}
          onPointerDown={prefetch}
          onFocus={prefetch}
          onClick={openPicker}
          className={cn(controlClass, 'flex h-11 items-center gap-2 pr-10 text-left md:h-10')}
        >
          <Truck className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className={cn('min-w-0 flex-1 truncate', !value && 'text-muted-foreground')}>
            {value ? value.name : (noneLabel ?? 'Choose a supplier')}
            {value && !value.isActive && <span className="text-muted-foreground"> (archived)</span>}
          </span>
          {(!value || noneLabel === null) && <Chevron className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
        </button>
        {value && noneLabel !== null && (
          <button
            type="button"
            onClick={() => onChange(null)}
            aria-label="Remove supplier"
            className="absolute inset-y-0 right-0 inline-flex w-10 items-center justify-center rounded-r-lg text-muted-foreground hover:text-foreground"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        )}
      </div>

      <Dialog open={open} title="Choose supplier" onClose={() => setOpen(false)} size="sm" className={SEARCH_SHEET_CLASS}>
        <div className="space-y-2">
          {/* Stays at the top while the results scroll (the sheet sits above the phone keyboard). */}
          <div className="sticky top-0 z-10 -mx-1 -mt-4 space-y-2 bg-card px-1 pt-4 pb-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <input
                ref={inputRef}
                autoFocus
                data-autofocus
                type="search"
                role="combobox"
                aria-label="Search suppliers"
                aria-expanded="true"
                aria-controls={listId}
                aria-activedescendant={options.length ? optionId(active) : undefined}
                aria-describedby={`${listId}-status`}
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="search"
                placeholder={filter ? `Search ${filter.name} suppliers` : 'Name, phone, brand or category'}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setActive((a) => Math.min(a + 1, options.length - 1));
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setActive((a) => Math.max(a - 1, 0));
                  } else if (e.key === 'Enter') {
                    e.preventDefault();
                    const option = options[active];
                    if (option) choose(option);
                  } else if (e.key === 'Backspace' && query === '' && filter) {
                    e.preventDefault();
                    clearFilter();
                  }
                }}
                className={cn(controlClass, 'h-11 pl-9 pr-9 md:h-10')}
              />
              {waiting && open && (
                <Loader2
                  className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground"
                  aria-hidden="true"
                  data-testid="supplier-search-busy"
                />
              )}
            </div>

            {filter ? (
              <div className="flex items-center gap-2 text-sm">
                <span className="text-muted-foreground">{filter.kind === 'category' ? 'Category' : 'Brand'}</span>
                <span className="inline-flex h-8 items-center gap-1 rounded-lg border border-primary bg-primary-soft pl-3 pr-1 font-medium text-primary-soft-foreground">
                  <Tag className="size-3.5" aria-hidden="true" />
                  {filter.name}
                  <button
                    type="button"
                    onClick={clearFilter}
                    aria-label={`Remove filter ${filter.name}`}
                    className="inline-flex size-6 items-center justify-center rounded-full hover:bg-primary/15"
                  >
                    <X className="size-3.5" aria-hidden="true" />
                  </button>
                </span>
              </div>
            ) : (
              suggestions.length > 0 && (
                <div
                  role="group"
                  aria-label={typedWords.length ? 'Filter by category or brand' : 'Browse by category'}
                  className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none]"
                  data-testid="supplier-filters"
                >
                  {suggestions.map((s) => (
                    <button
                      key={`${s.kind}-${s.id}`}
                      type="button"
                      onClick={() => applyFilter(s)}
                      className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-input bg-card px-3 text-sm transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className="text-xs text-muted-foreground">{s.kind === 'category' ? 'Category' : 'Brand'}</span>
                      <span className="font-medium">{s.name}</span>
                    </button>
                  ))}
                </div>
              )
            )}
          </div>

          {fuzzy && (
            <p className="px-1 text-xs text-muted-foreground" data-testid="supplier-close-matches">
              No exact match for “{typedWords.join(' ')}”. Closest names:
            </p>
          )}

          {firstLoad ? (
            <ul aria-hidden="true" className="-mx-1 space-y-0.5">
              {[0, 1, 2, 3, 4].map((i) => (
                <li key={i} className="flex min-h-12 flex-col justify-center gap-1.5 rounded-lg px-3 py-2 md:min-h-11">
                  <span className="h-3.5 w-2/5 animate-pulse rounded bg-surface-strong" />
                  <span className="h-2.5 w-3/5 animate-pulse rounded bg-surface-muted" />
                </li>
              ))}
            </ul>
          ) : (
            <ul id={listId} role="listbox" aria-label="Suppliers" className="-mx-1 space-y-0.5">
              {options.map((option, i) => {
                const selected =
                  (option.kind === 'none' && value === null) || (option.kind === 'supplier' && option.supplier.id === value?.id);
                const words = fuzzy ? [] : typedWords;
                return (
                  <li
                    key={option.kind === 'supplier' ? option.supplier.id : option.kind}
                    id={optionId(i)}
                    role="option"
                    aria-selected={selected}
                    onClick={() => choose(option)}
                    onMouseMove={() => setActive(i)}
                    className={cn(
                      'flex min-h-12 cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-[0.9375rem] transition-colors duration-100 md:min-h-11 md:text-sm',
                      i === active && 'bg-accent',
                      selected && 'bg-primary-soft font-semibold text-primary-soft-foreground',
                      option.kind === 'add' && 'font-semibold text-primary',
                    )}
                  >
                    {option.kind === 'none' && <span className="text-muted-foreground">{noneLabel}</span>}
                    {option.kind === 'supplier' && (
                      <>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate">
                            <Highlight text={supplierDisplayName(option.supplier)} words={words} />
                            {!option.supplier.isActive && <span className="text-muted-foreground"> (archived)</span>}
                          </span>
                          <SupplierDetail supplier={option.supplier} words={words} />
                        </span>
                        {outstandingOnly && option.supplier.payable !== null && (
                          <span className="shrink-0 text-right text-xs font-normal text-muted-foreground">
                            Owed <span className="figure font-semibold text-warning">{formatInr(option.supplier.payable)}</span>
                          </span>
                        )}
                      </>
                    )}
                    {selected && <Check className="size-4 shrink-0 text-primary" aria-hidden="true" />}
                    {option.kind === 'add' && (
                      <>
                        <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-md bg-primary-soft">
                          <Plus className="size-4" aria-hidden="true" />
                        </span>
                        <span className="truncate">{query.trim() ? `Add supplier “${query.trim()}”` : 'Add a new supplier'}</span>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          <div id={`${listId}-status`} aria-live="polite" className="px-1">
            {list.isError && <p className="callout callout-danger">Could not load suppliers. Check the connection and try again.</p>}
            {settled && items.length === 0 && (
              <p className="text-sm text-muted-foreground">
                {outstandingOnly
                  ? searching
                    ? `No supplier with an outstanding balance matches${typedWords.length ? ` “${typedWords.join(' ')}”` : ''}${filter ? ` in ${filter.name}` : ''}.`
                    : 'No supplier has an outstanding balance. Every recorded bill is fully paid.'
                  : filter && typedWords.length === 0
                    ? `No active supplier is linked to ${filter.name} yet.`
                    : searching
                      ? `No active supplier matches “${typedWords.join(' ')}”${filter ? ` in ${filter.name}` : ''}.`
                      : 'No suppliers yet.'}
              </p>
            )}
            {settled && total > items.length && (
              <p className="text-xs text-muted-foreground">
                Showing {items.length} of {total}. Type more of the name, or a brand or category, to narrow it down.
              </p>
            )}
          </div>
        </div>
      </Dialog>
    </>
  );
}
