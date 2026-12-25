import { BadgeCheck, BookOpen, Factory, LayoutDashboard, Package, ReceiptText, Tags, Truck, UserCog, Users, type LucideIcon } from 'lucide-react';
import type { Role } from '@/types/api';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Other addresses that belong to this item (it is shown as the current one there too). */
  also?: string[];
  /** Short note shown on the placeholder screen. */
  stage?: string;
  /** Restricts the item to one role (the API enforces this independently). */
  role?: Role;
  /** Module not built yet: rendered as a placeholder screen. */
  placeholder?: boolean;
  /** Shown as a tab in the phone bottom bar; everything else is under "More". */
  mobileTab?: boolean;
  /** Shorter label for the bottom bar. */
  mobileLabel?: string;
  /** Sidebar section the item is listed under. */
  group: NavGroup;
}

export type NavGroup = 'Overview' | 'Records' | 'People' | 'Setup';
export const NAV_GROUPS: NavGroup[] = ['Overview', 'Records', 'People', 'Setup'];

export const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, mobileTab: true, mobileLabel: 'Home', group: 'Overview' },
  // Bills and the money paid to suppliers for them live together (tabs on the page: ExpenseTabs).
  { to: '/expenses', also: ['/supplier-payments'], label: 'Expenses', icon: ReceiptText, mobileTab: true, group: 'Records' },
  { to: '/suppliers', label: 'Suppliers', icon: Truck, mobileTab: true, group: 'People' },
  // Product catalogue: in the sidebar under Records; on phones it is listed under "More".
  { to: '/products', label: 'Products', icon: Package, group: 'Records' },
  { to: '/categories', label: 'Categories', icon: Tags, group: 'Setup' },
  { to: '/brands', label: 'Brands', icon: Factory, group: 'Setup' },
  { to: '/customers', label: 'Customers', icon: Users, group: 'People' },
  { to: '/salesmen', label: 'Salesmen', icon: BadgeCheck, group: 'People' },
  { to: '/reports', label: 'Reports', icon: BookOpen, group: 'Overview' },
  { to: '/users', label: 'Users', icon: UserCog, role: 'owner', group: 'Setup' },
];

/** Is the item (or one of the pages that belong to it) on screen? */
export function isNavItemActive(item: NavItem, pathname: string): boolean {
  if (item.to === '/') return pathname === '/';
  return [item.to, ...(item.also ?? [])].some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

export function navItemsFor(role: Role | undefined): NavItem[] {
  return NAV_ITEMS.filter((item) => !item.role || item.role === role);
}
