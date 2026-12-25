/**
 * Money convention: amounts travel as DECIMAL STRINGS ("1234.50"), never as JS numbers, and are
 * only ever formatted for display here. No arithmetic is performed on them in the browser;
 * totals and balances are computed by PostgreSQL (NUMERIC) on the server.
 */
const DECIMAL = /^(-?)(\d+)(?:\.(\d{1,2}))?$/;

/** Accepted input for amounts: up to 12 digits, optional 1–2 decimals (mirrors the server). */
export const MONEY_INPUT = /^(0|[1-9]\d{0,11})(\.\d{1,2})?$/;

/**
 * What an amount field keeps of typed or pasted text: digits and one decimal point with at most two
 * decimals. Letters, spaces, commas and the currency sign are dropped ("₹1,250.50" -> "1250.50"), and
 * ".5" becomes "0.5" (never "5"). The form's own validation still decides whether the amount is valid.
 */
export function cleanAmountText(text: string): string {
  const kept = text.replace(/^\s*(?:₹|rs\.?|inr)/i, '').replace(/[^\d.]/g, '');
  const dot = kept.indexOf('.');
  if (dot === -1) return kept;
  return `${kept.slice(0, dot) || '0'}.${kept.slice(dot + 1).replaceAll('.', '').slice(0, 2)}`;
}

/**
 * Exact comparison helper for form validation only: "1250.5" -> 125050n (paise, BigInt).
 * Never use Number() for money.
 */
export function toPaise(amount: string): bigint {
  const [whole = '0', fraction = ''] = amount.trim().split('.');
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0').slice(0, 2));
}

/** Formats a decimal string as INR with Indian digit grouping, e.g. "1234567.5" -> "₹12,34,567.50". */
export function formatInr(amount: string): string {
  const match = DECIMAL.exec(amount.trim());
  if (!match) throw new Error('Invalid monetary amount');
  const [, sign = '', whole = '0', fraction = ''] = match;
  const digits = whole.replace(/^0+(?=\d)/, '');
  const lastThree = digits.slice(-3);
  const rest = digits.slice(0, -3);
  const grouped = rest ? `${rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${lastThree}` : lastThree;
  return `${sign}₹${grouped}.${fraction.padEnd(2, '0')}`;
}

/** "1250.50" -> 125050n -> "1250.50": paise back to a decimal string (display helpers only). */
export function fromPaise(paise: bigint): string {
  const sign = paise < 0n ? '-' : '';
  const abs = paise < 0n ? -paise : paise;
  return `${sign}${abs / 100n}.${(abs % 100n).toString().padStart(2, '0')}`;
}
