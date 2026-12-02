import "server-only";

import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { env } from "./env";

/** Supabase client acting as the signed-in staff member (RLS applies). */
export async function staffClient(): Promise<SupabaseClient> {
  const store = await cookies();
  return createServerClient(env.supabaseUrl, env.supabasePublishableKey, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          // Server Components can't set cookies; proxy.ts refreshes the session instead.
        }
      },
    },
  });
}

export interface StaffSession {
  db: SupabaseClient;
  user: User;
  name: string;
}

async function session(): Promise<StaffSession | null> {
  // Staff pages are always request-time: the auth client reads the clock (token expiry),
  // which Next refuses during prerendering/prefetching.
  await connection();
  const db = await staffClient();
  const {
    data: { user },
  } = await db.auth.getUser(); // verified with the auth server, not just decoded
  if (!user) return null;
  const { data } = await db.from("staff").select("name").eq("user_id", user.id).maybeSingle();
  return data ? { db, user, name: data.name || user.email || "Staff" } : null;
}

/** For admin pages: bounce to the login page unless the visitor is staff. */
export async function requireStaff(): Promise<StaffSession> {
  const s = await session();
  if (!s) redirect("/admin/login");
  return s;
}

/** For server actions: never redirect mid-mutation, just refuse. */
export async function staffOrNull(): Promise<StaffSession | null> {
  return session();
}
