"use client";

import { useActionState } from "react";

import { signIn } from "../../actions";

export function LoginForm() {
  const [state, action, pending] = useActionState(signIn, null);
  return (
    <form action={action} className="mt-6 space-y-3">
      <div>
        <label htmlFor="email" className="mb-1 block text-xs font-medium text-slate-600">
          Email
        </label>
        <input id="email" name="email" type="email" autoComplete="username" required className="h-11 w-full rounded-xl border border-slate-900/15 px-3 text-sm outline-none focus:border-slate-900" />
      </div>
      <div>
        <label htmlFor="password" className="mb-1 block text-xs font-medium text-slate-600">
          Password
        </label>
        <input id="password" name="password" type="password" autoComplete="current-password" required className="h-11 w-full rounded-xl border border-slate-900/15 px-3 text-sm outline-none focus:border-slate-900" />
      </div>
      {state?.error && (
        <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending} className="h-11 w-full rounded-xl bg-slate-900 text-sm font-semibold text-white disabled:opacity-60">
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
