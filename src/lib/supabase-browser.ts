"use client";

import { createBrowserClient } from "@supabase/ssr";

/** Browser client for staff uploads; uses the signed-in session cookie, so storage RLS applies. */
export function browserSupabase() {
  return createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);
}
