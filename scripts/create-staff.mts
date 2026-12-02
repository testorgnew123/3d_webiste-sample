// Create (or re-grant) an admin login. Sign-ups are disabled, so this is the only way in.
//
//   npm run staff:create -- --email you@example.com --password '...' [--name "Sales Desk"]
//
// The password is never printed.

import { createClient } from "@supabase/supabase-js";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

const email = arg("email");
const password = arg("password");
const name = arg("name") ?? "";
if (!email || !password) throw new Error("usage: --email <email> --password <password> [--name <name>]");
if (password.length < 12) throw new Error("use a password of at least 12 characters");

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY;
if (!url || !key) throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY (see .env.example)");
const db = createClient(url, key, { auth: { persistSession: false } });

let userId: string | undefined;
const created = await db.auth.admin.createUser({ email, password, email_confirm: true });
if (created.error) {
  // Already registered: find the user and keep their password unless told otherwise.
  for (let page = 1; !userId; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    userId = data.users.find((u) => u.email?.toLowerCase() === email.toLowerCase())?.id;
    if (data.users.length < 200) break;
  }
  if (!userId) throw created.error;
  const { error } = await db.auth.admin.updateUserById(userId, { password });
  if (error) throw error;
} else {
  userId = created.data.user.id;
}

const { error } = await db.from("staff").upsert({ user_id: userId, name });
if (error) throw error;
console.log(`staff access granted to ${email}`);
