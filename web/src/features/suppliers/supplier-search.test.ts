import { describe, expect, it } from 'vitest';
import { filterSuppliersLocally, highlightParts, matchRank, matchesSupplier, searchWords, suggestFilters, withoutWord } from './supplier-search';

const ref = (name: string, isActive = true) => ({ id: name.toLowerCase(), name, isActive });
const RAMESH = { displayName: 'Ramesh Stationers', phone: '98765 43210', brands: [ref('Kores'), ref('Old brand', false)], categories: [ref('Pens')] };
const SHREE = { displayName: 'Shree Ramesh Agency', phone: null, categories: [ref('Transport')] };
const PEN = { displayName: 'Pen Point Wholesale', phone: null };

describe('supplier search on the device', () => {
  it('normalises like the server: lower case, punctuation as spaces, distinct words', () => {
    expect(searchWords('  Sharma & Sons,  sharma ')).toEqual(['sharma', 'sons']);
    expect(searchWords(' -- ')).toEqual([]);
  });

  it('every word may match the name, phone (also digits only) or an ACTIVE brand / category', () => {
    expect(matchesSupplier(RAMESH, ['ramesh', 'pens'])).toBe(true);
    expect(matchesSupplier(RAMESH, ['kores', '9876543210'])).toBe(true);
    expect(matchesSupplier(RAMESH, ['old'])).toBe(false);
    expect(matchesSupplier(RAMESH, ['ramesh', 'transport'])).toBe(false);
  });

  it('ranks like the server: name prefix, then a name word, then all words in the name, then other fields', () => {
    expect(matchRank(RAMESH, ['ramesh'])).toBe(0);
    expect(matchRank(SHREE, ['ramesh'])).toBe(1);
    expect(matchRank(RAMESH, ['stationers', 'ram'])).toBe(2);
    expect(matchRank(RAMESH, ['pens'])).toBe(3);
    expect(filterSuppliersLocally([RAMESH, PEN, SHREE], ['pen'])).toEqual([PEN, RAMESH]);
    expect(filterSuppliersLocally([SHREE, RAMESH], ['ramesh'])).toEqual([RAMESH, SHREE]);
  });

  it('suggests the categories and brands a typed word names, exact names, then names starting with the word', () => {
    const cats = [
      { id: 'c1', name: 'Pens' },
      { id: 'c2', name: 'Gel Pens' },
      { id: 'c3', name: 'Paper' },
    ];
    const brands = [{ id: 'b1', name: 'Pentonic' }];
    expect(suggestFilters(['ramesh', 'pen'], cats, brands).map((s) => [s.name, s.word])).toEqual([
      ['Pens', 'pen'],
      ['Pentonic', 'pen'],
      ['Gel Pens', 'pen'],
    ]);
    expect(suggestFilters(['pens'], cats, brands)[0]).toMatchObject({ kind: 'category', id: 'c1' });
    expect(suggestFilters(['p'], cats, brands)).toEqual([]); // one letter is too little
    expect(withoutWord('Ramesh  pen', 'pen')).toBe('ramesh');
  });

  it('highlights the searched words, whatever their case', () => {
    expect(highlightParts('Ramesh Stationers', ['ram', 'st'])).toEqual([
      { text: 'Ram', match: true },
      { text: 'esh ', match: false },
      { text: 'St', match: true },
      { text: 'ationers', match: false },
    ]);
    expect(highlightParts('Kores (India)', [])).toEqual([{ text: 'Kores (India)', match: false }]);
  });
});
