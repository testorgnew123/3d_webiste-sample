import type { Metadata } from "next";

import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Admin sign in", robots: { index: false, follow: false } };

export default function LoginPage() {
  return (
    <main className="grid min-h-dvh place-items-center bg-slate-50 px-4">
      <div className="w-full max-w-sm rounded-3xl bg-white p-8 shadow-xl ring-1 ring-slate-900/5">
        <h1 className="text-xl font-semibold">Showroom admin</h1>
        <p className="mt-1 text-sm text-slate-500">Sign in to update plots and see leads.</p>
        <LoginForm />
      </div>
    </main>
  );
}
