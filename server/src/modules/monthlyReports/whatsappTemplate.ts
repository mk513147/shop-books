import type { MonthlySummary } from '../reports/reports.service.js';
import { formatInr } from './template.js';

/**
 * The template text to register with Meta (category "Utility"; docs/whatsapp-reports.md has the same
 * text for copying). Meta allows no variable at the very start or end. The number and order of
 * the variables must match monthlyWhatsAppParameters().
 */
export const WHATSAPP_TEMPLATE_BODY = `Monthly report for {{1}}, {{2}}.

*Expenses in the month*
Total expenses: {{3}}
Paid at purchase: {{4}}
Still payable on these expenses: {{5}}
Payments made to suppliers: {{6}}

*Balances right now*
Payable to suppliers: {{7}}
Customer dues to collect: {{8}}
Customer advances held: {{9}}

These figures are the transactions recorded in the shop's books. Customer dues and advances are not sales or income.`;

/** Values are single-line (a shop name with a line break would be refused). */
const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();

/** The month's headline figures, the same ones as in the e-mail. Dues and advances are never netted. */
export function monthlyWhatsAppParameters(s: MonthlySummary, shopName: string): string[] {
  return [
    shopName,
    s.label,
    formatInr(s.expenses.amount),
    formatInr(s.expenses.paidAtPurchase),
    formatInr(s.expenses.outstanding),
    formatInr(s.supplierActivity.payments),
    formatInr(s.suppliers.totalPayable),
    formatInr(s.customers.totalDue),
    formatInr(s.customers.totalAdvance),
  ].map(oneLine);
}
