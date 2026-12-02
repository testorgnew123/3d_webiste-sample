import type { Metadata } from "next";
import Link from "next/link";

import { Toaster } from "@/components/ui/sonner";

import { signOut } from "../actions";

export const metadata: Metadata = { title: "Showroom admin", robots: { index: false, follow: false } };

const NAV = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/plots", label: "Plots" },
  { href: "/admin/leads", label: "Leads" },
  { href: "/admin/content", label: "Content" },
  { href: "/admin/project", label: "Settings" },
];

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-900/10 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center gap-1 overflow-x-auto px-4 py-2">
          <span className="mr-3 shrink-0 text-sm font-semibold">Showroom admin</span>
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className="shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-900/5 hover:text-slate-900">
              {n.label}
            </Link>
          ))}
          <span className="flex-1" />
          <Link href="/" target="_blank" className="shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-900/5">
            View site ↗
          </Link>
          <form action={signOut}>
            <button type="submit" className="shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-900/5">
              Sign out
            </button>
          </form>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6">{children}</main>
      <Toaster position="bottom-right" richColors />
    </div>
  );
}
