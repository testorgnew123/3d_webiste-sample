// Create (or link) an admin login. Sign-ups are refused by the app, so this is the only way in.
//
//   npm run staff:create -- --email you@example.com --password '...' [--name "Sales Desk"]
//
// The login lives in Neon Auth on the branch NEON_AUTH_BASE_URL points at (a `dev` branch
// for local work, `main` for the live site); the staff row goes into DATABASE_URL.
// For the live site: npx tsx --env-file=.env.production.local scripts/create-staff.mts ...
// The password is never printed.

import postgres from "postgres";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

const email = arg("email")?.trim().toLowerCase();
const password = arg("password");
const name = arg("name") ?? "";
if (!email || !password) throw new Error("usage: --email <email> --password <password> [--name <name>]");
if (password.length < 12) throw new Error("use a password of at least 12 characters");

const authUrl = process.env.NEON_AUTH_BASE_URL?.replace(/\/$/, "");
const dbUrl = process.env.DATABASE_URL;
if (!authUrl || !dbUrl) throw new Error("Set NEON_AUTH_BASE_URL and DATABASE_URL (see .env.example)");

/** Calls Neon Auth directly. Any localhost origin is trusted by default. */
async function neonAuth(path: string, body: object): Promise<{ ok: boolean; status: number; json: { user?: { id: string }; message?: string; code?: string } }> {
  const res = await fetch(`${authUrl}/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "http://localhost:3001" },
    body: JSON.stringify(body),
  });
  return { ok: res.ok, status: res.status, json: await res.json().catch(() => ({})) };
}

// An existing login with this password is linked as is; otherwise a new one is created.
let userId: string | undefined;
const signIn = await neonAuth("sign-in/email", { email, password });
if (signIn.ok && signIn.json.user) {
  userId = signIn.json.user.id;
} else {
  const signUp = await neonAuth("sign-up/email", { email, password, name: name || email });
  if (!signUp.ok || !signUp.json.user) {
    const why = signUp.json.message ?? signUp.json.code ?? `HTTP ${signUp.status}`;
    throw new Error(
      `Neon Auth didn't create the login (${why}). If the email already has a login, use its password. ` +
        "If sign-up is switched off on this branch, add the user in the Neon console (Auth > Users) and run this again with that password.",
    );
  }
  userId = signUp.json.user.id;
}

const sql = postgres(dbUrl, { max: 1, prepare: false, onnotice: () => {} });
try {
  await sql`
    insert into staff (user_id, email, name) values (${userId}, ${email}, ${name})
    on conflict (user_id) do update set email = excluded.email, name = excluded.name`;
} finally {
  await sql.end();
}
console.log(`staff access granted to ${email}`);
