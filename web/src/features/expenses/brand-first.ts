import type { ClassRef } from '@/types/api';

/** A supplier offered for the chosen brand (GET /brands/:id/suppliers): active, with active default categories. */
export interface BrandSupplierOption {
  id: string;
  name: string;
  phone: string | null;
  isActive: boolean;
  categories: ClassRef[];
}

/**
 * What happens to the supplier when a brand is chosen (brand-first expense entry):
 *  - keep:   the current supplier stays (it supplies the brand, or there is nothing to change);
 *  - auto:   the brand has exactly ONE supplier: it is selected automatically;
 *  - choose: the brand has several suppliers and the current one is not among them (or none is
 *            chosen): the user must pick one;
 *  - none:   the brand has no suppliers: the expense continues without one.
 */
export type SupplierPlan =
  | { kind: 'keep' }
  | { kind: 'auto'; supplier: BrandSupplierOption }
  | { kind: 'choose' }
  | { kind: 'none' };

export function planSupplierForBrand(currentSupplierId: string | null, options: BrandSupplierOption[]): SupplierPlan {
  if (options.length === 1) return options[0]!.id === currentSupplierId ? { kind: 'keep' } : { kind: 'auto', supplier: options[0]! };
  if (options.length === 0) return { kind: 'none' };
  if (currentSupplierId !== null && options.some((o) => o.id === currentSupplierId)) return { kind: 'keep' };
  return { kind: 'choose' };
}

/** A supplier's ACTIVE default categories (archived ones are never auto-selected). */
export const defaultCategoryIds = (s: { categories: ClassRef[] }): string[] => s.categories.filter((c) => c.isActive).map((c) => c.id);

export const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

/**
 * Were the selected categories chosen by hand? They were not if nothing is selected or they are
 * exactly the defaults applied automatically for the current supplier.
 */
export function categoriesModified(current: string[], autoApplied: string[] | null): boolean {
  if (current.length === 0) return false;
  return !(autoApplied !== null && sameSet(current, autoApplied));
}

/**
 * Supplier first: what happens to the brand when a supplier is chosen (from its full details).
 *  - a chosen brand the supplier is linked to (or that the brand's own supplier list allows) stays;
 *  - otherwise the brand becomes the supplier's ONLY active brand, or the one matching what was
 *    typed in the supplier search, or none;
 *  - nothing changes when no brand is chosen and none can be picked.
 * Returns null for "leave the brand as it is".
 */
export function planBrandForSupplier(args: {
  supplier: { id: string; name: string; brands: ClassRef[] };
  current: ClassRef | null;
  /** Suppliers of the current brand when they were loaded (brand chosen first), else null. */
  currentBrandSuppliers: { id: string }[] | null;
  typed?: string | undefined;
}): { brand: ClassRef | null; notice: string | null } | null {
  const { supplier, current, currentBrandSuppliers } = args;
  if (current) {
    const linked =
      supplier.brands.some((b) => b.id === current.id) ||
      (currentBrandSuppliers !== null && (currentBrandSuppliers.length === 0 || currentBrandSuppliers.some((s) => s.id === supplier.id)));
    if (linked) return null;
  }
  const active = supplier.brands.filter((b) => b.isActive);
  const typed = args.typed?.trim().toLowerCase() ?? '';
  const matching = typed ? active.filter((b) => b.name.toLowerCase().includes(typed)) : [];
  const pick = matching.length === 1 ? matching[0]! : active.length === 1 ? active[0]! : null;
  if (!current) {
    if (!pick) return null;
    return { brand: pick, notice: matching.length === 1 ? null : `${pick.name} is ${supplier.name}’s only brand, so it was selected. You can change it.` };
  }
  return {
    brand: pick,
    notice: pick
      ? `${current.name} is not linked to ${supplier.name}, so the brand was changed to ${pick.name}.`
      : `${current.name} is not linked to ${supplier.name}, so the brand was removed.`,
  };
}
