import "server-only";

import { redirect } from "next/navigation";
import { connection } from "next/server";

import { auth, authConfigured } from "./auth";
import { db } from "./db";

export interface StaffSession {
  userId: string;
  email: string;
  name: string;
}

async function session(): Promise<StaffSession | null> {
  // Staff pages are always request-time: they read the session cookie and may ask
  // the auth server, which Next refuses during prerendering/prefetching.
  await connection();
  if (!authConfigured()) return null;
  const { data } = await auth().getSession();
  const user = data?.user;
  if (!user) return null;
  const [row] = await db()<{ name: string }[]>`select name from staff where user_id = ${user.id}`;
  return row ? { userId: user.id, email: user.email, name: row.name || user.name || user.email || "Staff" } : null;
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
