import { LockKeyhole } from 'lucide-react';
import type { ReactNode } from 'react';
import { BrandMark } from '@/components/layout/AppShell';
import { ThemeSwitch } from '@/components/ui/theme-switch';

/**
 * Sign-in and password changes (outside the app shell). Desktop: one flat colour field with the
 * name set large, beside the form. Phones: the form alone, under a small mark.
 */
export function AuthLayout({ title, description, children }: { title: string; description: ReactNode; children: ReactNode }) {
  return (
    <main className="grid min-h-dvh bg-background lg:grid-cols-2">
      <div className="hidden flex-col justify-between bg-poster p-12 text-poster-foreground lg:flex xl:p-16">
        <p className="flex items-center gap-2 text-[0.9375rem] font-medium">
          <LockKeyhole className="size-4" aria-hidden="true" />
          Private to the shop · secure connection
        </p>
        <span className="-ml-1 text-[clamp(5rem,10.5vw,11rem)] leading-[0.86] font-semibold tracking-[-0.065em]">
          Shop-
          <br />
          Books
        </span>
      </div>

      <div className="flex min-w-0 flex-col px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] sm:px-10">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2.5 lg:invisible">
            <BrandMark />
            <span className="text-lg font-semibold tracking-[-0.04em]">Shop-Books</span>
          </span>
          <ThemeSwitch className="-mr-1.5" />
        </div>
        <div className="mx-auto flex w-full max-w-[25rem] flex-1 animate-rise-in flex-col justify-center py-8">
          <div className="mb-8 space-y-3">
            <h1 className="text-[2.25rem] leading-[1.05] font-semibold tracking-[-0.045em]">{title}</h1>
            <div className="text-[0.9375rem] text-muted-foreground">{description}</div>
          </div>
          {children}
        </div>
        <p className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground lg:hidden">
          <LockKeyhole className="size-3.5" aria-hidden="true" />
          Private to the shop · secure connection
        </p>
      </div>
    </main>
  );
}
