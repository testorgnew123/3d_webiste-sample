// Database tasks. Work against whatever DATABASE_URL points at (local Docker or Neon).
//
//   npm run db:migrate   apply new files in db/migrations, in order, once each
//   npm run db:seed      load db/seed.sql (sample project, amenities, tour stops, nearby places)
//   npm run db:reset     LOCAL ONLY: drop everything, then migrate and seed
//
// Against Neon: npx tsx --env-file=.env.production.local scripts/db.mts migrate

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import postgres from "postgres";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("Set DATABASE_URL (see .env.example)");
const dir = join(import.meta.dirname, "..", "db");
const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });

async function migrate() {
  await sql`create table if not exists public.schema_migrations (name text primary key, applied_at timestamptz not null default now())`;
  const done = new Set((await sql<{ name: string }[]>`select name from public.schema_migrations`).map((r) => r.name));
  const files = readdirSync(join(dir, "migrations"))
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files.filter((f) => !done.has(f))) {
    await sql.begin(async (tx) => {
      await tx.unsafe(readFileSync(join(dir, "migrations", file), "utf8"));
      await tx`insert into public.schema_migrations (name) values (${file})`;
    });
    console.log(`applied ${file}`);
  }
  console.log(`migrations up to date (${files.length} in db/migrations)`);
}

async function seed() {
  await sql.unsafe(readFileSync(join(dir, "seed.sql"), "utf8"));
  console.log("loaded db/seed.sql");
}

async function reset() {
  const host = new URL(url!).hostname;
  if (!["localhost", "127.0.0.1", "[::1]"].includes(host)) throw new Error(`db:reset only runs against a local database, not ${host}`);
  await sql`drop schema if exists public cascade`;
  await sql`create schema public`;
  await migrate();
  await seed();
}

const tasks: Record<string, () => Promise<void>> = { migrate, seed, reset };
const task = tasks[process.argv[2] ?? ""];
try {
  if (!task) throw new Error("usage: db.mts migrate | seed | reset");
  await task();
} finally {
  await sql.end();
}
