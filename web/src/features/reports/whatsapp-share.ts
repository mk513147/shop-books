import { formatInr } from '@/lib/money';
import type { MonthlySummary } from './reports-api';

const TOP_CATEGORIES = 5;

/** The month's report as a WhatsApp message (*bold*, short lines). Dues and advances are never netted. */
export function monthlyReportText(s: MonthlySummary): string {
  const categories = s.categories.filter((c) => c.count > 0);
  const more = categories.length - TOP_CATEGORIES;
  return [
    `*Monthly report: ${s.label}*`,
    '',
    `*Expenses in ${s.label}*`,
    `Total (${s.expenses.count}): ${formatInr(s.expenses.amount)}`,
    `Paid at purchase: ${formatInr(s.expenses.paidAtPurchase)}`,
    `Settled by later payments: ${formatInr(s.expenses.settledByPayments)}`,
    `Still payable on them: ${formatInr(s.expenses.outstanding)}`,
    ...(categories.length > 0
      ? [
          '',
          '*Top categories*',
          ...categories.slice(0, TOP_CATEGORIES).map((c) => `${c.name}: ${formatInr(c.amount)}`),
          ...(more > 0 ? [`and ${more} more`] : []),
        ]
      : []),
    '',
    '*Suppliers*',
    `Payments in ${s.label}: ${formatInr(s.supplierActivity.payments)}`,
    `Payable now: ${formatInr(s.suppliers.totalPayable)}`,
    '',
    '*Customers*',
    `Dues to collect now: ${formatInr(s.customers.totalDue)}`,
    `Advances held now: ${formatInr(s.customers.totalAdvance)}`,
    '',
    '_Customer dues and advances are not sales or income._',
  ].join('\n');
}

/** Opens WhatsApp (app or web) with the text ready; the user picks the person or group and sends it. */
export const whatsappShareUrl = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`;
