import { BarChart3, CalendarDays, ChevronRight, FileSpreadsheet, ListOrdered, Mail, PieChart, Truck, Users, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Page, PageHeader } from '@/components/layout/PageHeader';
import { useAuth } from '@/features/auth/auth-context';

const CARDS: { to: string; icon: LucideIcon; title: string; text: string; owner?: boolean }[] = [
  { to: '/reports/expenses', icon: BarChart3, title: 'Expense report', text: 'Totals, paid vs unpaid, payment modes, monthly trend' },
  { to: '/reports/categories', icon: PieChart, title: 'Category analysis', text: 'Where the money goes, compared with the previous period' },
  { to: '/reports/suppliers', icon: Truck, title: 'Supplier report', text: 'Payable, payments and unallocated amounts per supplier' },
  { to: '/reports/customers', icon: Users, title: 'Customer reports', text: 'Customer dues and customer advances, kept separate' },
  { to: '/reports/transactions', icon: ListOrdered, title: 'Transaction history', text: 'Every expense, payment and customer entry' },
  { to: '/reports/monthly', icon: CalendarDays, title: 'Monthly summary', text: 'One month at a glance; share it on WhatsApp' },
  { to: '/reports/email', icon: Mail, title: 'Send report', text: 'Monthly report by e-mail or WhatsApp: recipients, schedule and delivery history', owner: true },
];

export function ReportsHomePage() {
  const { user } = useAuth();
  return (
    <Page>
      <PageHeader title="Reports" description="Read-only analysis of recorded transactions. Every report can be downloaded as an Excel file." />
      <ul className="grid border-t border-foreground sm:grid-cols-2 sm:gap-x-10">
        {CARDS.filter((c) => !c.owner || user?.role === 'owner').map(({ to, icon: Icon, title, text }) => (
          <li key={to} className="border-b">
              <Link
                to={to}
                className="group flex h-full min-h-24 items-center gap-4 rounded-lg py-5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                <Icon className="size-6 shrink-0 self-start" strokeWidth={1.5} aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block text-lg leading-6 font-semibold tracking-[-0.025em] group-hover:text-primary">{title}</span>
                  <span className="mt-1 block text-sm leading-snug text-muted-foreground">{text}</span>
                </span>
                <ChevronRight
                  className="size-4 shrink-0 text-muted-foreground/70 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-foreground"
                  aria-hidden="true"
                />
              </Link>
          </li>
        ))}
      </ul>
      <p className="flex items-start gap-2 text-xs text-muted-foreground">
        <FileSpreadsheet className="mt-px size-4 shrink-0" aria-hidden="true" />
        Figures are recorded transactions only. Customer dues and advances are not sales or income.
      </p>
    </Page>
  );
}
