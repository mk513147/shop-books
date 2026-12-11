import { describe, expect, it } from 'vitest';
import { categoriesModified, defaultCategoryIds, planBrandForSupplier, planSupplierForBrand, type BrandSupplierOption } from './brand-first';

const s = (id: string): BrandSupplierOption => ({
  id,
  name: id.toUpperCase(),
  phone: null,
  isActive: true,
  categories: [
    { id: `${id}-c`, name: 'Active', isActive: true },
    { id: `${id}-old`, name: 'Archived', isActive: false },
  ],
});

describe('brand-first supplier rules', () => {
  it('one supplier: selected automatically (or kept when it is already chosen)', () => {
    expect(planSupplierForBrand(null, [s('a')])).toEqual({ kind: 'auto', supplier: s('a') });
    expect(planSupplierForBrand('x', [s('a')])).toEqual({ kind: 'auto', supplier: s('a') });
    expect(planSupplierForBrand('a', [s('a')])).toEqual({ kind: 'keep' });
  });
  it('several suppliers: a compatible choice is kept, otherwise the user must choose', () => {
    expect(planSupplierForBrand('b', [s('a'), s('b')])).toEqual({ kind: 'keep' });
    expect(planSupplierForBrand(null, [s('a'), s('b')])).toEqual({ kind: 'choose' });
    expect(planSupplierForBrand('x', [s('a'), s('b')])).toEqual({ kind: 'choose' });
  });
  it('no supplier: continue without one', () => {
    expect(planSupplierForBrand(null, [])).toEqual({ kind: 'none' });
    expect(planSupplierForBrand('x', [])).toEqual({ kind: 'none' });
  });
  it('only active default categories; hand-picked categories are detected', () => {
    expect(defaultCategoryIds(s('a'))).toEqual(['a-c']);
    expect(categoriesModified([], null)).toBe(false);
    expect(categoriesModified(['x'], null)).toBe(true);
    expect(categoriesModified(['a', 'b'], ['b', 'a'])).toBe(false);
    expect(categoriesModified(['a', 'b', 'c'], ['a', 'b'])).toBe(true);
  });
});

describe('planBrandForSupplier (supplier first)', () => {
  const b = (id: string, name: string, isActive = true) => ({ id, name, isActive });
  const SAMSUNG = b('b1', 'Samsung');
  const LG = b('b2', 'LG');
  const ABC = { id: 's1', name: 'ABC', brands: [SAMSUNG, LG, b('b9', 'Old', false)] };
  const XYZ = { id: 's2', name: 'XYZ', brands: [b('b4', 'HP'), b('b8', 'Gone', false)] };

  it('fills in the only active brand, or the one typed in the search; otherwise leaves the brand empty', () => {
    expect(planBrandForSupplier({ supplier: XYZ, current: null, currentBrandSuppliers: null })).toEqual({
      brand: b('b4', 'HP'),
      notice: 'HP is XYZ’s only brand, so it was selected. You can change it.',
    });
    expect(planBrandForSupplier({ supplier: ABC, current: null, currentBrandSuppliers: null, typed: ' lg ' })).toEqual({ brand: LG, notice: null });
    expect(planBrandForSupplier({ supplier: ABC, current: null, currentBrandSuppliers: null })).toBeNull();
  });

  it('keeps a brand the supplier is linked to, directly or through the brand’s own supplier list', () => {
    expect(planBrandForSupplier({ supplier: ABC, current: LG, currentBrandSuppliers: null })).toBeNull();
    expect(planBrandForSupplier({ supplier: XYZ, current: LG, currentBrandSuppliers: [{ id: 's2' }] })).toBeNull();
    // A brand without any supplier may go with any supplier (the server allows it).
    expect(planBrandForSupplier({ supplier: XYZ, current: b('b3', 'Sony'), currentBrandSuppliers: [] })).toBeNull();
  });

  it('replaces or removes a brand the new supplier is not linked to, and says so', () => {
    expect(planBrandForSupplier({ supplier: XYZ, current: SAMSUNG, currentBrandSuppliers: null })).toEqual({
      brand: b('b4', 'HP'),
      notice: 'Samsung is not linked to XYZ, so the brand was changed to HP.',
    });
    expect(planBrandForSupplier({ supplier: { id: 's3', name: 'Other', brands: [] }, current: SAMSUNG, currentBrandSuppliers: [{ id: 's1' }] })).toEqual({
      brand: null,
      notice: 'Samsung is not linked to Other, so the brand was removed.',
    });
  });
});
