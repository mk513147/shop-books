/**
 * Supplier search on the device: the same rules as the server (GET /suppliers, migration 0021),
 * used to narrow the list already on screen on every keystroke while the server answers, and to
 * suggest the categories and brands a typed word names.
 */
import type { ClassRef } from '@/types/api';

/** Lower case; every run of other characters than letters and digits becomes one space. Same as the server. */
export function normaliseSearch(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** Distinct words of a search, in typed order (the server uses at most 8). */
export function searchWords(text: string): string[] {
  const n = normaliseSearch(text);
  return n ? [...new Set(n.split(' '))].slice(0, 8) : [];
}

export interface SearchableSupplier {
  displayName: string;
  phone: string | null;
  brands?: ClassRef[];
  categories?: ClassRef[];
}

const activeNames = (list?: ClassRef[]) => (list ?? []).filter((x) => x.isActive).map((x) => x.name);

/** What the server searches: name, phone (also digits only), active brand and category names. */
function documentOf(s: SearchableSupplier): string {
  return normaliseSearch(
    [s.displayName, s.phone, s.phone?.replace(/[^0-9]+/g, ''), ...activeNames(s.brands), ...activeNames(s.categories)]
      .filter(Boolean)
      .join(' '),
  );
}

/** True when every word occurs somewhere in the supplier's search document. */
export function matchesSupplier(s: SearchableSupplier, words: string[]): boolean {
  if (words.length === 0) return true;
  const doc = documentOf(s);
  return words.every((w) => doc.includes(w));
}

/** Same ranking as the server: 0 name starts with the text, 1 a name word does, 2 name has every word, 3 other fields. */
export function matchRank(s: SearchableSupplier, words: string[]): number {
  if (words.length === 0) return 0;
  const name = normaliseSearch(s.displayName);
  const phrase = words.join(' ');
  if (name.startsWith(phrase)) return 0;
  if (name.includes(` ${phrase}`)) return 1;
  if (words.every((w) => name.includes(w))) return 2;
  return 3;
}

/** Narrows and re-ranks a list on the device (stable: ties keep their order). */
export function filterSuppliersLocally<T extends SearchableSupplier>(items: T[], words: string[]): T[] {
  if (words.length === 0) return items;
  return items
    .filter((s) => matchesSupplier(s, words))
    .map((s, i) => ({ s, i, r: matchRank(s, words) }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map((x) => x.s);
}

export interface Suggestion {
  kind: 'category' | 'brand';
  id: string;
  name: string;
  /** The typed word this suggestion stands for (removed from the search when it is tapped). */
  word: string;
}

/**
 * Categories and brands named by a typed word (the word is a prefix of a word of the name, two
 * letters at least): "pen" suggests the category Pens, "kor" the brand Kores. Exact names first.
 */
export function suggestFilters(
  words: string[],
  categories: { id: string; name: string }[],
  brands: { id: string; name: string }[],
  limit = 6,
): Suggestion[] {
  const usable = words.filter((w) => w.length >= 2);
  if (usable.length === 0) return [];
  const scored: (Suggestion & { score: number })[] = [];
  const consider = (kind: Suggestion['kind'], list: { id: string; name: string }[]) => {
    for (const item of list) {
      const name = normaliseSearch(item.name);
      const nameWords = name.split(' ');
      for (const word of usable) {
        let score = -1;
        if (name === word) score = 0;
        else if (name.startsWith(word)) score = 1;
        else if (nameWords.some((nw) => nw.startsWith(word))) score = 2;
        if (score >= 0) {
          scored.push({ kind, id: item.id, name: item.name, word, score });
          break;
        }
      }
    }
  };
  consider('category', categories);
  consider('brand', brands);
  return scored
    .sort((a, b) => a.score - b.score || a.name.length - b.name.length || a.name.localeCompare(b.name))
    .slice(0, limit)
    .map(({ kind, id, name, word }) => ({ kind, id, name, word }));
}

/** The search text without one word (the one a tapped suggestion turned into a filter). */
export function withoutWord(text: string, word: string): string {
  return searchWords(text)
    .filter((w) => w !== word)
    .join(' ');
}

/**
 * Splits `text` into plain and matched parts for highlighting (case-insensitive; the words are
 * already normalised, so they only ever contain letters and digits).
 */
export function highlightParts(text: string, words: string[]): { text: string; match: boolean }[] {
  const usable = words.filter(Boolean).sort((a, b) => b.length - a.length);
  if (usable.length === 0 || !text) return [{ text, match: false }];
  const re = new RegExp(`(${usable.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'giu');
  return text
    .split(re)
    .filter((part) => part !== '')
    .map((part) => ({ text: part, match: usable.some((w) => w === part.toLowerCase()) }));
}
